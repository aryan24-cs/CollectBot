import { test } from "node:test"
import assert from "node:assert/strict"
import { build } from "esbuild"
import { createRequire } from "node:module"
import crypto from "node:crypto"

const require = createRequire(import.meta.url)

// Exercise the shipped TypeScript with only the external process and database boundaries replaced.
async function load(entry, db, dependencies = {}) {
  const result = await build({
    entryPoints: [entry], platform: "node", format: "cjs", bundle: true, write: false,
    external: [...Object.keys(dependencies), "electron", "electron-updater", "@/lib/supabase/serviceRole", "next/server", "zod"],
  })
  const mod = { exports: {} }
  function dependency(id) {
    if (id in dependencies) return dependencies[id]
    if (id === "@/lib/supabase/serviceRole") return { getSupabaseServiceRoleClient: () => db }
    if (id === "electron") return { app: { getVersion: () => "0.1.2-beta.1" } }
    if (id === "electron-updater") return {}
    return require(id)
  }
  new Function("require", "module", "exports", result.outputFiles[0].text)(dependency, mod, mod.exports)
  return mod.exports
}

test("desktop IPC refuses arbitrary domains and unsafe schemes", async () => {
  const { isApprovedExternalUrl } = await load("desktop/src/security.ts")
  assert.ok(isApprovedExternalUrl("https://checkout.razorpay.com/"))
  for (const url of ["file:///test", "https://example.org/", "http://wa.me/", "https://example.org@wa.me/"]) {
    assert.equal(isApprovedExternalUrl(url), false)
  }
})

test("application log sanitizer removes sign-in URLs and secret values", async () => {
  const { clean } = await load("desktop/src/diagnostics.ts")
  assert.doesNotMatch(clean("Error collectbot://auth/callback?ticket=example&state=nonce\nAuthorization: Bearer abc"), /example|nonce|abc/)
})

test("desktop ticket is bound to the verifier and consumed once", async () => {
  let row
  const db = { from() {
    let hash
    return {
      insert(data) { row = data; return {} },
      update() { return this }, eq(_, h) { hash = h; return this }, is() { return this },
      gt() { return this }, select() { return this }, delete() { return this }, lt() {},
      maybeSingle() {
        if (!row || row.ticket_hash !== hash) return { data: null }
        const data = row
        row = null
        return { data }
      },
    }
  } }
  const { createDesktopAuthTicket, consumeDesktopAuthTicket } = await load("src/lib/auth/desktopTickets.ts", db)
  const verifier = crypto.randomBytes(32).toString("hex")
  const challenge = crypto.createHash("sha256").update(verifier).digest("hex")
  const ticket = await createDesktopAuthTicket({ userId: "example", challenge, sessionData: { destination: "/dashboard" } })
  assert.notEqual(row.ticket_hash, ticket)
  assert.ok(row.session_data.__encrypted)
  assert.equal(await consumeDesktopAuthTicket(ticket, "0".repeat(64)), null)
  assert.deepEqual(await consumeDesktopAuthTicket(ticket, verifier), { destination: "/dashboard" })
  assert.equal(await consumeDesktopAuthTicket(ticket, verifier), null)
})

test("real webhook handler refuses unsigned payloads and never settles an authorization", async () => {
  const previous = process.env.RAZORPAY_WEBHOOK_SECRET
  const secret = crypto.randomBytes(32).toString("hex")
  process.env.RAZORPAY_WEBHOOK_SECRET = secret
  try {
    let writes = 0
    const db = {
      from() { return this }, select() { return this }, eq() { return this }, maybeSingle() { return { data: null } },
      rpc(name, args) {
        assert.equal(name, "cb_record_payment")
        assert.equal(args.p_amount, 1.23)
        writes++
        return { data: { invoice: { status: "partial" } } }
      },
    }
    const { POST } = await load("src/app/api/webhooks/razorpay/route.ts", db)
    const payment = { id: "pay_example", currency: "INR", amount: 123, notes: { invoice_id: crypto.randomUUID(), business_id: crypto.randomUUID() } }
    async function send(status, sign = true) {
      const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { ...payment, status } } } })
      const headers = sign ? { "x-razorpay-signature": crypto.createHmac("sha256",secret).update(body).digest("hex") } : {}
      return (await POST(new Request("https://example.invalid", { method: "POST", headers, body }))).status
    }
    assert.equal(await send("captured", false), 401)
    assert.equal(await send("authorized"), 422)
    assert.equal(writes, 0)
    assert.equal(await send("captured"), 200)
    assert.equal(writes, 1)
  } finally {
    if (previous === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET
    else process.env.RAZORPAY_WEBHOOK_SECRET = previous
  }
})

