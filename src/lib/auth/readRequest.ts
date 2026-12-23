import { NextResponse } from "next/server"
import { requireBusinessUser } from "./checkRole"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { apiFailure } from "@/lib/apiFailure"

export async function readWorkspace(request: Request, rpc: string, params: Record<string, unknown>) {
  const start = performance.now()
  try {
    const context = await requireBusinessUser(request, { minimalBusiness: true })
    if (context.error) return context.error
    const { business, role, authenticatedAt } = context
    const authorizedAt = performance.now()
    const args: Record<string, unknown> = { ...params, p_business: business.id }
    if (rpc === "cb_dashboard_read") args.p_owner = role === "OWNER"
    if (rpc === "cb_sidebar_counts") args.p_finance = role === "OWNER" || role === "FINANCE"
    const { data, error } = await getSupabaseServiceRoleClient().rpc(rpc, args)
    const returnedAt = performance.now()
    if (error || !data) return NextResponse.json({ error: "Workspace data temporarily unavailable" }, { status: 503 })
    if (rpc === "cb_dashboard_read") data.business = { id: business.id, name: business.name, currency: business.currency || "INR" }
    const response = NextResponse.json(data)
    const end = performance.now()
    const metrics = {
      auth: authenticatedAt - start, access: authorizedAt - authenticatedAt,
      db: returnedAt - authorizedAt, json: end - returnedAt, total: end - start,
    }
    response.headers.set("Server-Timing", Object.entries(metrics).map(([k,v]) => k + ";dur=" + v.toFixed(1)).join(", "))
    response.headers.set("Cache-Control", "private, no-store")
    return response
  } catch (error) {
    return apiFailure(error, new URL(request.url).pathname)
  }
}

export function pageRange(params: URLSearchParams) {
  const page = Number(params.get("page") || 1)
  const limit = Number(params.get("limit") || 20)
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000 ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 1000) return null
  return { p_page: page, p_limit: limit }
}
