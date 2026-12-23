import { NextRequest, NextResponse } from "next/server"
import { requireBusinessUser } from "@/lib/auth/checkRole"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"

export async function GET(request: NextRequest) {
  const { business, user, employee, error } = await requireBusinessUser(request)
  if (error) return error
  let query = getSupabaseServiceRoleClient().from("notifications")
    .select("id,title,message,created_at").eq("business_id", business.id)
    .or(`user_id.is.null,user_id.eq.${user.id}`)
  query = employee ? query.or(`employee_id.is.null,employee_id.eq.${employee.id}`) : query.is("employee_id", null)
  const result = await query.order("created_at", { ascending: false }).limit(20)
  if (result.error) return NextResponse.json({ error: "Notifications unavailable" }, { status: 503 })
  return NextResponse.json(result.data)
}
