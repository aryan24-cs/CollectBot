import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"

export async function GET(request: NextRequest) {
  const { error, user, business, role } = await requireBusinessUser(request)
  if (error) return error

  // Security guard: Only OWNER and MARKETING can access marketing campaigns
  if (role !== "OWNER" && role !== "MARKETING") {
    return NextResponse.json({ error: "Access denied: Marketing scope only." }, { status: 403 })
  }

  try {
    const supabase = getSupabaseServiceRoleClient()
    const { data: campaigns, error: fetchError } = await supabase
      .from("marketing_campaigns")
      .select("id, name, type, subject, content, scheduled_at, sent_at, status, total_recipients, delivered_count, clicked_count, revenue_generated, created_at")
      .eq("business_id", business.id)
      .order("created_at", { ascending: false })

    if (fetchError) throw fetchError

    return NextResponse.json({ campaigns })
  } catch (err) {
    return apiFailure(err, "/api/marketing/campaigns", "Failed to load campaigns.")
  }
}

export async function POST(request: NextRequest) {
  const { error, user, business, role } = await requireBusinessUser(request)
  if (error) return error

  // Security guard: Only OWNER and MARKETING can manage marketing campaigns
  if (role !== "OWNER" && role !== "MARKETING") {
    return NextResponse.json({ error: "Access denied: Marketing scope only." }, { status: 403 })
  }

  try {
    const body = await request.json()
    const { name, type, subject, content, scheduled_at } = body

    if (!name || !type || !content) {
      return NextResponse.json({ error: "Name, type, and content are required." }, { status: 400 })
    }

    const adminDb = getSupabaseServiceRoleClient()

    // Create marketing campaign record aligned with schema
    const { data: campaign, error: insertError } = await adminDb
      .from("marketing_campaigns")
      .insert({
        business_id: business.id,
        name,
        type,
        status: "draft",
        subject: subject || null,
        content,
        scheduled_at: scheduled_at ? new Date(scheduled_at).toISOString() : null,
        sent_at: null,
      })
      .select()
      .single()

    if (insertError) throw insertError

    // Log general activity
    await adminDb.from("activity_logs").insert({
      business_id: business.id,
      type: "campaign_saved",
      description: `Campaign "${name}" (${type}) saved by ${role.toLowerCase()}.`,
      metadata: { campaign_id: campaign.id, type },
    })

    return NextResponse.json({ success: true, campaign }, { status: 201 })
  } catch (err) {
    return apiFailure(err, "/api/marketing/campaigns", "Failed to create campaign.")
  }
}
