import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"

import { publicSupabaseConfig } from "./config"

export default async function getSupabaseServerClient() {
  const cookieStore = await cookies()

  const { rawUrl, rawKey } = publicSupabaseConfig()
  return createServerClient(
    rawUrl,
    rawKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Ignored in Server Components
          }
        },
      },
    }
  )
}
