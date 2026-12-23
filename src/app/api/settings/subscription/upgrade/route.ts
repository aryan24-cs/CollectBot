import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { requireBusinessUser } from "@/lib/auth/checkRole"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"

export async function POST(request: NextRequest) {
  try {
    const { business, error } = await requireBusinessUser(request)
    if (error) return error
    const { planName: rawPlanName } = await request.json()
    const planAliasMap: Record<string, string> = {
      solo: "starter",
      business: "pro",
      scale: "enterprise",
      free: "free",
      starter: "starter",
      pro: "pro",
      enterprise: "enterprise",
    }

    const planName = planAliasMap[(rawPlanName || "").toLowerCase().trim()]
    if (!planName) {
      return NextResponse.json({ error: "Invalid plan name" }, { status: 400 })
    }

    if (planName !== "free") return NextResponse.json({ error: "Paid upgrades require verified billing. Contact support." }, { status: 402 })
    const serviceClient = getSupabaseServiceRoleClient()

    // 2. Fetch the plan details
    const { data: planRecord } = await serviceClient
      .from("plans")
      .select("id, name")
      .eq("name", planName)
      .maybeSingle()

    if (!planRecord) {
      return NextResponse.json({ error: "Selected plan not found" }, { status: 404 })
    }

    // 3. Upsert/Update the subscription record
    const currentPeriodEnd = new Date()
    currentPeriodEnd.setDate(currentPeriodEnd.getDate() + 30)

    const { error: subError } = await serviceClient
      .from("subscriptions")
      .upsert({
        business_id: business.id,
        plan_name: planName,
        billing_cycle: "monthly",
        status: "active",
        current_period_start: new Date().toISOString(),
        current_period_end: currentPeriodEnd.toISOString(),
        updated_at: new Date().toISOString(),
      }, {
        onConflict: "business_id"
      })

    if (subError) throw subError

    // 4. Log activity
    await serviceClient.from("activity_logs").insert({
      business_id: business.id,
      type: "subscription_upgraded",
      description: `Plan upgraded to "${planName.toUpperCase()}".`,
      metadata: { plan_name: planName }
    })

    return NextResponse.json({ success: true, message: `Successfully upgraded to ${planName}` })
  } catch (err) {
    return apiFailure(err, "/api/settings/subscription/upgrade")
  }
}