# Feature verification

“Build” means compilation and bundling. “Source” means code inspection. “DB” runs SQL against isolated PostgreSQL with test roles. “Handler” runs the actual bundled function with substituted external dependencies. “Chrome” runs the local production build. “Windows” uses the installed application. A successful build alone offers no evidence that a business operation succeeded.

| Module and feature | Before | Current implementation | Evidence | Next acceptance check |
|---|---|---|---|---|
| Home, legal and account forms | Existing pages, disconnected recovery | Shared branding and recovery paths | Chrome on home, login, signup, join and forgot | Submit with isolated mail capture, verify legal content |
| Registration, password and Google login | Inconsistent identity and routing | Session identity, verified invitations, PKCE callback | Build, unauthenticated HTTP | Confirm email, errors, provider consent, recovery and reset |
| Workspace selection and onboarding | Single-owner uniqueness and competing creates | Atomic creation and authorized active workspace | DB, switch denial | Switch between owner and employee, revoke mid-session |
| Desktop OAuth | Bearer handoff lacked private verifier binding | Encrypted, short-lived, verifier-bound exchange | Handler, DB grants, malformed HTTP | Positive and expired live sessions, cold link, refresh, logout |
| Dashboard and notification drawer | Unsupported metrics and repeated lookups | Retry, real campaign figures, scoped notifications and counts | Source, build | Role tabs and error/empty/loading states on actual data |
| Clients | Existing CRUD, dangerous deletion | History protection, CSV escaping | Client inserted in DB fixture, API denial | CRUD, pagination, filters and export with two organizations |
| Invoices and line items | Separate updates and false sent UI | Transactional totals, drafts, edit, retirement and delivery check | DB, handler | Reconcile PDF, edit/resend, concurrent email and cancellation |
| Public portal and queries | Excess fields, unavailable links | Minimized data and status filters | Build, source | Query spam, payment page with paid and unpaid accounts |
| Payments, links and webhooks | Mock order path and ambiguous settlement | Real gateway or failure, signed callbacks, row-locked settlement | Handler and DB | Provider sandbox, duplicate/out-of-order events, refund policy |
| Reminders and summaries | Missing settings join, misleading delivery status | Opt-in advance, due and overdue emails plus owner escalation. Daily summary handler is separate | Schedule, concurrent dispatch, DB uniqueness and manual failure tests | Verify SMTP, frequency, duplicate cron jobs and summary scheduling |
| Expenses and approvals | Separate writes and repeated lookups | Transactional create and single decision, batched lookups | DB cross-business, repeats | Finance and employee account flows and rejection UI |
| Employees, teams and invites | Unsafe account handling | Verified account linking and join, explicit mail failure | Source, unauthenticated denial | Invite, accept, deactivate and reactivate across workspaces |
| Departments and custom roles | Existing role editor and weak reference checks | Owner write checks and workspace reference validation | Source, build | Role CRUD and permission changes on every protected action |
| Tasks | Insufficient assignee/input validation | Scoped validation | DB fixture and HTTP denial | Assign, complete, reopen and deny another user's task |
| Sales | Existing lead pipeline | Scoped lead references and error handling | Source, build | Stage, conversion and search with sales account |
| Marketing | Fixed numbers, premature send claims | Stored metrics, draft campaigns, coupons | Source, build | Worker, consent, unsubscribe, queue retries and provider receipts absent or unverified |
| Finance, reports and exports | Existing aggregate and CSV routes | Finance guard, selected CSV injection protection | Source, denial | Over 1,000 records, refunds, export values and pending invoices |
| Business, branding, logo and gateways | Existing forms | Workspace owner edits, content checks, gateway selection | Source, build | Storage ACL, file size, branding preview, key management |
| Plans and subscription | Client-initiated upgrade path | Paid upgrades fail closed pending proof | Source, plan tests | Verified billing and entitlements not end-to-end |
| Admin directory, features, plans, subscriptions, audit | Identity fallback and filter/count issues | Active records, support read-only, aggregate RPC | Admin handler, DB totals, HTTP denial | Each role and destructive boundary on test records only |
| Desktop lifecycle, branding and updates | Earlier failure report, inconsistent feed | Packaged beta, native controls, recovery, scoped IPC | Windows and package inspection | Signed upgrade, Windows 10, DPI, live authentication |

## Route inventory

Page entries link to their component. Imports and endpoint references are direct static evidence. Shared layouts and indirect calls can add dependencies. Route entries identify direct table or storage names and RPCs. Permissions below identify the entry gate. Specific handlers also enforce role and object checks. Handler-level authorization is not established by the proxy alone. All routes are covered by the production build. Additional tests are listed above and in implementation-progress.md.

