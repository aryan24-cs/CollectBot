import { WorkspaceData } from "@/components/layout/WorkspaceData"
import { redirect } from "next/navigation"
import { cookies } from "next/headers"
import getSupabaseServerClient from "@/lib/supabase/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { getUserWorkspaces } from "@/lib/auth/workspaces"
import DashboardLayoutClient from "./layout-client"

export const metadata = {
  title: "Workspace Dashboard",
  robots: {
    index: false,
    follow: false,
  },
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await getSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect("/login")
  }

  const workspaces = await getUserWorkspaces(user.id)
  if (workspaces.length === 0) {
    const {data: adminUser} = await getSupabaseServiceRoleClient().from("admin_users")
      .select("id").eq("user_id", user.id).eq("is_active", true).maybeSingle()
    if (adminUser) {
      redirect("/admin/overview")
    }
    redirect("/onboarding")
  }

  // 2. Resolve Active Workspace from cookie
  const cookieStore = await cookies()
  const activeBusinessId = cookieStore.get("cb_active_business_id")?.value
  let activeWorkspace = workspaces.find((w) => w.businessId === activeBusinessId)

  if (!activeWorkspace) {
    activeWorkspace = workspaces.find((w) => w.isOwner) || workspaces[0]
  }

  const safeBusiness = {
    id: activeWorkspace.businessId,
    name: activeWorkspace.businessName || "My Workspace",
    logo_url: activeWorkspace.businessLogo || null,
    email: user.email || "",
    currency: activeWorkspace.currency || "INR",
  }

  const userEmail = safeBusiness.email || user.email || ""
  const userName = user.user_metadata?.full_name || user.email?.split("@")[0] || "User"

  // Seed sidebar counts directly for verified owners to avoid a redundant cold-load API waterfall
  const initialQueries: Array<{ url: string; data: unknown }> = []
  if (activeWorkspace.role === "OWNER") {
    try {
      const { data: sidebarCounts, error: sidebarErr } = await getSupabaseServiceRoleClient().rpc("cb_sidebar_counts", {
        p_business: activeWorkspace.businessId,
        p_finance: true,
        p_today: new Date().toISOString().slice(0, 10),
      })
      if (!sidebarErr && sidebarCounts) {
        initialQueries.push({ url: "/api/stats/sidebar", data: sidebarCounts })
      }
    } catch {
      // Non-blocking: client will fetch /api/stats/sidebar if server seed fails
    }
  }

  return (
    <WorkspaceData key={[user.id, activeWorkspace.businessId, activeWorkspace.role].join(":")}
      identity={{userId:user.id, businessId:activeWorkspace.businessId, role:activeWorkspace.role, workspaces}}
      initialQueries={initialQueries}>
    <DashboardLayoutClient
      business={safeBusiness}
      userEmail={userEmail}
      userName={userName}
    >
      {children}
    </DashboardLayoutClient>
    </WorkspaceData>
  )
}
