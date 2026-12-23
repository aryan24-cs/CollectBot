import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { processAllReminders } from "@/lib/reminders/processor"

export async function GET(request: NextRequest) {
  try {
    // 1. Authorize Cron trigger using Header
    const authHeader = request.headers.get("authorization")
    if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      console.warn("Unauthorized attempt to trigger reminders cron endpoint.")
      return new Response("Unauthorized", { status: 401 })
    }

    console.log("Triggering scheduled reminder processor via cron...")
    const result = await processAllReminders()

    return NextResponse.json({
      success: result.failedCount === 0,
      failed: result.failedCount,
      ownerAlerts: result.ownerAlerts,
      processed: result.processedCount,
      sent: result.sentCount,
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    return apiFailure(error, "/api/cron/reminders")
  }
}