### Pages (41)

| Page source | Direct feature components | API references | Entry | Change |
|---|---|---|---|---|
| [`/forgot-password`](<../src/app/(auth)/forgot-password/page.tsx>) | shared/RecoveryForm | — | Public or auth flow | Added |
| [`/login`](<../src/app/(auth)/login/page.tsx>) | — | /api/auth/route-user | Public or auth flow | Revised |
| [`/reset-password`](<../src/app/(auth)/reset-password/page.tsx>) | shared/RecoveryForm | — | Session | Added |
| [`/select-workspace`](<../src/app/(auth)/select-workspace/page.tsx>) | — | /api/auth/switch-workspace, /api/auth/workspaces | Session | Revised |
| [`/signup`](<../src/app/(auth)/signup/page.tsx>) | — | /api/email/welcome | Public or auth flow | Revised |
| [`/approvals`](<../src/app/(dashboard)/approvals/page.tsx>) | — | /api/approvals | Workspace layout | Existing |
| [`/clients/[id]`](<../src/app/(dashboard)/clients/[id]/page.tsx>) | — | /api/clients/${clientId} | Workspace layout | Revised |
| [`/clients/new`](<../src/app/(dashboard)/clients/new/page.tsx>) | — | /api/clients | Workspace layout | Existing |
| [`/clients`](<../src/app/(dashboard)/clients/page.tsx>) | shared/FilterPills, shared/StatCard, shared/EmptyState | /api/clients, /api/clients/${clientToDelete.id} | Workspace layout | Existing |
| [`/dashboard/finance`](<../src/app/(dashboard)/dashboard/finance/page.tsx>) | shared/StatCard, shared/HeroStatSection, shared/FilterPills, shared/EmptyState | /api/dashboard/overview | Workspace layout | Existing |
| [`/dashboard/marketing`](<../src/app/(dashboard)/dashboard/marketing/page.tsx>) | — | /api/marketing/campaigns, /api/marketing/coupons | Workspace layout | Revised |
| [`/dashboard`](<../src/app/(dashboard)/dashboard/page.tsx>) | shared/StatCard | /api/dashboard/overview | Workspace layout | Revised |
| [`/dashboard/sales`](<../src/app/(dashboard)/dashboard/sales/page.tsx>) | — | /api/sales/leads, /api/settings/business, /api/employees, /api/sales/leads/${movingLead.id}, /api/sales/leads/${id} | Workspace layout | Existing |
| [`/expenses`](<../src/app/(dashboard)/expenses/page.tsx>) | shared/StatCard | /api/expenses, /api/settings/business | Workspace layout | Existing |
| [`/invoices/[id]`](<../src/app/(dashboard)/invoices/[id]/page.tsx>) | — | /api/invoices/${invoiceId}, /api/invoices/${invoiceId}/status, /api/invoices/${invoiceId}/cancel, /api/invoices/${invoiceId}/mark-paid, /api/invoices/${invoiceId}/remind, /api/invoices/${invoiceId}/pdf | Workspace layout | Revised |
| [`/invoices/new`](<../src/app/(dashboard)/invoices/new/page.tsx>) | — | /api/settings/business, /api/clients, /api/invoices/${editId}, /api/invoices, /api/invoices/${data.id}/send | Workspace layout | Revised |
| [`/invoices`](<../src/app/(dashboard)/invoices/page.tsx>) | shared/FilterPills, shared/StatCard, shared/EmptyState | /api/invoices, /api/invoices/${invoiceToDelete.id}, /api/invoices/${id}/mark-paid, /api/invoices/${id}/send, /api/invoices/${id}/remind | Workspace layout | Existing |
| [`/reminders`](<../src/app/(dashboard)/reminders/page.tsx>) | — | /api/reminders, /api/invoices/${log.invoice_id}/remind, /api/invoices/${invoiceId}/status, /api/invoices/${invoiceId}/remind | Workspace layout | Existing |
| [`/settings/branding`](<../src/app/(dashboard)/settings/branding/page.tsx>) | invoice/LiveInvoiceBuilder | /api/settings/branding | Workspace layout | Revised |
| [`/settings/departments`](<../src/app/(dashboard)/settings/departments/page.tsx>) | — | /api/departments, /api/departments/${editingDept.id}, /api/departments/${dept.id}, /api/departments/${mergingDept.id} | Workspace layout | Existing |
| [`/settings/employees`](<../src/app/(dashboard)/settings/employees/page.tsx>) | — | /api/employees, /api/employees/, /api/employees/${emp.id}, /api/settings/business, /api/employees/${editingEmployee.id} | Workspace layout | Revised |
| [`/settings/exports`](<../src/app/(dashboard)/settings/exports/page.tsx>) | — | /api/exports/generate | Workspace layout | Existing |
| [`/settings/gateways`](<../src/app/(dashboard)/settings/gateways/page.tsx>) | — | /api/settings/gateways | Workspace layout | Existing |
| [`/settings`](<../src/app/(dashboard)/settings/page.tsx>) | shared/StatCard | /api/settings/business, /api/settings, /api/settings/team, /api/settings/subscription/upgrade, /api/settings/logo | Workspace layout | Revised |
| [`/settings/roles`](<../src/app/(dashboard)/settings/roles/page.tsx>) | — | /api/roles, /api/roles/${selectedRole.id}, /api/roles/${roleId} | Workspace layout | Revised |
| [`/tasks`](<../src/app/(dashboard)/tasks/page.tsx>) | — | /api/tasks, /api/tasks/${taskId} | Workspace layout | Existing |
| [`/admin/businesses/[businessId]`](<../src/app/admin/businesses/[businessId]/page.tsx>) | — | /api/admin/businesses/${businessId}, /api/admin/businesses/${businessId}/features, /api/admin/businesses/${businessId}/subscription | Admin layout | Existing |
| [`/admin/businesses`](<../src/app/admin/businesses/page.tsx>) | — | /api/admin/businesses, /api/admin/businesses/${bizId} | Admin layout | Revised |
| [`/admin/logs`](<../src/app/admin/logs/page.tsx>) | — | /api/admin/logs | Admin layout | Existing |
| [`/admin/overview`](<../src/app/admin/overview/page.tsx>) | — | /api/admin/stats, /api/admin/logs | Admin layout | Existing |
| [`/admin`](<../src/app/admin/page.tsx>) | — | — | Admin layout | Existing |
| [`/admin/plans`](<../src/app/admin/plans/page.tsx>) | — | /api/admin/plans, /api/admin/plans/${editingPlan.id} | Admin layout | Existing |
| [`/admin/subscriptions`](<../src/app/admin/subscriptions/page.tsx>) | — | /api/admin/businesses | Admin layout | Existing |
| [`/join`](<../src/app/join/page.tsx>) | — | /api/employees/join | Public or auth flow | Revised |
| [`/onboarding`](<../src/app/onboarding/page.tsx>) | — | /api/auth/workspaces, /api/settings/business | Session | Revised |
| [`/`](<../src/app/page.tsx>) | — | — | Public or auth flow | Existing |
| [`/pay/[invoiceId]`](<../src/app/pay/[invoiceId]/page.tsx>) | — | — | Public or auth flow | Revised |
| [`/pay/[invoiceId]/success`](<../src/app/pay/[invoiceId]/success/page.tsx>) | — | /api/pay/${invoiceId}, /api/payments/verify | Public or auth flow | Revised |
| [`/privacy`](<../src/app/privacy/page.tsx>) | — | — | Public or auth flow | Revised |
| [`/refund`](<../src/app/refund/page.tsx>) | — | — | Public or auth flow | Existing |
| [`/terms`](<../src/app/terms/page.tsx>) | — | — | Public or auth flow | Revised |

