# CollectBot performance implementation

## Request path

Next App Router keeps the authenticated layout mounted. It passes verified workspace metadata to WorkspaceData and the selector. The layout no longer repeats the selected business query or checks the admin table on every workspace load. Pages, admin access and mutations still go through the proxy. For 15 exact GET paths, src/lib/auth/guardedReads.ts delegates verification to handlers that call requireBusinessUser directly or through readWorkspace. A client-supplied identity is never sufficient. The Supabase SSR client verifies the user and can refresh cookies. Owner reads match business ID and user ID together. Other reads resolve memberships, require an active non-deleted employee and recheck the role. API route checks remain authoritative.

The proxy sets private, no-store on API passes. The four aggregate reads add Server-Timing fields auth, access, db, json and total in milliseconds. The db field includes the RPC round trip. The total begins inside the handler, excluding proxy, startup and transport. There is no payload, SQL text, tenant ID or credential in these timing headers. Errors remain errors. An unavailable RPC returns 503.

## Browser and Electron renderer

One TanStack Query v5 client lives inside the keyed workspace layout. The key includes user, business and role. Each query also includes resource and URL with filters, sort and pagination. A header permits the server to reject a mismatched context, never to grant access. There is no query persistence or shared server data cache.

| Owner data | Fresh for | Refresh behavior |
| --- | ---: | --- |
| Overview, expenses, approvals, sidebar counts | 10 s | Active writes invalidate related queries. Stale data revalidates on remount, focus or reconnect. |
| Invoices, reminders, tasks, notifications and other reads | 15 s | Shared requests deduplicate. Notifications load on opening the dialog. |
| Clients, employees, sales, marketing | 45 s | Search and page keys stay separate. |
| Departments | 120 s | Department and employee writes invalidate dependent queries. |
| Non-owner | 0 s | No speculative data warming. Unobserved queries are eligible for immediate collection. |

Inactive owner data is collected after 120 seconds. Stale time does not cause polling or enforce an expiry on a continuously mounted screen. Queries have a 15-second timeout, accept cancellation and do not automatically retry. Visible snapshot times and refresh indicators on finance and other major screens distinguish cached content. Initial errors offer retry. Refresh errors preserve the prior snapshot with a warning.

Confirmed writes cancel outdated in-flight reads, remove inactive affected snapshots, refresh active views and send resource invalidations to other tabs in the same scope. Failed writes do not publish optimistic financial results. Access errors clear the cache. Session changes, explicit logout, workspace selection and browser history restoration reset private state. BroadcastChannel is used where available. Access revoked in another session becomes visible at the next authorization check. Credit and payment decisions remain on the server. The invoice list sends the remaining balance for a partially paid invoice and checks the returned status before reporting full payment.

The sidebar and mobile links prioritize click, focus and pointer intent. Intent waits 75 ms before warming an eligible owner route and its data. On departure, the previous eligible route can be prepared for a return visit after 80 ms. These timers schedule speculative work only. Hidden tabs, data saver, 2G and concurrent fetch pressure limit speculative work. The content is rendered as soon as ready. Next full prefetch is limited to known workspace list screens. There is no global extension of dynamic route lifetimes. Payments, document details, admin and forms stay outside that list. A focused prefetch can incur network work before the click.

The invoice and client lists render 12 records per page, use stable tie breakers and debounce text entry for 200 ms. URL changes remount the invoice filter state only when its search parameters change. The finance and overview chart bundle loads separately. Sidebar subcomponents have stable component types. No Electron source change or installer replacement is required to consume the renderer when an approved release reaches the configured host.

## Database rollout and rollback

The local migration [20261223_read_performance.sql](../supabase/migrations/20261223_read_performance.sql) depends on the [workspace integrity migration](../supabase/migrations/20261219_workspace_integrity.sql). No hosted migration ran. Test against a staging copy before deploying the dependent routes.

