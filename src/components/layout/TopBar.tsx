"use client"

import * as React from "react"
import { leaveWorkspace } from "./WorkspaceData"
import Notifications from "./Notifications"
import { Search, LogOut, Settings } from "lucide-react"
import { useRouter } from "next/navigation"
import getSupabaseBrowserClient from "@/lib/supabase/client"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger,
  DropdownMenuSeparator
} from "@/components/ui/dropdown-menu"
import { toast } from "sonner"

export default function TopBar({ userName }: { userName: string }) {
  const router = useRouter()
  const supabase = getSupabaseBrowserClient()
  const initials = userName.trim().split(/\s+/).map(n => n[0]).join("").slice(0, 2).toUpperCase()
  const [searchValue, setSearchValue] = React.useState("")

  const handleLogout = async () => {
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" })
      if (error) throw error
      leaveWorkspace("/login")
    } catch (err) {
      toast.error("Could not sign out. Check your connection and retry.")
    }
  }

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (searchValue.trim()) {
      router.push(`/invoices?search=${encodeURIComponent(searchValue.trim())}`)
    }
  }

  return (
    <header className="h-16 flex items-center justify-between gap-4 px-5 lg:px-8 bg-white/70 border-b border-surface-border select-none z-10 w-full">
      {/* Centered Search Container */}
      <div className="flex-1 flex justify-center max-w-xl mx-auto">
        <form onSubmit={handleSearchSubmit} className="relative w-full">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted" />
          <input
            type="text"
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
            aria-label="Search invoices" placeholder="Search invoices by number or client  /"
            className="w-full h-11 bg-surface-white rounded-pill pl-11 pr-6 py-2.5 text-xs text-ink-primary placeholder:text-ink-muted shadow-soft focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:bg-white transition-all border border-surface-border/20"
          />
        </form>
      </div>

      {/* Right Side Icons */}
      <div className="flex items-center gap-4 shrink-0">
        
        <Notifications />

        {/* User Profile Avatar Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="Account menu" className="focus:outline-none focus:ring-0 cursor-pointer">
            <Avatar className="h-9 w-9 bg-cream-200 border border-surface-border hover:opacity-90 transition-opacity">
              <AvatarFallback className="bg-cream-200 text-ink-primary font-bold text-xs select-none">
                {initials}
              </AvatarFallback>
            </Avatar>
          </DropdownMenuTrigger>
          
          <DropdownMenuContent className="w-52 bg-white border border-surface-border rounded-xl shadow-floating z-50">
            <div className="px-3.5 py-2">
              <p className="text-xs font-bold text-ink-primary truncate">{userName}</p>
              <p className="text-[10px] text-ink-secondary truncate">Workspace account</p>
            </div>
            <DropdownMenuSeparator className="bg-surface-border/50" />
            <DropdownMenuItem onClick={() => router.push("/settings")} className="cursor-pointer text-xs font-semibold py-2">
              <Settings className="w-4 h-4 mr-2 text-ink-secondary" />
              Settings
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-surface-border/50" />
            <DropdownMenuItem onClick={handleLogout} className="cursor-pointer text-xs font-semibold py-2 text-danger">
              <LogOut className="w-4 h-4 mr-2" />
              Sign Out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

      </div>
    </header>
  )
}
