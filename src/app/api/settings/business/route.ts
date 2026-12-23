import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import getSupabaseServerClient from "@/lib/supabase/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"

export async function GET(request: NextRequest) {
  try {
    const { error: authError, user, business, employee } = await requireBusinessUser(request)
    if (authError) return authError

    const adminDb = getSupabaseServiceRoleClient()
    const subPromise = adminDb
      .from("subscriptions")
      .select("plan_name, billing_cycle, status, current_period_end")
      .eq("business_id", business!.id)
      .maybeSingle()

    const empPermsPromise = employee
      ? adminDb
          .from("employee_permissions")
          .select("category, action")
          .eq("employee_id", employee.id)
      : null

    const rolePermsPromise = employee?.custom_role_id
      ? adminDb
          .from("role_permissions")
          .select("category, action")
          .eq("role_id", employee.custom_role_id)
      : null

    const [subRes, empPermsRes, rolePermsRes] = await Promise.all([
      subPromise,
      empPermsPromise ?? Promise.resolve({ data: [] }),
      rolePermsPromise ?? Promise.resolve({ data: [] }),
    ])

    const sub = subRes.data || null
    const responseData: Record<string, unknown> = employee ? {
      id: business.id, name: business.name, currency: business.currency, logo_url: business.logo_url,
      timezone: business.timezone, invoice_prefix: business.invoice_prefix, invoice_counter: business.invoice_counter,
      default_tax_rate: business.default_tax_rate, default_payment_terms: business.default_payment_terms,
    } : { ...business }
    
    responseData.subscription = sub ? {
      plan: (sub as any).plan_name || (sub as any).plan || "free",
      billing_cycle: sub.billing_cycle || "monthly",
      status: sub.status || "active",
      current_period_end: sub.current_period_end || new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString()
    } : {
      plan: "free",
      billing_cycle: "monthly",
      status: "active",
      current_period_end: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString()
    }

    // Load active user permission credentials
    if (!employee) {
      responseData.isOwner = true
      responseData.permissions = ["all"]
    } else {
      responseData.isOwner = false
      const rolePerms = rolePermsRes.data || []
      const empPerms = empPermsRes.data || []

      // Merge unique permissions
      const permSet = new Set<string>()
      rolePerms.forEach((p: any) => permSet.add(`${p.category}:${p.action}`))
      empPerms.forEach((p: any) => permSet.add(`${p.category}:${p.action}`))

      responseData.permissions = Array.from(permSet)
      responseData.employee = {
        id: employee.id,
        name: employee.name,
        email: employee.email,
        custom_role_id: employee.custom_role_id,
        department_id: employee.department_id,
        employee_type: employee.employee_type,
      }
    }

    return NextResponse.json(responseData)
  } catch (err) {
    return apiFailure(err, "/api/settings/business", "Failed to load profile settings.")
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { error, role, business } = await requireBusinessUser(request)
    if (error) return error
    if (role !== "OWNER") return NextResponse.json({ error: "Owner access required" }, { status: 403 })
    const supabase = getSupabaseServiceRoleClient()
    const body = await request.json()

    if (body.id && body.id !== business.id) return NextResponse.json({ error: "Workspace changed" }, { status: 409 })
    // 2. Allowed columns for update in businesses table
    const allowedColumns = [
      "name",
      "business_type",
      "email",
      "phone",
      "address",
      "city",
      "state",
      "pincode",
      "gstin",
      "pan",
      "bank_name",
      "account_number",
      "ifsc_code",
      "upi_id",
      "currency",
      "timezone",
      "whatsapp_number",
      "invoice_prefix",
      "invoice_counter",
      "default_payment_terms",
      "default_tax_rate",
      "default_notes",
      "default_terms",
      "invoice_template",
      "primary_color",
      "font_family",
    ]

    const updates: any = {}
    for (const key of allowedColumns) {
      if (body[key] !== undefined) {
        updates[key] = body[key]
      }
    }

    // GSTIN simple formatting checks if supplied
    if (updates.gstin && updates.gstin.trim().length !== 15) {
      return NextResponse.json({ error: "GSTIN must be exactly 15 characters long." }, { status: 400 })
    }

    // 3. Perform update
    const { data: updatedBusiness, error: updateError } = await supabase
      .from("businesses")
      .update(updates)
      .eq("id", business.id)
      .select()
      .single()

    if (updateError) throw updateError

    return NextResponse.json(updatedBusiness)
  } catch (err) {
    return apiFailure(err, "/api/settings/business", "Failed to update profile settings.")
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await getSupabaseServerClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await request.json()
    const { name, email, phone, address, city, state, pincode, businessType } = body

    if (typeof name !== "string" || name.trim().length < 2) {
      return NextResponse.json({ error: "Business name must be at least 2 characters" }, { status: 400 })
    }

    const adminDb = getSupabaseServiceRoleClient()

    const { data: business, error } = await adminDb.rpc("cb_create_workspace", {
      p_user: user.id, p_data: { name, email: email || user.email, phone, address, city, state, pincode, businessType },
    })
    if (error || !business?.id) return NextResponse.json({ error: "Could not create workspace and subscription." }, { status: 503 })
    const response = NextResponse.json({ success: true, business }, { status: 201 })

    // Set active business cookie
    response.cookies.set("cb_active_business_id", business.id, {
      path: "/",
      httpOnly: false,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30,
    })

    return response
  } catch (err) {
    return apiFailure(err, "/api/settings/business", "Failed to create business.")
  }
}
