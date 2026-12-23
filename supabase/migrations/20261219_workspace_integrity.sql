-- Apply after schema.sql. Abort on conflicting historical records, never rewrite them.
begin;
alter table public.reminder_settings add column if not exists scheduled_email_opt_in boolean not null default false;
alter table public.reminder_settings add column if not exists owner_daily_summary boolean not null default false;
alter table public.reminder_settings add column if not exists owner_overdue_alert boolean not null default false;
alter table public.reminder_settings add column if not exists before_due_days integer[] not null default '{}';

-- The unique key is the dispatch claim. Never retry an ambiguous SMTP result
-- automatically. Operators can reconcile pending claims against mail logs.
create table public.reminder_dispatches (
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  dispatch_day date not null,
  audience text not null check (audience in ('client','owner')),
  state text not null default 'pending' check (state in ('pending','accepted','failed')),
  created_at timestamptz not null default now(),
  primary key(invoice_id, dispatch_day, audience)
);
alter table public.reminder_dispatches enable row level security;
revoke all on public.reminder_dispatches from public, anon, authenticated;
grant select,insert,update on public.reminder_dispatches to service_role;
alter table public.businesses drop constraint if exists businesses_user_id_key;
alter table public.businesses add column if not exists business_type text;
create unique index if not exists cb_payment_provider_id on public.payments(razorpay_payment_id) where razorpay_payment_id is not null;

