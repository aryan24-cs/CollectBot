import { apiFailure } from "@/lib/apiFailure"
import { taskSchema, validAssignee } from "@/lib/auth/taskValidation"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"

export async function GET(request: NextRequest) {
  const { error, user, business, employee } = await requireBusinessUser(request)
  if (error) return error

  try {
    const supabase = getSupabaseServiceRoleClient()

    let query = supabase
      .from("tasks")
      .select("id, title, description, status, due_date, assignee_id, created_at")
      .eq("business_id", business.id)

    // For employees, show tasks assigned to them or unassigned
    if (employee) {
      query = query.or(`assignee_id.eq.${employee.id},assignee_id.is.null`)
    }

    const [
      { data: rawTasks, error: rawTasksError },
      { data: employees, error: employeesError },
    ] = await Promise.all([
      query.order("created_at", { ascending: false }),
      supabase
        .from("employees")
        .select("id, name")
        .eq("business_id", business.id)
        .eq("status", "active"),
    ])
    const readError = rawTasksError || employeesError
    if (readError) throw readError

    const empMap = new Map((employees || []).map((e) => [e.id, e]))
    const tasks = (rawTasks || []).map((t) => ({
      ...t,
      assignee: t.assignee_id ? empMap.get(t.assignee_id) || null : null,
    }))

    return NextResponse.json({ tasks: tasks || [], employees: employees || [] })
  } catch (err) {
    return apiFailure(err, "/api/tasks", "Failed to load tasks")
  }
}

export async function POST(request: NextRequest) {
  const { error, user, business, employee } = await requireBusinessUser(request)
  if (error) return error

  try {
    const result = taskSchema.safeParse(await request.json().catch(() => null))
    if (!result.success || !Object.keys(result.data).length || !(await validAssignee(business.id, result.data.assignee_id))) {
      return NextResponse.json({ error: "Check the task details and workspace assignee." }, { status: 400 })
    }
    const body = result.data
    const { title, description, status, due_date, assignee_id } = body

    if (!title) {
      return NextResponse.json({ error: "Missing required fields: title" }, { status: 400 })
    }

    const adminDb = getSupabaseServiceRoleClient()

    const validStatuses = ["todo", "in_progress", "completed"]
    const taskStatus = status && validStatuses.includes(status) ? status : "todo"

    const { data: task, error: insertError } = await adminDb
      .from("tasks")
      .insert({
        business_id: business.id,
        assignee_id: assignee_id || employee?.id || null,
        title,
        description: description || null,
        status: taskStatus,
        due_date: due_date || null,
      })
      .select()
      .single()

    if (insertError) throw insertError

    // Log activity
    await adminDb.from("activity_logs").insert({
      business_id: business.id,
      type: "task_created",
      description: `Task "${title}" created.`,
      metadata: { task_id: task.id },
    })

    return NextResponse.json({ success: true, task }, { status: 201 })
  } catch (err) {
    return apiFailure(err, "/api/tasks", "Failed to create task")
  }
}
