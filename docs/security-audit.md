# Security review

## P0 incident requiring owner action

A Supabase service-role credential was embedded in the committed service client. Treat the value as exposed. The new implementation of src/lib/supabase/serviceRole.ts requires server environment configuration and rejects a missing value. The baseline commit still contains the old credential. No production key or Git history was changed.

1. Have the authorized Supabase operator identify and revoke or rotate the exposed credential urgently. Check the impact on dependent services and sessions, update approved secret stores and verify that the old credential is rejected. Do not post the key in tickets, chat, logs or a diff.
2. Review database, storage, auth admin, Vercel and CI activity for unexpected reads, exports or writes during the exposure window. Preserve evidence and follow the owner's incident process.
3. Check branches, mirrors, cached artifacts and past builds. Coordinate history remediation with repository administrators. A new commit alone cannot remove the previous value. Keep the incident open until rotation and access review are confirmed.

Known-value byte comparisons against the prior privileged credential and locally configured sensitive values found no matches in current src, tests, desktop, public, docs, .github, browser static output, unpacked app.asar, package metadata, schema and the new migration. No environment file is staged or packaged. This limited check cannot exclude transformed values, unknown secrets or historical copies.

## Boundaries and tests

| Boundary | Local evidence | Remaining risk and required action |
|---|---|---|
| Session and tenancy | Server user identity, membership by active user ID, verified email invitation claim, selected workspace validation and finance/owner gates. Anonymous HTTP denials passed | Run accounts in different workspaces and with deactivated memberships. Validate every method with the cookie and header, including role changes during a session |
| Administration | Active admin record required. Support denied writes in handler test. Super-admin guard for business deletion | Verify read scopes, data minimization, admin roster provisioning and auditable destructive operations. Preserve shared owner accounts |
| Database | Transactional routines have explicit grants. DB test denied selected direct reads and function execution. RLS hid foreign rows for invoices, payments, clients, expenses, employees, approval_requests and tasks | Browser grants on other tables, older helper functions, views, storage buckets, inherited permissions and real PostgREST paths need a hosted staging check |
| Desktop OAuth | Random verifier held in main, SHA-256 challenge, callback cookie comparison, verifier-bound encrypted ticket, 60-second lifetime and atomic consumption. Test rejected wrong verifier and reuse. Production requires PostgreSQL and a 32-byte AES-GCM key | Configure key, exact provider redirects and coordinated server rollout. Check denied consent, token expiry, cold launch, cookies, renewal, logout and logs under failure |
| Electron | Sandbox, isolated context, disabled Node integration, web security, scoped file access, restricted URLs, validated preload, redacted rotating logs and persistent partition | Unsigned executables, update verification, native IPC prompts and hostile embedded content require additional acceptance |
| Payments | Signed webhook, captured INR requirement, workspace gateway selection, balance checks, unique provider ID, row lock, replay and overpayment tests | Manual partial-payment duplicate requests need persistent request IDs. Ensure links invalidated locally are also retired at the provider. Reconcile delayed and conflicting events. Review key storage and access before using real accounts |
| Privacy and messaging | Public status filter, reduced portal fields, direct invoice attachment, scoped notifications, honest draft and failed delivery state | Review bearer URL expiry and independent authorization, public PDF storage, attachment origins, templates, provider errors and audit data. Scheduled jobs use unique dispatch claims. Reconcile pending claims and prevent duplicate manual resends |
| HTTP | Restricted state-changing origins, structured error responses and endpoint-specific rate handling | Check distributed throttling and trusted proxy IPs, body limits, validation, remaining raw logs and CSRF across all authenticated methods. A missing Origin alone does not identify a trusted caller |

## Dependency audit

npm audit --json reported 63 findings initially, including 3 critical, 21 high and 39 moderate. The final lockfile report has 57, including 0 critical, 18 high and 39 moderate. It exited 1. High entries included @grpc/grpc-js, @modelcontextprotocol/sdk, axios, body-parser, brace-expansion, browserslist, fast-uri, follow-redirects, inngest, ip-address, js-yaml, nodemailer, shadcn, source-map-js, systeminformation, tar, undici and zod. These include transitive and development paths. Determine reachability using npm explain, distinguish production exposure, patch compatible parents, remove unused dependencies after testing and rerun the full audit and builds. No forced breaking upgrades or disabled checks were used to obtain a passing result.
