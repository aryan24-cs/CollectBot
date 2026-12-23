import "server-only"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"

let cachedClient: SupabaseClient | null = null
let cachedKey = ""

export function getSupabaseServiceRoleClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !key) throw new Error("Missing Supabase server configuration")
  const signature = `${url}\0${key}`
  if (cachedClient && cachedKey === signature) {
    return cachedClient
  }
  cachedClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  cachedKey = signature
  return cachedClient
}
