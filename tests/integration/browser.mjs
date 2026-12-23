import { chromium } from "playwright-core"
import assert from "node:assert/strict"
import { mkdirSync } from "node:fs"

// Run against an isolated local production build. Never submit credentials.
const origin = "http://127.0.0.1:3427"
const browser = await chromium.launch({ channel: "chrome", headless: true })
mkdirSync("dist/qa", { recursive: true })
try {
  const page = await browser.newPage()
  await page.route("**/*", route => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort())
  for (const path of ["/login", "/signup", "/", "/join", "/forgot-password"]) {
    const response = await page.goto(origin + path, { waitUntil: "domcontentloaded" })
    assert.equal(response.status(), 200)
    assert.equal(new URL(page.url()).pathname, path)
    await page.waitForTimeout(700)
    for (const width of [360,390,768,1024,1280,1366,1440,1920]) {
      await page.setViewportSize({ width, height: 820 })
      await page.waitForTimeout(100)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      assert.ok(overflow <= 0, path + " overflow at " + width)
      if ([360,1366].includes(width)) await page.screenshot({ path: "dist/qa/after" + path.slice(1) + width + ".png" })
    }
    console.log(path, "8 widths OK, DOMContentLoaded ms", await page.evaluate(() => Math.round(performance.getEntriesByType("navigation")[0].domContentLoadedEventEnd)))
  }
  await page.goto(origin + "/login")
  await page.getByRole("link", { name: /forgot password/i }).click()
  await page.waitForURL(origin + "/forgot-password")
  await page.getByRole("link", { name: "Back to sign in" }).click()
  await page.waitForURL(origin + "/login")
  for (const path of ["clients","invoices","dashboard/overview","stats/sidebar","tasks","expenses","approvals","departments","employees","settings/business","notifications","reminders","marketing/campaigns","marketing/coupons","sales/leads"]) {
    const response = await page.request.get(origin + "/api/" + path, {maxRedirects:0})
    assert.equal(response.status(),401,path)
    assert.match(response.headers()["cache-control"], /no-store/,path)
  }
  console.log("15 private reads rejected without a session")
  for (const [path, status] of Object.entries({
    "/api/auth/route-user": 401, "/api/expenses": 401, "/api/tasks": 401, "/api/admin/businesses": 401,
    "/api/auth/desktop/exchange": 400, "/api/auth/desktop/login": 400, "/api/webhooks/razorpay": 401,
    "/api/clients": 401, "/api/approvals": 401, "/api/invoices": 401, "/api/exports/generate": 401,
    "/api/departments": 401, "/api/employees": 401, "/api/auth/switch-workspace": 401,
  })) {
    const response = await page.request.fetch(origin + path, { method: path.endsWith("login") ? "GET" : "POST", data: {}, maxRedirects: 0 })
    console.log(path, response.status())
    assert.equal(response.status(), status)
  }
} finally {
  await browser.close()
}
