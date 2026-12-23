import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ invoiceId: string }> }
) {
  try {
    const { invoiceId } = await params
    if (!invoiceId) {
      return NextResponse.json({ error: "Invoice ID is required" }, { status: 400 })
    }

    const supabase = getSupabaseServiceRoleClient()

    const { data: invoice, error: fetchError } = await supabase
      .from("invoices")
      .select(`
        invoice_number, status, total, paid_at,
        client:clients(name), business:businesses(name)
      `)
      .eq("id", invoiceId)
      .in("status", ["sent", "viewed", "partial", "overdue", "paid"])
      .maybeSingle()

    if (fetchError || !invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
    }

    return NextResponse.json(invoice, { headers: { "Cache-Control": "private, no-store" } })
  } catch (err) {
    return apiFailure(err, "/api/pay/[invoiceId]", "Failed to fetch invoice")
  }
}

