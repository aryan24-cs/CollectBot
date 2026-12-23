"use client"

import { useState } from "react"
import Link from "next/link"
import getSupabaseBrowserClient from "@/lib/supabase/client"

export default function RecoveryForm({ reset = false }: { reset?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState("")
  return <main className="grid min-h-dvh place-items-center bg-cream-50 px-5">
    <form className="w-full max-w-md space-y-5 rounded-card border border-surface-border bg-white p-7 shadow-card"
      onSubmit={async event => {
        event.preventDefault()
        const input = String(new FormData(event.currentTarget).get("value"))
        setBusy(true)
        setResult("")
        try {
          const client = getSupabaseBrowserClient()
          const { error } = reset ? await client.auth.updateUser({ password: input }) :
            await client.auth.resetPasswordForEmail(input.trim(), { redirectTo: location.origin + "/api/auth/callback?recovery=1" })
          if (error) throw error
          if (reset) {
            await client.auth.signOut({ scope: "local" })
            location.assign("/login")
          } else setResult("If an account exists, open the email link in this browser to choose a password.")
        } catch {
          setResult(reset ? "The link may have expired. Request another reset email." : "Unable to request a reset. Please retry.")
        } finally { setBusy(false) }
      }}>
      <p className="font-semibold text-brand-800">CollectBot</p>
      <h1 className="text-2xl font-bold">{reset ? "Choose a new password" : "Reset your password"}</h1>
      <label className="block text-sm">{reset ? "New password" : "Account email"}
        <input className="mt-2 block h-12 w-full rounded-button border px-3" name="value" required
          type={reset ? "password" : "email"} minLength={reset ? 8 : undefined} autoComplete={reset ? "new-password" : "email"} />
      </label>
      <button disabled={busy} className="btn-primary w-full">{busy ? "Please wait…" : reset ? "Save password" : "Send reset link"}</button>
      <p role="status" className="text-sm">{result}</p>
      <Link className="text-sm font-semibold text-brand-800" href={reset ? "/forgot-password" : "/login"}>{reset ? "Request a new link" : "Back to sign in"}</Link>
    </form>
  </main>
}

