-- Apply after 20261219_workspace_integrity.sql. Owner/role checks stay in the API.
begin;
set local lock_timeout='5s';
-- The old status-first invoice index cannot satisfy a mixed-status time-ordered page.
create index if not exists cb_invoice_recent on public.invoices(business_id,created_at desc,id desc);
create index if not exists cb_client_directory on public.clients(business_id,name,id);
alter table public.departments add column if not exists description text;
alter table public.departments add column if not exists status text not null default 'active' check(status in ('active','archived'));

create or replace function public.cb_invoice_page(p_business uuid,p_status text,p_search text,p_page int,p_limit int,p_today date)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
with scoped as not materialized (
 select i.id,i.client_id,i.invoice_number,i.status,i.total,i.amount_paid,i.balance_due,i.due_date,i.issue_date,i.created_at,
 (i.status='overdue' or (i.status in ('sent','viewed','partial') and i.due_date<p_today)) as late
 from invoices i where business_id=p_business and (p_status='all' or status=p_status
 or (p_status='overdue' and status in ('sent','viewed','partial') and due_date<p_today))
), matches as not materialized (
 select i.*,jsonb_build_object('id',c.id,'name',c.name,'phone',c.phone,'company_name',c.company_name) client
 from scoped i left join clients c on c.business_id=p_business and c.id=i.client_id
 where p_search='' or strpos(lower(i.invoice_number),lower(p_search))>0 or strpos(lower(c.name),lower(p_search))>0
 or strpos(lower(c.company_name),lower(p_search))>0
), page as (
 select * from matches order by created_at desc,id desc limit p_limit offset (p_page-1)*p_limit
)
select jsonb_build_object('invoices',coalesce((select jsonb_agg(to_jsonb(p)-'late' order by created_at desc,id desc) from page p),'[]'),
 'totalCount',case when p_search='' then count(*) else (select count(*) from matches) end,
 'stats',jsonb_build_object(
 'totalInvoiced',coalesce(sum(total) filter(where status is distinct from 'cancelled'),0),
 'collected',coalesce(sum(amount_paid) filter(where status is distinct from 'cancelled'),0),
 'outstanding',coalesce(sum(balance_due) filter(where status in ('sent','viewed','overdue','partial')),0),
 'overdue',coalesce(sum(balance_due) filter(where late),0))) from scoped
$$;

create or replace function public.cb_client_page(p_business uuid,p_filter text,p_search text,p_sort text,p_direction text,p_page int,p_limit int)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
with scoped as not materialized (
 select c.*,greatest(coalesce(total_invoiced,0)-coalesce(total_paid,0),0) outstanding_amount
 from clients c where business_id=p_business and (p_search='' or strpos(lower(name),lower(p_search))>0
 or strpos(lower(phone),lower(p_search))>0 or strpos(lower(company_name),lower(p_search))>0)
), page as (
 select * from scoped where p_filter='all' or outstanding_amount>0
 order by
 case when p_sort='name' and p_direction='asc' then name end,
 case when p_sort='name' and p_direction='desc' then name end desc,
 case when p_sort='created_at' and p_direction='asc' then created_at end,
 case when p_sort='created_at' and p_direction='desc' then created_at end desc,
 case when p_sort='outstanding_amount' and p_direction='asc' then outstanding_amount end,
 case when p_sort='outstanding_amount' and p_direction='desc' then outstanding_amount end desc,id
 limit p_limit offset (p_page-1)*p_limit
)
select jsonb_build_object('clients',coalesce((select jsonb_agg(p) from page p),'[]'),
 'totalCount',count(*) filter(where p_filter='all' or outstanding_amount>0),
 'stats',jsonb_build_object('totalClients',count(*),'outstandingSum',coalesce(sum(outstanding_amount),0),'paidSum',coalesce(sum(total_paid),0))) from scoped
$$;

create or replace function public.cb_sidebar_counts(p_business uuid,p_finance boolean,p_today date)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
 select jsonb_build_object('allClients',(select count(*) from clients where business_id=p_business),
 'allInvoices',count(*),'draftInvoices',count(*) filter(where status='draft'),
 'sentInvoices',count(*) filter(where status='sent'),
 'overdueInvoices',count(*) filter(where status='overdue' or (status in ('sent','viewed','partial') and due_date<p_today)))
 from invoices where business_id=p_business and p_finance
$$;

