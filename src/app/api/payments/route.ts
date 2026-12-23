import { NextRequest, NextResponse } from "next/server"
import { requireBusinessUser } from "@/lib/auth/checkRole"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { POST as record } from "../invoices/[id]/mark-paid/route"
import { z } from "zod"

export async function GET(request: NextRequest) {
  const { error, business } = await requireBusinessUser(request)
  if (error) return error
  const page = z.coerce.number().int().min(1).max(100000).safeParse(request.nextUrl.searchParams.get("page") ?? 1)
  if (!page.success) return NextResponse.json({ error: "Invalid page" }, { status: 400 })
  const offset = (page.data - 1) * 50
  const result = await getSupabaseServiceRoleClient().from("payments").select("*", { count: "exact" })
    .eq("business_id", business.id).order("payment_date", { ascending: false }).order("id").range(offset, offset + 49)
  if (result.error) return NextResponse.json({ error: "Unable to load payments" }, { status: 503 })
  return NextResponse.json({ payments: result.data, total: result.count, page: page.data })
}

export async function POST(request: NextRequest) {
  const body = await request.clone().json().catch(() => null)
  const invoice = z.uuid().safeParse(body?.invoice_id)
  if (!invoice.success) return NextResponse.json({ error: "Invoice ID required" }, { status: 400 })
  return record(request, { params: Promise.resolve({ id: invoice.data }) })
}
