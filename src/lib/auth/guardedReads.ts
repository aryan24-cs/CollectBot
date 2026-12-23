// Only opt in handlers which perform their own server-side user check and
// refresh cookies. Mutations and every other route retain the proxy guard.
export const guardedReads = new Set([
  "/api/clients", "/api/invoices", "/api/dashboard/overview", "/api/stats/sidebar",
  "/api/tasks", "/api/expenses", "/api/approvals", "/api/departments",
  "/api/employees", "/api/settings/business", "/api/notifications", "/api/reminders",
  "/api/marketing/campaigns", "/api/marketing/coupons", "/api/sales/leads",
])

