import { z } from "zod"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"

export const taskSchema = z.object({
  title: z.string().trim().min(1).max(300),
  description: z.string().max(8000).nullish(),
  due_date: z.union([z.iso.date(), z.iso.datetime({ offset: true }), z.literal("")]).nullish(),
  status: z.enum(["todo", "in_progress", "completed"]).optional(),
  assignee_id: z.uuid().nullish(),
})

export async function validAssignee(businessId: string, assigneeId?: string | null) {
  if (!assigneeId) return true
  const { data, error } = await getSupabaseServiceRoleClient().from("employees")
    .select("id").eq("business_id", businessId).eq("id", assigneeId)
    .eq("status", "active").is("deleted_at", null).maybeSingle()
  return !error && !!data
}
