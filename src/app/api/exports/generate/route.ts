import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"
import { checkRateLimit, buildRateLimitResponse } from "@/lib/security/rateLimit"

export async function POST(request: NextRequest) {
  const { error, user, business } = await requireBusinessUser(request)
  if (error) return error

  // Rate Limiting: max 10 export generation runs per 5 minutes per business
  const rateCheck = checkRateLimit(`exports:${business.id}`, {
    limit: 10,
    windowMs: 5 * 60 * 1000,
  })
  if (!rateCheck.allowed) {
    return buildRateLimitResponse(
      rateCheck.limit,
      rateCheck.remaining,
      rateCheck.retryAfterSeconds,
      "Export generation rate limit reached. Please wait before generating another data export."
    )
  }

  try {
    const body = await request.json()
    const { format, entity_type, startDate, endDate, status } = body

    const validFormats = ["tally_xml", "tally_csv", "custom_csv", "quickbooks_csv", "excel_csv"]
    if (!format || !validFormats.includes(format) || !["invoices", "clients", "sales_register"].includes(entity_type)) {
      return NextResponse.json({ error: "Invalid or missing format and entity type parameters." }, { status: 400 })
    }

    const adminDb = getSupabaseServiceRoleClient()

    if (entity_type === "clients") {
      if (format === "tally_xml") return NextResponse.json({ error: "Choose a CSV format for client exports." }, { status: 400 })
      const { data, error, count } = await adminDb.from("clients")
        .select("name,company_name,email,phone,gstin,total_invoiced,total_paid", { count: "exact" })
        .eq("business_id", business.id).order("name")
      if (error || !data || count !== data.length) return NextResponse.json({ error: "Unable to export the full client list." }, { status: 503 })
      const rows = data.map(c => [c.name,c.company_name,c.email,c.phone,c.gstin,c.total_invoiced,c.total_paid].map(csvCell).join(","))
      return new NextResponse(["Name,Company,Email,Phone,GSTIN,Invoiced,Paid",...rows].join("\r\n"), {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=CollectBot_clients.csv", "Cache-Control": "no-store" },
      })
    }

    // 1. Fetch Invoices or Data based on entity_type
    let query = adminDb
      .from("invoices")
      .select("*, client:clients(*)", { count: "exact" })
      .eq("business_id", business.id)

    if (entity_type === "sales_register") query = query.not("status", "in", "(draft,cancelled)")
    if (startDate) query = query.gte("issue_date", startDate)
    if (endDate) query = query.lte("issue_date", endDate)
    if (status && status !== "all") query = query.eq("status", status)

    const { data: invoices, error: fetchErr, count } = await query.order("issue_date", { ascending: true })

    if (fetchErr) throw fetchErr

    if (count !== invoices?.length) return NextResponse.json({ error: "Narrow the export date range and retry." }, { status: 422 })
    const invoiceList = invoices || []
    let outputContent = ""
    let mimeType = "text/plain"
    let fileExtension = "txt"

    // 2. Format Execution
    if (format === "tally_xml") {
      mimeType = "application/xml"
      fileExtension = "xml"
      
      // Tally XML Voucher Schema Generator
      const xmlVouchers = invoiceList.map((inv: any) => {
        const clientName = inv.client?.name || inv.client?.company_name || "Cash Customer"
        const gstin = inv.client?.gstin || ""
        const dateFormatted = inv.issue_date ? inv.issue_date.replace(/-/g, "") : "20260101"

        return `
    <VOUCHER VCHTYPE="Sales" ACTION="Create">
      <DATE>${dateFormatted}</DATE>
      <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
      <VOUCHERNUMBER>${escapeXml(inv.invoice_number)}</VOUCHERNUMBER>
      <PARTYLEDGERNAME>${escapeXml(clientName)}</PARTYLEDGERNAME>
      <PERSISTEDVIEW>Invoice Voucher View</PERSISTEDVIEW>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>${escapeXml(clientName)}</LEDGERNAME>
        <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
        <AMOUNT>-${inv.total}</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Sales Account</LEDGERNAME>
        <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
        <AMOUNT>${inv.subtotal}</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      ${inv.tax_amount > 0 ? `
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Output GST</LEDGERNAME>
        <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
        <AMOUNT>${inv.tax_amount}</AMOUNT>
      </ALLLEDGERENTRIES.LIST>` : ""}
    </VOUCHER>`
      }).join("")

      outputContent = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
      </REQUESTDESC>
      <REQUESTDATA>
        <TALLYMESSAGE xmlns:UDF="TallyUDF">
          ${xmlVouchers}
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`

    } else {
      mimeType = "text/csv"
      fileExtension = "csv"

      // CSV Header
      const headers = ["Invoice Number", "Date", "Due Date", "Client Name", "GSTIN", "Status", "Subtotal", "Tax Amount", "Discount", "Total", "Amount Paid", "Balance Due"]
      const rows = invoiceList.map((inv: any) => [
        csvCell(inv.invoice_number),
        csvCell(inv.issue_date),
        csvCell(inv.due_date),
        csvCell(inv.client?.name || inv.client?.company_name || 'Cash Customer'),
        csvCell(inv.client?.gstin || ''),
        csvCell(inv.status),
        inv.subtotal,
        inv.tax_amount || 0,
        inv.discount || 0,
        inv.total,
        inv.amount_paid || 0,
        inv.balance_due || 0
      ].join(","))

      outputContent = [headers.join(","), ...rows].join("\n")
    }

    // 3. Log Export Job (safely if table exists)
    try {
      await adminDb.from("export_jobs").insert({
        business_id: business.id,
        format,
        entity_type,
        filters: { startDate, endDate, status },
        item_count: invoiceList.length,
        status: "completed",
        created_by: user.id
      })
    } catch (_) {
      // export_jobs is an optional audit log table; ignore if not migrated
    }

    // Log Activity
    try {
      await adminDb.from("activity_logs").insert({
        business_id: business.id,
        type: "data_exported",
        description: `Exported ${invoiceList.length} ${entity_type} records as ${format.toUpperCase()}.`,
        metadata: { format, count: invoiceList.length }
      })
    } catch (e) {
      console.error("Failed to log activity for export:", e)
    }

    return new NextResponse(outputContent, {
      status: 200,
      headers: {
        "Content-Type": `${mimeType}; charset=utf-8`,
        "Content-Disposition": `attachment; filename="CollectBot_${entity_type}_${format}_${Date.now()}.${fileExtension}"`
      }
    })
  } catch (err) {
    return apiFailure(err, "/api/exports/generate", "Failed to generate export")
  }
}

function escapeXml(unsafe: string) {
  return unsafe.replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case '\'': return '&apos;';
      case '"': return '&quot;';
      default: return c;
    }
  });
}

function csvCell(value: unknown) {
  const text = String(value ?? "").replace(/"/g, '""')
  return '"' + (/^\s*[=+@-]/.test(text) ? "'" : "") + text + '"'
}
