"use client"

import * as React from "react"
import { useNavigationIntent, useWorkspace, useWorkspaceQuery, leaveWorkspace } from "./WorkspaceData"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { 
  type LucideIcon,
  LayoutDashboard,
  FileText,
  Users,
  Bell,
  Settings,
  ChevronDown,
  ChevronRight,
  Briefcase, 
  Target, 
  LogOut,
  Building,
  Wallet,
  CheckSquare,
  UserPlus,
  Shield,
  Megaphone,
  Ticket,
  Check,
  Plus,
  Grid
} from "lucide-react"
import { cn } from "@/lib/utils"
import getSupabaseBrowserClient from "@/lib/supabase/client"
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel
} from "@/components/ui/dropdown-menu"
import { toast } from "sonner"

interface ContextSidebarProps {
  business: {
    id: string
    name: string
    logo_url?: string | null
  }
}

// Helper component for a nav link
const NavLink = React.memo(({
  intent, pathname, href,
  icon: Icon,
  label,
  badge,
  badgeVariant = "default",
}: {
  intent: ReturnType<typeof useNavigationIntent>
  pathname: string
  href: string
  icon: LucideIcon
  label: string
  badge?: number | string
  badgeVariant?: "default" | "danger"
}) => (
  <Link
    href={href}
    {...intent(href)}
    className={cn(
      "flex items-center justify-between px-3 py-2 rounded-lg text-[13px] font-semibold transition-all duration-150",
      (pathname === href || pathname.startsWith(href + "/"))
        ? "bg-white text-ink-primary shadow-sm border border-[#EEE9E4]"
        : "text-ink-secondary hover:bg-white/50 hover:text-ink-primary"
    )}
  >
    <div className="flex items-center gap-2.5">
      <Icon className={cn("w-4 h-4 shrink-0", (pathname === href || pathname.startsWith(href + "/")) ? "text-[#E91E63]" : "text-ink-muted")} />
      <span>{label}</span>
    </div>
    {badge !== undefined && badge !== 0 && (
      <span
        className={cn(
          "px-1.5 py-0.5 rounded-full text-[9px] font-bold leading-none",
          badgeVariant === "danger"
            ? "bg-[#FFEBEE] text-[#C62828]"
            : "bg-cream-200 text-ink-secondary"
        )}
      >
        {badge}
      </span>
    )}
  </Link>
))
NavLink.displayName = "NavLink"

// Helper component for a section header
const SectionHeader = React.memo(({ label, sectionKey, toggleSection, expandedSections }: { label: string; sectionKey: string; toggleSection: (key: string) => void; expandedSections: Record<string, boolean> }) => (
  <button
    onClick={() => toggleSection(sectionKey)}
    className="flex items-center justify-between w-full px-3 py-1.5 text-[9px] font-bold tracking-widest uppercase text-ink-muted hover:text-ink-secondary transition-colors cursor-pointer"
  >
    <span>{label}</span>
    <ChevronRight
      className={cn(
        "w-3 h-3 transition-transform duration-200",
        expandedSections[sectionKey] && "rotate-90"
      )}
    />
  </button>
))
SectionHeader.displayName = "SectionHeader"

// Helper: inline sub-link
const SubLink = React.memo(({
  intent, pathname, href,
  label,
  badge,
  badgeVariant = "default",
}: {
  intent: ReturnType<typeof useNavigationIntent>
  pathname: string
  href: string
  label: string
  badge?: number | string
  badgeVariant?: "default" | "danger"
}) => (
  <Link
    href={href}
    {...intent(href)}
    className={cn(
      "flex items-center justify-between py-1.5 px-2 rounded-md text-[12px] transition-colors",
      pathname === href || (href.includes("?") && pathname === href.split("?")[0])
        ? "text-ink-primary font-semibold bg-white/40"
        : "text-ink-secondary hover:text-ink-primary hover:bg-white/30"
    )}
  >
    <span>{label}</span>
    {badge !== undefined && badge !== 0 && (
      <span
        className={cn(
          "px-1.5 py-0.5 rounded-full text-[9px] font-bold leading-none",
          badgeVariant === "danger"
            ? "bg-[#FFEBEE] text-[#C62828]"
            : "bg-cream-200/80 text-ink-muted"
        )}
      >
        {badge}
      </span>
    )}
  </Link>
))
SubLink.displayName = "SubLink"