create or replace function public.get_employee_business_ids(p_user_id uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select business_id from public.employees where user_id=p_user_id and p_user_id=auth.uid()
    and status='active' and deleted_at is null
$$;

-- Route handlers validate the current workspace before using the server-only role.
revoke insert,update,delete,truncate on public.businesses,public.employees,public.expenses,
 public.approval_requests,public.tasks,public.invoices,public.invoice_items,public.payments,
 public.clients,public.subscriptions,public.custom_roles,public.departments,public.role_permissions,
 public.employee_permissions from public,anon,authenticated;
revoke all on public.payment_gateways,public.payment_webhooks,public.admin_users,public.admin_activity_logs from public,anon,authenticated;
grant all on public.payment_gateways,public.payment_webhooks,public.admin_users,public.admin_activity_logs to service_role;

create function public.cb_create_workspace(p_user uuid,p_data jsonb)
returns public.businesses language plpgsql set search_path=public,pg_temp as $$
declare b businesses;
begin
 insert into businesses(user_id,name,email,phone,address,city,state,pincode,business_type)
 values(p_user,trim(p_data->>'name'),p_data->>'email',p_data->>'phone',p_data->>'address',
   p_data->>'city',p_data->>'state',p_data->>'pincode',p_data->>'businessType') returning * into b;
 insert into subscriptions(business_id,plan_name) values(b.id,coalesce(nullif(p_data->>'plan',''),'free'));
 insert into activity_logs(business_id,type,description) values(b.id,'business_created','Created '||b.name);
 return b;
end $$;

create function public.cb_expense(p_business uuid,p_creator uuid,p_data jsonb)
returns public.expenses language plpgsql set search_path=public,pg_temp as $$
declare e expenses;
begin
 if p_creator is not null and not exists(select from employees where id=p_creator and business_id=p_business and status='active' and deleted_at is null)
 then raise exception 'Invalid creator'; end if;
 insert into expenses(business_id,creator_id,category,amount,date,description,status)
 values(p_business,p_creator,p_data->>'category',(p_data->>'amount')::numeric,(p_data->>'date')::date,
 p_data->>'description',case when p_creator is null then 'approved' else 'pending' end) returning * into e;
 if e.amount<=0 or e.amount<>round(e.amount,2) then raise exception 'Invalid amount'; end if;
 if p_creator is not null then
   insert into approval_requests(business_id,requester_id,entity_type,entity_id) values(p_business,p_creator,'expense',e.id);
 end if;
 insert into activity_logs(business_id,type,description,metadata)
 values(p_business,'expense_created','Expense recorded under '||e.category,jsonb_build_object('expense_id',e.id));
 return e;
end $$;

create function public.cb_decide(p_business uuid,p_request uuid,p_actor uuid,p_status text,p_comment text)
returns boolean language plpgsql set search_path=public,pg_temp as $$
declare r approval_requests;
begin
 if p_status not in ('approved','rejected') then return false; end if;
 if p_actor is not null and not exists(select from employees where id=p_actor and business_id=p_business and employee_type='FINANCE' and status='active' and deleted_at is null)
 then return false; end if;
 update approval_requests set status=p_status,approver_id=p_actor,notes=p_comment
 where id=p_request and business_id=p_business and status='pending' returning * into r;
 if not found then return false; end if;
 if r.entity_type='expense' then
   update expenses set status=p_status where id=r.entity_id and business_id=p_business and status='pending';
   if not found then raise exception 'Invalid expense'; end if;
 end if;
 insert into activity_logs(business_id,type,description,metadata)
 values(p_business,'approval_decision',r.entity_type||' '||p_status,jsonb_build_object('approval_request_id',r.id));
 return true;
end $$;

create function public.cb_invoice(p_business uuid,p_id uuid,p_data jsonb)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare
 i invoices;
 c uuid := (p_data->>'client_id')::uuid;
 sub numeric; tax numeric; disc numeric := round(coalesce((p_data->>'discount')::numeric,0),2);
 lines jsonb;
begin
 if p_id is not null then
   select * into i from invoices where business_id=p_business and id=p_id for update;
   if not found or i.status in ('paid','cancelled') or (i.amount_paid>0 and i.client_id is distinct from c)
   then raise exception 'Invoice cannot be edited' using errcode='22023'; end if;
 end if;
 if not exists(select from clients where business_id=p_business and id=c) then
   raise exception 'Invalid client' using errcode='22023';
 end if;
 select sum(amount),sum(round(amount*tax_rate/100,2)) into sub,tax from
 (select round(quantity*rate,2) amount,tax_rate from jsonb_to_recordset(p_data->'items') as x(quantity numeric,rate numeric,tax_rate numeric)) t;
 if sub is null or disc<0 or sub+tax-disc<coalesce(i.amount_paid,0) or (i.amount_paid>0 and sub+tax-disc=i.amount_paid) then raise exception 'Invalid total' using errcode='22023'; end if;
 if p_id is not null then
   update clients set total_invoiced=coalesce(total_invoiced,0)-i.total where business_id=p_business and id=i.client_id;
   delete from invoice_items where invoice_id=p_id;
 else
   update businesses set invoice_counter=coalesce(invoice_counter,1)+1 where id=p_business;
 end if;
 insert into invoices(id,business_id,client_id,invoice_number,issue_date,due_date,subtotal,tax_amount,discount,total,balance_due,notes,terms,is_recurring)
 values(coalesce(p_id,gen_random_uuid()),p_business,c,p_data->>'invoice_number',(p_data->>'issue_date')::date,
 (p_data->>'due_date')::date,sub,tax,disc,sub+tax-disc,sub+tax-disc-coalesce(i.amount_paid,0),p_data->>'notes',
 p_data->>'terms',coalesce((p_data->>'is_recurring')::boolean,false))
 on conflict(id) do update set client_id=excluded.client_id,invoice_number=excluded.invoice_number,
 issue_date=excluded.issue_date,due_date=excluded.due_date,subtotal=excluded.subtotal,tax_amount=excluded.tax_amount,
 discount=excluded.discount,total=excluded.total,balance_due=excluded.balance_due,notes=excluded.notes,terms=excluded.terms,
 payment_link=null,payment_link_id=null,pdf_url=null,
 is_recurring=excluded.is_recurring where invoices.business_id=p_business and invoices.id=p_id returning * into strict i;
 insert into invoice_items(invoice_id,description,quantity,rate,tax_rate,amount,tax_amount,sort_order)
 select i.id,description,quantity,rate,tax_rate,round(quantity*rate,2),round(round(quantity*rate,2)*tax_rate/100,2),ord-1
 from rows from(jsonb_to_recordset(p_data->'items') as (description text,quantity numeric,rate numeric,tax_rate numeric)) with ordinality x(description,quantity,rate,tax_rate,ord);
 update clients set total_invoiced=coalesce(total_invoiced,0)+i.total where business_id=p_business and id=c;
 insert into activity_logs(business_id,type,description,metadata)
 values(p_business,case when p_id is null then 'invoice_created' else 'invoice_updated' end,'Saved invoice '||i.invoice_number,jsonb_build_object('invoice_id',i.id));
 select jsonb_agg(t order by sort_order) into lines from invoice_items t where invoice_id=i.id;
 return to_jsonb(i)||jsonb_build_object('items',lines);
end $$;

create function public.cb_record_payment(p_business uuid,p_invoice uuid,p_amount numeric,p_mode text,p_date date,
 p_notes text,p_provider text,p_order text)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare i invoices; p payments;
begin
 select * into i from invoices where id=p_invoice and business_id=p_business for update;
 if not found then raise exception 'Invoice unavailable' using errcode='22023'; end if;
 if p_provider is not null then
   select * into p from payments where razorpay_payment_id=p_provider;
   if found then
     if p.invoice_id is distinct from i.id or p.amount<>p_amount or p.business_id is distinct from p_business then
       raise exception 'Conflicting payment reference' using errcode='22023';
     end if;
     return jsonb_build_object('duplicate',true);
   end if;
 end if;
 if i.status in ('paid','cancelled') or p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2)
 or p_amount>i.balance_due or i.total<>coalesce(i.amount_paid,0)+i.balance_due then
   raise exception 'Invalid settlement' using errcode='22023';
 end if;
 insert into payments(business_id,invoice_id,client_id,amount,payment_date,payment_mode,notes,razorpay_payment_id,razorpay_order_id)
 values(p_business,i.id,i.client_id,p_amount,p_date,p_mode,p_notes,p_provider,p_order) returning * into p;
 update invoices set amount_paid=coalesce(amount_paid,0)+p_amount,balance_due=balance_due-p_amount,
 payment_link=null,payment_link_id=null,pdf_url=null,
 status=case when balance_due=p_amount then 'paid' else 'partial' end,
 paid_at=case when balance_due=p_amount then now() else paid_at end
 where id=i.id and business_id=p_business returning * into i;
 if i.client_id is not null then
   update clients set total_paid=coalesce(total_paid,0)+p_amount where id=i.client_id and business_id=p_business;
   if not found then raise exception 'Invalid client'; end if;
 end if;
 insert into activity_logs(business_id,type,description,metadata)
 values(p_business,'payment_recorded','Payment for '||i.invoice_number,jsonb_build_object('payment_id',p.id,'invoice_id',i.id,'amount',p.amount));
 if p_provider is not null then
   insert into payment_receipts(business_id,payment_id,invoice_id,receipt_number) values(p_business,p.id,i.id,'RCPT-'||p.id);
   insert into notifications(business_id,title,message) values(p_business,'Payment received','Payment for '||i.invoice_number);
   insert into payment_webhooks(business_id,gateway_provider,event_type,payload)
   values(p_business,'razorpay','payment.captured',jsonb_build_object('payment_id',p_provider,'invoice_id',i.id));
 end if;
 return jsonb_build_object('invoice',i,'payment',p);
