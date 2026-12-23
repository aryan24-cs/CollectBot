import { NextRequest, NextResponse } from "next/server"
import getSupabaseServerClient from "@/lib/supabase/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { z } from "zod"
import { checkRateLimit, getClientIp, buildRateLimitResponse } from "@/lib/security/rateLimit"

export async function POST(request: NextRequest) {
  const rate = checkRateLimit("join:" + getClientIp(request), { limit: 5, windowMs: 60000 })
  if (!rate.allowed) return buildRateLimitResponse(rate.limit, rate.remaining, rate.retryAfterSeconds)
  const parsed = z.object({ email: z.email(), password: z.string().min(6), name: z.string().trim().min(2), business_id: z.uuid() }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Invalid invitation details" }, { status: 400 })
  const { email, password, name, business_id } = parsed.data
  const { data } = await getSupabaseServiceRoleClient().from("employees").select("id")
    .eq("business_id", business_id).eq("email", email.toLowerCase()).eq("status", "active").is("user_id", null).is("deleted_at", null).maybeSingle()
  if (!data) return NextResponse.json({ error: "Invitation unavailable. Sign in if you already have an account." }, { status: 404 })
  const client = await getSupabaseServerClient()
  const { error } = await client.auth.signUp({ email, password, options: { data: { full_name: name } } })
  if (error) return NextResponse.json({ error: "Sign-up failed. Try signing in or request a new invitation." }, { status: 400 })
  return NextResponse.json({ message: "Check your email to confirm your account, then sign in." })
}
