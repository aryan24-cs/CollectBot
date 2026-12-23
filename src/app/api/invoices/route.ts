import { pageRange, readWorkspace } from "@/lib/auth/readRequest"
import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"
import { invoiceSchema } from "@/lib/validations/invoice"

export async function POST(request: NextRequest) {
  const { error: authError, business } = await requireBusinessUser(request)
  if (authError) return authError

  try {
    const adminDb = getSupabaseServiceRoleClient()

    const body = await request.json()
    const validation = invoiceSchema.safeParse(body)

    if (!validation.success) {
      return NextResponse.json({ error: validation.error.format() }, { status: 400 })
    }

    const { data, error } = await adminDb.rpc("cb_invoice", {
      p_business: business.id, p_id: null, p_data: validation.data,
    })
    if (error?.code === "23505") return NextResponse.json({ error: "Invoice number already exists." }, { status: 409 })
    if (error?.code === "22023") return NextResponse.json({ error: "Check the client, amount and invoice status." }, { status: 400 })
    if (error || !data) throw new Error("Invoice could not be saved")
    return NextResponse.json(data)
  } catch (err) {
    return apiFailure(err, "/api/invoices")
  }
}

export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const range = pageRange(params)
  if (!range) return NextResponse.json({error:"Invalid invoice page"}, {status:400})
  return readWorkspace(request, "cb_invoice_page", {
    ...range, p_status: params.get("status") || "all", p_today: new Date().toISOString().slice(0, 10),
    p_search: (params.get("search") || "").trim().slice(0,120),
  })
}
