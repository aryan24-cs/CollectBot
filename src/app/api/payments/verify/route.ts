import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { workspaceGateway } from "@/lib/razorpay/workspace"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import crypto from "crypto"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { 
      razorpay_payment_id, 
      razorpay_payment_link_id, 
      razorpay_payment_link_reference_id,
      razorpay_payment_link_status,
      razorpay_signature, 
      invoice_id 
    } = body

    if (!invoice_id || typeof razorpay_payment_id !== "string" || !/^pay_[a-zA-Z0-9]+$/.test(razorpay_payment_id)
      || typeof razorpay_signature !== "string" || !/^[a-f0-9]{64}$/.test(razorpay_signature)
      || !razorpay_payment_link_id || razorpay_payment_link_status !== "paid") {
      return NextResponse.json({ error: "Missing required verification fields." }, { status: 400 })
    }

    const supabase = getSupabaseServiceRoleClient()

    // 1. Fetch Invoice
    const { data: invoice } = await supabase
      .from("invoices")
      .select("balance_due, business_id, payment_link_id")
      .in("status", ["sent", "viewed", "partial", "overdue"])
      .eq("id", invoice_id)
      .maybeSingle()

    if (!invoice || invoice.payment_link_id !== razorpay_payment_link_id) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 })
    }

    const { client, secret } = await workspaceGateway(invoice.business_id)
    const reference = razorpay_payment_link_reference_id || ""
    const expected = crypto.createHmac("sha256", secret)
      .update(`${invoice.payment_link_id}|${reference}|paid|${razorpay_payment_id}`).digest()
    if (!crypto.timingSafeEqual(Buffer.from(razorpay_signature, "hex"), expected)) {
      return NextResponse.json({ verified: false }, { status: 401 })
    }

    const payment = await client.payments.fetch(razorpay_payment_id)
    const isVerified = payment.status === "captured" && payment.currency === "INR"
      && Number(payment.amount) === Math.round(Number(invoice.balance_due) * 100)
      && payment.id === razorpay_payment_id
      && (!payment.notes?.invoice_id || payment.notes.invoice_id === invoice_id)

    if (!isVerified) return NextResponse.json({ verified: false }, { status: 422 })
    return NextResponse.json({ 
      verified: isVerified,
      details: {
        status: payment.status,
        amount: Number(payment.amount) / 100,
        method: payment.method,
      }
    })
  } catch (err) {
    return apiFailure(err, "/api/payments/verify", "Verification failed.")
  }
}
