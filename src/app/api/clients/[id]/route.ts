import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"
import { clientSchema } from "@/lib/validations/client"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authErr, business } = await requireBusinessUser(request)
  if (authErr) return authErr

  try {
    const { id } = await params
    const supabase = getSupabaseServiceRoleClient()

    // Fetch client details and invoice history in parallel
    const [
      { data: client, error: clientError },
      { data: invoices, error: invoiceError },
    ] = await Promise.all([
      supabase
        .from("clients")
        .select("*")
        .eq("id", id)
        .eq("business_id", business.id)
        .maybeSingle(),
      supabase
        .from("invoices")
        .select("id, invoice_number, status, total, balance_due, due_date, paid_at, issue_date, created_at")
        .eq("client_id", id)
        .eq("business_id", business.id)
        .order("created_at", { ascending: false }),
    ])

    if (clientError || !client) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 })
    }

    if (invoiceError) throw invoiceError

    const totalInvoicesCount = invoices?.length || 0
    const paidInvoices = (invoices || []).filter((inv) => inv.status === "paid")
    const totalPaidCount = paidInvoices.length

    // Calculate average payment days (paid_at - issue_date)
    let totalPaymentDays = 0
    let countPaidWithDates = 0
    paidInvoices.forEach((inv) => {
      if (inv.paid_at && inv.issue_date) {
        const days = Math.round(
          (new Date(inv.paid_at).getTime() - new Date(inv.issue_date).getTime()) / (1000 * 3600 * 24)
        )
        if (days >= 0) {
          totalPaymentDays += days
          countPaidWithDates++
        }
      }
    })

    const avgPaymentDays = countPaidWithDates > 0 ? Math.round(totalPaymentDays / countPaidWithDates) : 0

    const mappedInvoices = (invoices || []).map((inv) => {
      let isOverdue = false
      if (["sent", "viewed", "partial"].includes(inv.status)) {
        if (new Date(inv.due_date) < new Date()) {
          isOverdue = true
        }
      }
      return {
        ...inv,
        displayStatus: isOverdue ? "overdue" : inv.status,
      }
    })

    return NextResponse.json({
      client,
      invoices: mappedInvoices,
      stats: {
        totalInvoicesCount,
        totalPaidCount,
        avgPaymentDays,
      },
    })
  } catch (err) {
    return apiFailure(err, "/api/clients/[id]")
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authErr, business } = await requireBusinessUser(request)
  if (authErr) return authErr

  try {
    const { id } = await params
    const supabase = getSupabaseServiceRoleClient()

    const body = await request.json()
    const validation = clientSchema.safeParse(body)

    if (!validation.success) {
      return NextResponse.json({ error: validation.error.format() }, { status: 400 })
    }

    const clientData = validation.data
    let cleanedPhone = clientData.phone.replace(/[\s\-\(\)\+]/g, "")
    if (cleanedPhone.length === 12 && cleanedPhone.startsWith("91")) {
      cleanedPhone = cleanedPhone.substring(2)
    } else if (cleanedPhone.length === 11 && cleanedPhone.startsWith("0")) {
      cleanedPhone = cleanedPhone.substring(1)
    }

    const { data: client, error: updateError } = await supabase
      .from("clients")
      .update({
        name: clientData.name,
        email: clientData.email || null,
        phone: cleanedPhone,
        company_name: clientData.company_name || null,
        address: clientData.address || null,
        gstin: clientData.gstin || null,
        payment_terms: clientData.payment_terms,
        notes: clientData.notes || null,
        tags: clientData.tags || [],
      })
      .eq("id", id)
      .eq("business_id", business.id)
      .select()
      .single()

    if (updateError) throw updateError

    // Log activity
    await supabase.from("activity_logs").insert({
      business_id: business.id,
      type: "client_updated",
      description: `Client details for "${clientData.name}" were updated.`,
      metadata: { client_id: id },
    })

    return NextResponse.json(client)
  } catch (err) {
    return apiFailure(err, "/api/clients/[id]")
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authErr, business } = await requireBusinessUser(request)
  if (authErr) return authErr

  try {
    const { id } = await params
    const adminDb = getSupabaseServiceRoleClient()

    // Verify the client belongs to this business
    const { data: client } = await adminDb
      .from("clients")
      .select("id, name")
      .eq("id", id)
      .eq("business_id", business.id)
      .maybeSingle()

    if (!client) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 })
    }

    const refs = await Promise.all(["payments", "invoices"].map(table =>
      adminDb.from(table).select("id").eq("client_id", id).limit(1)))
    if (refs.some(r => r.error)) return NextResponse.json({ error: "Unable to check financial history" }, { status: 503 })
    if (refs.some(r => r.data?.length)) return NextResponse.json({ error: "Retain this client to preserve financial history." }, { status: 409 })

    const { error: deleteError } = await adminDb
      .from("clients")
      .delete()
      .eq("id", id)
      .eq("business_id", business.id)

    if (deleteError) throw deleteError

    // Log the deletion
    await adminDb.from("activity_logs").insert({
      business_id: business.id,
      type: "client_deleted",
      description: "Client removed",
      metadata: { client_id: id },
    })

    return NextResponse.json({ success: true })
  } catch (err) {
    return apiFailure(err, "/api/clients/[id]")
  }
}