create or replace function public.cb_dashboard_read(p_business uuid,p_owner boolean,p_today date)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
with finance as (
 select count(*) n, count(*) filter(where status='draft') drafts, count(*) filter(where status='paid') paid,
 count(*) filter(where status='sent') sent,
 count(*) filter(where status='overdue' or (status in ('sent','viewed','partial') and due_date<p_today)) late,
 coalesce(sum(total) filter(where status is distinct from 'cancelled'),0) invoiced,
 coalesce(sum(amount_paid) filter(where status is distinct from 'cancelled'),0) collected,
 coalesce(sum(balance_due) filter(where status in ('sent','viewed','overdue','partial')),0) outstanding
 from invoices where business_id=p_business
), buckets as (
 select date_trunc('month',issue_date::timestamp) m,sum(total) billed,sum(amount_paid) collected
 from invoices where business_id=p_business and status is distinct from 'cancelled'
 and issue_date>=date_trunc('month',p_today::timestamp)-interval '5 months'
 group by 1
), months as (
 select generate_series(date_trunc('month',p_today::timestamp)-interval '5 months',date_trunc('month',p_today::timestamp),interval '1 month') m
)
select jsonb_build_object(
 'stats',jsonb_build_object('totalInvoiced',invoiced,'totalCollected',collected,'outstanding',outstanding,'overdueCount',late,
 'invoicesCount',n,'clientsCount',(select count(*) from clients where business_id=p_business)),
 'recentInvoices',coalesce((select jsonb_agg(i) from (
   select inv.id,inv.status,inv.total,inv.amount_paid,inv.due_date,jsonb_build_object('name',c.name) client
   from invoices inv left join clients c on c.id=inv.client_id and c.business_id=p_business
   where inv.business_id=p_business order by inv.created_at desc,inv.id desc limit 8)i),'[]'),
 'invoiceBreakdown',jsonb_build_array(
 jsonb_build_object('name','Paid','count',paid,'color','#10B981'),jsonb_build_object('name','Sent','count',sent,'color','#3B82F6'),
 jsonb_build_object('name','Overdue','count',late,'color','#EF4444'),jsonb_build_object('name','Draft','count',drafts,'color','#9CA3AF')),
 'chartData',(select jsonb_agg(jsonb_build_object('month',to_char(m,'Mon YY'),'invoiced',coalesce(b.billed,0),'collected',coalesce(b.collected,0)) order by m) from months left join buckets b using(m)),
 'topClients',coalesce((select jsonb_agg(c) from (select id,name,company_name,total_invoiced,total_paid from clients where business_id=p_business order by total_invoiced desc,id limit 5)c),'[]'),
 'recentLogs',coalesce((select jsonb_agg(a) from (select id,description,created_at,type from activity_logs where business_id=p_business order by created_at desc,id limit 5)a),'[]')
) || case when p_owner then jsonb_build_object(
 'salesStats',(select jsonb_build_object('totalLeads',count(*),'wonDeals',count(*) filter(where status='won'),
 'lostDeals',count(*) filter(where status='lost'),'qualifiedLeads',count(*) filter(where status in ('qualified','proposal_sent','negotiation')),
 'conversionRate',coalesce(round(100.0*count(*) filter(where status='won')/nullif(count(*),0),1)::text,'0'),
 'pipelineValue',coalesce(sum(value),0)) from sales_leads where business_id=p_business),
 'marketingStats',(select jsonb_build_object('totalCampaigns',count(*),'runningCampaigns',count(*) filter(where status='sending'),
 'totalCoupons',(select count(*) from marketing_coupons where business_id=p_business),'averageRoi',null) from marketing_campaigns where business_id=p_business),
 'recentLeads',coalesce((select jsonb_agg(l) from (select id,name,company,status,value from sales_leads where business_id=p_business order by created_at desc,id limit 4)l),'[]'),
 'recentCampaigns',coalesce((select jsonb_agg(c) from (select id,name,status,type from marketing_campaigns where business_id=p_business order by created_at desc,id limit 4)c),'[]'),
 'employees',coalesce((select jsonb_agg(e) from (select id,name,employee_type,designation,status,last_login from employees where business_id=p_business and status='active' order by created_at desc,id limit 5)e),'[]')
) else jsonb_build_object('recentLeads','[]'::jsonb,'recentCampaigns','[]'::jsonb,'employees','[]'::jsonb) end from finance
$$;

do $$
declare fn regprocedure;
begin
 foreach fn in array array[
 'public.cb_invoice_page(uuid,text,text,integer,integer,date)'::regprocedure,
 'public.cb_client_page(uuid,text,text,text,text,integer,integer)'::regprocedure,
 'public.cb_dashboard_read(uuid,boolean,date)'::regprocedure,
 'public.cb_sidebar_counts(uuid,boolean,date)'::regprocedure]
 loop
   execute format('revoke all on function %s from public,anon,authenticated',fn);
   execute format('grant execute on function %s to service_role',fn);
 end loop;
end $$;
commit;