test("reminders require opt-in and respect due date, overdue frequency and maximum", async () => {
  const { reminderSchedule } = await load("src/lib/reminders/schedule.ts")
  const settings = { email_enabled: true, auto_remind_on_due_date: true, auto_remind_overdue: true, max_reminders: 2, overdue_frequency_days: 4 }
  assert.deepEqual(reminderSchedule(settings), [])
  settings.scheduled_email_opt_in = true
  assert.deepEqual(reminderSchedule(settings).map(m => m.offset), [0,4,8])
  assert.deepEqual(reminderSchedule({ ...settings, before_due_days: [1, 3, 7] }).map(m => m.offset), [-7,-3,-1,0,4,8])
  assert.deepEqual(reminderSchedule(settings, 2), [])
  assert.deepEqual(reminderSchedule({ ...settings, email_enabled: false }), [])
  assert.deepEqual(reminderSchedule({ ...settings, auto_remind_overdue: false }), [{ type: "due_day", offset: 0 }])
})

test("failed email never marks a draft sent or advances reminder counts", async () => {
  const invoice = {
    id: "i", status: "draft", client: { business_id: "b", email: "example@example.invalid" },
    items: [], business: { id: "b" }, balance_due: 15, total: 30, due_date: "2026-01-01",
  }
  const writes = []
  const db = {
    from() { return this }, select() { return this }, eq() { return this }, maybeSingle() { return { data: invoice } },
    update(row) { writes.push(row); return this }, insert(row) { writes.push(row); return {} },
  }
  let failing = true
  const send = async () => { if (failing) throw new Error("private information") }
  const deps = {
    "@/lib/auth/checkRole": { requireBusinessUser: () => ({ business: invoice.business }) },
    "@/lib/razorpay/createPaymentLink": { createPaymentLink({ amount }) {
      assert.equal(amount, 15)
      return { id: "link", url: "https://example.invalid" }
    } },
    "@/lib/email/send": { sendInvoiceEmail: send, sendReminderEmail: send },
    "@react-pdf/renderer": { renderToBuffer: () => Buffer.alloc(0) },
    "@/lib/pdf/InvoiceDocument": () => ({}),
  }
  const request = new Request("http://localhost", { method: "POST" })
  const params = Promise.resolve({ id: "i" })
  const issue = await load("src/app/api/invoices/[id]/send/route.ts", db, deps)
  const remind = await load("src/app/api/invoices/[id]/remind/route.ts", db, deps)
  const result = await issue.POST(request, { params })
  assert.equal(result.status, 502)
  assert.doesNotMatch(await result.text(), /private information/)
  invoice.status = "partial"
  assert.equal((await remind.POST(request, { params })).status, 502)
  assert.equal(writes.length, 0)
  failing = false
  assert.equal((await issue.POST(request, { params })).status, 200)
  assert.equal(writes[0].status, "partial")
  assert.equal(writes[1].message_type, "invoice_sent")
})

