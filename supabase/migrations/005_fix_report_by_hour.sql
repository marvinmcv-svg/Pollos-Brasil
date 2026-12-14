-- Fix: by_hour grouped by the aggregate column ("group by 1"), which Postgres rejects.
create or replace function private.report_summary(p_from date, p_to date, p_store text default null)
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
    'by_hour', coalesce((select jsonb_agg(x order by (x->>'hour')::int) from (select jsonb_build_object('hour', h, 'orders', count(*), 'revenue', sum(total)) x from (select extract(hour from timezone('America/La_Paz', created_at))::int h, total from ok) hh group by h) t), '[]'),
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
