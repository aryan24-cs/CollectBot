// Only run against an isolated Next build backed by the loopback fixture.
import {chromium} from "playwright-core"
import {startStore} from "./perf-store.mjs"
import {writeFileSync} from "node:fs"
import {randomUUID} from "node:crypto"
import assert from "node:assert/strict"

const origin="http://127.0.0.1:3427"
const {biz,other,uid,cookie,close}=await startStore()
const browser=await chromium.launch({channel:"chrome",headless:true})
const samples={}
async function measure(name,perform){
  const start=performance.now()
  await perform()
  ;(samples[name]??=[]).push(performance.now()-start)
}
try {
  const ctx=await browser.newContext()
  await ctx.addCookies([{url:origin,name:"sb-127-auth-token",value:cookie},{url:origin,name:"cb_active_business_id",value:biz}])
  const api=ctx.request
  const get=async path=>api.get(origin+"/api/"+path,{maxRedirects:0})
  const post=async (path,data,expected=200)=>{
    const r=await api.post(origin+"/api/"+path,{data,maxRedirects:0})
    assert.equal(r.status(),expected,path+" "+r.status())
    return r
  }
  const overview=await (await get("dashboard/overview")).json()
  assert.equal(overview.business.id,biz)
  assert.equal(overview.stats.invoicesCount,240)
  const staleScope={"x-collectbot-scope":[uid,other,"OWNER"].join(":")}
  assert.equal((await api.get(origin+"/api/invoices",{headers:staleScope})).status(),403)
  await post("auth/switch-workspace",{businessId:randomUUID()},403)
  const page=await ctx.newPage()
  await page.goto(origin+"/clients")
  const results=page.locator("#workspace")
  await results.getByText("Account 1",{exact:true}).first().waitFor()
  const input=page.getByPlaceholder("Search by name, phone, or company...")
  for(let i=0;i<6;i++){
    const needle="Account "+(230+i)
    await measure("search",async()=>{
      await input.fill(needle)
      await results.getByText(needle,{exact:true}).first().waitFor()
    })
    await measure("filter",async()=>{
      const response=page.waitForResponse(r=>r.url().includes("filter=has_outstanding"))
      await results.getByText("Has Outstanding Balances").click()
      assert.equal((await response).status(),200)
      await results.getByText(needle,{exact:true}).first().waitFor()
    })
    await results.getByText("All Contacts").click()
  }
  const client=(await (await get("clients?limit=1")).json()).clients[0]
  for(let i=0;i<6;i++){
    const invoice={client_id:client.id,invoice_number:"ACTION-"+i,issue_date:"2026-01-01",due_date:"2026-01-20",items:[{description:"Test",quantity:3,rate:1.11,tax_rate:18}]}
    await measure("invoice",async()=>assert.equal((await (await post("invoices",invoice)).json()).total,3.93))
    await measure("expense",async()=>assert.equal((await (await post("expenses",{category:"Travel",amount:1.23,date:"2026-01-01"},201)).json()).success,true))
    await measure("export",async()=>{
      const csv=await (await post("exports/generate",{format:"custom_csv",entity_type:"clients"})).text()
      assert.equal(csv.trim().split("\n").length,241)
    })
    const destination=i%2===0?other:biz
    await measure("switch",async()=>{
      await post("auth/switch-workspace",{businessId:destination})
      const data=await (await get("dashboard/overview")).json()
      assert.equal(data.business.id,destination)
      assert.equal(data.stats.invoicesCount,destination===biz?240+i+1:0)
    })
    if(destination===other) await post("auth/switch-workspace",{businessId:biz})
  }
  console.log("Search, filter, create, export, workspace checks passed")
} finally {
  writeFileSync("dist/perf-actions.json",JSON.stringify(samples))
  await browser.close()
  await close()
}
