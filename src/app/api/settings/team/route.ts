import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"
import { checkPlanLimit } from "@/lib/billing/planLimits"
import { z } from "zod"
import { transporter } from "@/lib/email/client"

export async function GET(request: NextRequest) {
  const { error: authErr, business } = await requireBusinessUser(request)
  if (authErr) return authErr

  try {
    const supabase = getSupabaseServiceRoleClient()
    const { data: employees, error } = await supabase
      .from("employees")
      .select("id, name, email, employee_type, designation, status, created_at")
      .eq("business_id", business.id)
      .neq("status", "inactive")
      .order("created_at", { ascending: false })

    if (error) throw error

    const team = (employees || []).map((e) => ({
      id: e.id,
      email: e.email,
      name: e.name,
      role: (e.employee_type || "FINANCE").toLowerCase(),
      designation: e.designation,
      status: e.status,
      created_at: e.created_at,
    }))

    return NextResponse.json(team)
  } catch (err) {
    return apiFailure(err, "/api/settings/team", "Failed to load team roster.")
  }
}

export async function POST(request: NextRequest) {
  const { error: authErr, business } = await requireBusinessUser(request)
  if (authErr) return authErr

  try {
    const supabase = getSupabaseServiceRoleClient()

    // Enforce subscription plan limits
    const limitCheck = await checkPlanLimit(business.id, "add_team_member")
    if (!limitCheck.allowed) {
      return NextResponse.json(
        { error: limitCheck.message || "Plan limit reached. Please upgrade your subscription." },
        { status: 403 }
      )
    }

    const body = await request.json()
    const { email, role, name } = body

    if (!z.email().safeParse(email).success) {
      return NextResponse.json({ error: "Email is required." }, { status: 400 })
    }

    const normalizedEmail = email.toLowerCase().trim()
    const normalizedRole = (role || "finance").toUpperCase()
    const employeeType = ["FINANCE", "SALES", "MARKETING"].includes(normalizedRole)
      ? normalizedRole
      : "FINANCE"

    // Check if team member is already invited or exists in this workspace
    const { data: existing } = await supabase
      .from("employees")
      .select("id")
      .eq("business_id", business.id)
      .eq("email", normalizedEmail)
      .maybeSingle()

    if (existing) {
      return NextResponse.json({ error: "User is already invited or a member of the team." }, { status: 400 })
    }

    // Create employee record in employees table
    const { data: newMember, error: insertErr } = await supabase
      .from("employees")
      .insert({
        business_id: business.id,
        email: normalizedEmail,
        name: name || normalizedEmail.split("@")[0],
        employee_type: employeeType,
        status: "active",
      })
      .select()
      .single()

    if (insertErr) throw insertErr

    // Send Invite Email via Nodemailer
    const inviteLink = new URL("/join", process.env.NEXT_PUBLIC_APP_URL || "https://collectbot.vercel.app")
    inviteLink.searchParams.set("email", normalizedEmail)
    inviteLink.searchParams.set("biz_id", business.id)
    const FROM_EMAIL = process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER || "CollectBot <billing@yourdomain.com>"
    
    const sent = await transporter.sendMail({
      from: FROM_EMAIL,
      to: email,
      subject: `✉️ Invitation to join ${business.name} on CollectBot`,
      html: `
        <div style="font-family: sans-serif; padding: 20px; line-height: 1.5; color: #1e293b;">
          <h2 style="color: #6366f1; margin-top: 0;">✉️ Team Invitation</h2>
          <p>Hello,</p>
          <p>You have been invited to join the team for <strong>${String(business.name).replace(/[<>&]/g, "")}</strong> on CollectBot as a <strong>${employeeType}</strong>.</p>
          
          <div style="margin: 20px 0;">
            <a href="${inviteLink}" style="background-color: #6366f1; color: white; padding: 10px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">
              Accept Invitation
            </a>
          </div>
          
          <p style="font-size: 12px; color: #64748b;">If you do not accept this invitation, you can ignore this email. Already registered? Sign in with the invited email.</p>
          <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
          <span style="font-size: 11px; color: #94a3b8;">Sent automatically via CollectBot.</span>
        </div>
      `,
    }).catch(() => null)
    if (!sent?.accepted.length) return NextResponse.json({ error: "Member added, but delivery failed. They can sign in using the invited email." }, { status: 502 })
    return NextResponse.json(newMember)
  } catch (err) {
    return apiFailure(err, "/api/settings/team", "Failed to process invitation.")
  }
}

export async function DELETE(request: NextRequest) {
  const { error: authErr, business } = await requireBusinessUser(request)
  if (authErr) return authErr

  try {
    const supabase = getSupabaseServiceRoleClient()

    const { searchParams } = new URL(request.url)
    const memberId = searchParams.get("id")

    if (!memberId) {
      return NextResponse.json({ error: "Member ID is required." }, { status: 400 })
    }

    const { error: deleteErr } = await supabase
      .from("employees")
      .update({ status: "inactive" })
      .eq("id", memberId)
      .eq("business_id", business.id)

      .select("id").single()
    if (deleteErr) throw deleteErr

    return NextResponse.json({ success: true, message: "Member removed successfully." })
  } catch (err) {
    return apiFailure(err, "/api/settings/team", "Failed to delete team member.")
  }
}
