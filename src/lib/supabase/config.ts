// Shared by browser auth, SSR, the proxy and desktop exchange. A missing
// project must never silently connect a preview or test build to production.
export function publicSupabaseConfig() {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const rawKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  if (!rawUrl || !rawKey) throw new Error("Missing public Supabase configuration")
  const { protocol, hostname } = new URL(rawUrl)
  if (protocol !== "https:" && !(protocol === "http:" && ["localhost", "127.0.0.1"].includes(hostname))) {
    throw new Error("Invalid Supabase URL")
  }
  return { rawUrl, rawKey }
}
