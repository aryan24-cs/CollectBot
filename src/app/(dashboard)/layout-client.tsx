"use client"

import * as React from "react"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { useRouter } from "next/navigation"

import ContextSidebar from "@/components/layout/ContextSidebar"
import TopBar from "@/components/layout/TopBar"
import Header from "@/components/layout/Header"
import MobileBottomNav from "@/components/layout/MobileBottomNav"
import TopProgressBar from "@/components/layout/TopProgressBar"


interface LayoutClientProps {
  business: {
    id: string
    name: string
    logo_url?: string | null
  }
  userEmail: string
  userName: string
  children: React.ReactNode
}

export default function DashboardLayoutClient({
  business,
  userEmail,
  userName,
  children,
}: LayoutClientProps) {
  const router = useRouter()
  const [isMobileMenuOpen, setIsMobileMenuOpen] = React.useState(false)

  // Mount global keyboard shortcuts
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || document.querySelector('[role="dialog"]')) return
      const target = e.target as HTMLElement
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable
      ) {
        return
      }

      const key = e.key.toLowerCase()

      if (key === "n") {
        e.preventDefault()
        router.push("/invoices/new")
      } else if (key === "c") {
        e.preventDefault()
        router.push("/clients/new")
      } else if (e.key === "/") {
        const searchInput = document.querySelector('input[aria-label="Search invoices"]') as HTMLInputElement
        if (searchInput) {
          e.preventDefault()
          searchInput.focus()
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [router])

  return (
    <div className="min-h-screen bg-cream-100 text-ink-primary flex flex-col md:flex-row">
      <a href="#workspace" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-white focus:p-3">Skip to workspace</a>
      <TopProgressBar />
      {/* Sidebars - Desktop (Dual Sidebar layout) */}
      <div className="hidden md:flex flex-row shrink-0">
        <ContextSidebar business={business} />
      </div>

      {/* Mobile Top Header (hidden on desktop) */}
      <Header onMenuClick={() => setIsMobileMenuOpen(true)} />

      {/* Mobile Context Sidebar Drawer (hidden on desktop) */}
      <Dialog open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
        <DialogContent className="left-0 top-0 h-dvh w-[min(88vw,20rem)] translate-x-0 translate-y-0 rounded-none border-0 bg-cream-100 p-0 pt-12">
          <DialogTitle className="sr-only">Workspace navigation</DialogTitle>
          <DialogDescription className="sr-only">Choose a workspace or section</DialogDescription>
          <div onClick={event => { if ((event.target as HTMLElement).closest("a")) setIsMobileMenuOpen(false) }}>
            <ContextSidebar business={business} />
          </div>
        </DialogContent>
      </Dialog>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 min-h-screen flex flex-col md:pl-0 pt-16 md:pt-0 pb-16 md:pb-0">
        {/* TopBar on Desktop */}
        <div className="hidden md:block">
          <TopBar userName={userName} />
        </div>
        
        {/* Main Body */}
        <main id="workspace" tabIndex={-1} className="min-w-0 flex-1 p-4 lg:p-8 overflow-auto">
          {children}
        </main>
      </div>

      {/* Fixed Bottom Navigation for Mobile */}
      <MobileBottomNav />
    </div>
  )
}
