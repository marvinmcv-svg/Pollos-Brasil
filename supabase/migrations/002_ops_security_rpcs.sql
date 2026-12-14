-- Pollo Brasil · 002 operations, security helpers, triggers, RLS
alter table public.stores
  add column paused_until     timestamptz,
  add column accepts_delivery boolean not null default true,
  add column accepts_pickup   boolean not null default true,
  add column prep_minutes     int not null default 20 check (prep_minutes between 0 and 240);

alter table public.customers
  add column alt_phone     text,
  add column nit           text,   -- NIT / CI for the factura
  add column razon_social  text,
  add column allergies     text,
  add column blocked       boolean not null default false,
  add column opt_in_at     timestamptz,
  add column opt_in_source text;

alter table public.customer_addresses
  add column zona   text,  -- barrio / zona
  add column anillo text;  -- Santa Cruz ring road reference (e.g. "4to anillo")

alter table public.orders
  add column tracking_token     uuid not null unique default gen_random_uuid(),
  add column order_no           int,
  add column business_day       date,
  add column possible_duplicate boolean not null default false,
  add column invoice_nit        text,
  add column invoice_name       text,
  add column courier            text check (courier is null or courier in ('own','pedidosya','other')),
  add column courier_ref        text,
  add column courier_cost       numeric(10,2),
  add column started_at         timestamptz,
  add column cooking_at         timestamptz;
create index on public.orders (business_day, store_id);

create table public.store_daily_counters (
  store_id text not null references public.stores(id) on delete cascade,
  day      date not null,
  last_no  int not null default 0,
  primary key (store_id, day)
);

create table public.cancel_reasons (
  code       text primary key,
  label      text not null,
  needs_note boolean not null default false,
  sort       int not null default 0
);
insert into public.cancel_reasons (code, label, needs_note, sort) values
  ('changed_mind',       'El cliente cambió de opinión', false, 1),
  ('no_answer',          'El cliente no contesta', false, 2),
  ('duplicate',          'Pedido duplicado', false, 3),
  ('fake',               'Pedido falso / broma', false, 4),
  ('out_of_zone',        'Fuera de la zona de delivery', false, 5),
  ('sold_out',           'Producto agotado', false, 6),
  ('closed_overloaded',  'Sucursal cerrada o saturada', false, 7),
  ('delay',              'Demora excesiva', false, 8),
  ('taking_error',       'Error al tomar el pedido', false, 9),
  ('payment_unconfirmed','Pago no confirmado', false, 10),
  ('wrong_address',      'Dirección equivocada', false, 11),
  ('absent',             'El cliente no estaba en la entrega', false, 12),
  ('rider_problem',      'Problema con el repartidor', false, 13),
  ('other',              'Otro motivo', true, 99);

/* ---------- private helpers (not exposed through the API) ---------- */
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.my_staff() returns public.staff
language sql stable security definer set search_path = '' as $$
  select s.* from public.staff s where s.user_id = (select auth.uid()) and s.active limit 1
$$;
create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active)
$$;
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active and s.role in ('owner','admin'))
$$;
create or replace function private.has_role(roles public.staff_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active and s.role = any(roles))
$$;
create or replace function private.can_store(p_store text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active
                 and (s.role in ('owner','admin') or s.store_id = p_store))
$$;
create or replace function private.local_now() returns timestamp
language sql stable set search_path = '' as $$ select timezone('America/La_Paz', now()) $$;
-- Business day: orders after midnight (until 04:00) belong to the previous day; stores close at 00:00.
create or replace function private.business_day(ts timestamptz default now()) returns date
language sql stable set search_path = '' as $$ select (timezone('America/La_Paz', ts) - interval '4 hours')::date $$;
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

-- Bolivian mobile numbers: 8 digits starting with 6 or 7, stored as +591XXXXXXXX
create or replace function public.normalize_phone(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(p,''), '\D', '', 'g');
begin
  if length(d) = 11 and left(d,3) = '591' then d := substr(d,4); end if;
  if length(d) = 8 and left(d,1) in ('6','7') then return '+591' || d; end if;
  return null;
