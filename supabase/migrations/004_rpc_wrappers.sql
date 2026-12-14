-- Pollo Brasil · 004 keep SECURITY DEFINER bodies out of the exposed API schema.
-- The public RPCs become SECURITY INVOKER wrappers; the privileged bodies live in `private` (not served by PostgREST).
alter function public.place_order(jsonb) set schema private;
alter function public.track_order(uuid) set schema private;
alter function public.set_order_status(uuid, public.order_status, text, text) set schema private;
alter function public.admin_create_staff(text, text, text, public.staff_role, text, text) set schema private;
alter function public.admin_update_staff(uuid, public.staff_role, text, boolean, text) set schema private;
alter function public.admin_set_password(uuid, text) set schema private;
alter function public.report_summary(date, date, text) set schema private;

create function public.place_order(payload jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select private.place_order(payload) $$;
create function public.track_order(p_token uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.track_order(p_token) $$;
create function public.set_order_status(p_order uuid, p_status public.order_status, p_note text default null, p_cancel_reason text default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select private.set_order_status(p_order, p_status, p_note, p_cancel_reason) $$;
create function public.admin_create_staff(p_email text, p_password text, p_full_name text, p_role public.staff_role, p_store text default null, p_phone text default null) returns uuid
language sql volatile security invoker set search_path = '' as $$ select private.admin_create_staff(p_email, p_password, p_full_name, p_role, p_store, p_phone) $$;
create function public.admin_update_staff(p_user uuid, p_role public.staff_role, p_store text, p_active boolean, p_full_name text default null) returns void
language sql volatile security invoker set search_path = '' as $$ select private.admin_update_staff(p_user, p_role, p_store, p_active, p_full_name) $$;
create function public.admin_set_password(p_user uuid, p_password text) returns void
language sql volatile security invoker set search_path = '' as $$ select private.admin_set_password(p_user, p_password) $$;
create function public.report_summary(p_from date, p_to date, p_store text default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.report_summary(p_from, p_to, p_store) $$;

-- privileges: anon may reach only the two public bodies
revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to anon, authenticated;
grant execute on all functions in schema private to authenticated;
grant execute on function private.place_order(jsonb), private.track_order(uuid) to anon;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.place_order(jsonb), public.track_order(uuid), public.normalize_phone(text) to anon, authenticated;
grant execute on function public.set_order_status(uuid, public.order_status, text, text), public.admin_create_staff(text, text, text, public.staff_role, text, text),
  public.admin_update_staff(uuid, public.staff_role, text, boolean, text), public.admin_set_password(uuid, text),
  public.report_summary(date, date, text) to authenticated;

-- daily counters are written only by place_order; nobody reads them directly
create policy counters_none on public.store_daily_counters for select to authenticated using (false);
