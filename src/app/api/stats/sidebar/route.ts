import { readWorkspace } from "@/lib/auth/readRequest"

export function GET(request: Request) {
  return readWorkspace(request, "cb_sidebar_counts", { p_today: new Date().toISOString().slice(0, 10) })
}
