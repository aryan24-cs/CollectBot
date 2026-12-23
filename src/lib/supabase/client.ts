import { createBrowserClient } from "@supabase/ssr"
import type { SupabaseClient } from "@supabase/supabase-js"

import { publicSupabaseConfig } from "./config"

let browserClient: SupabaseClient | null = null
let browserKey = ""

export default function getSupabaseBrowserClient() {
  const { rawUrl, rawKey } = publicSupabaseConfig()
  const signature = `${rawUrl}\0${rawKey}`
  if (typeof window !== "undefined" && browserClient && browserKey === signature) {
    return browserClient
  }
  const client = createBrowserClient(rawUrl, rawKey)
  if (typeof window !== "undefined") {
    browserClient = client
    browserKey = signature
  }
  return client
}
