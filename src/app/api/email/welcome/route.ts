import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import getSupabaseServerClient from "@/lib/supabase/server"
import { sendWelcomeEmail } from "@/lib/email/send"

export async function POST(request: NextRequest) {
  try {
    const { email, name } = await request.json()
    const { data: { user } } = await (await getSupabaseServerClient()).auth.getUser()
    if (!user?.email_confirmed_at || user.email !== email) return NextResponse.json({ error: "Confirm your email first" }, { status: 403 })
    if (!email || !name) {
      return NextResponse.json({ error: "Email and name are required" }, { status: 400 })
    }

    await sendWelcomeEmail({ to: email, ownerName: name })
    return NextResponse.json({ success: true, message: "Welcome email sent" })
  } catch (err) {
    return apiFailure(err, "/api/email/welcome")
  }
}