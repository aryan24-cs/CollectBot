import { apiFailure } from "@/lib/apiFailure"
import { validEmployeeLinks } from "@/lib/auth/employeeLinks"
import { transporter } from "@/lib/email/client"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, user, business, role } = await requireBusinessUser(request)
  if (error) return error

  if (role !== "OWNER") {
    return NextResponse.json({ error: "Only the business owner can update employee records" }, { status: 403 })
  }

  try {
    const { id } = await params
    const body = await request.json()
    const { 
      name, 
      phone, 
      department_id, 
      custom_role_id, 
      employee_id_code, 
      branch_id, 
      status, 
      permissions,
      designation,
      employee_type,
      notes,
      profile_picture_url,
      new_password
    } = body
    if (!await validEmployeeLinks(business.id, department_id, custom_role_id, branch_id)) {
      return NextResponse.json({ error: "Choose a department, role and branch in this workspace." }, { status: 400 })
    }

    const adminDb = getSupabaseServiceRoleClient()

    // Verify employee belongs to this business
    const { data: employeeCheck } = await adminDb
      .from("employees")
      .select("id, name, email, user_id")
      .eq("id", id)
      .eq("business_id", business.id)
      .maybeSingle()

    if (!employeeCheck) {
      return NextResponse.json({ error: "Employee not found in this business" }, { status: 404 })
    }

    if (body.send_recovery === true) {
      const link = new URL("/forgot-password", process.env.NEXT_PUBLIC_APP_URL || "https://collectbot.vercel.app")
      const result = await transporter.sendMail({
        from: process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER,
        to: employeeCheck.email, subject: "CollectBot account recovery",
        text: "Your workspace owner requested password recovery instructions. To reset your password, open " + link.href + " in your browser. Ignore this message if you do not need to reset your password.",
      })
      if (!result.accepted.length) throw new Error("Recovery email was not accepted")
      return NextResponse.json({ success: true })
    }
    if (new_password) return NextResponse.json({ error: "Use account recovery to reset a password." }, { status: 403 })

    const updates: any = {}
    if (name !== undefined) updates.name = name
    if (phone !== undefined) updates.phone = phone || null
    if (department_id !== undefined) updates.department_id = department_id || null
    if (custom_role_id !== undefined) updates.custom_role_id = custom_role_id || null
    if (branch_id !== undefined) updates.branch_id = branch_id || null
    if (status !== undefined && ["active", "inactive", "suspended"].includes(status)) updates.status = status
    if (designation !== undefined) updates.designation = designation || null
    if (employee_type !== undefined && ["FINANCE", "SALES", "MARKETING"].includes(employee_type)) updates.employee_type = employee_type

    updates.updated_at = new Date().toISOString()

    const { data: employee, error: updateError } = await adminDb
      .from("employees")
      .update(updates)
      .eq("id", id)
      .eq("business_id", business.id)
      .select()
      .single()

    if (updateError) throw updateError

    if (profile_picture_url) {
      await adminDb.from("employee_profiles").upsert({
        business_id: business.id,
        employee_id: id,
        avatar_url: profile_picture_url,
      })
    }

    // Sync direct overrides if provided
    if (permissions !== undefined && Array.isArray(permissions)) {
      await adminDb
        .from("employee_permissions")
        .delete()
        .eq("employee_id", id)

      if (permissions.length > 0) {
        const inserts = permissions.map((p: any) => ({
          employee_id: id,
          category: p.category,
          action: p.action,
        }))
        const { error: insError } = await adminDb
          .from("employee_permissions")
          .insert(inserts)
        if (insError) throw insError
      }
    }

    // Log activity
    await adminDb.from("activity_logs").insert({
      business_id: business.id,
      type: "employee_updated",
      description: `Updated employee profile details for "${employee.name}".`,
      metadata: { employee_id: id, updates },
    })

    return NextResponse.json({ success: true, employee })
  } catch (err) {
    return apiFailure(err, "/api/employees/[id]", "Failed to update employee")
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, business, role } = await requireBusinessUser(request)
  if (error) return error

  // Only the business owner can remove employees
  if (role !== "OWNER") {
    return NextResponse.json({ error: "Only the business owner can remove employees from this workspace" }, { status: 403 })
  }

  try {
    const { id } = await params
    const adminDb = getSupabaseServiceRoleClient()

    // Verify employee belongs to this business
    const { data: employeeCheck } = await adminDb
      .from("employees")
      .select("id, name, user_id")
      .eq("id", id)
      .eq("business_id", business.id)
      .maybeSingle()

    if (!employeeCheck) {
      return NextResponse.json({ error: "Employee not found in this workspace" }, { status: 404 })
    }

    // Safely remove employee membership ONLY for this business.
    // NEVER delete the global auth user (user may belong to other business workspaces).
    const { error: deleteError } = await adminDb
      .from("employees")
      .delete()
      .eq("id", id)
      .eq("business_id", business.id)

    if (deleteError) throw deleteError

    // Log activity
    await adminDb.from("activity_logs").insert({
      business_id: business.id,
      type: "employee_deleted",
      description: `Removed "${employeeCheck.name}" from workspace.`,
      metadata: { employee_id: id },
    })

    return NextResponse.json({ success: true, message: "Employee removed from workspace successfully" })
  } catch (err) {
    return apiFailure(err, "/api/employees/[id]", "Failed to delete employee")
  }
}
