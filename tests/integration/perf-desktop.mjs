import { spawn } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import electron from "electron"
import assert from "node:assert/strict"
import {startStore} from "./perf-store.mjs"

const profile = mkdtempSync(resolve("dist","perf-profile-"))
mkdirSync(resolve(profile,"CollectBot"))
const {biz,cookie,close} = await startStore()
try {
  const runs=[]
  for (let i=0;i<2;i++) {
    const env={...process.env, COLLECTBOT_DESKTOP_ENV:"development", DESKTOP_DEV_URL:"http://127.0.0.1:3427/dashboard",
      BENCH_PROFILE:profile, BENCH_BUSINESS:biz, BENCH_COOKIE:i===0?cookie:""}
    delete env.ELECTRON_RUN_AS_NODE
    const started=performance.now()
    const child=spawn(electron,["tests/integration/perf-window.mjs"],{env,stdio:"inherit",windowsHide:true,timeout:45000})
    const code=await new Promise((done,fail)=>{child.on("exit",done);child.on("error",fail)})
    assert.equal(code,0)
    const row=JSON.parse(readFileSync(resolve(profile,"result.json")))
    row.processThroughExit=performance.now()-started
    runs.push(row)
    console.log(row)
  }
  writeFileSync("dist/perf-electron.json",JSON.stringify(runs))
} finally {await close()}
