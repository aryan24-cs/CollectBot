import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { transporter } from "@/lib/email/client"
import { sendReminderEmail } from "@/lib/email/send"
import { reminderSchedule } from "./schedule"

type Database = ReturnType<typeof getSupabaseServiceRoleClient>

// Claim before contacting SMTP. If the process crashes after SMTP acceptance,
// the pending row prevents an automatic duplicate on the next cron invocation.
async function dispatchOnce(db: Database, invoiceId: string, day: string,
  audience: "owner" | "client", send: () => Promise<void>) {
  const key = { invoice_id: invoiceId, dispatch_day: day, audience }
  const { error } = await db.from("reminder_dispatches").insert(key)
  if (error?.code === "23505") return "duplicate"
  if (error) throw error
  let state: "accepted" | "failed" = "accepted"
  try {
    await send()
  } catch {
    state = "failed"
  }
  const { error: saveError } = await db.from("reminder_dispatches").update({ state }).match(key)
  if (saveError) throw saveError
  return state
}

/**
 * Sweeps the database for unpaid invoices and dispatches scheduled notifications.
 */
export async function processAllReminders(now = new Date()) {
  const supabase = getSupabaseServiceRoleClient()
  let processedCount = 0
  let sentCount = 0
  let failedCount = 0
  let ownerAlerts = 0

  // 1. Get current hour in India Standard Time (IST)
  const timeFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    hour12: false,
  })
  const currentHour = parseInt(timeFormatter.format(now), 10)

  // 2. Fetch all active invoices (unpaid, uncancelled, reminders not paused)
  const { data: invoices, error } = await supabase
    .from("invoices")
    .select(`
      *,
      client:clients(*),
      business:businesses(*, reminder_settings(*))
    `)
    .in("status", ["sent", "viewed", "overdue", "partial"])
    .eq("reminder_paused", false)

  if (error) throw error
  const invoiceList = invoices || []

  // Get current date in IST as YYYY-MM-DD
  const todayISTString = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now)
  const today = new Date(todayISTString)

  console.log(`Processing reminders for ${invoiceList.length} invoices on date: ${todayISTString}`)

  for (const invoice of invoiceList) {
    processedCount++

    // Fetch nested reminder settings
    const business = Array.isArray(invoice.business) ? invoice.business[0] : invoice.business
    const client = Array.isArray(invoice.client) ? invoice.client[0] : invoice.client
    if (!business || business.id !== invoice.business_id) continue
    const rawSettings = business.reminder_settings
    const settings = Array.isArray(rawSettings) ? rawSettings[0] : rawSettings

    // 3. Quiet Hours check: respect business-level rules or default to 9 AM - 8 PM IST
    const qStart = settings?.quiet_hours_start ? parseInt(settings.quiet_hours_start.split(":")[0], 10) : 9
    const qEnd = settings?.quiet_hours_end ? parseInt(settings.quiet_hours_end.split(":")[0], 10) : 20

    if (currentHour < qStart || currentHour >= qEnd) {
      continue
    }

    // 4. Calculate days diff in IST
    const dueDate = new Date(invoice.due_date)
    const diffMs = today.getTime() - dueDate.getTime()
    const daysDiff = Math.round(diffMs / (1000 * 60 * 60 * 24))

    const reminderType = reminderSchedule(settings, invoice.reminder_count).find(m => m.offset === daysDiff)?.type
    const alertOwner = daysDiff === 14 && settings?.owner_overdue_alert && business.email
    const alertClient = reminderType && client?.email && client.business_id === business.id && invoice.payment_link
    if (!alertOwner && !alertClient) continue

    const { data: latest, error: latestError } = await supabase.from("invoices")
      .select("updated_at").eq("business_id", business.id).eq("id", invoice.id)
      .in("status", ["sent", "viewed", "overdue", "partial"]).eq("reminder_paused", false).maybeSingle()
    if (latestError) throw latestError
    if (!latest || latest.updated_at !== invoice.updated_at) continue

    const formattedAmount = `₹${Number(invoice.balance_due).toLocaleString("en-IN")}`
    if (alertOwner) {
      const result = await dispatchOnce(supabase, invoice.id, todayISTString, "owner", async () => {
        await transporter.sendMail({
          from: process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER,
          to: business.email,
          subject: "Invoice overdue by 14 days",
          text: `Invoice ${invoice.invoice_number} was due on ${invoice.due_date}. Outstanding balance is ${formattedAmount}. Review the invoice in CollectBot.`,
        })
      })
      if (result === "accepted") ownerAlerts++
      if (result === "failed") failedCount++
    }
    if (!alertClient || !reminderType || !client) continue

    // Include successful reminders sent before the dispatch table existed.
    const { data: history, error: historyError } = await supabase.from("reminder_logs").select("id")
      .eq("invoice_id", invoice.id).eq("message_type", reminderType).eq("status", "sent")
      .gte("sent_at", `${todayISTString}T00:00:00.000+05:30`)
      .lte("sent_at", `${todayISTString}T23:59:59.999+05:30`).limit(1)
    if (historyError) throw historyError
    if (history?.length) continue

    const result = await dispatchOnce(supabase, invoice.id, todayISTString, "client", () => sendReminderEmail({
      to: client.email, businessName: business.name, clientName: client.name,
      invoiceNumber: invoice.invoice_number, amount: formattedAmount, dueDate: invoice.due_date,
      paymentLink: invoice.payment_link, reminderType: daysDiff > 0 ? "overdue" : daysDiff === -1 ? "nudge" : "friendly",
      daysOverdue: Math.max(0, daysDiff),
    }))
    if (result === "duplicate") continue
    const { error: logError } = await supabase.from("reminder_logs").insert({
      invoice_id: invoice.id, business_id: business.id, client_id: client.id,
      message_type: reminderType, phone_or_email: client.email, channel: "email",
      status: result === "accepted" ? "sent" : "failed",
      error_message: result === "failed" ? "Email dispatch failed" : null,
    })
    if (logError) throw logError
    if (result === "failed") {
      failedCount++
      continue
    }
    sentCount++
    const { error: updateError } = await supabase.from("invoices").update({
      reminder_count: Number(invoice.reminder_count || 0) + 1,
      status: daysDiff > 0 && invoice.status !== "partial" ? "overdue" : invoice.status,
    }).eq("business_id", business.id).eq("id", invoice.id).eq("updated_at", invoice.updated_at).select("id").single()
    if (updateError) throw updateError
  }
  return { processedCount, sentCount, failedCount, ownerAlerts }
}
