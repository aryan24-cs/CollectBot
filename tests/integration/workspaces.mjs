import { PGlite } from '@electric-sql/pglite'
import fs from "node:fs"
import assert from "node:assert/strict"
const db=new PGlite()
const file=p=>fs.readFileSync(p,'utf8')
try {
await db.exec("create schema auth;create table auth.users(id uuid primary key); create role authenticated; create role anon; create role service_role bypassrls; create function auth.uid() returns uuid language sql as $$select current_setting('app.uid',true)::uuid$$;")
await db.exec(file('schema.sql').replace(/^CREATE EXTENSION.*$/gm,''))
await db.exec("grant all on all tables in schema public to authenticated,service_role; grant usage on schema auth to authenticated")
await db.exec(file('supabase/migrations/20261111_desktop_auth_tickets.sql'))
await db.exec(file('supabase/migrations/20261219_workspace_integrity.sql'))
await db.exec(file('supabase/migrations/20261223_read_performance.sql'))
const q=async(sql,params=[])=> (await db.query(sql,params)).rows[0]
const a=(await q('insert into auth.users values(gen_random_uuid()) returning id')).id
const b=(await q('insert into auth.users values(gen_random_uuid()) returning id')).id
const create=async id=>(await q("select (cb_create_workspace($1,$2)).id",[id,{name:"Example"}])).id
const x=await create(a),y=await create(b)
assert.notEqual(x,await create(a))
const c=(await q("insert into clients(business_id,name,phone) values($1,'Test','123') returning id",[x])).id
const i={invoice_number:"A",client_id:c,issue_date:"2026-01-01",due_date:"2026-01-20",items:[{description:"Test",quantity:3,rate:1.11,tax_rate:18}]}
const inv=async biz=>q("select cb_invoice($1,null,$2) result",[biz,i])
await assert.rejects(inv(y),/Invalid client/)
const invoice=(await inv(x)).result
assert.equal(invoice.total,3.93)
const claim=audience=>q("insert into reminder_dispatches(invoice_id,dispatch_day,audience) values($1,current_date,$2) returning state",[invoice.id,audience])
assert.equal((await claim("client")).state,"pending")
await assert.rejects(claim("client"),/duplicate/)
assert.equal((await claim("owner")).state,"pending")
await assert.rejects(inv(x),/duplicate/)
const pay=async (biz,amount,key)=>q("select cb_record_payment($1,$2,$3,'razorpay',current_date,null,$4,null) result",[biz,invoice.id,amount,key])
await assert.rejects(pay(y,1,"one"),/unavailable/)
await q("update invoices set payment_link='https://example.invalid/old' where id=$1",[invoice.id])
const partial=(await pay(x,1,"one")).result.invoice
assert.equal(partial.status,"partial")
assert.equal(partial.payment_link,null)
assert.equal((await pay(x,1,"one")).result.duplicate,true)
await assert.rejects(pay(x,3,'bad'),/Invalid settlement/)
assert.equal((await pay(x,2.93,'two')).result.invoice.status,'paid')
assert.equal((await q("select total_paid from clients where id=$1",[c])).total_paid,'3.93')
const emp=(await q("insert into employees(business_id,name,email) values($1,'Test','member@example.invalid') returning id",[x])).id
const expense={amount:"1.02",category:"Travel",date:"2026-01-01"}
await assert.rejects(q("select cb_expense($1,$2,$3)",[y,emp,expense]),/Invalid creator/)
await q("select cb_expense($1,$2,$3)",[x,emp,expense])
const r=(await q('select id from approval_requests')).id
const decide=async biz=>(await q("select cb_decide($1,$2,null,'approved',null) done",[biz,r])).done
assert.equal(await decide(y),false)
assert.equal(await decide(x),true)
assert.equal(await decide(x),false)
assert.equal((await q('select status from expenses')).status,'approved')
assert.equal((await q("select revenue from cb_business_totals(array[$1]::uuid[])",[x])).revenue,'3.93')
const retire=async (id,del)=> (await q("select cb_retire_invoice($1,$2,$3) result",[x,id,del])).result
assert.equal(await retire(invoice.id,false),null)
i.invoice_number="B"
const second=(await inv(x)).result
assert.equal((await retire(second.id,false)).status,"cancelled")
assert.equal(await retire(second.id,false),null)
assert.equal((await retire(second.id,true)).id,second.id)
assert.equal((await q("select total_invoiced from clients where id=$1",[c])).total_invoiced,"3.93")
await q("insert into tasks(business_id,title) values($1,'Test')",[x])
const overview=async (id,owner)=>(await q("select cb_dashboard_read($1,$2,current_date) data",[id,owner])).data
const finance=await overview(x,false)
assert.equal(finance.stats.totalCollected,3.93)
assert.equal(finance.stats.outstanding,0)
assert.equal(finance.stats.totalInvoiced,3.93)
assert.equal(finance.recentInvoices.length,1)
assert.equal(finance.salesStats,undefined)
assert.deepEqual(finance.employees,[])
assert.equal((await overview(y,true)).stats.invoicesCount,0)
assert.equal((await q("select cb_sidebar_counts($1,false,current_date) data",[x])).data.allInvoices,0)
assert.equal((await q("select cb_invoice_page($1,'paid','test',1,12,current_date) data",[x])).data.stats.collected,3.93)
assert.equal((await q("select cb_client_page($1,'has_outstanding','','name','asc',1,12) data",[x])).data.totalCount,0)
await db.exec("set role authenticated; set app.uid='"+b+"'")
await assert.rejects(overview(x,true),/permission denied/)
await assert.rejects(q("select * from reminder_dispatches"),/permission denied/)
await assert.rejects(q("select * from desktop_auth_tickets"),/permission denied/)
await assert.rejects(q("select purge_expired_desktop_auth_tickets()"),/permission denied/)
await assert.rejects(q("select * from payments"),/permission denied/)
await assert.rejects(decide(x),/permission denied/)
// Independently exercise RLS even if a future grant restores SELECT.
await db.exec("reset role; grant select on all tables in schema public to authenticated;set role authenticated; set app.uid='"+b+"'")
for(const table of ["invoices","payments","clients","expenses","employees","approval_requests","tasks"])assert.equal((await q("select count(*) as n from "+table+" where business_id=$1",[x])).n,0,table)
await assert.rejects(decide(x),/permission denied/)
console.log("PostgreSQL checks passed")
} catch(e){console.error(e.message,e.detail,e.where,e.position,e.query?.slice(Math.max(0,Number(e.position)-90),Number(e.position)+120));process.exitCode=1} finally{await db.close()}
