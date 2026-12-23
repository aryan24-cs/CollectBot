import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { checkRateLimit, getClientIp, buildRateLimitResponse } from "@/lib/security/rateLimit"
import { verifyAntiBot } from "@/lib/security/antiBot"

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ invoiceId: string }> }
) {
  try {
    const { invoiceId } = await params
    const clientIp = getClientIp(request)

    // 1. Rate Limiting: max 5 queries per 10 minutes per IP/invoice
    const rateCheck = checkRateLimit(`portal_query:${clientIp}:${invoiceId}`, {
      limit: 5,
      windowMs: 10 * 60 * 1000,
    })
    if (!rateCheck.allowed) {
      return buildRateLimitResponse(
        rateCheck.limit,
        rateCheck.remaining,
        rateCheck.retryAfterSeconds,
        "Too many inquiries submitted. Please wait before submitting another query."
      )
    }

    const body = await request.json()
    const { message, email, phone, website_trap, rendered_at } = body

    // 2. Anti-Bot Defense
    const botCheck = verifyAntiBot({ website_trap, rendered_at })
    if (!botCheck.isHuman) {
      return NextResponse.json({ error: "Invalid submission." }, { status: 400 })
    }

    if (!message || typeof message !== "string" || message.trim().length === 0) {
      return NextResponse.json({ error: "Query message is required." }, { status: 400 })
    }

    if (message.length > 2000) {
      return NextResponse.json({ error: "Query message exceeds 2,000 character limit." }, { status: 400 })
    }

    const adminDb = getSupabaseServiceRoleClient()

    // Verify invoice
    const { data: invoice } = await adminDb
      .from("invoices")
      .select("id, business_id, client_id, invoice_number")
      .eq("id", invoiceId)
      .in("status", ["sent", "viewed", "partial", "overdue", "paid"])
      .maybeSingle()

    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 })
    }

    // Insert query into client_portal_queries
    const { data: query, error: insertErr } = await adminDb
      .from("client_portal_queries")
      .insert({
        business_id: invoice.business_id,
        invoice_id: invoice.id,
        client_id: invoice.client_id || null,
        message: message.trim(),
        status: "open"
      })
      .select()
      .single()

    if (insertErr) throw insertErr

    // Log client portal query event
    await adminDb.from("client_portal_events").insert({
      business_id: invoice.business_id,
      invoice_id: invoice.id,
      event_type: "query_raised",
      metadata: { message: message.trim(), email, phone }
    })

    // Log workspace activity
    await adminDb.from("activity_logs").insert({
      business_id: invoice.business_id,
      type: "client_query_raised",
      description: `Client raised a query for Invoice "${invoice.invoice_number}": "${message.trim().slice(0, 60)}..."`
    })

    // Create workspace notification
    await adminDb.from("notifications").insert({
      business_id: invoice.business_id,
      title: "New Client Query",
      message: `Query received for Invoice #${invoice.invoice_number}: ${message.trim().slice(0, 50)}...`,
      is_read: false
    })

    return NextResponse.json({ success: true, query }, { status: 201 })
  } catch (err) {
    return apiFailure(err, "/api/pay/[invoiceId]/query", "Failed to submit query.")
  }
}
