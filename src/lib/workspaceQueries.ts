import { QueryClient, queryOptions } from "@tanstack/react-query"

export type Scope = { userId: string; businessId: string; role: string }
export const scopeKey = (s: Scope) => [s.userId, s.businessId, s.role].join(":")
export const createWorkspaceCache = () => new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: 120000, refetchOnWindowFocus: true } },
})

export function listUrl(resource: "clients" | "invoices", search = "", filter = "all", page = 1, sortBy = "name", sortOrder = "asc") {
  const params = new URLSearchParams({search, page: String(page), limit: "12"})
  if (resource === "clients") {
    params.set("filter", filter)
    params.set("sortBy", sortBy)
    params.set("sortOrder", sortOrder)
  } else params.set("status", filter)
  return "/api/" + resource + "?" + params.toString()
}

const resources: Record<string,string[]> = {
  "/dashboard": ["/api/dashboard/overview"], "/dashboard/finance": ["/api/dashboard/overview"],
  "/invoices": [listUrl("invoices")], "/clients": [listUrl("clients")],
  "/expenses": ["/api/expenses"], "/approvals": ["/api/approvals"], "/tasks": ["/api/tasks"],
  "/settings/employees": ["/api/employees"], "/settings/departments": ["/api/departments"],
  "/dashboard/sales": ["/api/sales/leads"], "/dashboard/marketing": ["/api/marketing/campaigns","/api/marketing/coupons"],
  "/reminders": ["/api/reminders"],
}

export function destinations(href: string, scope: Scope) {
  // Only prefetch owner datasets. Employee permissions must be checked afresh.
  if (scope.role !== "OWNER" || !Object.hasOwn(resources,href)) return []
  return resources[href]
}

export class AccessChanged extends Error {}

export function workspaceOptions<T>(scope: Scope, url: string) {
  const key = scopeKey(scope)
  const resource = url.split(/[/?]/)[2]
  const ttl = resource === "departments" ? 120000 :
    ["clients","employees","sales","marketing"].includes(resource) ? 45000 :
    ["dashboard","expenses","approvals","stats"].includes(resource) ? 10000 : 15000
  return queryOptions({
    queryKey: [key, resource, url] as const,
    staleTime: scope.role === "OWNER" ? ttl : 0,
    gcTime: scope.role === "OWNER" ? 120000 : 0,
    queryFn: async ({signal}): Promise<T> => {
      const response = await fetch(url, {cache:"no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        headers: {"x-collectbot-scope":key}})
      if ([401,403,404].includes(response.status)) throw new AccessChanged()
      if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) throw new Error("Workspace request failed")
      return response.json()
    },
  })
}

const related: Record<string,string[]> = {
  invoices: ["dashboard","stats","clients","reminders","payments"],
  payments: ["dashboard","stats","clients","invoices","reminders"],
  clients: ["dashboard","stats","invoices"], expenses: ["dashboard","approvals"],
  approvals: ["expenses","dashboard"], employees: ["dashboard","departments","sales","tasks","approvals","expenses"],
  departments: ["employees"], roles: ["employees"], marketing: ["dashboard"], sales: ["dashboard"],
  settings: ["dashboard","employees","reminders"], tasks: ["dashboard"],
}

export function invalidateWrite(cache: QueryClient, scope: Scope, url: string, ok: boolean) {
  if (!ok) return
  const resource = url.split(/[/?]/)[2]
  const affected = new Set([resource, "notifications", ...(related[resource] || [])])
  const matches = { predicate: ({queryKey}: {queryKey: readonly unknown[]}) =>
    queryKey[0] === scopeKey(scope) && affected.has(String(queryKey[1])) }
  // Cancel old snapshots before invalidation, including a prefetched response
  // that hasn't resolved yet. An inactive financial list must not flash old data.
  void cache.cancelQueries(matches)
  cache.removeQueries({...matches, type:"inactive"})
  return cache.invalidateQueries({...matches, refetchType:"active"})
}
