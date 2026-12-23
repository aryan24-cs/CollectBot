import { reminderSchedule } from "@/lib/reminders/schedule"
import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"

const IST_DATE_FORMAT = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" })

export async function GET(request: NextRequest) {
  const { error: authErr, business } = await requireBusinessUser(request)
  if (authErr) return authErr

  try {
    const supabase = getSupabaseServiceRoleClient()

    const [{ data: logs, error: logsError }, { data: invoices, error: invError }] = await Promise.all([
      supabase
        .from("reminder_logs")
        .select(`
          id, sent_at, invoice_id, status, message_type, channel, message_content, error_message,
          invoice:invoices(id, invoice_number, total, client:clients(id, name))
        `)
        .eq("business_id", business.id)
        .order("sent_at", { ascending: false }),
      supabase
        .from("invoices")
        .select(`
          id,
          invoice_number,
          balance_due, payment_link, reminder_count,
          due_date,
          reminder_paused,
          status,
          client:clients(id, name, email),
          business:businesses(reminder_settings(*))
        `)
        .in("status", ["sent", "viewed", "overdue", "partial"])
        .eq("reminder_paused", false)
        .eq("business_id", business.id),
    ])
    if (logsError || invError) throw logsError || invError
    const inIndia = IST_DATE_FORMAT
    const sent = new Set<string>()

    // Calculate stats (current calendar month)
    const currentMonth = new Date().getMonth()
    const currentYear = new Date().getFullYear()

    let totalSentThisMonth = 0
    let whatsappCount = 0
    let emailCount = 0
    let failedCount = 0

    const historyList: any[] = []

    logs?.forEach((log) => {
      const logDate = new Date(log.sent_at)
      if (log.status === "sent") sent.add([log.invoice_id, log.message_type, inIndia.format(logDate)].join(":"))
      const isCurrentMonth = logDate.getMonth() === currentMonth && logDate.getFullYear() === currentYear

      if (isCurrentMonth && log.status === "sent") {
        totalSentThisMonth++
        if (log.channel === "whatsapp") whatsappCount++
        if (log.channel === "email") emailCount++
      }

      if (log.status === "failed") {
        failedCount++
      }

      // Add to formatted history logs
      if (historyList.length >= 100) return
      const invoice = Array.isArray(log.invoice) ? log.invoice[0] : log.invoice
      const client = Array.isArray(invoice?.client) ? invoice.client[0] : invoice?.client
      historyList.push({
        id: log.id,
        date: log.sent_at,
        invoice_id: invoice?.id || "",
        invoice_number: invoice?.invoice_number || "Deleted",
        client_name: client?.name || "Deleted Client",
        amount: invoice?.total || 0,
        reminder_type: log.message_type,
        channel: log.channel,
        status: log.status,
        message_content: log.message_content || "",
        error_message: log.error_message || "",
      })
    })

    const upcomingList: any[] = []
    const todayISTString = inIndia.format(new Date())
    const today = new Date(todayISTString)
    const next7Days = new Date(today.getTime() + 7 * 24 * 3600 * 1000)

    invoices?.forEach((inv: any) => {
      const businessRaw = inv.business
      const bizObj = Array.isArray(businessRaw) ? businessRaw[0] : businessRaw
      const rawSettings = bizObj?.reminder_settings
      const settings = Array.isArray(rawSettings) ? rawSettings[0] : rawSettings

      if (!inv.payment_link || !inv.client?.email) return
      const milestones = reminderSchedule(settings, inv.reminder_count)

      const dueDate = new Date(inv.due_date)

      milestones.forEach((ms) => {

        const msDate = new Date(dueDate.getTime() + ms.offset * 24 * 3600 * 1000)

        // Check if reminder falls in the upcoming 7-day range
        if (msDate >= today && msDate <= next7Days) {
          // Check if this specific milestone was already sent
          const alreadySent = sent.has([inv.id, ms.type, msDate.toISOString().split("T")[0]].join(":"))

          if (!alreadySent) {
            upcomingList.push({
              invoice_id: inv.id,
              invoice_number: inv.invoice_number,
              client_name: inv.client?.name || "Independent Client",
              amount: inv.balance_due,
              reminder_type: ms.type,
              expected_date: msDate.toISOString().split("T")[0],
            })
          }
        }
      })
    })

    // Sort upcoming list chronologically
    upcomingList.sort((a, b) => new Date(a.expected_date).getTime() - new Date(b.expected_date).getTime())

    return NextResponse.json({
      stats: {
        totalSentThisMonth,
        whatsappCount,
        emailCount,
        failedCount,
      },
      upcoming: upcomingList,
      history: historyList,
    })
  } catch (err) {
    return apiFailure(err, "/api/reminders", "Failed to load reminders data.")
  }
}
