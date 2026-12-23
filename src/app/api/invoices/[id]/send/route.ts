import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"
import { createPaymentLink } from "@/lib/razorpay/createPaymentLink"
import { renderToBuffer } from "@react-pdf/renderer"
import InvoiceDocument from "@/lib/pdf/InvoiceDocument"
import { sendInvoiceEmail } from "@/lib/email/send"

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, business } = await requireBusinessUser(request)
  if (error) return error
  const { id } = await params
  const db = getSupabaseServiceRoleClient()
  const { data: invoice, error: lookupError } = await db.from("invoices")
    .select("*,client:clients(*),items:invoice_items(*)")
    .eq("business_id", business.id).eq("id", id).maybeSingle()
  if (lookupError) return NextResponse.json({ error: "Invoice unavailable" }, { status: 503 })
  if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
  const client = invoice.client
  const balance = Number(invoice.balance_due)
  if (!client?.email || client.business_id !== business.id) {
    return NextResponse.json({ error: "Add a client email before sending." }, { status: 422 })
  }
  if (["paid", "cancelled"].includes(invoice.status) || !Number.isFinite(balance) || balance <= 0) {
    return NextResponse.json({ error: "Invoice cannot be sent." }, { status: 409 })
  }

  let url = invoice.payment_link
  let linkId = invoice.payment_link_id
  try {
    if (!url || !linkId) {
      const link = await createPaymentLink({
        invoiceId: id, invoiceNumber: invoice.invoice_number, amount: balance,
        clientName: client.name, clientEmail: client.email, clientPhone: client.phone,
        businessName: business.name, businessId: business.id, dueDate: invoice.due_date,
      })
      url = link.url
      linkId = link.id
    }
    if (!url || !linkId) throw new Error("Invalid payment link")
    invoice.payment_link = url
    const pdfBuffer = await renderToBuffer(InvoiceDocument({ invoice, client, items: invoice.items, business }))
    await sendInvoiceEmail({
      to: client.email, businessName: business.name, businessLogo: business.logo_url,
      clientName: client.name, invoiceNumber: invoice.invoice_number,
      amount: `₹${balance.toLocaleString("en-IN")}`, dueDate: invoice.due_date,
      paymentLink: url, businessPhone: business.phone || "", businessEmail: business.email || "",
      items: invoice.items.map((item: { description: string, amount: number }) => ({
        description: item.description, amount: `₹${Number(item.amount).toLocaleString("en-IN")}`,
      })),
      pdfBuffer,
    })
  } catch {
    return NextResponse.json({ error: "Delivery failed. Check the payment gateway, PDF and email configuration." }, { status: 502 })
  }

  // Never overwrite a settlement, cancellation or edit that raced SMTP.
  const { data: updated, error: updateError } = await db.from("invoices").update({
    payment_link: url, payment_link_id: linkId, sent_at: new Date().toISOString(),
    status: invoice.status === "draft" ? "sent" : invoice.status,
  }).eq("business_id", business.id).eq("id", id).eq("updated_at", invoice.updated_at)
    .eq("status", invoice.status).select("id").maybeSingle()
  if (updateError || !updated) {
    return NextResponse.json({ error: "Email accepted but the invoice could not be updated. Check it before resending." }, { status: 409 })
  }
  const [delivery, activity] = await Promise.all([
    db.from("reminder_logs").insert({
      invoice_id: id, business_id: business.id, client_id: client.id, message_type: "invoice_sent",
      channel: "email", status: "sent", phone_or_email: client.email,
    }),
    db.from("activity_logs").insert({
      business_id: business.id, type: "invoice_sent", description: `Emailed invoice ${invoice.invoice_number}`,
      metadata: { invoice_id: id, sent_via: ["email"] },
    }),
  ])
  return NextResponse.json({ success: true, paymentLink: url, sentVia: ["email"], logged: !delivery.error && !activity.error })
}