end $$;

create function public.cb_retire_invoice(p_business uuid,p_invoice uuid,p_delete boolean)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare i invoices;
begin
 select * into i from invoices where id=p_invoice and business_id=p_business for update;
 if not found or i.amount_paid>0 or i.status in ('partial','paid')
 or exists(select from payments where invoice_id=p_invoice)
 or (p_delete and i.status not in ('draft','cancelled'))
 or (not p_delete and i.status='cancelled') then return null; end if;
 if i.status<>'cancelled' and i.client_id is not null then
   update clients set total_invoiced=greatest(0,total_invoiced-i.total)
    where id=i.client_id and business_id=p_business;
   if not found then raise exception 'Invalid client'; end if;
 end if;
 if p_delete then
   delete from invoices where business_id=p_business and id=i.id;
 else
   update invoices set status='cancelled',reminder_paused=true where business_id=p_business and id=i.id returning * into i;
 end if;
 insert into activity_logs(business_id,type,description,metadata) values(p_business,
   case when p_delete then 'invoice_deleted' else 'invoice_cancelled' end,
   'Closed invoice '||i.invoice_number,jsonb_build_object('invoice_id',i.id));
 return to_jsonb(i);
end $$;

create function public.cb_business_totals(p_ids uuid[])
returns table(business_id uuid, invoice_count bigint, revenue numeric)
language sql stable set search_path=public,pg_temp as $$
 select id,(select count(*) from invoices i where i.business_id=b.id),
   coalesce((select sum(amount) from payments p where p.business_id=b.id),0)
 from businesses b where id=any(p_ids)
$$;

-- No browser directly queries these tables. Operations go through authorized handlers.
revoke all on public.invoices,public.payments,public.expenses,public.approval_requests,public.invoice_items,
 public.businesses,public.tasks,public.employees,public.notifications,public.sales_leads,public.marketing_campaigns,
 public.marketing_coupons,public.clients from public,anon,authenticated;
grant all on public.invoices,public.payments,public.expenses,public.approval_requests,public.invoice_items,
 public.businesses,public.tasks,public.employees,public.notifications,public.sales_leads,public.marketing_campaigns,
 public.marketing_coupons,public.clients to service_role;

do $$
declare fn regprocedure;
begin
 foreach fn in array array[
 'public.cb_retire_invoice(uuid,uuid,boolean)'::regprocedure,
 'public.cb_business_totals(uuid[])'::regprocedure,
 'public.cb_create_workspace(uuid,jsonb)'::regprocedure,
 'public.cb_expense(uuid,uuid,jsonb)'::regprocedure,
 'public.cb_decide(uuid,uuid,uuid,text,text)'::regprocedure,
 'public.cb_invoice(uuid,uuid,jsonb)'::regprocedure,
 'public.cb_record_payment(uuid,uuid,numeric,text,date,text,text,text)'::regprocedure]
 loop
   execute format('revoke all on function %s from public,anon,authenticated',fn);
   execute format('grant execute on function %s to service_role',fn);
 end loop;
end $$;
commit;
