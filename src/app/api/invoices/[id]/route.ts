import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"
import { invoiceSchema } from "@/lib/validations/invoice"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authError, business } = await requireBusinessUser(request)
  if (authError) return authError

  try {
    const { id } = await params
    const adminDb = getSupabaseServiceRoleClient()

    // Fetch invoice details without exposing unnecessary business columns
    const { data: invoice, error: invoiceError } = await adminDb
      .from("invoices")
      .select(`
        *,
        client:clients(*),
        items:invoice_items(*),
        business:businesses(id, name, logo_url, email, phone, address, city, state, pincode, gstin, pan, bank_name, account_number, ifsc_code, upi_id, currency, timezone, invoice_prefix, invoice_counter, default_payment_terms, default_tax_rate, default_notes, default_terms, invoice_template, primary_color, font_family),
        payments:payments(*)
      `)
      .eq("id", id)
      .eq("business_id", business.id)
      .maybeSingle()

    if (invoiceError || !invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
    }

    return NextResponse.json(invoice)
  } catch (err) {
    return apiFailure(err, "/api/invoices/[id]")
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authError, business } = await requireBusinessUser(request)
  if (authError) return authError

  try {
    const { id } = await params
    const adminDb = getSupabaseServiceRoleClient()

    // 1. Fetch existing invoice
    const { data: existingInvoice } = await adminDb
      .from("invoices")
      .select("*, items:invoice_items(*)")
      .eq("id", id)
      .eq("business_id", business.id)
      .maybeSingle()

    if (!existingInvoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
    }

    // Block edit if invoice is paid or cancelled
    if (existingInvoice.status === "paid" || existingInvoice.status === "cancelled") {
      return NextResponse.json(
        { error: `Cannot edit an invoice that is already marked as ${existingInvoice.status}.` },
        { status: 400 }
      )
    }

    const body = await request.json()
    const validation = invoiceSchema.safeParse(body)

    if (!validation.success) {
      return NextResponse.json({ error: validation.error.format() }, { status: 400 })
    }

    const { data, error } = await adminDb.rpc("cb_invoice", {
      p_business: business.id, p_id: id, p_data: validation.data,
    })
    if (error?.code === "23505") return NextResponse.json({ error: "Invoice number already exists." }, { status: 409 })
    if (error?.code === "22023") return NextResponse.json({ error: "Check the client, amount and invoice status." }, { status: 400 })
    if (error || !data) throw new Error("Invoice could not be saved")
    return NextResponse.json(data)
  } catch (err) {
    return apiFailure(err, "/api/invoices/[id]")
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authError, business } = await requireBusinessUser(request)
  if (authError) return authError

  try {
    const { id } = await params
    const adminDb = getSupabaseServiceRoleClient()

    const { data, error } = await adminDb.rpc("cb_retire_invoice", { p_business: business.id, p_invoice: id, p_delete: true })
    if (error) throw new Error("Could not remove invoice")
    if (!data) return NextResponse.json({ error: "Only unpaid drafts and cancelled invoices can be removed." }, { status: 409 })
    return NextResponse.json({ success: true })
  } catch (err) {
    return apiFailure(err, "/api/invoices/[id]")
  }
}
