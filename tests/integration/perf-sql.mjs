import { fixture,migration } from "./perf-store.mjs"
import {readFileSync,writeFileSync,existsSync} from "node:fs"
import assert from "node:assert/strict"
const {db,biz,other,uid}=await fixture(12000,false)
const results={}
try {
 const queries={
   invoiceList:"select i.*,c.name from invoices i left join clients c on c.id=i.client_id where i.business_id=$1 order by i.created_at desc",
   invoiceWindow:"select i.*,c.name from invoices i left join clients c on c.id=i.client_id where i.business_id=$1 order by i.created_at desc,i.id desc limit 12",
   clientList:"select * from clients where business_id=$1",
   clientWindow:"select * from clients where business_id=$1 order by name,id limit 12",
   dashboardInvoices:"select i.id,i.total,i.amount_paid,i.balance_due,i.status,i.issue_date,i.due_date,i.client_id,c.name,c.company_name from invoices i left join clients c on c.id=i.client_id where i.business_id=$1 order by i.created_at desc",
 }
 async function measure(key,sql){
   const plan=(await db.query("explain (analyze,buffers,format json) "+sql,[biz])).rows[0]["QUERY PLAN"][0]
   const samples=[]
   let size
   for(let i=0;i<9;i++){
     const t=performance.now()
     const {rows}=await db.query(sql,[biz])
     samples.push(performance.now()-t)
     size=Buffer.byteLength(JSON.stringify(rows))
   }
   results[key]={plan,samples,size}
   console.log(key,plan.Plan["Node Type"],plan["Execution Time"],size,Math.round(samples.sort((a,b)=>a-b)[4]))
 }
 for(const [name,sql] of Object.entries(queries))await measure("before"+name,sql)
 await db.exec("grant usage on schema auth to authenticated;grant select on invoices,businesses to authenticated;set role authenticated;set app.uid='"+uid+"'")
 await measure("rls","select id from invoices where business_id=$1 order by created_at desc,id desc limit 12")
 await db.exec("reset role")
 if(existsSync(migration)){
   await db.exec(readFileSync(migration,"utf8"))
   await db.exec("analyze")
   for(const k of ["invoiceWindow","clientWindow"])await measure("after"+k,queries[k])
   const commands={dashboard:"select cb_dashboard_read($1,true,current_date)",invoice:"select cb_invoice_page($1,'all','',1,12,current_date)",client:"select cb_client_page($1,'all','','name','asc',1,12)"}
   for(const [k,sql] of Object.entries(commands))await measure("after"+k,sql)
   const result=async(sql,id=biz)=>Object.values((await db.query(sql,[id])).rows[0])[0]
   const dashboard=await result(commands.dashboard)
   assert.equal(dashboard.stats.totalInvoiced,239400)
   assert.equal(dashboard.stats.invoicesCount,12000)
   assert.equal((await result(commands.dashboard,other)).stats.totalInvoiced,0)
   for(const [key,list] of [["client","clients"],["invoice","invoices"]]){
     const first=await result(commands[key])
     const second=await result(commands[key].replace(",1,12",",2,12"))
     assert.equal(first.totalCount,12000)
     assert.equal(new Set([...first[list],...second[list]].map(r=>r.id)).size,24)
     assert.equal((await result(commands[key],other)).totalCount,0)
   }
   await db.exec("set role authenticated")
   await assert.rejects(result(commands.dashboard),/permission denied/)
 }
}finally{writeFileSync("dist/plans.json",JSON.stringify(results,null,2));await db.close()}
