# Implementation and verification record

Started on master at d8d974f. Existing desktop edits and icon-generation work were preserved. No commits, pushes, release tags, live migrations, production secret changes or deployments were made.

| Phase | Local work completed | Remaining evidence |
|---|---|---|
| 01 Audit | Mapped source, forms, API, desktop and database dependencies | Real infrastructure and runtime-only data flows |
| 02 Startup | Examined available ASARs, hardened lifecycle and tested installed shortcut | Earlier failing binary unavailable |
| 03 Windows UI | Native menu suppression, multi-size icons and controls | Second OS, taskbar and DPI review |
| 04 Updates | Corrected beta manifest and tag checks | Signed update and rollback |
| 05 APIs | Session checks, errors, scoped references and provider handling | Full positive and negative HTTP matrix |
| 06 Database | Transactional migration and PGlite regression | Realistic Supabase staging and migration rollback rehearsal |
| 07 Authentication | Membership, recovery, roles and verifier-bound handoff | Two users, Google consent, refresh, logout |
| 08 Business | Invoice, payment, team, approval, task, CRM and reminder fixes | See feature matrix for drafts, billing, reconciliation and reports |
| 09 UI | Shared CSS, auth, shell, dashboard, notifications and public screenshots | Authenticated visual and accessibility acceptance |
| 10 Performance | Fewer repeated lookups, batched detail reads, measured samples | Load tests and repeat samples |
| 11 Security | Removed service secret from source, restricted paths and updated dependencies | Rotation, role and high-severity advisory review |
| 12 Tests | Expanded Node suite, real local SQL execution and headless Chrome | Lint debt and external integrations |
| 13 Installer | New x64 NSIS, per-user install, shortcut launch, second-instance and offline checks | Signing, Windows 10 and update test |
| 14 Diagnostics | Rotating redacted log and failure events | Fault injection in disposable install |
| 15 Delivery | Six files copied to Windows Desktop, content verified, release checklist prepared | Separate approval for any external action |

## Recorded results

Durations are observed wall seconds. Some independent commands ran concurrently. Dashes indicate a command without a test-runner count.

| Command | Exit | Pass / fail / skip | Seconds | Evidence |
|---|---:|---|---:|---|
| npm test, baseline | 0 | 90 / 0 / 0 | 7.81 | Earlier package and tests |
| npx tsc --noEmit, baseline | 0 | — | 24.1 | Existing project |
| npx eslint src desktop/src tests, baseline | 1 | — | 69.9 | 452 errors, 360 warnings. Different scope from full lint |
| npm run desktop:compile | 0 | — | 6.971 | Main and preload, output hashes unchanged on final rerun |
| npm run desktop:dist, first beta pass | 0 | — | 106.13 | Wrong feed name detected after packaging. Superseded |
| npm run desktop:dist, corrected beta | 0 | — | 110.294 | x64 NSIS, beta.yml and blockmap. Signing skipped. Optional platform packages absent and duplicate dependency notices |
| npm test, final | 0 | 99 / 0 / 0 | 10.054 | 21 suites plus top-level tests, Windows artifacts present |
| npm run test:database | 0 | 1 script / 0 / 0 | 6.161 | Both migrations on isolated PostgreSQL. No production connection |
| npx tsc --noEmit | 0 | — | 19.189 | No type errors |
| npm run lint | 1 | — | 84.373 | 280 errors and 342 warnings. 227 explicit any, 51 React render/effect diagnostics, 2 prefer-const |
| npm run build | 0 | — | 117.240 | Next 16.5.3 webpack, 77 static outputs. Missing desktop ticket key and Interakt key reported |
| npm run test:ui | 0 | 1 script / 0 / 0 | 19.681 | Five public routes at eight widths, recovery navigation and 14 negative requests |
| npm audit --json | 1 | — | Unrecorded | 57 findings, including 18 high |

## Reproduction and scope

Use a fresh checkout on an isolated Windows x64 runner with Node 22, npm ci and Chrome installed. Supply test-only environment variables. Generate the desktop package before running the Node suite because artifact checks look in dist. Use npm run build, then start the local server with `npm run start -- -H 127.0.0.1 -p 3427` and run npm run test:ui in a second shell. Shut down the test server afterward. Do not connect a test instance to real customer data.

- Several earlier tests check source patterns or model behavior. The added implementation suite bundles actual TypeScript with esbuild, substituting external dependencies. It checks IPC URLs, redaction, verifier mismatch, replay, signed and unsigned payments, reminder preferences, overlapping cron jobs, SMTP failure, payment-link signatures and support-role denial.
- The DB script loads schema.sql without extension creation, defines isolated auth roles and auth.uid(), and applies both migrations. It tests multiple businesses per owner, foreign references, duplicate invoices, decimal totals, partial and duplicate settlement, old link invalidation, overpayment, final settlement, expense approvals, cancellation, deletion and admin totals. It verifies a unique daily dispatch claim per audience and checks denied grants and independently grants local SELECT to exercise seven table policies. This does not simulate the whole Supabase stack.
- Chrome obtained 401 for route-user, expenses, tasks, admin businesses, unsigned webhook, clients, approvals, invoices, exports, departments, employees and switch-workspace. Malformed desktop login and exchange returned 400. Most denials exercise the proxy. They do not prove authorization inside every handler.
- Installed app checks are recorded in [desktop diagnostics](desktop-diagnostics.md). No production credentials were submitted. Account registration, password reset, Google login, cross-role journeys, report downloads, provider delivery, logout, restoration and successful self-update still need controlled acceptance.
