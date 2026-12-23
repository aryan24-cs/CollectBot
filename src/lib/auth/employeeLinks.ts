import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { z } from "zod"

export async function validEmployeeLinks(business: string, department: unknown, role: unknown, branch: unknown) {
  const db = getSupabaseServiceRoleClient()
  const checks = await Promise.all([["departments", department], ["custom_roles", role], ["branches", branch]].map(async ([table, id]) => {
    if (id == null || id === "") return true
    const parsed = z.uuid().safeParse(id)
    if (!parsed.success) return false
    const { data, error } = await db.from(String(table)).select("id").eq("id", parsed.data).eq("business_id", business).maybeSingle()
    return !error && !!data
  }))
  return checks.every(Boolean)
}