end $$;

/* ---------- triggers ---------- */
create or replace function private.order_totals() returns trigger
language plpgsql set search_path = '' as $$
begin new.total := greatest(0, coalesce(new.subtotal,0) + coalesce(new.delivery_fee,0) - coalesce(new.discount,0)); return new; end $$;
create trigger orders_totals before insert or update of subtotal, delivery_fee, discount on public.orders
  for each row execute function private.order_totals();

create or replace function private.refresh_customer_stats() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cid uuid := coalesce(new.customer_id, old.customer_id);
begin
  if cid is null then return null; end if;
  update public.customers c set
    orders_count   = x.n, total_spent = x.spent, first_order_at = x.first_at, last_order_at = x.last_at
  from (select count(*)::int n, coalesce(sum(total),0) spent, min(created_at) first_at, max(created_at) last_at
        from public.orders where customer_id = cid and status <> 'cancelled') x
  where c.id = cid;
  return null;
end $$;
create trigger orders_customer_stats after insert or update of status, total, customer_id on public.orders
  for each row execute function private.refresh_customer_stats();

create or replace function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; d jsonb;
begin
  if tg_table_name = 'orders' then
    if tg_op <> 'UPDATE' then return null; end if;
    d := '{}'::jsonb;
    foreach k in array array['status','cancel_reason','discount','delivery_fee','payment_method','payment_status','total','rider_id'] loop
      if (to_jsonb(old) -> k) is distinct from (to_jsonb(new) -> k) then
        d := d || jsonb_build_object(k, jsonb_build_object('from', to_jsonb(old) -> k, 'to', to_jsonb(new) -> k));
      end if;
    end loop;
    if d = '{}'::jsonb then return null; end if;
    insert into public.audit_log(actor, action, entity, entity_id, data) values ((select auth.uid()), 'update', 'orders', new.id::text, d);
    return null;
  end if;
  insert into public.audit_log(actor, action, entity, entity_id, data) values (
    (select auth.uid()), lower(tg_op), tg_table_name,
    coalesce(to_jsonb(new), to_jsonb(old)) ->> (case when tg_table_name = 'staff' then 'user_id' when tg_table_name = 'store_item_availability' then 'item_id' else 'id' end),
    jsonb_build_object('before', case when tg_op <> 'INSERT' then to_jsonb(old) end, 'after', case when tg_op <> 'DELETE' then to_jsonb(new) end));
  return null;
end $$;
create trigger audit_stores       after insert or update or delete on public.stores                  for each row execute function private.audit();
create trigger audit_menu         after insert or update or delete on public.menu_items              for each row execute function private.audit();
create trigger audit_availability after insert or update or delete on public.store_item_availability for each row execute function private.audit();
create trigger audit_staff        after insert or update or delete on public.staff                   for each row execute function private.audit();
create trigger audit_orders       after update on public.orders                                      for each row execute function private.audit();

/* ---------- row-level security ---------- */
alter table public.stores                  enable row level security;
alter table public.menu_items              enable row level security;
alter table public.store_item_availability enable row level security;
alter table public.staff                   enable row level security;
alter table public.customers               enable row level security;
alter table public.customer_addresses      enable row level security;
alter table public.orders                  enable row level security;
alter table public.order_items             enable row level security;
alter table public.order_events            enable row level security;
alter table public.audit_log               enable row level security;
alter table public.store_daily_counters    enable row level security;
alter table public.cancel_reasons          enable row level security;

-- Public catalogue (no personal data)
create policy stores_read       on public.stores                  for select to anon, authenticated using (true);
create policy menu_read         on public.menu_items              for select to anon, authenticated using (true);
create policy availability_read on public.store_item_availability for select to anon, authenticated using (true);
create policy cancel_read       on public.cancel_reasons          for select to anon, authenticated using (true);

