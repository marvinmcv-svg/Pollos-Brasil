-- Pollo Brasil · 003 RPCs
create or replace function private.status_rank(s public.order_status) returns int
language sql immutable set search_path = '' as $$
  select case s when 'new' then 0 when 'confirmed' then 1 when 'preparing' then 2 when 'brasa' then 3
                when 'ready' then 4 when 'out_for_delivery' then 5 when 'delivered' then 6 else 99 end
$$;

-- PB- + 5 chars from an alphabet without 0/O/1/I/L
create or replace function private.new_code() returns text
language plpgsql volatile set search_path = '' as $$
declare a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text; i int;
begin
  loop
    c := 'PB-';
    for i in 1..5 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    exit when not exists (select 1 from public.orders where code = c);
  end loop;
  return c;
end $$;

create or replace function private.store_open_at(st public.stores, ts timestamptz) returns boolean
language plpgsql stable set search_path = '' as $$
declare m int := extract(hour from timezone('America/La_Paz', ts)) * 60 + extract(minute from timezone('America/La_Paz', ts));
        o int := extract(hour from st.open_time) * 60 + extract(minute from st.open_time);
        c int := extract(hour from st.close_time) * 60 + extract(minute from st.close_time);
begin
  if c <= o then c := c + 1440; end if;
  return (m >= o and m < c) or (m + 1440 >= o and m + 1440 < c);
end $$;

