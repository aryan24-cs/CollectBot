# Deployment and rollback checklist

Repository aryan24-cs/CollectBot, production branch master, current commit d8d974f511cf140bfdc8f4c3f71bbcdc067f30ce. Local changes remain uncommitted. Do not use the current local build for a production release. The tag workflow can publish automatically.

Proposed commit subject

`Harden CollectBot desktop startup and tenant access, reconcile invoice payments and prepare Windows beta`

## Before review

- [ ] Resolve the [credential incident](security-audit.md) before sharing a patch. Deleted lines in a raw diff can expose the original secret. Verify no credentials, .env files, profiles, logs, installers, .next, dist or desktop/dist are staged. Review pre-existing icon, desktop and test edits with their owner.
- [ ] Review the [change inventory](#working-tree-inventory) and migration with a second engineer. Work on a separate review branch after approval. Do not push to master automatically. Check GitHub branch protections and Vercel production branch settings.
- [ ] Use Node 22, npm ci and an isolated preview. Resolve lint failures, investigate audit results and run the full [verification sequence](implementation-progress.md) including artifact tests after packaging.
- [ ] Establish staging users for owner, finance, sales, marketing, other employee, support, admin, super admin and a second business. Seed only test data. Check suspended users, stale workspace cookies and direct API calls.

## Configuration

| Scope | Settings | Review |
|---|---|---|
| Public web configuration | NEXT_PUBLIC_APP_URL, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY | Supply the correct HTTPS origin and matching project at build and runtime. Production origin is https://collectbot.vercel.app. Supply isolated preview values |
| Server | SUPABASE_SERVICE_ROLE_KEY | Rotate exposed credential. Never prefix a privileged key with NEXT_PUBLIC |
| Desktop login on server | DESKTOP_TICKET_ENCRYPTION_KEY | Missing locally. Provision a stable shared 32-byte secret, for example 64 hex characters. Do not ship it in Electron |
| Checkout and webhook | RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET | Use sandbox credentials in staging. Verify custom gateway secrets, active modes and provider events against /api/webhooks/razorpay |
| Email | SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM_EMAIL | Use a mail capture service for preview and verify sender ownership separately |
| Jobs | CRON_SECRET, optional INTERAKT_API_KEY | Authorize scheduled jobs with Bearer secret. Interakt key missing locally. Automated WhatsApp is unavailable in this build. vercel.json schedules reminders at 09:00 UTC. Daily summary requires separate scheduling and explicit owner preference |
| Windows CI | WIN_CSC_LINK, WIN_CSC_KEY_PASSWORD, workflow GITHUB_TOKEN | Configure signing and minimum necessary release permissions on the protected runner. Never embed these in the package |

Configure Supabase Auth site and redirect URLs for the exact deployment and /api/auth/callback flows including recovery and desktop state. Check Google provider configuration, email confirmation and permitted recovery URLs. Provision admin_users by actual auth user ID with is_active and the approved role. Review storage rules for logos and invoice PDFs. Do not use a public invoice bucket as a substitute for authorized file access.

## PostgreSQL rollout

1. Compare the target schema, helper functions, RLS, triggers, grants, extensions and existing API clients against schema.sql. Take a restorable backup and capture existing ACLs and function definitions. Use schema.sql only for a disposable fresh environment. Never replay the full snapshot over production.
2. Preflight duplicate non-null payments.razorpay_payment_id values, inconsistent invoice totals and balances, historical cross-business references and multiple subscription rows. Stop and reconcile conflicts with the owner. The unique index is intentionally allowed to fail on duplicates.
3. Apply [desktop tickets](../supabase/migrations/20261111_desktop_auth_tickets.sql) if absent, then [workspace integrity](../supabase/migrations/20261219_workspace_integrity.sql) once in staging. The latter removes the legacy owner uniqueness constraint, adds business type and reminder preferences, adds a private dispatch claim table, changes grants, installs active employee resolution, seven transaction/aggregate RPCs and a unique provider index. The migration assumes the base schema and Supabase roles exist.
4. Verify service-role execution and anonymous and authenticated denial. Check the schema cache, row counts, all browser consumers affected by revocations, owner totals, partial payment, duplicate events, cancellation, employee permissions and approval retries. Verify reminder opt-in and reconcile pending or failed dispatches against mail logs before considering manual resends. Test lock duration on representative data.
5. Coordinate approved maintenance, application release and schema changes. Old clients using direct grants or a previous callback contract may fail. Confirm new and old version behavior before enabling traffic. No production migration has been run.

## Vercel and desktop

- [ ] Create a preview only after approval. Use isolated service configuration. Confirm /api/health, page redirects, auth, RLS, provider sandbox, webhook and cron behavior. Check stored secrets and redacted logs. No production promotion until sign-off.
- [ ] Coordinate deployment of the login, callback and exchange with the desktop verifier protocol. Existing clients may require an upgrade before they can authenticate. Keep the one-time verifier requirement. The local NSIS package loads the hosted service and does not deploy server code.
- [ ] Confirm version against public and private drafts and tags. The public GitHub Releases API returned zero entries. The remote tag v0.1.1 exists. Version 0.1.2-beta.1 sorts above that tag. The local build has been delivered for evaluation. Reserve a fresh version for any subsequent changed binary.
- [ ] For beta configure channel beta and matching prerelease tag. For stable use a new non-prerelease version, latest channel and latest.yml. Keep package, lock, CI tag and feed in sync. The current workflow publishes on matching tags. Get separate approval before tagging or publishing.
- [ ] Run signed Windows packaging on a clean runner. Check Authenticode, publisher, installer metadata, SHA-256 and manifest SHA-512 against final bytes. Include the exact setup exe, .exe.blockmap, .exe.sha256, SHA256SUMS.txt, correct channel YAML and reviewed release notes. Test signed install, upgrade, rejected signatures, missing manifest and interrupted download on both Windows targets. Verify downgrade protection, existing profiles and restoration.

## Rollback

Before rollout, rehearse rollback with the previous compatible application and a disposable database. On a migration error, roll back the transaction, inspect the specific conflict, then correct the migration or data with approval. After commit, pause affected writes and jobs, capture new transactions and prefer a forward correction. If reversing, restore captured grants and function bodies only after security review, retire new RPCs only after consumers have moved off them, and retain new tables and data for reconciliation. Never restore the exposed credential or re-enable an unsafe fallback. Restore owner uniqueness only after verifying there are no multi-workspace owners. Do not discard post-backup payments or invitation changes. Restore Vercel to a compatible reviewed build. For desktop, publish a corrected higher version after authorization. Keep AppData and prohibit automatic downgrade.

## Working tree inventory

The entries below use Git short status. They include earlier user edits and newly generated review evidence. Build products and local credentials are excluded.

114 modified tracked files and 37 untracked files, including eight screenshots. The tracked diff contains 2,208 inserted and 3,726 deleted lines. No tracked file was deleted. The index is empty. Git diff whitespace checks passed.

```text
 M .github/workflows/release-desktop.yml
 M desktop/assets/icon.ico
 M desktop/assets/offline.html
 M desktop/build.mjs
 M desktop/src/main.ts
 M desktop/src/menu.ts
 M desktop/src/security.ts
 M desktop/src/updater.ts
 M electron-builder.yml
 M eslint.config.mjs
 M package-lock.json
 M package.json
 M schema.sql
 M src/app/(auth)/login/page.tsx
 M src/app/(auth)/select-workspace/page.tsx
 M src/app/(auth)/signup/page.tsx
 M src/app/(dashboard)/clients/[id]/page.tsx
 M src/app/(dashboard)/dashboard/marketing/page.tsx
 M src/app/(dashboard)/dashboard/page.tsx
 M src/app/(dashboard)/invoices/[id]/page.tsx
 M src/app/(dashboard)/invoices/new/page.tsx
 M src/app/(dashboard)/layout-client.tsx
 M src/app/(dashboard)/layout.tsx
 M src/app/(dashboard)/settings/branding/page.tsx
 M src/app/(dashboard)/settings/employees/page.tsx
 M src/app/(dashboard)/settings/page.tsx
 M src/app/(dashboard)/settings/roles/page.tsx
 M src/app/admin/businesses/page.tsx
 M src/app/admin/layout.tsx
 M src/app/api/admin/businesses/[businessId]/features/route.ts
 M src/app/api/admin/businesses/[businessId]/route.ts
 M src/app/api/admin/businesses/[businessId]/subscription/route.ts
 M src/app/api/admin/businesses/route.ts
 M src/app/api/admin/logs/route.ts
 M src/app/api/admin/middleware.ts
 M src/app/api/admin/plans/[planId]/route.ts
 M src/app/api/admin/plans/route.ts
 M src/app/api/admin/stats/route.ts
 M src/app/api/approvals/route.ts
 M src/app/api/auth/callback/route.ts
 M src/app/api/auth/desktop/exchange/route.ts
 M src/app/api/auth/desktop/login/route.ts
 M src/app/api/auth/route-user/route.ts
 M src/app/api/auth/switch-workspace/route.ts
 M src/app/api/auth/workspaces/route.ts
 M src/app/api/clients/[id]/route.ts
 M src/app/api/clients/route.ts
 M src/app/api/cron/daily-summary/route.ts
 M src/app/api/cron/reminders/route.ts
 M src/app/api/dashboard/overview/route.ts
 M src/app/api/departments/[id]/route.ts
 M src/app/api/departments/route.ts
 M src/app/api/email/welcome/route.ts
 M src/app/api/employees/[id]/route.ts
 M src/app/api/employees/join/route.ts
 M src/app/api/employees/route.ts
 M src/app/api/expenses/route.ts
 M src/app/api/exports/generate/route.ts
 M src/app/api/health/route.ts
 M src/app/api/invoices/[id]/cancel/route.ts
 M src/app/api/invoices/[id]/mark-paid/route.ts
 M src/app/api/invoices/[id]/pdf/route.ts
 M src/app/api/invoices/[id]/remind/route.ts
 M src/app/api/invoices/[id]/route.ts
 M src/app/api/invoices/[id]/send/route.ts
 M src/app/api/invoices/[id]/status/route.ts
 M src/app/api/invoices/route.ts
 M src/app/api/marketing/campaigns/route.ts
 M src/app/api/marketing/coupons/route.ts
 M src/app/api/pay/[invoiceId]/query/route.ts
 M src/app/api/pay/[invoiceId]/route.ts
 M src/app/api/payments/create-order/route.ts
 M src/app/api/payments/route.ts
 M src/app/api/payments/verify/route.ts
 M src/app/api/reminders/route.ts
 M src/app/api/roles/[id]/route.ts
 M src/app/api/roles/route.ts
 M src/app/api/sales/leads/[id]/route.ts
 M src/app/api/sales/leads/route.ts
 M src/app/api/settings/branding/route.ts
 M src/app/api/settings/business/route.ts
 M src/app/api/settings/gateways/route.ts
 M src/app/api/settings/logo/route.ts
 M src/app/api/settings/route.ts
 M src/app/api/settings/subscription/upgrade/route.ts
 M src/app/api/settings/team/route.ts
 M src/app/api/stats/sidebar/route.ts
 M src/app/api/tasks/[id]/route.ts
 M src/app/api/tasks/route.ts
 M src/app/api/webhooks/razorpay/route.ts
 M src/app/globals.css
 M src/app/join/page.tsx
 M src/app/not-found.tsx
 M src/app/onboarding/page.tsx
 M src/app/pay/[invoiceId]/page.tsx
 M src/app/pay/[invoiceId]/success/page.tsx
 M src/app/privacy/page.tsx
 M src/app/terms/page.tsx
 M src/components/layout/ContextSidebar.tsx
 M src/components/layout/Header.tsx
 M src/components/layout/TopBar.tsx
 M src/lib/auth/checkRole.ts
 M src/lib/auth/desktopTickets.ts
 M src/lib/auth/workspaces.ts
 M src/lib/email/send.ts
 M src/lib/env.ts
 M src/lib/razorpay/client.ts
 M src/lib/razorpay/createPaymentLink.ts
 M src/lib/reminders/processor.ts
 M src/lib/supabase/client.ts
 M src/lib/supabase/server.ts
 M src/lib/supabase/serviceRole.ts
 M src/proxy.ts
 M tests/desktop-security.test.mjs
?? desktop/assets/icon.ico.png
?? desktop/generate-icon.mjs
?? desktop/src/diagnostics.ts
?? docs/bug-tracker.md
?? docs/deployment-checklist.md
?? docs/desktop-diagnostics.md
?? docs/engineering-audit.md
?? docs/feature-verification.md
?? docs/final-production-readiness.md
?? docs/implementation-progress.md
?? docs/performance-audit.md
?? docs/qa/afterlogin1366.png
?? docs/qa/afterlogin360.png
?? docs/qa/aftersignup1366.png
?? docs/qa/aftersignup360.png
?? docs/qa/beforelogin1366.png
?? docs/qa/beforelogin360.png
?? docs/qa/beforesignup1366.png
?? docs/qa/beforesignup360.png
?? docs/security-audit.md
?? docs/ui-design-system.md
?? public/collectbot.png
?? src/app/(auth)/forgot-password/page.tsx
?? src/app/(auth)/reset-password/page.tsx
?? src/app/api/notifications/route.ts
?? src/components/layout/Notifications.tsx
?? src/components/shared/RecoveryForm.tsx
?? src/lib/apiFailure.ts
?? src/lib/auth/employeeLinks.ts
?? src/lib/auth/taskValidation.ts
?? src/lib/razorpay/workspace.ts
?? src/lib/reminders/schedule.ts
?? src/lib/supabase/config.ts
?? supabase/migrations/20261219_workspace_integrity.sql
?? tests/implementation.test.mjs
?? tests/integration/browser.mjs
?? tests/integration/workspaces.mjs
```
