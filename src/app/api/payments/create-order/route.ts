import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { checkRateLimit, getClientIp, buildRateLimitResponse } from "@/lib/security/rateLimit"

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request)
    const rateCheck = checkRateLimit(`order_create:${clientIp}`, {
      limit: 15,
      windowMs: 5 * 60 * 1000,
    })
    if (!rateCheck.allowed) {
      return buildRateLimitResponse(
        rateCheck.limit,
        rateCheck.remaining,
        rateCheck.retryAfterSeconds,
        "Payment order rate limit reached. Please wait before attempting another payment checkout."
      )
    }

    const { invoiceId, partialAmount } = await request.json()

    if (!invoiceId) {
      return NextResponse.json({ error: "Invoice ID is required" }, { status: 400 })
    }

    const adminDb = getSupabaseServiceRoleClient()

    // 1. Fetch invoice, client & business profile
    const { data: invoice, error: invError } = await adminDb
      .from("invoices")
      .select("*, client:clients(*), business:businesses(*)")
      .eq("id", invoiceId)
      .in("status", ["sent", "viewed", "partial", "overdue"])
      .maybeSingle()

    if (invError || !invoice) {
      return NextResponse.json({ error: "Invoice not found or invalid" }, { status: 404 })
    }

    if (invoice.status === "paid") {
      return NextResponse.json({ error: "Invoice is already paid in full" }, { status: 400 })
    }

    const business = invoice.business
    const client = invoice.client

    // Determine amount to charge (in INR paise for Razorpay)
    const amountToCharge = partialAmount ?? invoice.balance_due
    if (invoice.status === "cancelled" || !/^\d+(\.\d{1,2})?$/.test(String(amountToCharge)) ||
        Number(amountToCharge) <= 0 || Number(amountToCharge) > Number(invoice.balance_due)) {
      return NextResponse.json({ error: "Invalid payment amount or invoice status." }, { status: 400 })
    }
    const amountInPaise = Math.round(Number(amountToCharge) * 100)

    // 2. Fetch business's custom gateway configuration if available
    const { data: gateway, error: gatewayError } = await adminDb
      .from("payment_gateways")
      .select("key_id, key_secret, provider, is_enabled")
      .eq("business_id", business.id)
      .eq("provider", "razorpay")
      .maybeSingle()

    // Fallback to platform credentials if business hasn't configured custom keys
    const keyId = gateway ? gateway.key_id : process.env.RAZORPAY_KEY_ID
    const keySecret = gateway ? gateway.key_secret : process.env.RAZORPAY_KEY_SECRET
    if (gatewayError || (gateway && !gateway.is_enabled) || !keyId || !keySecret) return NextResponse.json({ error: "Payment gateway unavailable" }, { status: 503 })

    // Construct Razorpay Order Payload
    const orderData = {
      amount: amountInPaise,
      currency: "INR",
      receipt: `RCPT_${invoice.invoice_number}_${Date.now().toString().slice(-6)}`,
      notes: {
        invoice_id: invoice.id,
        invoice_number: invoice.invoice_number,
        business_id: business.id,
        client_name: client?.name || "Valued Client",
      }
    }

    // Call Razorpay API
    const authHeader = "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64")
    const razorpayRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": authHeader
      },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify(orderData)
    })

    if (!razorpayRes.ok) {
      return NextResponse.json({ error: "Payment provider rejected the order." }, { status: 502 })
    }

    const order = await razorpayRes.json()

    // Log payment attempt event in portal history
    await adminDb.from("client_portal_events").insert({
      business_id: business.id,
      invoice_id: invoice.id,
      event_type: "pay_click",
      metadata: { order_id: order.id, amount: amountToCharge }
    })

    return NextResponse.json({
      orderId: order.id,
      amount: amountToCharge,
      currency: "INR",
      keyId,
      businessName: business.name,
      invoiceNumber: invoice.invoice_number,
      clientName: client?.name || "Client",
    })
  } catch (err) {
    return apiFailure(err, "/api/payments/create-order", "Failed to create payment order")
  }
}
