import { publicSupabaseConfig } from "@/lib/supabase/config"
import { createChunks, stringToBase64URL } from "@supabase/ssr"
import { z } from "zod"
import { NextResponse, type NextRequest } from "next/server"
import { consumeDesktopAuthTicket } from "@/lib/auth/desktopTickets"
import { checkRateLimit, getClientIp, buildRateLimitResponse } from "@/lib/security/rateLimit"

function getSupabaseCookieName(): string {
  const { rawUrl } = publicSupabaseConfig()
  return `sb-${new URL(rawUrl).hostname.split(".")[0]}-auth-token`
}

export async function POST(request: NextRequest) {
  const clientIp = getClientIp(request)
  const rateCheck = checkRateLimit(`desktop_exchange:${clientIp}`, { limit: 60, windowMs: 60 * 1000 })
  if (!rateCheck.allowed) {
    return buildRateLimitResponse(rateCheck.limit, rateCheck.remaining, rateCheck.retryAfterSeconds)
  }

  try {
    const key = z.string().regex(/^[a-f0-9]{64}$/)
    const body = z.object({ ticket: key, verifier: key }).safeParse(await request.json().catch(() => null))
    if (!body.success) return NextResponse.json({ error: "Invalid sign-in request." }, { status: 400 })
    const sessionData = await consumeDesktopAuthTicket(body.data.ticket, body.data.verifier)

    if (!sessionData) {
      return NextResponse.json(
        { error: "Invalid, expired, or previously redeemed authentication ticket." },
        { status: 401 }
      )
    }

    const { session, activeBusinessId, destination } = sessionData
    const cookieName = getSupabaseCookieName()

    if (!session?.access_token || !session?.refresh_token) throw new Error("Missing session")
    const cookies = createChunks(cookieName, "base64-" + stringToBase64URL(JSON.stringify(session)))
    return NextResponse.json({ destination, activeBusinessId, cookies }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return NextResponse.json({ error: "Failed to exchange ticket." }, { status: 500 })
  }
}