/* ---------------- place_order ---------------- */
create or replace function public.place_order(payload jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me public.staff := private.my_staff();
  is_staff boolean := me.user_id is not null;
  v_ref text := nullif(trim(payload->>'client_ref'), '');
  v_channel public.order_channel;
  v_service public.service_type;
  st public.stores;
  v_phone text; v_name text := nullif(trim(left(payload->>'customer_name', 120)), '');
  v_addr text := nullif(trim(left(payload->>'address', 300)), '');
  v_refer text := nullif(trim(left(payload->>'reference', 300)), '');
  v_lat double precision; v_lng double precision;
  v_sched timestamptz; v_when text := nullif(trim(payload->>'scheduled_for'), '');
  v_day date; v_dow int; v_no int; v_sub numeric(10,2) := 0; v_fee numeric(10,2);
  v_cust uuid; v_order public.orders; ex public.orders;
  it jsonb; mi public.menu_items; q int; n int := 0; lines jsonb := '[]'::jsonb;
begin
  -- 1. idempotency
  if v_ref is not null then
    select * into ex from public.orders where client_ref = v_ref;
    if found then
      return jsonb_build_object('ok', true, 'duplicate', true, 'code', ex.code, 'order_no', ex.order_no, 'tracking_token', ex.tracking_token,
        'subtotal', ex.subtotal, 'delivery_fee', ex.delivery_fee, 'total', ex.total, 'status', ex.status, 'store', ex.store_id);
    end if;
  end if;

  -- 2. channel
  begin v_channel := coalesce(nullif(payload->>'channel',''), 'web')::public.order_channel;
  exception when others then raise exception 'bad_channel'; end;
  if not is_staff and v_channel not in ('web','brasia') then raise exception 'bad_channel'; end if;
  begin v_service := coalesce(nullif(payload->>'service',''), 'pickup')::public.service_type;
  exception when others then raise exception 'bad_service'; end;

  -- 3. store
  select * into st from public.stores s where (s.id = payload->>'store' or lower(s.name) = lower(payload->>'store')) and s.active;
  if not found then raise exception 'unknown_store'; end if;
  if is_staff and me.role not in ('owner','admin') and me.store_id <> st.id then raise exception 'forbidden_store'; end if;
  if not is_staff then
    if st.is_paused and (st.paused_until is null or st.paused_until > now()) then raise exception 'store_paused'; end if;
    if v_service = 'dine_in' then raise exception 'bad_service'; end if;
    if v_service = 'delivery' and not st.accepts_delivery then raise exception 'delivery_unavailable'; end if;
    if v_service = 'pickup' and not st.accepts_pickup then raise exception 'pickup_unavailable'; end if;
  end if;

  -- 4. customer data
  v_phone := public.normalize_phone(payload->>'customer_phone');
  if v_phone is null and (not is_staff or nullif(payload->>'customer_phone','') is not null) then raise exception 'invalid_phone'; end if;
  if v_name is null and not is_staff then raise exception 'missing_name'; end if;
  begin v_lat := (payload->>'lat')::double precision; v_lng := (payload->>'lng')::double precision;
  exception when others then v_lat := null; v_lng := null; end;
  if v_lat is not null and (abs(v_lat) > 90 or abs(coalesce(v_lng, 999)) > 180) then v_lat := null; v_lng := null; end if;
  if v_service = 'delivery' and v_addr is null and v_lat is null then raise exception 'missing_address'; end if;

  -- 5. schedule: HH:MM today (local) or ISO timestamp
  if v_when is not null then
    begin
      if v_when ~ '^\d{1,2}:\d{2}$' then
        v_sched := ((timezone('America/La_Paz', now()))::date + v_when::time) at time zone 'America/La_Paz';
        if v_sched < now() - interval '5 minutes' and v_when::time < time '04:00' then v_sched := v_sched + interval '1 day'; end if;
      else v_sched := v_when::timestamptz; end if;
    exception when others then raise exception 'bad_schedule'; end;
    if v_sched < now() - interval '5 minutes' or v_sched > now() + interval '7 days' then raise exception 'bad_schedule'; end if;
  end if;
  if not is_staff and not private.store_open_at(st, coalesce(v_sched, now())) then raise exception 'store_closed'; end if;

  -- 6. anti-abuse
  if not is_staff then
    if exists (select 1 from public.customers c where c.phone = v_phone and c.blocked) then raise exception 'customer_blocked'; end if;
    if (select count(*) from public.orders o where o.customer_phone = v_phone and o.created_by is null and o.created_at > now() - interval '10 minutes') >= 5
      then raise exception 'rate_limited'; end if;
  end if;

  -- 7. items, priced from menu_items
  v_day := private.business_day(coalesce(v_sched, now()));
  v_dow := extract(dow from v_day)::int;
  if jsonb_typeof(payload->'items') <> 'array' or jsonb_array_length(payload->'items') = 0 then raise exception 'empty_cart'; end if;
  if jsonb_array_length(payload->'items') > 30 then raise exception 'too_many_items'; end if;
  for it in select * from jsonb_array_elements(payload->'items') loop
    select * into mi from public.menu_items m where m.id = it->>'id' and m.active;
    if not found then raise exception 'unknown_item:%', coalesce(it->>'id','?'); end if;
    if exists (select 1 from public.store_item_availability a where a.store_id = st.id and a.item_id = mi.id and not a.available) then
      raise exception 'sold_out:%', mi.name; end if;
    if mi.days is not null and not (v_dow = any(mi.days)) then raise exception 'promo_not_today'; end if;
    q := least(50, greatest(1, coalesce((it->>'qty')::int, 1)));
    lines := lines || jsonb_build_object('id', mi.id, 'name', mi.name, 'unit_price', mi.price, 'qty', q, 'line_total', mi.price * q, 'notes', left(it->>'notes', 200));
    v_sub := v_sub + mi.price * q;
  end loop;

  -- 8. customer + address
  if v_phone is not null then
    insert into public.customers as c (phone, name, preferred_store, nit, razon_social)
    values (v_phone, v_name, st.id, nullif(payload->>'invoice_nit',''), nullif(payload->>'invoice_name',''))
    on conflict (phone) do update set name = coalesce(excluded.name, c.name), preferred_store = excluded.preferred_store,
      nit = coalesce(excluded.nit, c.nit), razon_social = coalesce(excluded.razon_social, c.razon_social)
    returning id into v_cust;
    if v_service = 'delivery' and v_addr is not null then
      insert into public.customer_addresses as a (customer_id, address, reference, lat, lng)
      values (v_cust, v_addr, v_refer, v_lat, v_lng)
      on conflict (customer_id, address) do update set reference = coalesce(excluded.reference, a.reference),
        lat = coalesce(excluded.lat, a.lat), lng = coalesce(excluded.lng, a.lng), last_used_at = now();
    end if;
  end if;

  -- 10. per-store daily number, order, items, first event
  insert into public.store_daily_counters as k (store_id, day, last_no) values (st.id, v_day, 1)
  on conflict (store_id, day) do update set last_no = k.last_no + 1 returning last_no into v_no;
  v_fee := case when v_service = 'delivery' then coalesce(st.delivery_fee, 0) else 0 end;

  insert into public.orders (code, client_ref, store_id, customer_id, channel, service, scheduled_for, customer_name, customer_phone,
    address, reference, lat, lng, notes, subtotal, delivery_fee, discount, payment_method, cash_change_for, created_by,
    order_no, business_day, invoice_nit, invoice_name, possible_duplicate)
  values (private.new_code(), v_ref, st.id, v_cust, v_channel, v_service, v_sched, v_name, v_phone,
    case when v_service = 'delivery' then v_addr end, case when v_service = 'delivery' then v_refer end,
    case when v_service = 'delivery' then v_lat end, case when v_service = 'delivery' then v_lng end,
    nullif(left(payload->>'notes', 500), ''), v_sub, v_fee,
    case when is_staff then least(v_sub, greatest(0, coalesce((payload->>'discount')::numeric, 0))) else 0 end,
    case when is_staff then nullif(payload->>'payment_method','')::public.payment_method end,
    case when is_staff then nullif(payload->>'cash_change_for','')::numeric end,
    me.user_id, v_no, v_day, nullif(payload->>'invoice_nit',''), nullif(payload->>'invoice_name',''),
    -- 9. possible duplicate: same phone + store + subtotal within 3 minutes
    v_phone is not null and exists (select 1 from public.orders o where o.customer_phone = v_phone and o.store_id = st.id
      and o.subtotal = v_sub and o.status <> 'cancelled' and o.created_at > now() - interval '3 minutes'))
  returning * into v_order;

  insert into public.order_items (order_id, item_id, name, unit_price, qty, line_total, notes)
  select v_order.id, l->>'id', l->>'name', (l->>'unit_price')::numeric, (l->>'qty')::int, (l->>'line_total')::numeric, l->>'notes'
  from jsonb_array_elements(lines) l;
  insert into public.order_events (order_id, status, note, actor) values (v_order.id, 'new', 'Pedido recibido por ' || v_channel::text, me.user_id);

  -- 11.
  return jsonb_build_object('ok', true, 'code', v_order.code, 'order_no', v_order.order_no, 'tracking_token', v_order.tracking_token,
    'subtotal', v_order.subtotal, 'delivery_fee', v_order.delivery_fee, 'total', v_order.total, 'status', v_order.status,
    'store', st.id, 'store_whatsapp', st.whatsapp,
    'items', (select jsonb_agg(jsonb_build_object('name', l->>'name', 'qty', (l->>'qty')::int, 'line_total', (l->>'line_total')::numeric)) from jsonb_array_elements(lines) l));
end $$;

/* ---------------- track_order (public, no phone, no address) ---------------- */
create or replace function public.track_order(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when o.id is null then jsonb_build_object('ok', false, 'error', 'not_found') else jsonb_build_object(
    'ok', true, 'code', o.code, 'order_no', o.order_no, 'status', o.status, 'service', o.service,
    'first_name', split_part(coalesce(o.customer_name, ''), ' ', 1),
    'created_at', o.created_at, 'scheduled_for', o.scheduled_for, 'updated_at', o.updated_at,
    'subtotal', o.subtotal, 'delivery_fee', o.delivery_fee, 'total', o.total,
    'cancel_reason', (select r.label from public.cancel_reasons r where r.code = o.cancel_reason),
    'store', jsonb_build_object('id', s.id, 'name', s.name, 'whatsapp', s.whatsapp, 'prep_minutes', s.prep_minutes),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty) order by i.name) from public.order_items i where i.order_id = o.id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('status', e.status, 'at', e.created_at) order by e.created_at) from public.order_events e where e.order_id = o.id), '[]'::jsonb)
  ) end
  from (select 1) one
  left join public.orders o on o.tracking_token = p_token
  left join public.stores s on s.id = o.store_id
