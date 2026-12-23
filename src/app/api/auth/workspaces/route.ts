import { apiFailure } from "@/lib/apiFailure"
import { NextRequest, NextResponse } from "next/server"
import getSupabaseServerClient from "@/lib/supabase/server"
import { getUserWorkspaces, resolveActiveWorkspace } from "@/lib/auth/workspaces"
import { cookies } from "next/headers"

export async function GET(request: NextRequest) {
  try {
    const supabase = await getSupabaseServerClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const cookieStore = await cookies()
    const activeBusinessId = cookieStore.get("cb_active_business_id")?.value || null

    const { activeWorkspace, allWorkspaces } = await resolveActiveWorkspace(
      user.id,
      activeBusinessId
    )

    return NextResponse.json({
      workspaces: allWorkspaces,
      activeWorkspace,
      total: allWorkspaces.length,
      user: {
        id: user.id,
        email: user.email,
        businessName: user.user_metadata?.business_name,
        name: user.user_metadata?.full_name || user.email?.split("@")[0] || "User",
      },
    })
  } catch (err) {
    return apiFailure(err, "/api/auth/workspaces", "Failed to load workspaces")
  }
}
