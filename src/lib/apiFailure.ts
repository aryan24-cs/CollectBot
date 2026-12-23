import { NextResponse } from "next/server"

/** Keep database, provider and request details out of HTTP responses and logs. */
export function apiFailure(error: unknown, route: string, message = "Request failed. Please try again.") {
  if (error instanceof SyntaxError && /JSON/i.test(error.message)) {
    return NextResponse.json({ success: false, error: "Invalid JSON." }, { status: 400 })
  }
  const reference = crypto.randomUUID()
  console.error("API failure", { route, reference, category: error instanceof Error ? "exception" : "upstream" })
  return NextResponse.json({ success: false, error: message, reference }, { status: 500 })
}
