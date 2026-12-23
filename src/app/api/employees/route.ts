import { apiFailure } from "@/lib/apiFailure"
import { validEmployeeLinks } from "@/lib/auth/employeeLinks"
import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"

export async function GET(request: NextRequest) {
  const { error, business } = await requireBusinessUser(request)
  if (error) return error

  try {
    const supabase = getSupabaseServiceRoleClient()
    const [
      { data: employees, error: employeesError },
      { data: departments, error: departmentsError },
      { data: customRoles, error: customRolesError },
      { data: branches, error: branchesError },
    ] = await Promise.all([
      supabase
        .from("employees")
        .select("*, department:departments(id, name), custom_role:custom_roles(id, name), branch:branches(id, name)")
        .eq("business_id", business.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("departments")
        .select("*")
        .eq("business_id", business.id),
      supabase
        .from("custom_roles")
        .select("*")
        .eq("business_id", business.id),
      supabase
        .from("branches")
        .select("*")
        .eq("business_id", business.id),
    ])
    const readError = employeesError || departmentsError || customRolesError || branchesError
    if (readError) throw readError

    return NextResponse.json({ employees: employees || [], departments: departments || [], customRoles: customRoles || [], branches: branches || [] })
  } catch (err) {
    return apiFailure(err, "/api/employees", "Failed to load employees")
  }
}

export async function POST(request: NextRequest) {
  const { error, user, business, role } = await requireBusinessUser(request)
  if (error) return error

  // Only the business owner can invite or create employees
  if (role !== "OWNER") {
    return NextResponse.json({ error: "Only the business owner can invite or create employees" }, { status: 403 })
  }

  try {
    const body = await request.json()
    const { 
      email, 
      name, 
      phone, 
      designation, 
      employee_type, 
      status, 
      profile_picture_url, 
      notes,
      department_id,
      custom_role_id,
      branch_id,
      employee_id_code,
      permissions
    } = body
    if (!await validEmployeeLinks(business.id, department_id, custom_role_id, branch_id)) {
      return NextResponse.json({ error: "Choose a department, role and branch in this workspace." }, { status: 400 })
    }

    if (!z.email().safeParse(email).success || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Email and Name are required fields" }, { status: 400 })
    }

    const normalizedEmail = email.trim().toLowerCase()
    const adminDb = getSupabaseServiceRoleClient()

    // 1. Check if employee already exists in THIS business
    const { data: existingInThisBiz } = await adminDb
      .from("employees")
      .select("id, status")
      .eq("business_id", business.id)
      .eq("email", normalizedEmail)
      .maybeSingle()

    if (existingInThisBiz) {
      return NextResponse.json(
        { error: "An employee with this email already belongs to this business workspace." },
        { status: 400 }
      )
    }

    // 3. Insert employee record linked to current business
    const { data: employee, error: insertError } = await adminDb
      .from("employees")
      .insert({
        business_id: business.id,
        user_id: null,
        email: normalizedEmail,
        name: name.trim(),
        phone: phone || null,
        designation: designation || null,
        employee_type: employee_type || "FINANCE",
        status: status || "active",
        department_id: department_id || null,
        custom_role_id: custom_role_id || null,
        branch_id: branch_id || null,
      })
      .select()
      .single()

    if (insertError) throw insertError

    // If profile picture is provided, store in employee_profiles
    if (profile_picture_url) {
      await adminDb.from("employee_profiles").upsert({
        business_id: business.id,
        employee_id: employee.id,
        avatar_url: profile_picture_url,
      })
    }

    // 4. Save permissions overrides if provided
    if (permissions && Array.isArray(permissions) && permissions.length > 0) {
      const inserts = permissions.map((p: any) => ({
        employee_id: employee.id,
        category: p.category,
        action: p.action,
      }))
      await adminDb.from("employee_permissions").insert(inserts)
    }

    // 5. Log activity
    await adminDb.from("activity_logs").insert({
      business_id: business.id,
      type: "employee_created",
      description: `Added "${name}" as a ${employee_type || "FINANCE"} member in workspace.`,
      metadata: { employee_id: employee.id },
    })

    return NextResponse.json({ success: true, employee })
  } catch (err) {
    return apiFailure(err, "/api/employees", "Failed to create employee")
  }
}