$$;

/* ---------------- set_order_status (staff) ---------------- */
create or replace function public.set_order_status(p_order uuid, p_status public.order_status, p_note text default null, p_cancel_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me public.staff := private.my_staff(); o public.orders; mgr boolean; cr public.cancel_reasons;
        cur int; nxt int;
begin
  if me.user_id is null then raise exception 'not_staff'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found'; end if;
  if me.role not in ('owner','admin') and me.store_id <> o.store_id then raise exception 'forbidden_store'; end if;
  mgr := me.role in ('owner','admin','manager');
  if o.status = p_status then return jsonb_build_object('ok', true, 'status', o.status, 'unchanged', true); end if;
  cur := private.status_rank(o.status); nxt := private.status_rank(p_status);

  if o.status in ('delivered','cancelled') and not mgr then raise exception 'reopen_needs_manager'; end if;
  if me.role = 'kitchen' and p_status not in ('confirmed','preparing','brasa','ready') then raise exception 'role_forbidden'; end if;
  if me.role = 'rider' and p_status not in ('out_for_delivery','delivered') then raise exception 'role_forbidden'; end if;
  if p_status = 'out_for_delivery' and o.service <> 'delivery' then raise exception 'not_delivery'; end if;
  if p_status = 'cancelled' then
    select * into cr from public.cancel_reasons where code = p_cancel_reason;
    if not found then raise exception 'cancel_reason_required'; end if;
    if cr.needs_note and nullif(trim(coalesce(p_note,'')), '') is null then raise exception 'cancel_note_required'; end if;
    if cur >= 2 and cur < 99 and not mgr then raise exception 'cancel_needs_manager'; end if;
    if me.role in ('kitchen','rider') then raise exception 'role_forbidden'; end if;
  elsif nxt < cur and o.status <> 'cancelled' and not mgr then raise exception 'recall_needs_manager';
  end if;

  update public.orders set
    status = p_status,
    cancel_reason = case when p_status = 'cancelled' then p_cancel_reason else null end,
    confirmed_at  = case when nxt >= 1 and nxt < 99 then coalesce(confirmed_at, now()) else confirmed_at end,
    started_at    = case when p_status = 'preparing' then coalesce(started_at, now()) else started_at end,
    cooking_at    = case when p_status = 'brasa' then coalesce(cooking_at, now()) else cooking_at end,
    ready_at      = case when p_status = 'ready' then coalesce(ready_at, now()) else ready_at end,
    dispatched_at = case when p_status = 'out_for_delivery' then coalesce(dispatched_at, now()) else dispatched_at end,
    delivered_at  = case when p_status = 'delivered' then coalesce(delivered_at, now()) else delivered_at end,
    cancelled_at  = case when p_status = 'cancelled' then now() else cancelled_at end,
    rider_id      = case when me.role = 'rider' then me.user_id else rider_id end
  where id = o.id;
  insert into public.order_events (order_id, status, note, actor) values (o.id, p_status, nullif(left(p_note, 500), ''), me.user_id);
  return jsonb_build_object('ok', true, 'status', p_status);
end $$;

/* ---------------- staff management (owner/admin) ---------------- */
create or replace function public.admin_create_staff(p_email text, p_password text, p_full_name text, p_role public.staff_role, p_store text default null, p_phone text default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me public.staff := private.my_staff(); uid uuid := gen_random_uuid(); em text := lower(trim(p_email));
begin
  if me.user_id is null or me.role not in ('owner','admin') then raise exception 'forbidden'; end if;
  if p_role = 'owner' and me.role <> 'owner' then raise exception 'only_owner'; end if;
  if length(coalesce(p_password,'')) < 8 then raise exception 'weak_password'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email'; end if;
  if exists (select 1 from auth.users where email = em) then raise exception 'email_taken'; end if;
  if p_role not in ('owner','admin') and p_store is null then raise exception 'store_required'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em, extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('full_name', p_full_name), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  insert into public.staff (user_id, full_name, email, phone, role, store_id) values (uid, p_full_name, em, p_phone, p_role, case when p_role in ('owner','admin') then null else p_store end);
  return uid;
end $$;

create or replace function public.admin_update_staff(p_user uuid, p_role public.staff_role, p_store text, p_active boolean, p_full_name text default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me public.staff := private.my_staff(); t public.staff;
begin
  if me.user_id is null or me.role not in ('owner','admin') then raise exception 'forbidden'; end if;
  select * into t from public.staff where user_id = p_user;
  if not found then raise exception 'not_found'; end if;
  if (t.role = 'owner' or p_role = 'owner') and me.role <> 'owner' then raise exception 'only_owner'; end if;
  if p_user = me.user_id and (p_role <> me.role or not p_active) then raise exception 'cannot_demote_self'; end if;
  if p_role not in ('owner','admin') and p_store is null then raise exception 'store_required'; end if;
  update public.staff set role = p_role, store_id = case when p_role in ('owner','admin') then null else p_store end, active = p_active,
    full_name = coalesce(nullif(trim(p_full_name),''), full_name) where user_id = p_user;
end $$;

create or replace function public.admin_set_password(p_user uuid, p_password text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me public.staff := private.my_staff(); t public.staff;
begin
  if me.user_id is null or me.role not in ('owner','admin') then raise exception 'forbidden'; end if;
  select * into t from public.staff where user_id = p_user;
  if not found then raise exception 'not_found'; end if;
  if t.role = 'owner' and me.role <> 'owner' then raise exception 'only_owner'; end if;
  if length(coalesce(p_password,'')) < 8 then raise exception 'weak_password'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_user;
end $$;

/* ---------------- report_summary ---------------- */
create or replace function public.report_summary(p_from date, p_to date, p_store text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.staff := private.my_staff(); v_store text := p_store; r jsonb;
begin
  if me.user_id is null or me.role not in ('owner','admin','manager','cashier') then raise exception 'forbidden'; end if;
  if me.role not in ('owner','admin') then v_store := me.store_id; end if;
  with o as (
    select * from public.orders where business_day between p_from and p_to and (v_store is null or store_id = v_store)
  ), ok as (select * from o where status <> 'cancelled')
  select jsonb_build_object(
    'orders', (select count(*) from ok),
    'revenue', (select coalesce(sum(total),0) from ok),
    'avg_ticket', (select coalesce(round(avg(total),2),0) from ok),
    'cancelled', (select count(*) from o where status = 'cancelled'),
    'cancelled_pct', (select case when count(*) = 0 then 0 else round(100.0 * count(*) filter (where status = 'cancelled') / count(*), 1) end from o),
    'customers', (select count(distinct customer_id) from ok),
    'new_customers', (select count(*) from public.customers c where private.business_day(c.first_order_at) between p_from and p_to
                       and (v_store is null or c.preferred_store = v_store)),
    'avg_prep_min', (select round(avg(extract(epoch from ready_at - confirmed_at) / 60)::numeric, 1) from ok where ready_at is not null and confirmed_at is not null),
    'avg_door_min', (select round(avg(extract(epoch from dispatched_at - created_at) / 60)::numeric, 1) from ok where dispatched_at is not null),
    'avg_delivery_min', (select round(avg(extract(epoch from delivered_at - created_at) / 60)::numeric, 1) from ok where delivered_at is not null and service = 'delivery'),
    'late_pct', (select case when count(*) = 0 then 0 else round(100.0 * count(*) filter (where delivered_at - coalesce(scheduled_for, created_at) > interval '45 minutes') / count(*), 1) end from ok where delivered_at is not null),
    'by_day', coalesce((select jsonb_agg(x order by x->>'day') from (select jsonb_build_object('day', business_day, 'orders', count(*), 'revenue', sum(total)) x from ok group by business_day) t), '[]'),
    'by_hour', coalesce((select jsonb_agg(x order by (x->>'hour')::int) from (select jsonb_build_object('hour', extract(hour from timezone('America/La_Paz', created_at))::int, 'orders', count(*), 'revenue', sum(total)) x from ok group by 1) t), '[]'),
    'by_store', coalesce((select jsonb_agg(jsonb_build_object('store', store_id, 'orders', n, 'revenue', rev)) from (select store_id, count(*) n, sum(total) rev from ok group by store_id) t), '[]'),
    'by_channel', coalesce((select jsonb_agg(jsonb_build_object('channel', channel, 'orders', n, 'revenue', rev)) from (select channel, count(*) n, sum(total) rev from ok group by channel) t), '[]'),
    'by_service', coalesce((select jsonb_agg(jsonb_build_object('service', service, 'orders', n, 'revenue', rev)) from (select service, count(*) n, sum(total) rev from ok group by service) t), '[]'),
    'top_items', coalesce((select jsonb_agg(x) from (select jsonb_build_object('item', i.name, 'qty', sum(i.qty), 'revenue', sum(i.line_total)) x
                    from public.order_items i join ok on ok.id = i.order_id group by i.name order by sum(i.qty) desc limit 15) t), '[]'),
    'cancel_reasons', coalesce((select jsonb_agg(jsonb_build_object('reason', coalesce(r.label, o.cancel_reason, 'Sin motivo'), 'count', n)) from
                    (select cancel_reason, count(*) n from o where status = 'cancelled' group by cancel_reason) o left join public.cancel_reasons r on r.code = o.cancel_reason), '[]')
  ) into r;
  return r;
end $$;

/* ---------------- grants ---------------- */
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.place_order(jsonb), public.track_order(uuid), public.normalize_phone(text) to anon, authenticated;
grant execute on function public.set_order_status(uuid, public.order_status, text, text), public.admin_create_staff(text, text, text, public.staff_role, text, text),
  public.admin_update_staff(uuid, public.staff_role, text, boolean, text), public.admin_set_password(uuid, text),
  public.report_summary(date, date, text) to authenticated;
-- trigger functions run as the table owner; no client needs to call them
revoke execute on function public.touch_updated_at() from public, anon, authenticated;
