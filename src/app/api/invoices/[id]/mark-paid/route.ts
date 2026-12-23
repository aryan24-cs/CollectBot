import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"
import { generateReceipt } from "@/lib/pdf/generateReceipt"

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authError, business } = await requireBusinessUser(request)
  if (authError) return authError

  try {
    const { id } = await params
    const adminDb = getSupabaseServiceRoleClient()

    // Fetch invoice to check ownership and details
    const { data: invoice, error: invoiceError } = await adminDb
      .from("invoices")
      .select("*, client:clients(id, total_paid)")
      .eq("id", id)
      .eq("business_id", business.id)
      .maybeSingle()

    if (invoiceError || !invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
    }

    if (invoice.status === "paid") {
      return NextResponse.json({ error: "Invoice is already marked as paid." }, { status: 400 })
    }

    const body = await request.json()
    const { amount, payment_method, payment_date, notes } = body

    if (!["number","string"].includes(typeof amount) || !/^\d+(\.\d{1,2})?$/.test(String(amount)) || Number(amount) <= 0 || Number(amount) > Number(invoice.balance_due) || (payment_date && Number.isNaN(Date.parse(payment_date)))) {
      return NextResponse.json({ error: "Check the date and enter a positive payment within the outstanding balance." }, { status: 400 })
    }

    const parsedAmount = Number(amount)
    const paidAt = payment_date ? new Date(payment_date).toISOString() : new Date().toISOString()

    // 1. Insert manual payment record
    const methodDetails = payment_method ? ` (${payment_method})` : ""
    const paymentNotes = notes ? `${notes}${methodDetails}` : `Manual payment cleared${methodDetails}`

    const rawMode = (payment_method || "other").toLowerCase()
    const validModes = ["upi", "bank_transfer", "cash", "cheque", "card", "razorpay", "other"]
    const paymentMode = validModes.includes(rawMode) ? rawMode : "other"

    const { data, error } = await adminDb.rpc("cb_record_payment", {
      p_business: business.id, p_invoice: id, p_amount: parsedAmount,
      p_date: paidAt.slice(0,10), p_mode: paymentMode, p_notes: paymentNotes,
      p_provider: null, p_order: null,
    })
    if (error || !data) return NextResponse.json({ error: "Payment could not be recorded. Refresh the balance." }, { status: error?.code === "22023" ? 409 : 503 })
    const { invoice: updatedInvoice, payment: paymentRecord } = data
    const isFullyPaid = updatedInvoice.status === "paid"

    // 5. Generate Receipt in background if fully paid
    if (isFullyPaid) {
      try {
        await generateReceipt(id)
      } catch (receiptErr) {
        console.error("Receipt generation warning:", receiptErr)
      }
    }

    return NextResponse.json({
      success: true,
      invoice: updatedInvoice,
      payment: paymentRecord,
    })
  } catch (err) {
    return apiFailure(err, "/api/invoices/[id]/mark-paid")
  }
}
