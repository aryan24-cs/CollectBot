import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { verifyAdminAccess, logAdminAction } from "../../middleware"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ businessId: string }> }
) {
  const { admin, error, status } = await verifyAdminAccess()
  if (error) return NextResponse.json({ error }, { status })

  try {
    const { businessId } = await params
    const supabase = getSupabaseServiceRoleClient()

    // Fetch business with related data
    const [businessRes, invoiceRes, paymentRes, clientRes, subscriptionRes, overrideRes] =
      await Promise.all([
        supabase
          .from("businesses")
          .select("id, name, logo_url, created_at, updated_at, invoice_prefix, invoice_counter")
          .eq("id", businessId)
          .single(),
        supabase
          .from("invoices")
          .select("id, total, status, created_at", { count: "exact" })
          .eq("business_id", businessId),
        supabase
          .from("payments")
          .select("id, amount, payment_mode, created_at")
          .eq("business_id", businessId),
        supabase
          .from("clients")
          .select("id", { count: "exact" })
          .eq("business_id", businessId),
        supabase
          .from("subscriptions")
          .select("*")
          .eq("business_id", businessId)
          .maybeSingle(),
        supabase
          .from("business_feature_overrides")
          .select("*")
          .eq("business_id", businessId)
          .maybeSingle(),
      ])

    if (businessRes.error) throw businessRes.error

    const payments = paymentRes.data || []
    const totalRevenue = payments
      .reduce((sum: number, p: any) => sum + (Number(p.amount) || 0), 0)

    return NextResponse.json({
      business: businessRes.data,
      stats: {
        totalInvoices: invoiceRes.count || 0,
        totalClients: clientRes.count || 0,
        totalRevenue,
        totalPayments: payments.length,
      },
      subscription: subscriptionRes.data || null,
      overrides: overrideRes.data || null,
    })
  } catch (err) {
    return apiFailure(err, "/api/admin/businesses/[businessId]", "Failed to load business")
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ businessId: string }> }
) {
  const { admin, error, status } = await verifyAdminAccess("write")
  if (error) return NextResponse.json({ error }, { status })

  try {
    const { businessId } = await params
    const body = await request.json()
    const supabase = getSupabaseServiceRoleClient()

    const { data, error: updateError } = await supabase
      .from("businesses")
      .update(body)
      .eq("id", businessId)
      .select()
      .single()

    if (updateError) throw updateError

    await logAdminAction({
      adminId: admin!.id,
      action: "update_business",
      targetType: "business",
      targetId: businessId,
      description: `Updated business profile for ${data.name}`,
      newValue: body,
    })

    return NextResponse.json(data)
  } catch (err) {
    return apiFailure(err, "/api/admin/businesses/[businessId]", "Failed to update business")
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ businessId: string }> }
) {
  const { admin, error, status } = await verifyAdminAccess("write")
  if (error) return NextResponse.json({ error }, { status })

  try {
    const { businessId } = await params
    const supabase = getSupabaseServiceRoleClient()

    // 1. Fetch business to get the associated user_id
    const { data: business, error: findError } = await supabase
      .from("businesses")
      .select("user_id, name")
      .eq("id", businessId)
      .single()

    if (findError || !business) {
      return NextResponse.json({ error: "Business not found" }, { status: 404 })
    }

    if (admin?.role !== "super_admin") return NextResponse.json({ error: "Super admin access required" }, { status: 403 })
    // Foreign keys handle dependencies in one transaction. Never delete a shared identity.
    const { error: deleteError } = await supabase.from("businesses").delete().eq("id", businessId).select("id").single()
    if (deleteError) throw deleteError

    await logAdminAction({
      adminId: admin!.id,
      action: "delete_business",
      targetType: "business",
      targetId: businessId,
      description: `Permanently deleted business "${business.name}" without deleting the owner account`,
    })

    return NextResponse.json({ success: true, message: "Business deleted successfully" })
  } catch (err) {
    return apiFailure(err, "/api/admin/businesses/[businessId]", "Failed to delete business")
  }
}
