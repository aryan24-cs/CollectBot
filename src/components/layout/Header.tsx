"use client"

import * as React from "react"
import Notifications from "./Notifications"
import Image from "next/image"
import { Menu } from "lucide-react"

import { Button } from "@/components/ui/button"

interface HeaderProps {
  onMenuClick: () => void
}

export default function Header({ onMenuClick }: HeaderProps) {
  return (
    <header className="lg:hidden h-16 bg-white border-b border-slate-200 px-4 flex items-center justify-between fixed top-0 left-0 right-0 z-20 select-none">
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          className="text-slate-500 hover:text-slate-950 hover:bg-slate-50"
          aria-label="Open navigation" onClick={onMenuClick}
        >
          <Menu className="w-6 h-6" />
        </Button>
        
        <div className="flex items-center gap-2">
          <Image src="/collectbot.png" width={32} height={32} alt="" />
          <span className="font-bold text-slate-900 tracking-tight text-sm">CollectBot</span>
        </div>
      </div>

      <Notifications />
    </header>
  )
}