1. Check existing department columns and constraints, function signatures, privileges, duplicate indexes, schema cache state and data distributions. Back up the database. Confirm the service role has the base table privileges expected in the target environment. The migration preserves RLS and makes all four invoker functions executable only by the service role and the database owner or other privileged roles.
2. Inspect tenant-scoped EXPLAIN ANALYZE with buffers under realistic row counts and permissions. The invoice recent index is on business_id, created_at descending, id descending. The directory index is on business_id, name, id. These improve the default windows. Exact totals still scan the relevant rows. Additional indexes consume storage and add write cost. Do not add speculative search or policy indexes without evidence.
3. The transaction has a 5-second lock timeout. Regular index builds can still block writers once acquired. Department status and description require table locks. On large busy systems have the database operator prepare the two indexes concurrently outside the transaction and verify their definitions and validity before the migration. The default department status is active. Reconcile existing historical archives first.
4. Run the migration in staging, verify API schema discovery, validate exact totals, failed access, role redaction, duplicate payments and cross-tenant joins, then test the dependent web build. Compare actual region and network timings with these local measurements. Production changes require separate approval.
5. A failure inside the transaction rolls back its changes. After a successful rollout, revert the application first if necessary. Leave additive columns in place to retain department data. After confirming no consumers, remove only newly created cb_dashboard_read, cb_invoice_page, cb_client_page and cb_sidebar_counts functions by the signatures in the grant block. Restore any previous definitions and privileges from backup. Remove only newly created cb_invoice_recent and cb_client_directory indexes with concurrent drops outside a transaction if necessary. Check for invalid concurrent indexes after an interrupted build.

## Additional pass (client singletons, projections, lazy modals, and SSR sidebar seed)

- Reused module-level Supabase singletons in `src/lib/supabase/serviceRole.ts` and `src/lib/supabase/client.ts` (keyed by URL and key) to stop constructing new clients on every request or render.
- Added optional `minimalBusiness` projection in `src/lib/auth/checkRole.ts` and enabled it in `src/lib/auth/readRequest.ts` so the four RPC reads fetch only `id, name, currency, user_id, created_at` instead of `SELECT *` on `businesses`.
- Parallelized independent queries in `GET /api/clients/[id]` (`client` + `invoices`) and `GET /api/settings/business` (`subscriptions`, `employee_permissions`, `role_permissions`), and fixed `subscriptions` column selection to match `schema.sql` (`plan_name`).
- Replaced `SELECT *` with explicit field projections on `GET /api/tasks`, `GET /api/expenses`, `GET /api/approvals` (including target `expenses`), `GET /api/departments`, `GET /api/marketing/campaigns`, `GET /api/marketing/coupons`, and `GET /api/invoices/[id]` (nested `business`). Hoisted `Intl.DateTimeFormat` in `GET /api/reminders`.
- Deferred `/api/employees` loading on `/dashboard/sales` until the Add Lead dialog opens, eliminating a redundant API call (`1 auth + 5 queries`) on every Sales page load.
- Extracted `src/components/shared/EmployeeProductivityChart.tsx` and loaded it via `next/dynamic` (`ssr: false`) inside `src/app/(dashboard)/settings/employees/page.tsx` so `recharts` is no longer statically bundled into the Employees page.
- Memoized `NavLink`, `SectionHeader`, and `SubLink` in `src/components/layout/ContextSidebar.tsx`, stabilized `toggleSection` and `useNavigationIntent`, and memoized derived KPI/filter calculations in Sales, Marketing, Expenses, and Approvals (fixing fallback `[]` dependencies on `result.data`).
- Seeded owner `cb_sidebar_counts` directly in `src/app/(dashboard)/layout.tsx` into `WorkspaceData` (`initialQueries`), eliminating the redundant `/api/stats/sidebar` cold-load HTTP request across every dashboard page while keeping non-owner `staleTime: 0, gcTime: 0` isolation intact.

## Reproducing the local tests

Use a disposable checkout with built dependencies and no production credentials. Run npm test, npm run test:database, node tests/integration/perf-sql.mjs and npm run desktop:compile. Create dist if absent. The browser and desktop harnesses require installed Chrome and Electron. In a dedicated shell set the following loopback-only values before both build and start.

```powershell
$env:NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:3419"
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = "isolated-public-key-for-benchmark"
$env:SUPABASE_SERVICE_ROLE_KEY = "local-only-benchmark"
$env:NEXT_PUBLIC_APP_URL = "http://127.0.0.1:3427"
npm run build
npm run start -- -H 127.0.0.1 -p 3427
```

Run the following commands sequentially in a second shell. These harnesses reuse one loopback port. perf-actions creates only disposable database records. perf-desktop uses a new test profile under dist, then reopens it.

```powershell
node tests/integration/performance.mjs local
node tests/integration/perf-pages.mjs
node tests/integration/perf-actions.mjs
node tests/integration/perf-events.mjs
node tests/integration/perf-desktop.mjs
npm run test:ui
```

Stop the test server afterwards. Rebuild in the normal environment before local use. Never deploy the loopback build. Baseline captures predate these changes. Using the label before alone does not restore the earlier application.
