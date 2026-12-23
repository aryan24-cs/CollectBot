import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authError, business } = await requireBusinessUser(request)
  if (authError) return authError

  try {
    const { id } = await params
    const { data, error } = await getSupabaseServiceRoleClient().rpc("cb_retire_invoice", {
      p_business: business.id, p_invoice: id, p_delete: false,
    })
    if (error) throw new Error("Cancellation failed")
    if (!data) return NextResponse.json({ error: "This invoice cannot be cancelled" }, { status: 409 })
    return NextResponse.json({ success: true, invoice: data })
  } catch (err) {
    return apiFailure(err, "/api/invoices/[id]/cancel")
  }
}
