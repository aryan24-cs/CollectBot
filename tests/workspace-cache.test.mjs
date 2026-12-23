import {test} from "node:test"
import assert from "node:assert/strict"
import {createRequire} from "node:module"
import {buildSync} from "esbuild"
import {QueryObserver} from "@tanstack/react-query"
import {readFileSync} from "node:fs"

const require = createRequire(import.meta.url)
function load(file,fetch) {
  const code = buildSync({entryPoints:[file], platform:"node", bundle:true, write:false, format:"cjs", packages:"external"}).outputFiles[0].text
  const mod={exports:{}}
  new Function("module","exports","require","fetch",code)(mod,mod.exports,require,fetch)
  return mod.exports
}
const owner={userId:"a",businessId:"one",role:"OWNER"}
const api="/api/invoices?page=1"
function setup(t, handler) {
  const utils=load("src/lib/workspaceQueries.ts",handler)
  const cache=utils.createWorkspaceCache()
  t.after(()=>cache.clear())
  const options=(url=api,scope=owner)=>utils.workspaceOptions(scope,url)
  return {...utils,cache,options}
}

test("private read exceptions all have server-side guards",()=>{
  const {guardedReads}=load("src/lib/auth/guardedReads.ts")
  for (const route of guardedReads) {
    const source=readFileSync("src/app"+route+"/route.ts","utf8")
    assert.match(source.split("function GET(")[1].split("export ")[0],/requireBusinessUser\(request\)|readWorkspace\(request,/,route)
  }
})
test("prefetch, concurrent navigation and warm reads share one scoped request",async t=>{
  let count=0
  const {options,cache,destinations,listUrl}=setup(t,async (_,init)=>{
    assert.equal(init.headers["x-collectbot-scope"],"a:one:OWNER")
    return Response.json(++count)
  })
  assert.deepEqual(destinations("/invoices",owner),[listUrl("invoices")])
  assert.deepEqual(destinations("/invoices",{...owner,role:"FINANCE"}),[])
  const q=options()
  await Promise.all([cache.prefetchQuery(q),cache.fetchQuery(q),cache.fetchQuery(q)])
  assert.equal(await cache.fetchQuery(q),1)
  assert.equal(count,1)
})
test("switching user, role, tenant or page cannot reuse a snapshot and logout clears all",async t=>{
  let count=0
  const {options,cache}=setup(t,async ()=>Response.json(++count))
  for (const scope of [owner,{...owner,userId:"b"},{...owner,businessId:"two"},{...owner,role:"FINANCE"}]) await cache.fetchQuery(options(api,scope))
  await cache.fetchQuery(options("/api/invoices?page=2"))
  assert.equal(count,5)
  cache.clear()
  assert.equal(cache.getQueryCache().getAll().length,0)
})
test("failed payment leaves snapshots intact, confirmed payment evicts affected reads only",async t=>{
  const {options,cache,invalidateWrite}=setup(t,async ()=>Response.json(1))
  const reads=[options(),options("/api/clients"),options("/api/dashboard/overview"),options("/api/tasks"),options(api,{...owner,businessId:"two"})]
  await Promise.all(reads.map(q=>cache.fetchQuery(q)))
  const state=()=>reads.map(q=>cache.getQueryData(q.queryKey))
  await invalidateWrite(cache,owner,"/api/payments",false)
  assert.deepEqual(state(),[1,1,1,1,1])
  await invalidateWrite(cache,owner,"/api/payments",true)
  assert.deepEqual(state(),[undefined,undefined,undefined,1,1])
})
test("an obsolete request completing after a mutation cannot restore a stale balance",async t=>{
  const gate=Promise.withResolvers()
  let count=0
  const {options,cache,invalidateWrite}=setup(t,async ()=>++count===1?gate.promise:Response.json(0))
  const q=options()
  const late=cache.prefetchQuery(q)
  await invalidateWrite(cache,owner,"/api/invoices/123/payments",true)
  await cache.fetchQuery(q)
  gate.resolve(Response.json(99))
  await late
  assert.equal(cache.getQueryData(q.queryKey),0)
})
test("background refresh retains current data and updates the mounted observer",async t=>{
  const gate=Promise.withResolvers()
  const {options,cache,invalidateWrite}=setup(t,()=>gate.promise)
  const q=options()
  cache.setQueryData(q.queryKey,1)
  const observer=new QueryObserver(cache,q)
  t.after(observer.subscribe(()=>{}))
  const pending=invalidateWrite(cache,owner,api,true)
  assert.equal(observer.getCurrentResult().data,1)
  assert.equal(observer.getCurrentResult().isRefetching,true)
  gate.resolve(Response.json(2))
  await pending
  assert.equal(observer.getCurrentResult().data,2)
})
test("revoked access rejects private reads and employee data cannot stay fresh",async t=>{
  const {options,cache,AccessChanged}=setup(t,()=>Response.json({},{status:403}))
  const q=options(api,{...owner,role:"FINANCE"})
  assert.equal(q.staleTime,0)
  assert.equal(q.gcTime,0)
  await assert.rejects(cache.fetchQuery(q),AccessChanged)
  assert.equal(cache.getQueryData(q.queryKey),undefined)
})
