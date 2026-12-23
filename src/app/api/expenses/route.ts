import { apiFailure } from "@/lib/apiFailure"
import { z } from "zod"
import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { requireBusinessUser } from "@/lib/auth/checkRole"

export async function GET(request: NextRequest) {
  const { error, user, business } = await requireBusinessUser(request)
  if (error) return error

  try {
    const supabase = getSupabaseServiceRoleClient()

    // 1. Fetch expenses for this business
    const [
      { data: rawExpenses, error: rawExpensesError },
      { data: employees, error: employeesError },
    ] = await Promise.all([
      supabase
        .from("expenses")
        .select("id, category, amount, date, description, status, creator_id, created_at")
        .eq("business_id", business.id)
        .order("date", { ascending: false }),
      supabase
        .from("employees")
        .select("id, name, email")
        .eq("business_id", business.id),
    ])
    const readError = rawExpensesError || employeesError
    if (readError) throw readError

    const empMap = new Map((employees || []).map((e) => [e.id, e]))
    const expenses = (rawExpenses || []).map((exp) => {
      const creator = exp.creator_id ? empMap.get(exp.creator_id) || null : null
      return {
        ...exp,
        creator,
        employee: creator, // Backward compatibility for UI components expecting employee
      }
    })

    return NextResponse.json(expenses || [])
  } catch (err) {
    return apiFailure(err, "/api/expenses", "Failed to load expenses")
  }
}

export async function POST(request: NextRequest) {
  const { error, user, business, employee } = await requireBusinessUser(request)
  if (error) return error

  try {
    const body = await request.json().catch(() => null)
    const parsed = z.object({
      category: z.string().trim().min(1).max(120),
      amount: z.union([z.number(), z.string()]).refine(v => /^\d{1,12}(\.\d{1,2})?$/.test(String(v)) && Number(v) > 0),
      date: z.iso.date(), description: z.string().max(4000).nullish(),
    }).safeParse(body)
    if (!parsed.success) return NextResponse.json({ error: "Enter a category, valid date and positive amount with up to two decimals." }, { status: 400 })
    const { data: expense, error: insertError } = await getSupabaseServiceRoleClient().rpc("cb_expense", {
      p_business: business.id, p_creator: employee?.id ?? null, p_data: parsed.data,
    })
    if (insertError || !expense) throw new Error("Could not save expense and approval")
    return NextResponse.json({ success: true, expense }, { status: 201 })
  } catch (err) {
    return apiFailure(err, "/api/expenses", "Failed to create expense")
  }
}
