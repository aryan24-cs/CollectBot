// Load the compiled desktop main with an isolated profile, never the user's partition.
import {app,session} from "electron"
import {writeFileSync} from "node:fs"
import {resolve,dirname,basename} from "node:path"
import assert from "node:assert/strict"
const profile=process.env.BENCH_PROFILE
const origin="http://127.0.0.1:3427"
assert.equal(process.env.DESKTOP_DEV_URL,origin+"/dashboard")
assert.equal(dirname(profile),resolve("dist"))
assert.match(basename(profile),/^perf-profile-[a-z0-9]+$/i)
app.setPath("appData",profile)
app.setPath("userData",resolve(profile,"CollectBot"))
const elapsed=()=>Math.round(process.uptime()*1000)
const fail=e=>{console.error(e.message);app.exit(1)}
const results={navigation:[],visibility:[]}
app.on("browser-window-created",(_,win)=>{
  console.log("Benchmark window created")
  win.once("show",()=>{results.visible=elapsed()})
  win.webContents.once("did-finish-load",async()=>{
    try {
      results.load=elapsed()
      console.log("Benchmark window load",results.load,win.isVisible(),win.isMinimized())
      assert.equal(win.webContents.getURL(),origin+"/dashboard")
      const prefs=win.webContents.getLastWebPreferences()
      assert.ok(prefs.sandbox && prefs.contextIsolation && !prefs.nodeIntegration && prefs.webSecurity)
      const run=async(path,marker)=>{
        console.log("Opening",path||"initial dashboard")
        const {duration,visibility}=await win.webContents.executeJavaScript(`(async()=>{
          const start=performance.now(),path=${JSON.stringify(path)}
          const visibility=document.visibilityState
          return new Promise(resolve=>{
            const observer=new MutationObserver(check)
            function finish(value){
              observer.disconnect()
              clearTimeout(timer)
              resolve({duration:value,visibility})
            }
            function check(){
              const main=document.querySelector("#workspace")
              if((!path || location.pathname===path)&&main?.textContent.includes(${JSON.stringify(marker)})&&!main.querySelector(".animate-spin"))finish(performance.now()-start)
            }
            const timer=setTimeout(()=>finish(-1),8000)
            observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true})
            if(path)document.querySelector('a[href="'+path+'"]').click()
            check()
          })
        })()`)
        results.visibility.push(visibility)
        console.log("DOM ready",path,visibility,Math.round(duration))
        assert.ok(duration>=0,"Workspace content unavailable")
        if(path)results.navigation.push(Math.round(duration))
        await new Promise(done=>setTimeout(done,200))
      }
      await run(null,"Bench Lab")
      for(let i=0;i<3;i++){
        await run("/clients","Account ")
        await run("/invoices","BENCH-")
        await run("/dashboard","Bench Lab")
      }
      app.getAppMetrics()
      await new Promise(done=>setTimeout(done,1500))
      results.processes=app.getAppMetrics().map(m=>[m.type,m.memory.workingSetSize,m.cpu.percentCPUUsage])
      await win.webContents.session.cookies.flushStore()
      writeFileSync(resolve(profile,"result.json"),JSON.stringify(results))
      app.quit()
    }catch(e){fail(e)}
  })
})
app.whenReady().then(async()=>{
  const store=session.fromPartition("persist:collectbot",{cache:true})
  if(process.env.BENCH_COOKIE){
    for(const [name,value] of [["sb-127-auth-token",process.env.BENCH_COOKIE],["cb_active_business_id",process.env.BENCH_BUSINESS]]){
      await store.cookies.set({url:origin,name,value,path:"/",expirationDate:Date.now()/1000+600})
    }
  }
  assert.equal((await store.cookies.get({url:origin,name:"cb_active_business_id"}))[0]?.value,process.env.BENCH_BUSINESS)
  await import("../../desktop/dist/main.js")
}).catch(fail)
