import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"
import { sendReminderEmail } from "@/lib/email/send"

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authError, business } = await requireBusinessUser(request)
  if (authError) return authError

  try {
    const { id } = await params
    const adminDb = getSupabaseServiceRoleClient()

    // Fetch invoice with details
    const { data: invoice, error: invoiceError } = await adminDb
      .from("invoices")
      .select(`
        *,
        client:clients(*),
        business:businesses(*)
      `)
      .eq("id", id)
      .eq("business_id", business.id)
      .maybeSingle()

    if (invoiceError || !invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
    }

    // Verify invoice is unpaid
    if (invoice.status === "paid" || invoice.status === "cancelled") {
      return NextResponse.json(
        { error: `Cannot send reminders for invoice that is already ${invoice.status}` },
        { status: 400 }
      )
    }

    if (!invoice.client?.email || invoice.client.business_id !== business.id || !invoice.payment_link || invoice.status === "draft") {
      return NextResponse.json({ error: "Send an invoice with a current payment link and client email first." }, { status: 422 })
    }
    const todayISTString = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date())
    const today = new Date(todayISTString)
    const dueDate = new Date(invoice.due_date)

    const diffTime = today.getTime() - dueDate.getTime()
    const daysOverdue = Math.floor(diffTime / (1000 * 60 * 60 * 24))

    const isOverdue = daysOverdue > 0
    const formattedAmount = `₹${Number(invoice.balance_due || invoice.total).toLocaleString("en-IN")}`
    const sentVia: string[] = []

    // Send Email Reminder
    if (invoice.client?.email) {
      try {
        await sendReminderEmail({
          to: invoice.client.email,
          businessName: invoice.business.name,
          clientName: invoice.client.name,
          invoiceNumber: invoice.invoice_number,
          amount: formattedAmount,
          dueDate: invoice.due_date,
          paymentLink: invoice.payment_link || "",
          reminderType: isOverdue ? "overdue" : "friendly",
          daysOverdue: Math.max(0, daysOverdue),
        })

        sentVia.push("email")

        await adminDb.from("reminder_logs").insert({
          invoice_id: invoice.id,
          business_id: invoice.business.id,
          client_id: invoice.client_id || invoice.client?.id || null,
          channel: "email",
          message_type: isOverdue ? "overdue_reminder" : "due_reminder",
          status: "sent",
          phone_or_email: invoice.client.email,
        })
      } catch {
        return NextResponse.json({ error: "Reminder delivery failed." }, { status: 502 })
      }
    }

    // Update reminder count and timestamp on invoice
    const currentCount = invoice.reminder_count || 0
    await adminDb
      .from("invoices")
      .update({
        reminder_count: currentCount + 1,
      })
      .eq("id", id)
      .eq("business_id", business.id)
      .eq("reminder_count", currentCount)

    // Log Activity
    await adminDb.from("activity_logs").insert({
      business_id: invoice.business.id,
      type: "reminder_sent",
      description: `Manual reminder for Invoice ${invoice.invoice_number} was dispatched.`,
      metadata: { invoice_id: id, sent_via: sentVia },
    })

    return NextResponse.json({
      success: true,
      sentVia,
      message: `Reminder sent to ${sentVia.join(" & ") || "client"}`,
    })
  } catch (err) {
    return apiFailure(err, "/api/invoices/[id]/remind")
  }
}
