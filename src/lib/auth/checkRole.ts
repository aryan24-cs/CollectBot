import getSupabaseServerClient from "@/lib/supabase/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { getUserWorkspaces, UserWorkspace } from "@/lib/auth/workspaces"

export async function requireBusinessUser(request?: Request, options?: { minimalBusiness?: boolean }) {
  const supabase = await getSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const authenticatedAt = performance.now()
  if (!user) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
      user: null,
      business: null,
      employee: null,
      role: null,
    }
  }

  // Check if active business ID is requested via cookie or header
  let activeBusinessId: string | null = null

  try {
    const cookieStore = await cookies()
    activeBusinessId = cookieStore.get("cb_active_business_id")?.value || null
  } catch (_) {}

  if (!activeBusinessId && request) {
    const headerBizId = request.headers.get("x-business-id")
    if (headerBizId) activeBusinessId = headerBizId
  }

  const adminDb = getSupabaseServiceRoleClient()
  // The common owner path needs one scoped row. Never accept the cookie as proof of ownership.
  const owned = activeBusinessId && request?.method === "GET"
    ? await (options?.minimalBusiness
        ? adminDb.from("businesses").select("id, name, currency, user_id, created_at").eq("id", activeBusinessId).eq("user_id", user.id).maybeSingle()
        : adminDb.from("businesses").select("*").eq("id", activeBusinessId).eq("user_id", user.id).maybeSingle())
    : null
  if (owned?.error) return { error: NextResponse.json({ error: "Workspace unavailable" }, { status: 503 }), user, business: null, employee: null, role: null }
  const owner = owned?.data as any
  const allWorkspaces: UserWorkspace[] = owner ? [{
    businessId: owner.id, businessName: owner.name, role: "OWNER", isOwner: true,
    targetDashboard: "/dashboard", createdAt: owner.created_at,
  }] : await getUserWorkspaces(user.id)

  if (allWorkspaces.length === 0) {
    return {
      error: NextResponse.json(
        { error: "No active business workspace found. Please complete onboarding." },
        { status: 404 }
      ),
      user,
      business: null,
      employee: null,
      role: null,
    }
  }

  // Determine active workspace
  let selectedWorkspace: UserWorkspace | undefined

  if (activeBusinessId) {
    selectedWorkspace = allWorkspaces.find((w) => w.businessId === activeBusinessId)
  }

  if (activeBusinessId && !selectedWorkspace) {
    return { error: NextResponse.json({ error: "Workspace access denied. Switch workspace and retry." }, { status: 403 }), user, business: null, employee: null, role: null }
  }
  if (!selectedWorkspace) {
    // Default to the first owned business, or first employee membership
    selectedWorkspace = allWorkspaces.find((w) => w.isOwner) || allWorkspaces[0]
  }

  const { data: businessRaw, error: bizErr } = owned?.data ? owned : await (options?.minimalBusiness
    ? adminDb.from("businesses").select("id, name, currency, user_id, created_at").eq("id", selectedWorkspace.businessId).single()
    : adminDb.from("businesses").select("*").eq("id", selectedWorkspace.businessId).single())

  const business = businessRaw as any

  if (bizErr || !business) {
    return {
      error: NextResponse.json({ error: "Business workspace not found" }, { status: 404 }),
      user,
      business: null,
      employee: null,
      role: null,
    }
  }

  // Fetch employee details if not the owner
  let employee: any = null
  if (!selectedWorkspace.isOwner) {
    const empQuery = adminDb
      .from("employees")
      .select("*, department:departments(*), custom_role:custom_roles(*)")
      .eq("business_id", business.id)
      .eq("status", "active")

    const { data: empRecord } = await empQuery.eq("user_id", user.id).is("deleted_at", null).maybeSingle()
    if (!empRecord || empRecord.employee_type !== selectedWorkspace.role) {
      return { error: NextResponse.json({ error: "Inactive membership" }, { status: 403 }), user, business: null, employee: null, role: null }
    }
    employee = empRecord
  }

  const role = selectedWorkspace.role
  const expected = request?.headers.get("x-collectbot-scope")
  if (expected && expected !== [user.id, business.id, role].join(":")) {
    return { error: NextResponse.json({ error: "Workspace changed" }, { status: 403 }), user, business: null, employee: null, role: null }
  }
  if (request && role !== "OWNER") {
    const pathname = new URL(request.url).pathname
    const finance = /^\/api\/(invoices|expenses|approvals|payments|exports|reminders|dashboard\/overview|settings\/gateways)(\/|$)/.test(pathname)
    const management = /^\/api\/(departments|roles|settings\/team|settings\/subscription)(\/|$)/.test(pathname)
    if ((finance && role !== "FINANCE") || (management && request.method !== "GET")) {
      return { error: NextResponse.json({ error: "Permission denied" }, { status: 403 }), user, business: null, employee: null, role: null }
    }
  }

  return {
    error: null,
    user,
    business,
    employee,
    role,
    activeWorkspace: selectedWorkspace,
    authenticatedAt,
  }
}

export async function requireAdmin(request?: Request) {
  const supabase = await getSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
      admin: null,
    }
  }

  const adminDb = getSupabaseServiceRoleClient()
  const { data: adminUser } = await adminDb
    .from("admin_users")
    .select("*")
    .eq("user_id", user.id)
    .eq("is_active", true)
    .maybeSingle()

  if (!adminUser) {
    return {
      error: NextResponse.json({ error: "Admin access required" }, { status: 403 }),
      admin: null,
    }
  }

  return { error: null, admin: adminUser }
}
