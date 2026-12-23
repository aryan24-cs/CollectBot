import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authError, business } = await requireBusinessUser(request)
  if (authError) return authError

  try {
    const { id } = await params
    const adminDb = getSupabaseServiceRoleClient()

    const body = await request.json()
    const { status, reminder_paused } = body

    // Fetch existing invoice
    const { data: invoice, error: findError } = await adminDb
      .from("invoices")
      .select("status, invoice_number, total, client_id, amount_paid, balance_due")
      .eq("id", id)
      .eq("business_id", business.id)
      .maybeSingle()

    if (findError || !invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
    }

    const updates: any = {}
    
    // Toggle reminder pause if present
    if (reminder_paused !== undefined) {
      updates.reminder_paused = reminder_paused
    }

    // Status transition rules
    if (status) {
      if (status === "paid") {
        const { data, error } = await adminDb.rpc("cb_record_payment", {
          p_business: business.id, p_invoice: id, p_amount: invoice.balance_due,
          p_date: new Date().toISOString().slice(0,10), p_mode: "other",
          p_notes: "Marked as paid manually", p_provider: null, p_order: null,
        })
        if (error || !data) return NextResponse.json({ error: "Could not settle this invoice." }, { status: 409 })
        return NextResponse.json({ success: true, invoice: data.invoice })
      } else if (status === "cancelled") {
        const { data, error } = await adminDb.rpc("cb_retire_invoice", {
          p_business: business.id, p_invoice: id, p_delete: false,
        })
        if (error || !data) return NextResponse.json({ error: "Cannot cancel this invoice" }, { status: 409 })
        return NextResponse.json({ success: true, invoice: data })
      } else {
        if (!["sent", "viewed", "overdue", "draft"].includes(status) || ["paid","cancelled","partial"].includes(invoice.status)) return NextResponse.json({ error: "Invalid status change" }, { status: 400 })
        updates.status = status
      }
    }

    // Execute update
    const { data: updatedInvoice, error: updateError } = await adminDb
      .from("invoices")
      .update(updates)
      .eq("business_id", business.id)
      .eq("status", invoice.status)
      .eq("id", id)
      .select()
      .single()

    if (updateError) throw updateError

    // Log Activity
    await adminDb.from("activity_logs").insert({
      business_id: business.id,
      type: "invoice_status_changed",
      description: `Invoice ${invoice.invoice_number} status updated to "${status || invoice.status}"`,
      metadata: { invoice_id: id, updates },
    })

    return NextResponse.json({ success: true, invoice: updatedInvoice })
  } catch (err) {
    return apiFailure(err, "/api/invoices/[id]/status")
  }
}
