// Loopback-only performance fixture, no changes to application auth or data sources.
// Models the subset of GoTrue and PostgREST used by the measured owner reads.
// All rows and RPC results come from a fresh disposable PostgreSQL database.
import { PGlite } from "@electric-sql/pglite"
import { readFileSync, existsSync } from "node:fs"
import { createServer } from "node:http"
import { randomUUID } from "node:crypto"
import { setTimeout as wait } from "node:timers/promises"

export const migration = "supabase/migrations/20261223_read_performance.sql"
export async function fixture(size = 240, optimized = existsSync(migration)) {
  const db = new PGlite()
  const read = f => readFileSync(f, "utf8")
  await db.exec("create schema auth;create table auth.users(id uuid primary key);create role authenticated;create role anon;create role service_role bypassrls;create function auth.uid() returns uuid language sql stable as $$select current_setting('app.uid',true)::uuid$$;")
  await db.exec(read("schema.sql").replace(/^CREATE EXTENSION.*$/gm, ""))
  await db.exec(read("supabase/migrations/20261219_workspace_integrity.sql"))
  const uid = randomUUID(), biz = randomUUID(), other = randomUUID()
  await db.query("insert into auth.users values ($1)", [uid])
  await db.query("insert into businesses(id,user_id,name) values($1,$3,'Bench Lab'),($2,$3,'Other Lab')",[biz,other,uid])
  await db.query("insert into reminder_settings(business_id) values($1)",[biz])
  await db.query("insert into clients(business_id,name,phone,total_invoiced) select $1,'Account '||i,'10000'||i,19.95 from generate_series(1,$2::int) i",[biz,size])
  await db.query("insert into invoices(business_id,client_id,invoice_number,status,due_date,subtotal,total,balance_due) select business_id,id,'BENCH-'||row_number() over(order by name),'sent',current_date+7,19.95,19.95,19.95 from clients where business_id=$1",[biz])
  await db.query("insert into tasks(business_id,title) values($1,'Review balances')",[biz])
  await db.query("insert into expenses(business_id,category,amount,date,description) values($1,'Travel',1.23,current_date,'Expense fixture')",[biz])
  await db.query("insert into departments(business_id,name) values($1,'Accounting')",[biz])
  if (optimized) await db.exec(read(migration))
  await db.exec("analyze")
  return {db,biz,other,uid}
}

export async function startStore() {
  const {db,biz,other,uid} = await fixture()
  const user = { id:uid, email:"bench@example.invalid", user_metadata:{full_name:"Benchmark"}, role:"authenticated",aud:"authenticated" }
  const session = {user, access_token:randomUUID(), refresh_token:randomUUID(), expires_at:Math.floor(Date.now()/1000)+3600, token_type:"bearer"}
  const calls = []
  const tables = new Set("businesses admin_users employees invoices clients subscriptions tasks departments reminder_settings expenses approval_requests marketing_coupons marketing_campaigns sales_leads activity_logs notifications custom_roles branches role_permissions payment_gateways invoice_branding reminder_logs".split(" "))
  const server = createServer(async (req,res) => {
    const {pathname,searchParams:q} = new URL(req.url,"http://127.0.0.1")
    const table = pathname.split("/").pop()
    const send = data => {res.setHeader("Content-Type","application/json"); res.end(JSON.stringify(data))}
    const t = performance.now()
    await wait(18)
    if (pathname==="/auth/v1/user" && req.headers.authorization==="Bearer "+session.access_token) {
      calls.push({table:"auth",ms:performance.now()-t})
      return send(user)
    }
    if (req.headers.apikey!=="local-only-benchmark") {res.statusCode=403;return send({error:"fixture only"})}
    const start=performance.now()
    try {
      if(pathname.startsWith("/rest/v1/rpc/") && ["cb_dashboard_read","cb_invoice_page","cb_client_page","cb_sidebar_counts","cb_invoice","cb_expense"].includes(table)) {
        let raw=""
        for await (const part of req) raw+=part
        const pairs=Object.entries(JSON.parse(raw))
        if(pairs.some(([key])=>!/^p_[a-z_]+$/.test(key))) throw Error("argument")
        const args=pairs.map(([key],i)=>key+"=>$"+(i+1)).join(",")
        const result=await db.query("select "+table+"("+args+") as result",pairs.map(([,v])=>v))
        calls.push({table,ms:performance.now()-start})
        return send(result.rows[0].result)
      }
      if (!tables.has(table)||!["HEAD","GET"].includes(req.method)) throw Error("unsupported fixture request")
      const values=[], conditions=[]
      for(const [k,v] of q) {
        if(["select","order","limit","offset"].includes(k))continue
        if(k==="or" && table==="notifications" && v==="(user_id.is.null,user_id.eq."+uid+")"){conditions.push("user_id is null or user_id=$"+values.push(uid));continue}
        if(k==="or" && v.includes("overdue")) {conditions.push("status='overdue' or (status in ('sent','partial','viewed') and due_date<current_date)");continue}
        if(!/^[a-z_]+$/.test(k))throw Error("column")
        if(v==="is.null"){conditions.push(k+" is null");continue}
        if(v.startsWith("in.(")){conditions.push(k+"=any($"+values.push(v.slice(4,-1).split(","))+"::text[])");continue}
        const op=v.startsWith("neq.")?"<>":v.startsWith("eq.")?"=":null
        if(!op) throw Error("filter")
        conditions.push(k+op+"$"+values.push(v.slice(v.indexOf(".")+1)))
      }
      const order=q.get("order")?.split(",")[0].split(".")
      if(order&&!/^[a-z_]+$/.test(order[0]))throw Error("order")
      const sql="select * from "+table+(conditions.length?" where ("+conditions.join(") and (")+")":"")+(order?" order by "+order[0]+(order[1]==="desc"?" desc":""):"")
      const {rows}=await db.query(sql,values)
      const select=q.get("select")||"*"
      const cols=select.replace(/\s/g,"").split(",").filter(k=>/^[a-z_]+$/.test(k))
      const clients=select.includes("client:clients")?new Map((await db.query("select id,name,phone,company_name from clients")).rows.map(c=>[c.id,c])):null
      const data=rows.slice(0,Number(q.get("limit")||1000)).map(row=>{
        const item=select.includes("*")?row:Object.fromEntries(cols.filter(k=>k in row).map(k=>[k,row[k]]))
        if(clients)item.client=clients.get(row.client_id)
        return item
      })
      res.setHeader("Content-Range","0-"+Math.max(0,data.length-1)+"/"+rows.length)
      calls.push({table,ms:performance.now()-start})
      send(req.headers.accept?.includes("object+json")?data[0]:data)
    } catch(error) {
      console.error(table,error.message)
      res.statusCode=500
      send({message:"Fixture operation failed"})
    }
  })
  await new Promise(resolve=>server.listen(3419,"127.0.0.1",resolve))
  return {biz,other,uid,calls,cookie:"base64-"+Buffer.from(JSON.stringify(session)).toString("base64url"),close:async()=>{server.close();server.closeAllConnections();await db.close()}}
}