create policy stores_update on public.stores for update to authenticated
  using ((select private.is_admin()) or ((select private.has_role(array['manager']::public.staff_role[])) and (select private.can_store(id))))
  with check ((select private.is_admin()) or ((select private.has_role(array['manager']::public.staff_role[])) and (select private.can_store(id))));
create policy stores_insert on public.stores for insert to authenticated with check ((select private.is_admin()));

create policy menu_insert on public.menu_items for insert to authenticated with check ((select private.is_admin()));
create policy menu_update on public.menu_items for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy availability_insert on public.store_item_availability for insert to authenticated
  with check ((select private.has_role(array['owner','admin','manager','cashier','kitchen']::public.staff_role[])) and (select private.can_store(store_id)));
create policy availability_update on public.store_item_availability for update to authenticated
  using ((select private.has_role(array['owner','admin','manager','cashier','kitchen']::public.staff_role[])) and (select private.can_store(store_id)))
  with check ((select private.has_role(array['owner','admin','manager','cashier','kitchen']::public.staff_role[])) and (select private.can_store(store_id)));

create policy staff_read on public.staff for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin())
         or ((select private.has_role(array['manager']::public.staff_role[])) and store_id = ((select private.my_staff())).store_id));

create policy customers_read on public.customers for select to authenticated
  using ((select private.has_role(array['owner','admin','manager','cashier']::public.staff_role[])));
create policy customers_update on public.customers for update to authenticated
  using ((select private.has_role(array['owner','admin','manager','cashier']::public.staff_role[])))
  with check ((select private.has_role(array['owner','admin','manager','cashier']::public.staff_role[])));
create policy addresses_read on public.customer_addresses for select to authenticated
  using ((select private.has_role(array['owner','admin','manager','cashier','rider']::public.staff_role[])));

create policy orders_read on public.orders for select to authenticated using ((select private.can_store(store_id)));
create policy orders_update on public.orders for update to authenticated
  using ((select private.can_store(store_id))) with check ((select private.can_store(store_id)));
create policy order_items_read on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and (select private.can_store(o.store_id))));
create policy order_events_read on public.order_events for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and (select private.can_store(o.store_id))));

create policy audit_read on public.audit_log for select to authenticated using ((select private.is_admin()));

/* ---------- table / column privileges ---------- */
revoke all on public.staff, public.customers, public.customer_addresses, public.orders, public.order_items,
              public.order_events, public.audit_log, public.store_daily_counters from anon;
revoke insert, update, delete, truncate on public.stores, public.menu_items, public.store_item_availability, public.cancel_reasons from anon;
revoke insert, delete, truncate on public.orders, public.order_items, public.order_events from authenticated;
revoke insert, update, delete, truncate on public.staff, public.audit_log, public.store_daily_counters, public.cancel_reasons from authenticated;
revoke delete, truncate on public.customers, public.customer_addresses, public.stores, public.menu_items from authenticated;
revoke insert, update on public.customer_addresses, public.customers from authenticated;
-- Staff may edit only operational order columns. Status and prices change through RPCs.
revoke update on public.orders from authenticated;
grant update (payment_method, payment_status, cash_change_for, rider_id, notes, delivery_fee, discount, address, reference,
              courier, courier_ref, courier_cost, invoice_nit, invoice_name, scheduled_for) on public.orders to authenticated;
grant update (name, email, birthday, notes, tags, marketing_opt_in, preferred_store, alt_phone, nit, razon_social, allergies, blocked, opt_in_at, opt_in_source)
  on public.customers to authenticated;
revoke update on public.stores from authenticated;
grant update (name, whatsapp, address, plus_code, maps_url, open_time, close_time, is_paused, pause_reason, paused_until,
              delivery_fee, accepts_delivery, accepts_pickup, prep_minutes, active, sort) on public.stores to authenticated;

/* ---------- realtime ---------- */
alter publication supabase_realtime add table public.orders, public.order_events, public.stores, public.store_item_availability;
