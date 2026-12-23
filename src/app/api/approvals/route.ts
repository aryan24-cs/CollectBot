import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"

export async function GET(request: NextRequest) {
  const { error, user, business } = await requireBusinessUser(request)
  if (error) return error

  try {
    const supabase = getSupabaseServiceRoleClient()

    const [
      { data: rows, error: rowsError },
      { data: employees, error: employeesError },
    ] = await Promise.all([
      supabase
        .from("approval_requests")
        .select("id, entity_type, entity_id, status, created_at, requester_id")
        .eq("business_id", business.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("employees")
        .select("id, name")
        .eq("business_id", business.id),
    ])
    const readError = rowsError || employeesError
    if (readError) throw readError

    const empMap = new Map((employees || []).map((e) => [e.id, e]))
    const requests = (rows || []).map((req) => ({
      ...req,
      requester: req.requester_id ? empMap.get(req.requester_id) || null : null,
      type: req.entity_type || "expense",
      target_id: req.entity_id,
    }))

    const ids = requests.filter(r => r.entity_type === "expense").map(r => r.entity_id)
    const targets = ids.length ? await supabase.from("expenses").select("id, category, amount, description, date").eq("business_id", business.id).in("id", ids) : { data: [], error: null }
    if (targets.error) throw new Error("Unable to load expense details")
    const byId = new Map(targets.data?.map(e => [e.id, e]))
    return NextResponse.json(requests.map(r => ({ ...r, targetDetails: r.entity_type === "expense" ? byId.get(r.entity_id) ?? null : null })))
  } catch (err) {
    return apiFailure(err, "/api/approvals", "Failed to load approvals")
  }
}

export async function POST(request: NextRequest) {
  const { error, user, business, employee, role } = await requireBusinessUser(request)
  if (error) return error

  // Security guard: Only OWNER or FINANCE members can authorize approvals
  if (role !== "OWNER" && role !== "FINANCE") {
    return NextResponse.json(
      { error: "Forbidden: Only workspace owners and finance members can approve or reject requests." },
      { status: 403 }
    )
  }

  try {
    const body = await request.json()
    const { approval_request_id, action, comment } = body

    if (!approval_request_id || !action || !["approve", "reject"].includes(action)) {
      return NextResponse.json({ error: "Missing or invalid required fields (approval_request_id, action)" }, { status: 400 })
    }

    const adminDb = getSupabaseServiceRoleClient()

    const statusValue = action === "approve" ? "approved" : "rejected"
    const { data, error: decisionError } = await adminDb.rpc("cb_decide", {
      p_business: business.id, p_actor: employee?.id ?? null, p_request: approval_request_id,
      p_status: statusValue, p_comment: comment || null,
    })
    if (decisionError) return NextResponse.json({ error: "Approval could not be saved" }, { status: 503 })
    if (!data) return NextResponse.json({ error: "Request missing or already processed" }, { status: 409 })
    return NextResponse.json({ success: true, status: statusValue })
  } catch (err) {
    return apiFailure(err, "/api/approvals", "Failed to process approval")
  }
}
