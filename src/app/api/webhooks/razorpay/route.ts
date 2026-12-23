import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { verifyWebhookSignature } from "@/lib/razorpay/verifyWebhook"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"

const references = z.object({ business_id: z.uuid(), invoice_id: z.uuid() })
const captured = z.object({
  id: z.string().regex(/^pay_[a-zA-Z0-9]+$/),
  order_id: z.string().nullable().optional(),
  currency: z.literal("INR"),
  status: z.literal("captured"),
  amount: z.number().int().positive(),
})

export async function POST(request: NextRequest) {
  const signature = request.headers.get("x-razorpay-signature")
  if (!signature || !/^[a-f0-9]{64}$/.test(signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
  }
  const body = await request.text()
  let event
  try { event = JSON.parse(body) } catch {
    return NextResponse.json({ error: "Malformed payload" }, { status: 400 })
  }
  const payment = event?.payload?.payment?.entity
  const refs = [payment, event?.payload?.payment_link?.entity, event?.payload?.order?.entity]
    .map(entity => references.safeParse(entity?.notes)).find(r => r.success)?.data
  const db = getSupabaseServiceRoleClient()
  let secret = process.env.RAZORPAY_WEBHOOK_SECRET
  if (refs) {
    const { data, error } = await db.from("payment_gateways").select("webhook_secret,is_enabled")
      .eq("business_id", refs.business_id).eq("provider", "razorpay").maybeSingle()
    if (error) return NextResponse.json({ error: "Gateway unavailable" }, { status: 503 })
    if (data) secret = data.is_enabled ? data.webhook_secret : undefined
  }
  if (!secret || !verifyWebhookSignature({ body, signature, secret })) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
  }
  if (!["payment.captured", "order.paid", "payment_link.paid"].includes(event?.event)) {
    return NextResponse.json({ status: "ignored" })
  }
  const parsed = captured.safeParse(payment)
  if (!refs || !parsed.success) return NextResponse.json({ error: "Missing invoice or captured INR payment" }, { status: 422 })
  const p = parsed.data
  const { data, error } = await db.rpc("cb_record_payment", {
    p_business: refs.business_id, p_invoice: refs.invoice_id, p_amount: p.amount / 100,
    p_mode: "razorpay", p_date: new Date().toISOString().slice(0,10),
    p_notes: "Razorpay settlement", p_provider: p.id, p_order: p.order_id ?? null,
  })
  if (error || !data) return NextResponse.json({ error: "Settlement failed" }, { status: error?.code === "22023" ? 422 : 503 })
  return NextResponse.json({ received: true, status: data.duplicate ? "already_processed" : data.invoice.status })
}