### API routes (61)

| Handler | Methods | Tables / buckets and RPCs | Entry | Change |
|---|---|---|---|---|
| [`/api/admin/businesses/[businessId]/features`](<../src/app/api/admin/businesses/[businessId]/features/route.ts>) | GET, PATCH, POST | business_feature_overrides, subscriptions, plans | Active admin, writes restricted | Revised |
| [`/api/admin/businesses/[businessId]`](<../src/app/api/admin/businesses/[businessId]/route.ts>) | GET, PATCH, DELETE | businesses, invoices, payments, clients, subscriptions, business_feature_overrides | Active admin, writes restricted | Revised |
| [`/api/admin/businesses/[businessId]/subscription`](<../src/app/api/admin/businesses/[businessId]/subscription/route.ts>) | GET, PATCH | subscriptions, plans | Active admin, writes restricted | Revised |
| [`/api/admin/businesses`](<../src/app/api/admin/businesses/route.ts>) | GET, POST | businesses, cb_business_totals, cb_create_workspace | Active admin, writes restricted | Revised |
| [`/api/admin/logs`](<../src/app/api/admin/logs/route.ts>) | GET | admin_activity_logs | Active admin, writes restricted | Revised |
| [`/api/admin/plans/[planId]`](<../src/app/api/admin/plans/[planId]/route.ts>) | GET, PUT, DELETE | plans, subscriptions | Active admin, writes restricted | Revised |
| [`/api/admin/plans`](<../src/app/api/admin/plans/route.ts>) | GET, POST | plans, subscriptions | Active admin, writes restricted | Revised |
| [`/api/admin/stats`](<../src/app/api/admin/stats/route.ts>) | GET | businesses, invoices, payments, subscriptions | Active admin, writes restricted | Revised |
| [`/api/approvals`](<../src/app/api/approvals/route.ts>) | GET, POST | approval_requests, employees, expenses, cb_decide | Owner or finance, extra checks on writes | Revised |
| [`/api/auth/callback`](<../src/app/api/auth/callback/route.ts>) | GET | admin_users | Auth callback | Revised |
| [`/api/auth/desktop/exchange`](<../src/app/api/auth/desktop/exchange/route.ts>) | POST | — | State or ticket | Revised |
| [`/api/auth/desktop/login`](<../src/app/api/auth/desktop/login/route.ts>) | GET | — | State or ticket | Revised |
| [`/api/auth/route-user`](<../src/app/api/auth/route-user/route.ts>) | POST | admin_users | Session | Revised |
| [`/api/auth/switch-workspace`](<../src/app/api/auth/switch-workspace/route.ts>) | POST | — | Session | Revised |
| [`/api/auth/workspaces`](<../src/app/api/auth/workspaces/route.ts>) | GET | — | Session | Revised |
| [`/api/clients/[id]`](<../src/app/api/clients/[id]/route.ts>) | GET, PUT, DELETE | clients, invoices, activity_logs | Workspace | Revised |
| [`/api/clients`](<../src/app/api/clients/route.ts>) | POST, GET | clients, activity_logs | Workspace | Revised |
| [`/api/cron/daily-summary`](<../src/app/api/cron/daily-summary/route.ts>) | GET | businesses, payments, invoices | Bearer cron secret | Revised |
| [`/api/cron/reminders`](<../src/app/api/cron/reminders/route.ts>) | GET | — | Bearer cron secret | Revised |
| [`/api/dashboard/overview`](<../src/app/api/dashboard/overview/route.ts>) | GET | invoices, clients, activity_logs, sales_leads, marketing_campaigns, marketing_coupons, employees | Owner or finance, extra checks on writes | Revised |
| [`/api/departments/[id]`](<../src/app/api/departments/[id]/route.ts>) | PUT, DELETE | departments, employees, activity_logs | Workspace | Revised |
| [`/api/departments`](<../src/app/api/departments/route.ts>) | GET, POST | departments, activity_logs | Workspace | Revised |
| [`/api/email/welcome`](<../src/app/api/email/welcome/route.ts>) | POST | — | Session | Revised |
| [`/api/employees/[id]`](<../src/app/api/employees/[id]/route.ts>) | PUT, DELETE | employees, employee_profiles, employee_permissions, activity_logs | Workspace | Revised |
| [`/api/employees/join`](<../src/app/api/employees/join/route.ts>) | POST | employees | Public, handler checks | Revised |
| [`/api/employees`](<../src/app/api/employees/route.ts>) | GET, POST | employees, departments, custom_roles, branches, employee_profiles, employee_permissions, activity_logs | Workspace | Revised |
| [`/api/expenses`](<../src/app/api/expenses/route.ts>) | GET, POST | expenses, employees, cb_expense | Owner or finance, extra checks on writes | Revised |
| [`/api/exports/generate`](<../src/app/api/exports/generate/route.ts>) | POST | clients, invoices, export_jobs, activity_logs | Owner or finance, extra checks on writes | Revised |
| [`/api/health`](<../src/app/api/health/route.ts>) | GET | businesses, invoices | Public, handler checks | Revised |
| [`/api/invoices/[id]/cancel`](<../src/app/api/invoices/[id]/cancel/route.ts>) | POST | cb_retire_invoice | Owner or finance, extra checks on writes | Revised |
| [`/api/invoices/[id]/mark-paid`](<../src/app/api/invoices/[id]/mark-paid/route.ts>) | POST | invoices, cb_record_payment | Owner or finance, extra checks on writes | Revised |
| [`/api/invoices/[id]/pdf`](<../src/app/api/invoices/[id]/pdf/route.ts>) | POST | invoices | Owner or finance, extra checks on writes | Revised |
| [`/api/invoices/[id]/remind`](<../src/app/api/invoices/[id]/remind/route.ts>) | POST | invoices, reminder_logs, activity_logs | Owner or finance, extra checks on writes | Revised |
| [`/api/invoices/[id]`](<../src/app/api/invoices/[id]/route.ts>) | GET, PUT, DELETE | invoices, cb_invoice, cb_retire_invoice | Owner or finance, extra checks on writes | Revised |
| [`/api/invoices/[id]/send`](<../src/app/api/invoices/[id]/send/route.ts>) | POST | invoices, reminder_logs, activity_logs | Owner or finance, extra checks on writes | Revised |
| [`/api/invoices/[id]/status`](<../src/app/api/invoices/[id]/status/route.ts>) | POST | invoices, cb_record_payment, cb_retire_invoice, activity_logs | Owner or finance, extra checks on writes | Revised |
| [`/api/invoices`](<../src/app/api/invoices/route.ts>) | POST, GET | cb_invoice, invoices | Owner or finance, extra checks on writes | Revised |
| [`/api/marketing/campaigns`](<../src/app/api/marketing/campaigns/route.ts>) | GET, POST | marketing_campaigns, activity_logs | Workspace | Revised |
| [`/api/marketing/coupons`](<../src/app/api/marketing/coupons/route.ts>) | GET, POST | marketing_coupons, activity_logs | Workspace | Revised |
| [`/api/notifications`](<../src/app/api/notifications/route.ts>) | GET | notifications | Workspace | Added |
| [`/api/pay/[invoiceId]/query`](<../src/app/api/pay/[invoiceId]/query/route.ts>) | POST | invoices, client_portal_queries, client_portal_events, activity_logs, notifications | Public, handler checks | Revised |
| [`/api/pay/[invoiceId]`](<../src/app/api/pay/[invoiceId]/route.ts>) | GET | invoices | Public, handler checks | Revised |
| [`/api/payments/create-order`](<../src/app/api/payments/create-order/route.ts>) | POST | invoices, payment_gateways, client_portal_events | Public, handler checks | Revised |
| [`/api/payments`](<../src/app/api/payments/route.ts>) | GET, POST | payments | Owner or finance, extra checks on writes | Revised |
| [`/api/payments/verify`](<../src/app/api/payments/verify/route.ts>) | POST | invoices | Public, handler checks | Revised |
| [`/api/reminders`](<../src/app/api/reminders/route.ts>) | GET | reminder_logs, invoices | Owner or finance, extra checks on writes | Revised |
| [`/api/roles/[id]`](<../src/app/api/roles/[id]/route.ts>) | PUT, DELETE | custom_roles, role_permissions, activity_logs | Workspace | Revised |
| [`/api/roles`](<../src/app/api/roles/route.ts>) | GET, POST | custom_roles, role_permissions, activity_logs | Workspace | Revised |
| [`/api/sales/leads/[id]`](<../src/app/api/sales/leads/[id]/route.ts>) | PUT, DELETE | sales_leads, activity_logs, sales_notes | Workspace | Revised |
| [`/api/sales/leads`](<../src/app/api/sales/leads/route.ts>) | GET, POST | sales_leads, employees, activity_logs | Workspace | Revised |
| [`/api/settings/branding`](<../src/app/api/settings/branding/route.ts>) | GET, PUT | invoice_branding, activity_logs | Workspace | Revised |
| [`/api/settings/business`](<../src/app/api/settings/business/route.ts>) | GET, PUT, POST | subscriptions, role_permissions, employee_permissions, businesses, cb_create_workspace | Session for creation, workspace for existing | Revised |
| [`/api/settings/gateways`](<../src/app/api/settings/gateways/route.ts>) | GET, POST | payment_gateways, activity_logs | Owner or finance, extra checks on writes | Revised |
| [`/api/settings/logo`](<../src/app/api/settings/logo/route.ts>) | POST | invoices, businesses | Workspace | Revised |
| [`/api/settings`](<../src/app/api/settings/route.ts>) | GET, PUT | reminder_settings | Workspace | Revised |
| [`/api/settings/subscription/upgrade`](<../src/app/api/settings/subscription/upgrade/route.ts>) | POST | plans, subscriptions, activity_logs | Workspace | Revised |
| [`/api/settings/team`](<../src/app/api/settings/team/route.ts>) | GET, POST, DELETE | employees | Workspace | Revised |
| [`/api/stats/sidebar`](<../src/app/api/stats/sidebar/route.ts>) | GET | clients, invoices | Workspace | Revised |
| [`/api/tasks/[id]`](<../src/app/api/tasks/[id]/route.ts>) | PUT, DELETE | tasks, activity_logs | Workspace | Revised |
| [`/api/tasks`](<../src/app/api/tasks/route.ts>) | GET, POST | tasks, employees, activity_logs | Workspace | Revised |
| [`/api/webhooks/razorpay`](<../src/app/api/webhooks/razorpay/route.ts>) | POST | payment_gateways, cb_record_payment | Webhook signature | Revised |
