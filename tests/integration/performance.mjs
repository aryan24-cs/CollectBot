import { chromium } from "playwright-core"
import { startStore } from "./perf-store.mjs"
import { writeFileSync, readdirSync, statSync } from "node:fs"
import assert from "node:assert/strict"

const origin = "http://127.0.0.1:3427"
const label = process.argv[2] || "after"
assert.match(label,/^[a-z0-9-]+$/)
const {biz,calls,cookie,close}=await startStore()
const browser=await chromium.launch({channel:"chrome",headless:true})
const measurements={pages:[],api:{},assets:{}}
const marks={"/dashboard":"Bench Lab","/clients":"Account ","/invoices":"BENCH-","/tasks":"Review balances","/expenses":"Expense fixture","/settings/departments":label==="before"?"No active departments":"Accounting","/approvals":"All Caught Up","/reminders":"Reminders Hub","/dashboard/marketing":"No campaigns yet","/dashboard/sales":"Sales CRM Portal","/settings/employees":"No Employees Found"}
try {
 const ctx=await browser.newContext({viewport:{width:1440,height:960}})
 await ctx.addCookies([{url:origin,name:"sb-127-auth-token",value:cookie},{url:origin,name:"cb_active_business_id",value:biz}])
 const page=await ctx.newPage()
 page.on("pageerror",e=>console.error(e.message.slice(0,150)))
 page.on("response",r=>{if(r.status()>=400)console.error(new URL(r.url()).pathname,r.status())})
 const cd=await ctx.newCDPSession(page)
 await cd.send("Performance.enable")
 const metrics=async()=>Object.fromEntries((await cd.send("Performance.getMetrics")).metrics.map(m=>[m.name,m.value]))
 await page.addInitScript(()=>performance.setResourceTimingBufferSize(3000))
 const initial=await page.goto(origin+"/dashboard",{waitUntil:"domcontentloaded"})
 if(!page.url().endsWith("/dashboard"))throw Error("Session not active, verify isolated build and origin")
 await page.waitForFunction(()=>document.querySelector("#workspace")?.textContent.includes("Bench Lab"),null,{timeout:10000})
 await page.waitForTimeout(600)
 measurements.first=await page.evaluate(()=>({ttfb:performance.getEntriesByType("navigation")[0].responseStart,js:performance.getEntriesByType("resource").filter(x=>x.name.includes(".js")).reduce((s,x)=>s+x.decodedBodySize,0),api:performance.getEntriesByType("resource").filter(x=>x.name.includes("/api/")).length}))
 measurements.first.status=initial.status()
 measurements.first.auth=calls.filter(c=>c.table==="auth").length
 measurements.first.queries=calls.length-measurements.first.auth
 console.log("initial",measurements.first)
 const all=["/clients","/invoices","/tasks","/expenses","/settings/departments","/approvals","/reminders","/dashboard/marketing","/dashboard/sales","/settings/employees","/dashboard"]
 for(let i=0;i<Number(process.env.PERF_RUNS||7);i++){
   const mode=i===0?"first":i===5?"intent":i===6?"throttle":"repeat"
   if(mode==="throttle"){
     await cd.send("Emulation.setCPUThrottlingRate",{rate:4})
     await cd.send("Network.emulateNetworkConditions",{offline:false,latency:80,downloadThroughput:1000000,uploadThroughput:500000})
   }
   const batch=[]
   for (const path of all) {
     const marker=marks[path]
     const link=page.locator('a[href="'+path+'"]').first()
     if(!await link.count()){console.log("no link",path);continue}
     if(mode==="intent"){await link.focus();await page.waitForTimeout(450)}
     const before=await metrics()
     calls.length=0
     const data=await page.evaluate(async ({path,marker})=>{
       const start=performance.now()
       const el=document.querySelector('a[href="'+path+'"]')
       el.click()
       let feedback,route
       while(performance.now()-start<8000){
         await new Promise(requestAnimationFrame)
         const now=performance.now()-start
         const main=document.querySelector("#workspace")
         if(!feedback && (document.querySelector(".fixed.top-0.h-1,[data-navigation-pending]")||location.pathname===path))feedback=now
         if(location.pathname!==path)continue
         if(!route)route=now
         if(main?.textContent.includes(marker)&&!main.querySelector(".animate-spin"))return {ready:now,feedback,route,start}
       }
       return {error:document.querySelector("#workspace")?.innerText.slice(0,350)}
     },{path,marker})
     if(data.error!==undefined)throw Error(path+" missing ready marker "+data.error)
     const after=await metrics()
     await page.waitForTimeout(125)
     const requests=await page.evaluate(start=>performance.getEntriesByType("resource").filter(r=>r.startTime>=start&&r.name.includes("/api/")).map(r=>new URL(r.name).pathname),data.start)
     const auth=calls.filter(c=>c.table==="auth").length
     measurements.pages.push({mode,path,...data,requests,auth,sql:calls.length-auth,script:(after.ScriptDuration-before.ScriptDuration)*1000})
     batch.push(Math.round(data.ready))
   }
   console.log(mode,batch.join(","))
 }
 await cd.send("Network.emulateNetworkConditions",{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1})
 for(const endpoint of ["dashboard/overview","clients?limit=12","invoices?limit=12","tasks","expenses","approvals","departments","employees","stats/sidebar","notifications","settings/business","sales/leads","marketing/campaigns","reminders"]){
   const rows=measurements.api[endpoint]=[]
   for(let i=0;i<6;i++){
     calls.length=0
     const start=performance.now()
     const res=await ctx.request.get(origin+"/api/"+endpoint)
     const body=await res.body()
     assert.equal(res.status(),200,endpoint)
     if(endpoint==="dashboard/overview")assert.equal((await res.json()).stats.invoicesCount,240)
     const totalFor=predicate=>calls.filter(predicate).reduce((sum,c)=>sum+c.ms,0)
     rows.push({dbMs:totalFor(c=>c.table!=="auth"),authMs:totalFor(c=>c.table==="auth"),ms:performance.now()-start,bytes:body.length,auth:calls.filter(c=>c.table==="auth").length,sql:calls.filter(c=>c.table!=="auth").length,server:res.headers()["server-timing"]})
   }
 }
 measurements.assets.js=readdirSync(".next/static",{recursive:true}).filter(f=>f.endsWith(".js")).reduce((n,f)=>n+statSync(".next/static/"+f).size,0)
} finally {
 writeFileSync("dist/perf-"+label+".json",JSON.stringify(measurements,null,2))
 await browser.close()
 await close()
}
