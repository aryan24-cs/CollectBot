import { pageRange, readWorkspace } from "@/lib/auth/readRequest"
import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"
import { clientSchema } from "@/lib/validations/client"

export async function POST(request: NextRequest) {
  const { error: authErr, business } = await requireBusinessUser(request)
  if (authErr) return authErr

  try {
    const body = await request.json().catch(() => null)
    const validation = clientSchema.safeParse(body)

    if (!validation.success) {
      return NextResponse.json({ error: validation.error.issues[0]?.message || "Invalid client details" }, { status: 400 })
    }

    const clientData = validation.data

    // Phone parsing: strip spaces, dashes, parentheses and country/zero prefixes to retain 10 digits
    let cleanedPhone = clientData.phone.replace(/[\s\-\(\)\+]/g, "")
    if (cleanedPhone.length === 12 && cleanedPhone.startsWith("91")) {
      cleanedPhone = cleanedPhone.substring(2)
    } else if (cleanedPhone.length === 11 && cleanedPhone.startsWith("0")) {
      cleanedPhone = cleanedPhone.substring(1)
    }

    const supabase = getSupabaseServiceRoleClient()

    const { data: client, error: insertError } = await supabase
      .from("clients")
      .insert({
        business_id: business.id,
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
      .select()
      .single()

    if (insertError) {
      throw insertError
    }

    // Log activity
    await supabase.from("activity_logs").insert({
      business_id: business.id,
      type: "client_created",
      description: `Client "${clientData.name}" was registered.`,
      metadata: { client_id: client.id }
    })

    // Send notification email to the client if email is provided
    if (client.email) {
      try {
        const { sendClientAddedEmail } = await import("@/lib/email/send")
        sendClientAddedEmail({
          to: client.email,
          clientName: client.name,
          businessName: business.name || "a merchant",
        }).catch(emailErr => console.error("Client email notification send failed:", emailErr))
      } catch (e) {
        console.error("Failed to import/trigger sendClientAddedEmail:", e)
      }
    }

    return NextResponse.json(client)
  } catch (err) {
    return apiFailure(err, "/api/clients")
  }
}

export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const range = pageRange(params)
  const filter = params.get("filter") || "all"
  const sort = params.get("sortBy") || "name"
  const direction = params.get("sortOrder") || "asc"
  if (!range || !["all","has_outstanding","overdue"].includes(filter) ||
      !["name","outstanding_amount","created_at"].includes(sort) || !["asc","desc"].includes(direction)) {
    return NextResponse.json({error:"Invalid client filters"}, {status:400})
  }
  return readWorkspace(request, "cb_client_page", {
    ...range, p_filter: filter, p_sort: sort, p_direction: direction,
    p_search: (params.get("search") || "").trim().slice(0,120),
  })
}
