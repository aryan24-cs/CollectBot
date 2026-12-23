import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"

export async function GET(request: NextRequest) {
  const { error: authError, business } = await requireBusinessUser(request)
  if (authError) return authError

  try {
    const adminDb = getSupabaseServiceRoleClient()

    // Fetch or initialize reminder settings
    const { data: settings, error } = await adminDb
      .from("reminder_settings")
      .select("*")
      .eq("business_id", business.id)
      .maybeSingle()

    if (error) throw error

    if (!settings) {
      // Self-initialize default reminder settings row
      const { data: defaultSettings, error: initError } = await adminDb
        .from("reminder_settings")
        .insert({ business_id: business.id })
        .select()
        .single()

      if (initError) throw initError
      return NextResponse.json(defaultSettings)
    }

    return NextResponse.json(settings)
  } catch (err) {
    return apiFailure(err, "/api/settings", "Failed to load settings.")
  }
}

export async function PUT(request: NextRequest) {
  const { error: authError, business, role } = await requireBusinessUser(request)
  if (authError) return authError

  if (role !== "OWNER") {
    return NextResponse.json({ error: "Only the business owner can modify workspace notification settings" }, { status: 403 })
  }

  try {
    const adminDb = getSupabaseServiceRoleClient()
    const body = await request.json()

    // Map allowed keys for reminder_settings
    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    }

    if (body.whatsapp_enabled !== undefined) updates.whatsapp_enabled = body.whatsapp_enabled
    if (body.channel_whatsapp !== undefined) updates.whatsapp_enabled = body.channel_whatsapp
    if (body.email_enabled !== undefined) updates.email_enabled = body.email_enabled
    if (typeof body.channel_email === "boolean") {
      updates.email_enabled = body.channel_email
      updates.scheduled_email_opt_in = body.channel_email
    }
    if (typeof body.owner_overdue_alert === "boolean") updates.owner_overdue_alert = body.owner_overdue_alert
    if (body.before_due_days !== undefined) {
      if (!Array.isArray(body.before_due_days) || !body.before_due_days.every((day: number) => [1, 3, 7].includes(day))) {
        return NextResponse.json({ error: "Select 1, 3 or 7 days before the due date." }, { status: 400 })
      }
      updates.before_due_days = [...new Set(body.before_due_days)]
    }
    if (typeof body.owner_daily_summary === "boolean") updates.owner_daily_summary = body.owner_daily_summary
    for (const key of ["overdue_frequency_days", "max_reminders"]) {
      const value = body[key]
      if (value !== undefined && (!Number.isInteger(value) || value < 1 || value > 100)) {
        return NextResponse.json({ error: "Enter a whole number from 1 to 100." }, { status: 400 })
      }
    }
    if (body.sms_enabled !== undefined) updates.sms_enabled = body.sms_enabled
    if (body.auto_remind_on_due_date !== undefined) updates.auto_remind_on_due_date = body.auto_remind_on_due_date
    if (body.auto_remind_overdue !== undefined) updates.auto_remind_overdue = body.auto_remind_overdue
    if (body.overdue_frequency_days !== undefined) updates.overdue_frequency_days = Number(body.overdue_frequency_days)
    if (body.max_reminders !== undefined) updates.max_reminders = Number(body.max_reminders)
    if (body.send_time !== undefined) updates.send_time = body.send_time
    if (body.custom_message_template !== undefined) updates.custom_message_template = body.custom_message_template

    const { data: updatedSettings, error: updateError } = await adminDb
      .from("reminder_settings")
      .upsert({
        business_id: business.id,
        ...updates,
      }, { onConflict: "business_id" })
      .select()
      .single()

    if (updateError) throw updateError

    return NextResponse.json(updatedSettings)
  } catch (err) {
    return apiFailure(err, "/api/settings", "Failed to update settings.")
  }
}
