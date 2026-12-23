# CollectBot | Local engineering and Windows beta report

## A. Executive summary

CollectBot now has a verified local Windows beta, changes to the web application, and a proposed database migration. The baseline contained a committed service-role credential, inconsistent identity and workspace checks, payment and invoice paths with unsafe state transitions, incomplete delivery flows and an unverified historic startup failure. The installed beta opened successfully on this computer. The hosted application and database were left unchanged. There is no production approval.

**Urgent owner action** — rotate or revoke the exposed Supabase service-role credential and investigate historical access. Removing the literal locally leaves the original credential in repository history.

## B. Bug resolution matrix

The [defect register](bug-tracker.md) records reproduction conditions, causes, files, remediation, evidence and open work by ID. The highest-priority open issues are S01, S02, S05, B02, B04, B07 and Q03. The original D01 failure remains unattributed even though installed smoke tests succeeded.

## C. Feature verification matrix

The [feature matrix](feature-verification.md) covers 41 pages, 61 API handlers, methods, direct dependencies, access gates and module checks. See the [engineering audit](engineering-audit.md) for shared architecture and limits. Public pages, selected handlers, the installed shell and isolated SQL are tested. Authenticated end-to-end business workflows require a staging acceptance pass.

## D. Desktop startup

The exact original failure could not be reproduced. The available baseline ASAR lacked the reported literal and its shortcut already worked. The earlier failing artifact and stack context are needed to establish why that instance stayed alive. No evidence established cache corruption. Startup now includes explicit lock handling, diagnostics, window restoration, error shutdown, offline recovery and isolated update checks. The [installed evidence](desktop-diagnostics.md) covers visible shortcut launch, foreground focus, reopening, native menu, icon resources, protocol registration and offline startup.

## E. UI and accessibility

The [design record and screenshots](ui-design-system.md) show the brand palette, responsive auth forms, focus treatment and public navigation. The shell, overview, marketing figures, settings and notification drawer changed. Public checks covered eight widths. Signed-in tables, dialogs, contrast, screen readers, keyboard sequences and high DPI still need manual acceptance.

## F. Backend and database

The proposed [workspace integrity migration](../supabase/migrations/20261219_workspace_integrity.sql) adds transactional routines for workspaces, invoices, payments, expenses and decisions, admin totals, protected grants, provider deduplication and daily reminder dispatch claims. The existing [desktop ticket migration](../supabase/migrations/20261111_desktop_auth_tickets.sql) is also required. Both ran on a disposable local PostgreSQL instance with simulated auth roles. Real grants, existing data, storage, external provider behavior and rollback are unverified.

## G. Security

The [security review](security-audit.md) explains the credential incident, active user and role validation, callback state, encrypted one-use desktop tickets, restricted IPC and financial checks. Local RLS checks covered seven tables. The final dependency report had zero critical, 18 high and 39 moderate findings. Tenant, payment and deployment controls need staging review before use.

## H. Performance

[Measured samples](performance-audit.md) include earlier and later navigation data. The installed window was visible in 416 and 406 ms from module initialization. Hosted navigation finished at 1,231 and 1,143 ms. One web sample cannot establish an overall improvement. Repeat login and signup measurements under controlled conditions.

## I. Automated testing

See the [commands, timings, warnings and evidence](implementation-progress.md). The Node suite passed 99 tests with no failures or skips. TypeScript, SQL integration, the web build, public Chrome checks, desktop compilation and packaging succeeded. Lint exited 1 with 280 errors and 342 warnings. The dependency audit also exited 1. Positive authenticated journeys and live provider operations were excluded.

## J. Windows installer delivery

| Field | Verified value |
|---|---|
| Version and target | 0.1.2-beta.1, Windows x64, per-user NSIS |
| Installer | C:\Users\Aryan\Desktop\CollectBot Desktop\CollectBotSetup-0.1.2-beta.1-x64.exe |
| Size | 121,963,661 bytes |
| SHA-256 | 071ba7e2beda7e30b2ffbdc784c8969bba074280fd4a7f7e56a66c086f94f6b1 |
| Companion files | Matching .exe.sha256, Installation.md, Release notes.md, Known limitations.md and Troubleshooting.md |
| Verification | All six copies match their source files. Installed ASAR matches packaged ASAR. No public download was created |

Already installed for the current user. For a controlled reinstall close CollectBot normally, check the hash with Get-FileHash, follow Installation.md and launch from the Desktop shortcut. The beta is unsigned. Windows may warn. Follow publisher policy and leave security protections enabled.

## K. GitHub and Vercel

Branch master at d8d974f511cf140bfdc8f4c3f71bbcdc067f30ce. The existing remote v0.1.1 tag led to the choice of 0.1.2-beta.1. Public releases query returned zero entries. See [deployment checklist and changed files](deployment-checklist.md) for the proposed commit, required variables, SQL ordering, verification, release artifacts and rollback. No staging, commit, push, tag, publishing or deployment was performed.

## L. Remaining blockers

| Disposition | Items |
|---|---|
| Fixed and locally verified | Installed launch, second-instance focus, offline display, manifest identity, selected payment and approval invariants, failed mail handling, reminder claims and rejection of malformed requests |
| Implemented, awaiting manual verification | Recovery, verified invite claim, login, Google OAuth, workspace switching, session restoration and logout, client/task/department CRUD and export workflows |
| External configuration | Service credential rotation, Supabase staging, desktop encryption key, approved provider credentials, mail capture, Interakt, signing certificate and published update channel |
| Partial | Granular custom permissions, authenticated UI, large reports, payment and delivery reconciliation, high-severity package review, Windows coverage and accessibility |
| Not implemented | Campaign delivery worker and verified paid-plan purchase. Campaigns remain drafts and paid-plan requests are rejected |
| Unresolved | Historic failure cause, lint errors, prior exposure scope, production schema compatibility, hosted login contract and signed update acceptance |

## M. Final verdict

**NOT READY — CRITICAL BLOCKERS REMAIN**
