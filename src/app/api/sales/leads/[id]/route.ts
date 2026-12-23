import { apiFailure } from "@/lib/apiFailure"
import { validAssignee } from "@/lib/auth/taskValidation"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, user, business, employee, role } = await requireBusinessUser(request)
  if (error) return error

  // Security guard: Only OWNER and SALES can edit leads
  if (role !== "OWNER" && role !== "SALES") {
    return NextResponse.json({ error: "Access denied: Sales CRM scope only." }, { status: 403 })
  }

  try {
    const { id } = await params
    const body = await request.json()
    if (!await validAssignee(business.id, body.assigned_to)) {
      return NextResponse.json({ error: "Choose an active workspace assignee" }, { status: 400 })
    }
    const { name, email, phone, company, source, value, assigned_to, status, notes } = body

    const adminDb = getSupabaseServiceRoleClient()

    // Verify lead belongs to business
    const { data: existingLead, error: leadError } = await adminDb
      .from("sales_leads")
      .select("id, status")
      .eq("id", id)
      .eq("business_id", business.id)
      .maybeSingle()

    if (!existingLead) {
      return NextResponse.json({ error: "CRM lead not found." }, { status: 404 })
    }

    const updates: any = {}
    if (name !== undefined) updates.name = name
    if (email !== undefined) updates.email = email || null
    if (phone !== undefined) updates.phone = phone || null
    if (company !== undefined) updates.company = company || null
    if (source !== undefined) updates.source = source
    if (value !== undefined) updates.value = value ? parseFloat(value) : 0.00
    if (assigned_to !== undefined) updates.assigned_to = assigned_to || null
    if (status !== undefined && ["new", "qualified", "contacted", "proposal_sent", "negotiation", "won", "lost"].includes(status)) {
      updates.status = status
    }

    updates.updated_at = new Date().toISOString()

    const { data: lead, error: updateError } = await adminDb
      .from("sales_leads")
      .update(updates)
      .eq("id", id)
      .eq("business_id", business.id)
      .select()
      .single()

    if (updateError) throw updateError

    // If stage/status changed, log to activity logs
    if (status && status !== existingLead.status) {
      await adminDb.from("activity_logs").insert({
        business_id: business.id,
        type: "lead_stage_updated",
        description: `Lead "${lead.name}" stage updated to "${status}".`,
        metadata: { lead_id: id, old_status: existingLead.status, new_status: status },
      })
    }

    // Add note if note content is supplied
    if (notes && notes.trim().length > 0) {
      await adminDb.from("sales_notes").insert({
        business_id: business.id,
        lead_id: id,
        employee_id: employee?.id || null,
        note: notes.trim(),
      })
    }

    return NextResponse.json({ success: true, lead })
  } catch (err) {
    return apiFailure(err, "/api/sales/leads/[id]", "Failed to update CRM lead.")
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, user, business, employee, role } = await requireBusinessUser(request)
  if (error) return error

  // Security guard: Only OWNER and SALES can edit leads
  if (role !== "OWNER" && role !== "SALES") {
    return NextResponse.json({ error: "Access denied: Sales CRM scope only." }, { status: 403 })
  }

  try {
    const { id } = await params
    const adminDb = getSupabaseServiceRoleClient()

    // Verify lead belongs to business
    const { data: lead, error: leadError } = await adminDb
      .from("sales_leads")
      .select("id, name")
      .eq("id", id)
      .eq("business_id", business.id)
      .maybeSingle()

    if (!lead) {
      return NextResponse.json({ error: "CRM lead not found." }, { status: 404 })
    }

    // Delete lead
    const { error: deleteError } = await adminDb
      .from("sales_leads")
      .delete()
      .eq("id", id)
      .eq("business_id", business.id)

    if (deleteError) throw deleteError

    // Log activity
    await adminDb.from("activity_logs").insert({
      business_id: business.id,
      type: "lead_deleted",
      description: `Soft deleted CRM lead "${lead.name}".`,
      created_by: user.id
    })

    return NextResponse.json({ success: true })
  } catch (err) {
    return apiFailure(err, "/api/sales/leads/[id]", "Failed to delete CRM lead.")
  }
}
