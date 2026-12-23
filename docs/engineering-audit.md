# CollectBot engineering audit

Local review on master at d8d974f511cf140bfdc8f4c3f71bbcdc067f30ce. The installed app is a Windows shell for the hosted application. Web, database and desktop changes have distinct rollout and rollback requirements.

## Repository map

| Area | Execution path | Principal risks |
|---|---|---|
| src/app | Next App Router 16.5.3, React 19, TypeScript, Tailwind 4. Server layouts and client pages combine local state, forms, fetch, dialogs and tables. | Repeated loads, inconsistent role-specific navigation, remaining effects and type debt |
| src/components and public | Layout, admin, invoice, shared and UI controls, static brand art and public pages | Shared tokens coexist with per-page colors and duplicate controls |
| src/proxy.ts and src/lib/auth | Supabase SSR session refresh, route decisions, workspace membership and desktop handoff | Public endpoints must authenticate their own operation. A browser workspace cookie only selects among authorized memberships |
| src/app/api | Next route handlers, service-role database calls, owner, employee, finance, marketing, sales and admin checks | Elevated calls can bypass RLS. Every handler needs object-level scoping. A hidden UI control offers no access control |
| schema.sql and supabase/migrations | Base SQL with 49 CREATE TABLE IF NOT EXISTS statements, separate ticket table and workspace migration | Schema drift, SECURITY DEFINER functions, default grants and existing duplicate provider IDs all require staging review |
| src/lib | Billing, features, auth, email, PDF, Razorpay, reminders, validation, storage and security helpers | External effects may succeed before a later DB or network failure |
| desktop | esbuild main and preload, persistent Electron session, restricted IPC, packaged offline page, updater | Hosted-origin compatibility, release signatures and older clients |
| CI and tests | Windows GitHub Actions, npm lock, Node tests, PGlite, Chrome and installed NSIS checks | Tag workflow can publish a release. Local tests require packaged artifacts and external boundaries are partly substituted |

The source scan counted 41 page components and 61 route handlers. The [route inventory](feature-verification.md) lists each path and direct dependency evidence. No explicit use-server action directive was found. A TypeScript import pre-scan over 213 src and desktop/src files found no local cycle across resolved relative and @/ static edges. The static literal navigation scan found a concatenated employee path that resolves to the dynamic ID handler. Dynamic imports, base paths, permission-dependent links and runtime loops still need browser coverage. TypeScript and the production build resolved the included sources. This does not establish that every legacy route is used or every integration is configured.

## Data flow

1. Supabase establishes the identity. Workspaces come from owned businesses and active employee memberships. The selected business is resolved server-side. Admin privileges use a separate active user record.
2. A business mutation must pass the handler's role and reference checks before service access. The new SQL RPCs group workspace creation, invoice writes and retirement, collection settlement, expense creation and approval decisions. The admin directory reads aggregates for selected business IDs.
3. Payments cross separate trust boundaries for public checkout, provider callback and signed webhook. Display verification is separate from ledger settlement. An email acknowledgement is evidence of SMTP acceptance only.
4. The desktop opens Google sign-in in the system browser. The callback redirects a one-use ticket to the app. The main process exchanges it with the verifier and writes the session into the persistent partition. Web and desktop login must be tested as a pair.

## Review limits

The audit covers local source, installation, tests and available artifacts. It cannot establish production grants, existing records, IDP settings, hosted build identity, email deliverability, real billing behavior, update publication, long-term renderer stability or complete accessibility. Older readiness documents describe historical builds. Use the [defect register](bug-tracker.md), [test record](implementation-progress.md) and [current verdict](final-production-readiness.md) for this beta.
