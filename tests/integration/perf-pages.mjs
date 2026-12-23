import {chromium} from "playwright-core"
import {startStore} from "./perf-store.mjs"
import {writeFileSync} from "node:fs"

const origin="http://127.0.0.1:3427"
const {biz,cookie,close}=await startStore()
const browser=await chromium.launch({channel:"chrome",headless:true})
const samples={}
const screens={
  "/dashboard":"Bench Lab","/dashboard/finance":"Finance Portal","/clients":"Account ",
  "/invoices":"BENCH-","/invoices/new":"Create Invoice","/clients/new":"Register New Client",
  "/settings":"Settings","/settings/branding":"Invoice Designer","/settings/exports":"Accounting & Tally",
  "/settings/gateways":"Payment Gateway Configuration","/settings/roles":"Roles & RBAC",
  "/select-workspace":"Bench Lab","/login":""
}
try {
  for(let i=0;i<3;i++){
    for (const [path,marker] of Object.entries(screens)) {
      const ctx=await browser.newContext({viewport:{width:1440,height:960}})
      try{
        if(path!=="/login")await ctx.addCookies([{url:origin,name:"sb-127-auth-token",value:cookie},{url:origin,name:"cb_active_business_id",value:biz}])
        const page=await ctx.newPage()
        const failures=[]
        page.on("pageerror",()=>failures.push("client"))
        page.on("response",r=>{if(r.url().startsWith(origin)&&r.status()>=400)failures.push(r.status())})
        await page.goto(origin+path,{waitUntil:"domcontentloaded",timeout:9000})
        const ready=await page.evaluate(async({path,marker})=>{
          while(performance.now()<5500){
            await new Promise(requestAnimationFrame)
            const root=path==="/select-workspace"?document.body:document.querySelector("#workspace")
            if(location.pathname!==path)continue
            if(path==="/login"?document.querySelector("input"):root?.textContent.includes(marker)&&!root.querySelector(".animate-spin"))return performance.now()
          }
          return null
        },{path,marker})
        await page.waitForTimeout(250)
        const metrics=await page.evaluate(()=>{
          const nav=performance.getEntriesByType("navigation")[0]
          const resources=performance.getEntriesByType("resource")
          return {ttfb:nav.responseStart,dcl:nav.domContentLoadedEventEnd,fcp:performance.getEntriesByName("first-contentful-paint")[0]?.startTime,js:resources.filter(r=>r.name.includes(".js")).reduce((n,r)=>n+r.decodedBodySize,0),api:resources.filter(r=>r.name.includes("/api/")).length}
        })
        if(!ready||failures.length)throw Error("Readiness or HTTP check failed "+failures.join(","))
        ;(samples[path]??=[]).push({ready,...metrics})
      } catch(e){console.error(path,e.message.slice(0,80));process.exitCode=1}
      finally{await ctx.close()}
    }
    console.log("Cold document pass",i+1)
  }
}finally{
  writeFileSync("dist/perf-documents.json",JSON.stringify(samples))
  await browser.close()
  await close()
}
