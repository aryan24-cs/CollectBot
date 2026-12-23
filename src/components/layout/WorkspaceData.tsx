"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query"
import { usePathname, useRouter } from "next/navigation"
import { toast } from "sonner"
import { AccessChanged, createWorkspaceCache, destinations, invalidateWrite, scopeKey, workspaceOptions, type Scope } from "@/lib/workspaceQueries"
import getSupabaseBrowserClient from "@/lib/supabase/client"
import type { UserWorkspace } from "@/lib/auth/workspaces"

type Identity = Scope & { workspaces: UserWorkspace[] }
const Workspace = createContext<Identity | null>(null)
export function useWorkspace() {
  const value = useContext(Workspace)
  if (!value) throw new Error("Missing workspace provider")
  return value
}

const channelName = "collectbot-access"
// A temporary sender also posts to other channel instances in this document.
// Only other documents need the event. This ID carries no access authority.
const documentId = typeof window === "undefined" ? "" : window.crypto.getRandomValues(new Uint32Array(4)).join("-")
function broadcast(message: string | {scope:string; resource:string}) {
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(channelName)
    channel.postMessage({sender:documentId, message})
    channel.close()
  }
}

export function leaveWorkspace(destination: string) {
  broadcast("reset")
  window.location.replace(destination)
}

export function WorkspaceData({
  identity,
  initialQueries,
  children,
}: {
  identity: Identity
  initialQueries?: Array<{ url: string; data: unknown }>
  children: ReactNode
}) {
  const [cache] = useState(() => {
    const client = createWorkspaceCache()
    if (initialQueries?.length && identity.role === "OWNER") {
      const now = Date.now()
      for (const entry of initialQueries) {
        const opts = workspaceOptions(identity, entry.url)
        client.setQueryData(opts.queryKey, entry.data, { updatedAt: now })
      }
    }
    return client
  })
  useReturnRoute(identity,cache)
  useEffect(() => {
    let leaving = false
    const reset = () => {
      if (leaving) return
      leaving = true
      cache.clear()
      window.location.reload()
    }
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(channelName) : null
    if (channel) channel.onmessage = event => {
      if (event.data?.sender === documentId) return
      const data = event.data?.message
      if (data === "reset") return reset()
      if (data?.scope === scopeKey(identity) && /^[a-z-]+$/.test(data.resource)) {
        void invalidateWrite(cache, identity, "/api/" + data.resource, true)
      }
    }
    const subscription = getSupabaseBrowserClient().auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (session && session.user.id !== identity.userId)) reset()
    }).data.subscription
    const off = cache.getQueryCache().subscribe(event => {
      if (event.type === "updated" && event.action.type === "error") {
        if (event.action.error instanceof AccessChanged) {
          cache.clear()
          window.location.replace("/select-workspace")
        }
        else if (event.query.getObserversCount()) toast.error(event.query.state.data ? "Refresh failed. Showing the previous snapshot." : "Could not load workspace data. Please retry.")
      }
    })
    const restore = (e: PageTransitionEvent) => { if (e.persisted) reset() }
    window.addEventListener("pageshow",restore)
    return () => {
      off()
      subscription.unsubscribe()
      channel?.close()
      window.removeEventListener("pageshow",restore)
      cache.clear()
    }
  },[cache,identity])
  return <Workspace.Provider value={identity}><QueryClientProvider client={cache}>{children}</QueryClientProvider></Workspace.Provider>
}

export function useWorkspaceQuery<T>(url: string, enabled = true) {
  const scope = useWorkspace()
  return useQuery({...workspaceOptions<T>(scope,url),enabled})
}

export function useWorkspaceWrite() {
  const cache = useQueryClient()
  const scope = useWorkspace()
  return useCallback(async (url: string, options: RequestInit) => {
    const headers = new Headers(options.headers)
    headers.set("x-collectbot-scope",scopeKey(scope))
    const res = await fetch(url,{...options, headers})
    if (res.status === 403) {
      cache.clear()
      window.location.replace("/select-workspace")
    } else if (res.status === 401) {
      cache.clear()
      leaveWorkspace("/login")
    }
    if (res.ok && options.method && options.method !== "GET") {
      void invalidateWrite(cache,scope,url,true)
      broadcast({scope:scopeKey(scope),resource:url.split(/[/?]/)[2]})
    }
    return res
  },[cache,scope])
}

function canWarmRoute() {
  const connection = (navigator as Navigator & {connection?: {saveData?: boolean; effectiveType?:string}}).connection
  return !document.hidden && !connection?.saveData && !connection?.effectiveType?.includes("2g")
}

// Next's default prefetch stops at loading.tsx. Only prepare client-rendered
// list routes visited by this owner. Never warm checkout, detail or form URLs.
function useReturnRoute(scope: Scope, cache: ReturnType<typeof createWorkspaceCache>) {
  const pathname = usePathname()
  const router = useRouter()
  const previous = useRef(pathname)
  useEffect(() => {
    const prior = previous.current
    previous.current = pathname
    if (prior === pathname || !destinations(prior,scope).length) return
    const timer = window.setTimeout(() => {
      if (canWarmRoute() && cache.isFetching() < 2) router.prefetch(prior,{kind:"full"})
    }, 80)
    return () => window.clearTimeout(timer)
  }, [cache,pathname,router,scope])
}

export function useNavigationIntent() {
  const scope = useWorkspace()
  const cache = useQueryClient()
  const router = useRouter()
  const [pending] = useState(() => ({timer:0}))
  useEffect(() => () => window.clearTimeout(pending.timer),[pending])
  return useCallback((href: string) => {
    const cancel = () => window.clearTimeout(pending.timer)
    const prepare = (click = false) => {
      cancel()
      const urls = destinations(href,scope)
      if (!urls.length) return
      const run = () => {
        if (!click && (!canWarmRoute() || cache.isFetching() >= 2)) return
        if (!click) router.prefetch(href,{kind:"full"})
        for (const url of urls) {
          if (!click && cache.isFetching() >= 2) break
          void cache.prefetchQuery(workspaceOptions(scope,url))
        }
      }
      if (click) run()
      else pending.timer = window.setTimeout(run,75)
    }
    return {prefetch:false, onPointerEnter:()=>prepare(), onFocus:()=>prepare(), onPointerLeave:cancel, onBlur:cancel, onNavigate:()=>prepare(true)}
  }, [cache, pending, router, scope])
}

export function Snapshot({at,updating}:{at:number;updating:boolean}) {
  if (!at) return null
  return <span className="text-xs text-ink-secondary" role="status">{updating ? "Refreshing · " : ""}Updated {new Date(at).toLocaleTimeString()}</span>
}

export function ReadFailure({retry}: {retry: () => unknown}) {
  return <div role="alert" className="rounded-card bg-white p-6">Workspace data unavailable. <button className="btn-primary px-4 py-2" onClick={() => void retry()}>Retry</button></div>
}
