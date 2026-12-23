"use client"

import { Bell } from "lucide-react"
import { useWorkspaceQuery } from "./WorkspaceData"
import { useState } from "react"
import { Dialog, DialogContent, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog"

type Notice = { id: string; title: string; message: string; created_at: string }

export default function Notifications() {
  const [open,setOpen] = useState(false)
  const {data:items, isError, refetch} = useWorkspaceQuery<Notice[]>("/api/notifications",open)
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger aria-label="View notifications" className="grid size-10 place-items-center rounded-full border border-surface-border bg-white hover:bg-cream-50">
      <Bell size={18} />
    </DialogTrigger>
    <DialogContent className="max-h-[80dvh] overflow-y-auto">
      <DialogTitle>Notifications</DialogTitle>
      <DialogDescription>Latest updates in this workspace</DialogDescription>
      {isError && !items ? <button className="btn-primary" onClick={() => void refetch()}>Unable to load updates. Retry</button> :
        !items ? <p role="status">Loading updates…</p> : !items.length ? <p>No notifications yet.</p> :
        <ul className="divide-y">{items.map(n => <li className="py-3 text-sm break-words" key={n.id}>
          <strong>{n.title}</strong><p>{n.message}</p>
          <time className="text-xs text-ink-secondary" dateTime={n.created_at}>{new Date(n.created_at).toLocaleString()}</time>
        </li>)}</ul>}
    </DialogContent>
  </Dialog>
}
