import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { verifyAdminAccess, logAdminAction } from "../middleware"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"

export async function GET(request: NextRequest) {
  const { admin, error, status } = await verifyAdminAccess()
  if (error) return NextResponse.json({ error }, { status })

  try {
    const supabase = getSupabaseServiceRoleClient()
    const { searchParams } = new URL(request.url)

    const search = searchParams.get("search") || ""
    const plan = searchParams.get("plan") || ""
    const sortBy = searchParams.get("sort") || "newest"
    const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1") || 1)
    const limit = Math.min(100, Math.max(1, Number.parseInt(searchParams.get("limit") || "20") || 20))
    const offset = (page - 1) * limit

    const filterPlan = plan && plan !== "all"
    // Build query
    let query = supabase
      .from("businesses")
      .select(
        `id, name, email, phone, created_at, updated_at,
         subscriptions${filterPlan ? "!inner" : ""}(plan_name, status, current_period_end)`,
        { count: "exact" }
      )

    if (filterPlan) query = query.eq("subscriptions.plan_name", plan)
    // Search filter
    if (search) {
      query = query.ilike("name", `%${search}%`)
    }

    // Sort
    switch (sortBy) {
      case "oldest":
        query = query.order("created_at", { ascending: true })
        break
      case "name":
        query = query.order("name", { ascending: true })
        break
      default:
        query = query.order("created_at", { ascending: false })
    }

    // Pagination
    query = query.range(offset, offset + limit - 1)

    const { data: businesses, error: queryError, count } = await query

    if (queryError) throw queryError

    const result = await supabase.rpc("cb_business_totals", { p_ids: businesses.map(b => b.id) })
    if (result.error) throw new Error("Unable to load business totals")
    const rows: { business_id: string; revenue: number; invoice_count: number }[] = result.data
    const totals = new Map(rows.map(row => [row.business_id, row]))
    const enriched = businesses.map(biz => ({
      ...biz,
      subscription: Array.isArray(biz.subscriptions) ? biz.subscriptions[0] ?? null : biz.subscriptions,
      invoiceCount: Number(totals.get(biz.id)?.invoice_count ?? 0),
      totalRevenue: Number(totals.get(biz.id)?.revenue ?? 0),
    }))
    return NextResponse.json({
      businesses: enriched,
      total: count || 0,
      page,
      limit,
    })
  } catch (err) {
    return apiFailure(err, "/api/admin/businesses", "Failed to load businesses")
  }
}

export async function POST(request: NextRequest) {
  const { admin, error, status } = await verifyAdminAccess("write")
  if (error) return NextResponse.json({ error }, { status })

  try {
    const body = await request.json()
    const { name, email, phone, password, plan } = body

    if (!name || !email || !phone || !password) {
      return NextResponse.json({ error: "Name, email, phone, and password are required" }, { status: 400 })
    }

    const supabase = getSupabaseServiceRoleClient()

    // 1. Create auth user
    const { data: userData, error: createUserError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: name }
    })

    if (createUserError || !userData.user) {
      throw new Error(createUserError?.message || "Failed to create user account")
    }

    // 2. Create business profile
    const { data: business, error: createBizError } = await supabase.rpc("cb_create_workspace", {
      p_user: userData.user.id, p_data: { name, email, phone, plan },
    })
    if (createBizError) {
      // Cleanup created auth user if business creation fails
      await supabase.auth.admin.deleteUser(userData.user.id)
      throw createBizError
    }

    // Trigger welcome email dispatch in the background
    try {
      const { sendWelcomeEmail } = await import("@/lib/email/send")
      sendWelcomeEmail({ to: email, ownerName: name }).catch(err => 
        console.error("Welcome email send failed in admin creation:", err)
      )
    } catch (e) {
      console.error("Failed to import/send welcome email:", e)
    }

    await logAdminAction({
      adminId: admin!.id,
      action: "create_business",
      targetType: "business",
      targetId: business.id,
      description: `Permanently created new business "${name}" for owner "${email}"`,
    })

    return NextResponse.json({ success: true, business }, { status: 201 })
  } catch (err) {
    return apiFailure(err, "/api/admin/businesses", "Failed to create business")
  }
}