export default function ContextSidebar({ business }: ContextSidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const supabase = getSupabaseBrowserClient()
  const [isLoggingOut, setIsLoggingOut] = React.useState(false)
  const [switchingId, setSwitchingId] = React.useState<string | null>(null)
  const { workspaces: allWorkspaces, role: employeeType } = useWorkspace()
  const isOwner = employeeType === "OWNER"
  const intent = useNavigationIntent()
  const { data: stats = {} } = useWorkspaceQuery<Record<string, number>>("/api/stats/sidebar")

  // Collapsible section state
  const [expandedSections, setExpandedSections] = React.useState<Record<string, boolean>>({
    finance: true,
    sales: true,
    marketing: true,
    people: true,
    workspace: true,
  })

  const toggleSection = React.useCallback((key: string) => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }))
  }, [])

  const handleSwitchWorkspace = async (businessId: string, targetDashboard: string) => {
    if (businessId === business.id) return

    setSwitchingId(businessId)
    try {
      const res = await fetch("/api/auth/switch-workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to switch workspace")

      toast.success(`Switched to ${data.businessName || "Workspace"}`)
      leaveWorkspace(data.destination || targetDashboard || "/dashboard")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to switch workspace")
      setSwitchingId(null)
    }
  }

  const handleLogout = async () => {
    setIsLoggingOut(true)
    try {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
      leaveWorkspace("/login")
    } catch (error) {
      console.error("Logout failed:", error)
    } finally {
      setIsLoggingOut(false)
    }
  }

  const isTabActive = (href: string) => pathname === href || pathname.startsWith(href + "/")

  const dashboardHref =
    employeeType === "FINANCE"
      ? "/dashboard/finance"
      : employeeType === "SALES"
      ? "/dashboard/sales"
      : employeeType === "MARKETING"
      ? "/dashboard/marketing"
      : "/dashboard"

  // Compute section visibility
  const showSalesHub = employeeType === "OWNER" || employeeType === "SALES"
  const showMarketingHub = employeeType === "OWNER" || employeeType === "MARKETING"
  const showFinanceHub = employeeType === "OWNER" || employeeType === "FINANCE"
  const showWorkspaceSection = isOwner || employeeType === "OWNER"

  return (
    <div className="w-64 flex-shrink-0 flex flex-col h-screen sticky top-0 bg-[#F5F1EE] border-r border-[#EEE9E4] select-none py-5 px-3 justify-between">
      {/* Top Section */}
      <div className="space-y-4 overflow-y-auto pr-0.5 scrollbar-thin flex-1">
        {/* Brand Header */}
        <div className="flex items-center gap-2.5 px-2 mb-1">
          <div className="w-8 h-8 rounded-full bg-[#1A1A1A] flex items-center justify-center text-sm font-extrabold text-white shadow-soft">
            C
          </div>
          <span className="text-sm font-extrabold text-[#0A0A0A] tracking-tight font-display">CollectBot OS</span>
        </div>

        {/* Business Selector Dropdown with Multi-Workspace Switching */}
        <div className="px-0.5">
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-2.5 hover:bg-cream-200/50 p-2.5 rounded-lg transition-all cursor-pointer w-full text-left focus:outline-none border border-[#EEE9E4]/50 bg-white/40 shadow-soft">
              <div className="w-7 h-7 rounded-lg bg-[#E91E63]/10 flex items-center justify-center border border-[#E91E63]/20 shrink-0 text-[#E91E63] font-extrabold text-xs">
                {business.logo_url ? (
                  <img src={business.logo_url} alt={business.name} className="w-full h-full object-cover rounded-lg" />
                ) : (
                  business.name.charAt(0).toUpperCase()
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-ink-primary truncate">{business.name}</p>
                <p className="text-[9px] text-ink-secondary truncate">
                  {isOwner ? "Business Owner" : `${employeeType} Member`}
                </p>
              </div>
              <ChevronDown className="w-3 h-3 text-ink-secondary shrink-0" />
            </DropdownMenuTrigger>

            <DropdownMenuContent className="w-60 bg-white border border-[#EEE9E4] rounded-xl shadow-floating z-50 p-1.5">
              {allWorkspaces.length > 1 && (
                <>
                  <DropdownMenuLabel className="text-[9px] font-bold tracking-wider uppercase text-ink-muted px-2 py-1">
                    Switch Workspace
                  </DropdownMenuLabel>
                  <div className="max-h-48 overflow-y-auto space-y-0.5">
                    {allWorkspaces.map((ws) => {
                      const isActive = ws.businessId === business.id
                      return (
                        <DropdownMenuItem
                          key={ws.businessId}
                          onClick={() => handleSwitchWorkspace(ws.businessId, ws.targetDashboard)}
                          disabled={switchingId !== null}
                          className={cn(
                            "flex items-center justify-between p-2 rounded-lg cursor-pointer text-xs font-semibold",
                            isActive ? "bg-cream-100 text-ink-primary font-bold" : "text-ink-secondary hover:bg-cream-50"
                          )}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <div className="w-5 h-5 rounded bg-cream-200 flex items-center justify-center text-[10px] font-bold text-ink-primary shrink-0">
                              {ws.businessName.charAt(0).toUpperCase()}
                            </div>
                            <span className="truncate">{ws.businessName}</span>
                          </div>
                          {isActive ? (
                            <Check className="w-3.5 h-3.5 text-[#E91E63] shrink-0" />
                          ) : (
                            <span className="text-[9px] text-ink-muted uppercase font-bold">{ws.role}</span>
                          )}
                        </DropdownMenuItem>
                      )
                    })}
                  </div>
                  <DropdownMenuSeparator className="bg-[#EEE9E4]/60 my-1" />
                </>
              )}

              <DropdownMenuItem
                onClick={() => router.push("/select-workspace")}
                className="cursor-pointer text-xs font-semibold py-2 text-ink-primary"
              >
                <Grid className="w-3.5 h-3.5 mr-2 text-ink-muted" />
                All Workspaces Grid
              </DropdownMenuItem>

              {showWorkspaceSection && (
                <DropdownMenuItem
                  onClick={() => router.push("/settings")}
                  className="cursor-pointer text-xs font-semibold py-2 text-ink-primary"
                >
                  <Building className="w-3.5 h-3.5 mr-2 text-ink-muted" />
                  Business Settings
                </DropdownMenuItem>
              )}

              <DropdownMenuItem
                onClick={() => router.push("/onboarding?new=1")}
                className="cursor-pointer text-xs font-semibold py-2 text-ink-primary"
              >
                <Plus className="w-3.5 h-3.5 mr-2 text-[#E91E63]" />
                Add Another Business
              </DropdownMenuItem>

              <DropdownMenuSeparator className="bg-[#EEE9E4]/60 my-1" />

              <DropdownMenuItem
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="cursor-pointer text-xs font-semibold py-2 text-danger hover:bg-danger-light"
              >
                <LogOut className="w-3.5 h-3.5 mr-2" />
                {isLoggingOut ? "Signing out..." : "Sign Out"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* ─── OVERVIEW ─── */}
        <nav className="space-y-0.5">
          <NavLink intent={intent} pathname={pathname} href={dashboardHref} icon={LayoutDashboard} label="Dashboard" />
        </nav>

        {/* ─── SALES HUB (For OWNER & SALES Employees) ─── */}
        {showSalesHub && (
          <div className="space-y-1">
            <SectionHeader expandedSections={expandedSections} toggleSection={toggleSection} label="Sales Hub" sectionKey="sales" />
            {expandedSections.sales && (
              <div className="space-y-0.5 animate-in fade-in slide-in-from-top-1 duration-150">
                <NavLink intent={intent} pathname={pathname} href="/dashboard/sales" icon={Briefcase} label="Leads & Pipeline" />
                <NavLink intent={intent} pathname={pathname} href="/clients" icon={Users} label="Clients & Accounts" badge={stats.allClients || undefined} />
                <NavLink intent={intent} pathname={pathname} href="/tasks" icon={Target} label="Sales Tasks" />
              </div>
            )}
          </div>
        )}

        {/* ─── MARKETING HUB (For OWNER & MARKETING Employees) ─── */}
        {showMarketingHub && (
          <div className="space-y-1">
            <SectionHeader expandedSections={expandedSections} toggleSection={toggleSection} label="Marketing Hub" sectionKey="marketing" />
            {expandedSections.marketing && (
              <div className="space-y-0.5 animate-in fade-in slide-in-from-top-1 duration-150">
                <NavLink intent={intent} pathname={pathname} href="/dashboard/marketing" icon={Megaphone} label="Campaigns & Alerts" />
                <NavLink intent={intent} pathname={pathname} href="/dashboard/marketing?tab=coupons" icon={Ticket} label="Coupons & Promos" />
                <NavLink intent={intent} pathname={pathname} href="/clients" icon={Users} label="Audience Contacts" badge={stats.allClients || undefined} />
                <NavLink intent={intent} pathname={pathname} href="/tasks" icon={Target} label="Marketing Tasks" />
              </div>
            )}
          </div>
        )}

        {/* ─── FINANCE HUB (For OWNER & FINANCE Employees) ─── */}
        {showFinanceHub && (
          <div className="space-y-1">
            <SectionHeader expandedSections={expandedSections} toggleSection={toggleSection} label="Finance Hub" sectionKey="finance" />
            {expandedSections.finance && (
              <div className="space-y-0.5 animate-in fade-in slide-in-from-top-1 duration-150">
                <NavLink intent={intent} pathname={pathname} href="/invoices" icon={FileText} label="Invoices" badge={stats.allInvoices || undefined} />
                {isTabActive("/invoices") && (
                  <div className="ml-7 pl-3 border-l border-[#EEE9E4] mt-1 mb-1 space-y-0.5">
                    <SubLink intent={intent} pathname={pathname} href="/invoices?status=draft" label="Drafts" badge={stats.draftInvoices || undefined} />
                    <SubLink intent={intent} pathname={pathname} href="/invoices?status=sent" label="Sent" badge={stats.sentInvoices || undefined} />
                    <SubLink intent={intent} pathname={pathname}
                      href="/invoices?status=overdue"
                      label="Overdue"
                      badge={stats.overdueInvoices || undefined}
                      badgeVariant="danger"
                    />
                  </div>
                )}
                <NavLink intent={intent} pathname={pathname} href="/expenses" icon={Wallet} label="Expenses" />
                <NavLink intent={intent} pathname={pathname} href="/approvals" icon={CheckSquare} label="Approvals" />
                <NavLink intent={intent} pathname={pathname} href="/reminders" icon={Bell} label="Reminders" />
                <NavLink intent={intent} pathname={pathname} href="/tasks" icon={Target} label="Tasks" />
              </div>
            )}
          </div>
        )}

        {/* ─── WORKSPACE (For OWNER) ─── */}
        {showWorkspaceSection && (
          <div className="space-y-1">
            <SectionHeader expandedSections={expandedSections} toggleSection={toggleSection} label="Workspace Settings" sectionKey="workspace" />
            {expandedSections.workspace && (
              <div className="space-y-0.5 animate-in fade-in slide-in-from-top-1 duration-150">
                <NavLink intent={intent} pathname={pathname} href="/settings/employees" icon={UserPlus} label="Teammates" />
                <NavLink intent={intent} pathname={pathname} href="/settings/departments" icon={Building} label="Departments" />
                <NavLink intent={intent} pathname={pathname} href="/settings/roles" icon={Shield} label="Roles & RBAC" />
                <NavLink intent={intent} pathname={pathname} href="/settings" icon={Settings} label="Settings" />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom: Quick help / keyboard shortcut hint */}
      <div className="pt-3 border-t border-[#EEE9E4]/60 mt-2 px-1">
        <div className="flex items-center gap-2 text-[10px] text-ink-muted px-2 py-1.5">
          <kbd className="px-1.5 py-0.5 bg-white rounded border border-[#EEE9E4] text-[9px] font-mono font-bold text-ink-secondary shadow-sm">
            N
          </kbd>
          <span>New Item</span>
          <span className="text-[#EEE9E4]">·</span>
          <kbd className="px-1.5 py-0.5 bg-white rounded border border-[#EEE9E4] text-[9px] font-mono font-bold text-ink-secondary shadow-sm">
            C
          </kbd>
          <span>New Client</span>
        </div>
      </div>
    </div>
  )
}
