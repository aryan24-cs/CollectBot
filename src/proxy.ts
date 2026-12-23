import { guardedReads } from "@/lib/auth/guardedReads"
import { publicSupabaseConfig } from "@/lib/supabase/config"
import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"
import { getUserWorkspaces, determineRoleDashboard } from "@/lib/auth/workspaces"

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname
  const isApiRoute = path.startsWith("/api/")

  // ─────────────────────────────────────────
  // CORS & Origin Security Guard
  // ─────────────────────────────────────────
  const origin = request.headers.get("origin")
  const isAllowedOrigin = (orig: string | null): boolean => {
    if (!orig) return true
    try {
      const url = new URL(orig)
      if (process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(url.hostname)) return true
      const allowed = ["https://collectbot.vercel.app", "https://collectbot.in", "https://www.collectbot.in"]
      if (process.env.NEXT_PUBLIC_APP_URL) allowed.push(new URL(process.env.NEXT_PUBLIC_APP_URL).origin)
      return url.protocol === "https:" && allowed.includes(url.origin)
    } catch {
      return false
    }
  }

  if (isApiRoute && !["GET", "HEAD"].includes(request.method) && !isAllowedOrigin(origin)) {
    return NextResponse.json({ error: "Origin denied" }, { status: 403 })
  }
  if (isApiRoute && request.method === "OPTIONS") {
    if (origin && !isAllowedOrigin(origin)) {
      return new NextResponse(null, { status: 403 })
    }
    return new NextResponse(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin || "*",
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, x-razorpay-signature, x-client-info",
        "Access-Control-Max-Age": "86400",
      },
    })
  }

  // ─────────────────────────────────────────
  // 1. PUBLIC ROUTES (Zero-Overhead Bypass)
  // ─────────────────────────────────────────
  const publicRoutes = ["/", "/join", "/forgot-password", "/pricing", "/about", "/contact", "/privacy", "/refund", "/terms"]
  const publicPrefixes = [
    "/pay/",
    "/api/pay/",
    "/api/payments/verify",
    "/api/payments/create-order",
    "/api/webhooks/",
    "/api/health",
    "/api/auth/callback",
    "/api/cron/",
    "/api/auth/desktop",
    "/api/employees/join",
  ]

  const isPublic =
    publicRoutes.includes(path) ||
    publicPrefixes.some((prefix) => path.startsWith(prefix))

  if (isPublic || (request.method === "GET" && guardedReads.has(path))) {
    const pass = NextResponse.next()
    if (isApiRoute || path.startsWith("/pay/")) pass.headers.set("Cache-Control", "private, no-store")
    return pass
  }

  // ─────────────────────────────────────────
  // 2. AUTH ROUTES
  // ─────────────────────────────────────────
  const authRoutes = ["/login", "/signup", "/forgot-password"]
  const isAuthRoute = authRoutes.includes(path)
  const isSelectWorkspaceRoute = path === "/select-workspace"

  const response = NextResponse.next()
  response.headers.set("Cache-Control", "private, no-store")

  try {
    const { rawUrl, rawKey } = publicSupabaseConfig()

    const supabase = createServerClient(rawUrl, rawKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    })

    const {
      data: { user },
    } = await supabase.auth.getUser()

    // Unauthenticated State
    if (!user) {
      if (isAuthRoute) return response
      if (isApiRoute) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      }
      return NextResponse.redirect(new URL("/login", request.url))
    }

    if (isApiRoute || path === "/reset-password") {
      return response
    }

    // ─────────────────────────────────────────
    // 4. SUPER ADMIN FAST PATH
    // ─────────────────────────────────────────
    if (path.startsWith("/admin")) return response // admin layout enforces active membership
    if (isAuthRoute || path === "/onboarding") {
      const { data: admin } = await getSupabaseServiceRoleClient().from("admin_users")
        .select("id").eq("user_id", user.id).eq("is_active", true).maybeSingle()
      if (admin) return NextResponse.redirect(new URL("/admin/overview", request.url))
    }

    // ─────────────────────────────────────────
    // 5. RESOLVE USER WORKSPACES FOR PAGE ROUTING
    // ─────────────────────────────────────────
    const workspaces = await getUserWorkspaces(user.id)

    // User has 0 workspaces -> Force Onboarding
    if (workspaces.length === 0) {
      if (path === "/onboarding") {
        return response
      }
      return NextResponse.redirect(new URL("/onboarding", request.url))
    }

    // Authenticated user hitting Auth Routes (login/signup)
    if (isAuthRoute) {
      if (workspaces.length === 1) {
        const dest = determineRoleDashboard(workspaces[0].role)
        return NextResponse.redirect(new URL(dest, request.url))
      }
      return NextResponse.redirect(new URL("/select-workspace", request.url))
    }

    // If user is accessing /select-workspace, allow it
    if (isSelectWorkspaceRoute) {
      return response
    }

    // ─────────────────────────────────────────
    // 6. ACTIVE WORKSPACE DETERMINATION & ROUTE ACCESS
    // ─────────────────────────────────────────
    const activeBusinessIdCookie = request.cookies.get("cb_active_business_id")?.value
    let activeWorkspace = workspaces.find((w) => w.businessId === activeBusinessIdCookie)

    if (!activeWorkspace) {
      // Default to first owned business, or first available membership
      activeWorkspace = workspaces.find((w) => w.isOwner) || workspaces[0]
      response.cookies.set("cb_active_business_id", activeWorkspace.businessId, {
        path: "/",
        httpOnly: false,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 60 * 60 * 24 * 30,
      })
    }

    const userRole = activeWorkspace.role
    const targetDashboard = determineRoleDashboard(userRole)

    // Prevent non-owners from entering onboarding page
    if (!activeWorkspace.isOwner && path === "/onboarding") {
      return NextResponse.redirect(new URL(targetDashboard, request.url))
    }

    // ─────────────────────────────────────────
    // 7. DEPARTMENT SCOPE SECURITY ENFORCEMENT
    // ─────────────────────────────────────────
    if (path === "/dashboard" && userRole !== "OWNER") return NextResponse.redirect(new URL(targetDashboard, request.url))
    const financePaths = ["/dashboard/finance", "/invoices", "/expenses", "/approvals", "/reminders", "/settings/gateways", "/settings/exports"]
    const salesPaths = ["/dashboard/sales"]
    const marketingPaths = ["/dashboard/marketing"]

    const isFinancePath = financePaths.some((p) => path.startsWith(p))
    const isSalesPath = salesPaths.some((p) => path.startsWith(p))
    const isMarketingPath = marketingPaths.some((p) => path.startsWith(p))

    if (isFinancePath && userRole !== "OWNER" && userRole !== "FINANCE") {
      return NextResponse.redirect(new URL(targetDashboard, request.url))
    }
    if (isSalesPath && userRole !== "OWNER" && userRole !== "SALES") {
      return NextResponse.redirect(new URL(targetDashboard, request.url))
    }
    if (isMarketingPath && userRole !== "OWNER" && userRole !== "MARKETING") {
      return NextResponse.redirect(new URL(targetDashboard, request.url))
    }

    return response
  } catch (err) {
    console.error("Proxy middleware error:", err)
    if (isAuthRoute) return response
    if (isApiRoute) {
      return NextResponse.json({ error: "Internal middleware error" }, { status: 500 })
    }
    return new NextResponse("Workspace temporarily unavailable. Please retry.", { status: 503 })
  }
}



export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
}
