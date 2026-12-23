// Exercise the same-origin tab event contract with a disposable test identity.
import {chromium} from "playwright-core"
import {startStore} from "./perf-store.mjs"
import assert from "node:assert/strict"
const origin="http://127.0.0.1:3427"
const {biz,other,uid,cookie,close}=await startStore()
const browser=await chromium.launch({channel:"chrome",headless:true})
try {
  const ctx=await browser.newContext()
  await ctx.addCookies([{url:origin,name:"sb-127-auth-token",value:cookie},{url:origin,name:"cb_active_business_id",value:biz}])
  const source=await ctx.newPage()
  await source.goto(origin+"/select-workspace")
  const page=await ctx.newPage()
  const isOverview=r=>r.url()===origin+"/api/dashboard/overview"
  let calls=0
  page.on("request",r=>{if(isOverview(r))calls++})
  await page.goto(origin+"/dashboard")
  const workspace=page.locator("#workspace")
  await workspace.getByText("Bench Lab",{exact:true}).first().waitFor({timeout:10000})
  const event=message=>source.evaluate(message=>{
    const channel=new BroadcastChannel("collectbot-access")
    channel.postMessage({sender:"fixture-tab",message})
    channel.close()
  },message)
  const invalidate=id=>event({scope:[uid,id,"OWNER"].join(":"),resource:"invoices"})
  const before=calls
  await invalidate(other)
  await page.waitForTimeout(250)
  assert.equal(calls,before)
  const next=page.waitForResponse(isOverview,{timeout:5000})
  await invalidate(biz)
  assert.ok((await next).ok())
  await page.waitForTimeout(250)
  assert.equal(calls,before+1)
  await page.route("**/api/dashboard/overview",route=>route.abort("failed"),{times:1})
  await invalidate(biz)
  await page.getByText(/Refresh failed/).first().waitFor({timeout:5000})
  assert.ok((await workspace.textContent()).includes("Bench Lab"))
  const switched=await ctx.request.post(origin+"/api/auth/switch-workspace",{data:{businessId:other}})
  assert.equal(switched.status(),200)
  await event("reset")
  await workspace.getByText("Other Lab",{exact:true}).first().waitFor({timeout:10000})
  assert.ok(!(await workspace.textContent()).includes("Bench Lab"))
  console.log("Cross-tab scope filtering, refresh failure and workspace reset passed")
} finally {
  await browser.close()
  await close()
}