test("payment verification rejects missing, mismatched and unsigned link identifiers before gateway fetch", async () => {
  const db = { from() { return this }, select() { return this }, in() { return this }, eq() { return this },
    maybeSingle() { return { data: { payment_link_id: "plink_correct", balance_due: 15, business_id: "b" } } } }
  const secret = crypto.randomBytes(32).toString("hex")
  let calls = 0
  const { POST } = await load("src/app/api/payments/verify/route.ts", db, {
    "@/lib/razorpay/workspace": { workspaceGateway: () => ({ secret, client: { payments: { fetch(id) {
      calls++
      return { id, status: "captured", currency: "INR", amount: 1500 }
    } } } }) },
  })
  const body = { invoice_id: "i", razorpay_payment_id: "pay_test", razorpay_payment_link_status: "paid" }
  const verify = async () => (await POST(new Request("http://localhost", { method: "POST", body: JSON.stringify(body) }))).status
  assert.equal(await verify(), 400)
  body.razorpay_signature = "0".repeat(64)
  body.razorpay_payment_link_id = "plink_wrong"
  assert.equal(await verify(), 404)
  body.razorpay_payment_link_id = "plink_correct"
  assert.equal(await verify(), 401)
  assert.equal(calls, 0)
  body.razorpay_signature = crypto.createHmac("sha256", secret).update("plink_correct||paid|pay_test").digest("hex")
  assert.equal(await verify(), 200)
  assert.equal(calls, 1)
})

test("support administrators cannot write and unlisted users cannot read", async () => {
  let admin = { role: "support" }
  const db = {
    from() { return this }, select() { return this }, eq() { return this },
    maybeSingle() { return { data: admin } },
  }
  const { verifyAdminAccess } = await load("src/app/api/admin/middleware.ts", db, {
    "@/lib/supabase/server": () => ({ auth: { getUser: () => ({ data: { user: { id: "user" } } }) } }),
  })
  assert.equal((await verifyAdminAccess()).status, 200)
  assert.equal((await verifyAdminAccess("write")).status, 403)
  admin = { role: "super_admin" }
  assert.equal((await verifyAdminAccess("write")).status, 200)
  admin = null
  assert.equal((await verifyAdminAccess()).status, 403)
})

test("overlapping reminder jobs claim each audience once and preserve partial balances", async () => {
  const claims = new Map()
  const sent = []
  const invoice = {
    id: "one", due_date: "2026-12-05", status: "partial", updated_at: "v1", balance_due: 50,
    business_id: "company", payment_link: "https://example.invalid",
    client: { email: "client@example.invalid", business_id: "company" },
    business: { id: "company", email: "owner@example.invalid", reminder_settings: {
      owner_overdue_alert: true, scheduled_email_opt_in: true, email_enabled: true,
      auto_remind_overdue: true, overdue_frequency_days: 7,
    } },
  }
  const db = {
    from(table) {
      return {
        data: table === "invoices" ? [invoice] : [],
        select() { return this }, eq() { return this }, in() { return this }, gte() { return this },
        lte() { return this }, limit() { return this }, maybeSingle() { return { data: invoice } },
        insert(values) {
          if (table !== "reminder_dispatches") return {}
          if (claims.has(values.audience)) return { error: { code: "23505" } }
          claims.set(values.audience, "pending")
          return {}
        },
        update(values) {
          if (table === "invoices") assert.equal(values.status, "partial")
          this.state = values.state
          return this
        },
        match(values) { claims.set(values.audience, this.state); return {} },
        single() { return {} },
      }
    },
  }
  const { processAllReminders } = await load("src/lib/reminders/processor.ts", db, {
    "@/lib/email/client": { transporter: { sendMail: async message => sent.push(message.to) } },
    "@/lib/email/send": { sendReminderEmail: async message => { sent.push(message.to); assert.equal(message.amount, "₹50") } },
  })
  const now = new Date("2026-12-19T09:00:00Z")
  await Promise.all([processAllReminders(now), processAllReminders(now)])
  assert.deepEqual(sent.sort(), ["client@example.invalid", "owner@example.invalid"])
  assert.equal(claims.get("client"), "accepted")
  assert.equal(claims.get("owner"), "accepted")
})
