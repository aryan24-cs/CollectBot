import { apiFailure } from "@/lib/apiFailure"
import { taskSchema, validAssignee } from "@/lib/auth/taskValidation"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, employee, business } = await requireBusinessUser(request)
  if (error) return error

  try {
    const { id } = await params
    const result = taskSchema.partial().safeParse(await request.json().catch(() => null))
    if (!result.success || !Object.keys(result.data).length || !(await validAssignee(business.id, result.data.assignee_id))) {
      return NextResponse.json({ error: "Check the task details and workspace assignee." }, { status: 400 })
    }
    const body = result.data
    const { title, description, status, due_date, assignee_id } = body

    const adminDb = getSupabaseServiceRoleClient()

    // Verify task belongs to this business
    const { data: taskCheck } = await adminDb
      .from("tasks")
      .select("id, title, assignee_id")
      .eq("id", id)
      .eq("business_id", business.id)
      .maybeSingle()

    if (!taskCheck || (employee && taskCheck.assignee_id && taskCheck.assignee_id !== employee.id)) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 })
    }

    const updates: Record<string, string | null> = {}
    if (title !== undefined) updates.title = title
    if (description !== undefined) updates.description = description || null
    if (status !== undefined) {
      const validStatuses = ["todo", "in_progress", "completed"]
      updates.status = validStatuses.includes(status) ? status : "todo"
    }
    if (due_date !== undefined) updates.due_date = due_date || null
    if (assignee_id !== undefined) updates.assignee_id = assignee_id || null

    updates.updated_at = new Date().toISOString()

    const { data: task, error: updateError } = await adminDb
      .from("tasks")
      .update(updates)
      .eq("business_id", business.id)
      .eq("id", id)
      .or(taskCheck.assignee_id ? `assignee_id.eq.${taskCheck.assignee_id}` : "assignee_id.is.null")
      .select()
      .single()

    if (updateError) throw updateError

    return NextResponse.json({ success: true, task })
  } catch (err) {
    return apiFailure(err, "/api/tasks/[id]", "Failed to update task")
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, employee, business } = await requireBusinessUser(request)
  if (error) return error

  try {
    const { id } = await params
    const adminDb = getSupabaseServiceRoleClient()

    // Verify task belongs to this business
    const { data: taskCheck } = await adminDb
      .from("tasks")
      .select("id, title, assignee_id")
      .eq("id", id)
      .eq("business_id", business.id)
      .maybeSingle()

    if (!taskCheck || (employee && taskCheck.assignee_id && taskCheck.assignee_id !== employee.id)) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 })
    }

    const { error: deleteError } = await adminDb
      .from("tasks")
      .delete()
      .eq("business_id", business.id)
      .eq("id", id)
      .or(taskCheck.assignee_id ? `assignee_id.eq.${taskCheck.assignee_id}` : "assignee_id.is.null")
      .select("id").single()

    if (deleteError) throw deleteError

    // Log activity
    await adminDb.from("activity_logs").insert({
      business_id: business.id,
      type: "task_deleted",
      description: `Task "${taskCheck.title}" was permanently removed.`,
    })

    return NextResponse.json({ success: true })
  } catch (err) {
    return apiFailure(err, "/api/tasks/[id]", "Failed to delete task")
  }
}
