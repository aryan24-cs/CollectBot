# CollectBot performance verification

[Raw samples and PostgreSQL plans](performance-samples.json) include the intermediate cache experiment. Values are rounded to four decimal places and generated fixture identifiers have been removed.

## A. Root causes and scope

The largest measured change came from removing repeated browser and server work on return navigation. Data caching alone left a roughly 300 ms wait between a route change and its content. Warming the full eligible route addressed that remaining delay. See [the investigation](performance-bottlenecks.md), [the baseline](performance-baseline.md) and [implementation and rollback](performance-implementation.md).

These are local measurements from production-mode Next with a disposable PostgreSQL database, 240 clients and 240 invoices. A loopback adapter models only the tested Supabase protocols with a fixed 18 ms wait per call and a test identity. OS scheduling adds variation. No customer data or real financial operations were used. The reported 2–3 second experience was not independently reproduced in a signed-in production session.

All times are milliseconds. Triplets show nearest-rank p50 / p75 / p95. Small samples are descriptive. At n below 20 the p95 is the maximum. Pages were exercised in the same order. Changes in machine load, timer resolution and speculative work affect individual results.

## B. Browser navigation

Chrome at 1440 × 960. The clock starts at programmatic link activation and stops at the first animation frame containing the expected workspace text without a spinning indicator. Feedback is the first observed progress indicator or URL change. Neither signal measures physical input latency or guarantees completion of a deferred chart. Initial SPA visits follow the dashboard document. The dashboard row is a return. Intent uses keyboard focus 450 ms before activation. Throttling adds 80 ms latency, 1 MB/s down and 0.5 MB/s up with 4× CPU slowdown after warmup.

| Scenario | n | Before ready | After ready | After feedback | After URL | p50 reduction |
| --- | --- | --- | --- | --- | --- | --- |
| first | 11 | 551.8 / 627 / 704.3 | 413 / 422.2 / 462.2 | 2.1 / 2.6 / 6.2 | 103.4 / 110 / 157.8 | 25.2% |
| repeat | 44 | 523.6 / 556.4 / 677.9 | 13.1 / 15.9 / 25.3 | 10.6 / 14.7 / 18.3 | 13.1 / 15.9 / 25.3 | 97.5% |
| intent | 11 | 526.9 / 556 / 687.4 | 13.5 / 18 / 21.1 | 0.9 / 1 / 8.7 | 13.5 / 18 / 21.1 | 97.4% |
| throttle | 11 | 764.3 / 884.7 / 908.1 | 95.6 / 116.4 / 289.5 | 10.7 / 12.3 / 15.1 | 95.6 / 116.4 / 289.5 | 87.5% |


| Page | First before | First after | Repeat before | Cached after | p50 reduction | Intent after | Throttled after |
| --- | --- | --- | --- | --- | --- | --- | --- |
| /clients | 663.7 | 462.2 | 516.1 / 516.5 / 539.2 | 21.1 / 21.1 / 23.1 | 95.9% | 21.1 | 163.3 |
| /invoices | 551.8 | 429.3 | 535.7 / 543.7 / 545.1 | 25.3 / 25.7 / 27.9 | 95.3% | 20.6 | 289.5 |
| /tasks | 542.2 | 422.2 | 518.2 / 522.9 / 525.2 | 14.7 / 15.5 / 18.2 | 97.2% | 14.7 | 114.9 |
| /expenses | 704.3 | 415.3 | 677.9 / 682.2 / 690.5 | 10.4 / 11.4 / 14.9 | 98.5% | 13.2 | 100.5 |
| /settings/departments | 517.1 | 400.1 | 491.3 / 491.8 / 496.6 | 8.5 / 9.2 / 10.5 | 98.3% | 13.5 | 95.6 |
| /approvals | 525.5 | 404.9 | 513.5 / 516.2 / 523.5 | 15 / 15.2 / 18.8 | 97.1% | 8.5 | 94.3 |
| /reminders | 627 | 413 | 567.3 / 568.7 / 571.8 | 9.4 / 11.2 / 15.9 | 98.3% | 8.7 | 116.4 |
| /dashboard/marketing | 495.2 | 421.8 | 485.7 / 490.7 / 523.6 | 10.5 / 11.8 / 13.1 | 97.8% | 11 | 78.5 |
| /dashboard/sales | 562.4 | 409.5 | 463.8 / 508.1 / 512.6 | 10.8 / 14.5 / 15.1 | 97.7% | 17.9 | 91.5 |
| /settings/employees | 585.4 | 401.9 | 583.4 / 595.2 / 603.4 | 10.6 / 11.3 / 14.7 | 98.2% | 9.6 | 72.8 |
| /dashboard | 551.1 | 13.1 | 530.8 / 554.7 / 556.4 | 15.5 / 15.6 / 18.2 | 97.1% | 18 | 80.5 |

The department baseline showed an empty state because status was absent. Its new marker requires an actual department. Four repeat observations per page include possible background refresh. The remaining scenarios each have one sample per destination. Intent and throttled results reuse warmed routes.

### Additional cold browser contexts

Three separate fresh Chrome contexts per route on the already running optimized local server. These are direct document loads. The login measure ends at the form, with no credential exchange. Decoded JS and API counts are observed 250 ms after the content marker. No equivalent cold per-route baseline was captured.

| Document | Ready p50 / p75 / p95 | Median TTFB | Median first contentful paint | Median DOM ready | Decoded JS bytes | APIs |
| --- | --- | --- | --- | --- | --- | --- |
| /dashboard | 574.8 / 1000.1 / 1000.1 | 157.4 | 296 | 204.2 | 1090052 | 2 |
| /dashboard/finance | 581 / 586.4 / 586.4 | 156.4 | 272 | 193.4 | 1485772 | 2 |
| /clients | 590.7 / 640.4 / 640.4 | 141.1 | 288 | 178.4 | 1076870 | 2 |
| /invoices | 607.9 / 647.5 / 647.5 | 140.1 | 312 | 212.1 | 1078791 | 2 |
| /invoices/new | 582.9 / 669.5 / 669.5 | 147.1 | 288 | 184 | 1247822 | 3 |
| /clients/new | 420.1 / 526.7 / 526.7 | 148.8 | 292 | 265.6 | 1237371 | 1 |
| /settings | 575.6 / 732 / 732 | 148.8 | 272 | 188.3 | 1132616 | 4 |
| /settings/branding | 627.3 / 789.6 / 789.6 | 140.5 | 264 | 242.3 | 1080876 | 2 |
| /settings/exports | 461.5 / 504.4 / 504.4 | 150.7 | 276 | 253.8 | 1065814 | 1 |
| /settings/gateways | 652.2 / 836.4 / 836.4 | 141.3 | 272 | 232.3 | 1072858 | 2 |
| /settings/roles | 565.2 / 642.3 / 642.3 | 141.3 | 264 | 174.5 | 1068860 | 2 |
| /select-workspace | 328.8 / 413.4 / 413.4 | 71.6 | 136 | 128.5 | 850788 | 1 |
| /login | 229.8 / 430.3 / 430.3 | 8.5 | 164 | 61.7 | 967479 | 0 |

## C. Server reads

Six sequential GETs per endpoint in each build after navigation warmup. The first and second timings include transport. DB work sums adapter processing intervals, including local SQL and mapping, excluding the configured wait. Concurrent intervals may overlap. Auth wait is the adapter identity call including the configured wait. Initial code lacked internal timing headers. The before timing set was rerun after correcting the isolated adapter’s notification filtering. Byte counts use response bodies before transfer compression. Upstream counts are auth plus data calls per request.

| GET /api/… | Before | After | p50 reduction | DB work p50 | Auth wait p50 | Body bytes before → after | Upstream before → after |
| --- | --- | --- | --- | --- | --- | --- | --- |
| dashboard/overview | 228.4 / 230 / 259.6 | 105.4 / 112.7 / 123 | 53.8% | 5.3 | 28 | 1682 → 2832 | 2+10 → 1+2 |
| clients?limit=12 | 188.3 / 192.4 / 253.1 | 93.5 / 95.9 / 108.4 | 50.3% | 3.6 | 18.8 | 4780 → 4839 | 2+4 → 1+2 |
| invoices?limit=12 | 207 / 213.6 / 224.4 | 93.8 / 97 / 105.2 | 54.7% | 4.1 | 18.5 | 9574 → 4918 | 2+4 → 1+2 |
| tasks | 203.1 / 206.6 / 215.7 | 93.3 / 94.4 / 95.5 | 54.1% | 3 | 20 | 317 → 317 | 2+5 → 1+3 |
| expenses | 201.7 / 204.4 / 208 | 94.3 / 95 / 96.6 | 53.3% | 3.4 | 20.3 | 370 → 370 | 2+5 → 1+3 |
| approvals | 202.8 / 206.4 / 223.2 | 92.8 / 95.1 / 95.8 | 54.2% | 3.4 | 19.6 | 2 → 2 | 2+5 → 1+3 |
| departments | 167.8 / 174.9 / 189.4 | 94.3 / 97.3 / 105.2 | 43.8% | 2.5 | 20.2 | 179 → 197 | 2+4 → 1+2 |
| employees | 261.9 / 265.5 / 268 | 94.5 / 97.4 / 109.1 | 63.9% | 4.3 | 19.1 | 241 → 259 | 2+7 → 1+5 |
| stats/sidebar | 247.5 / 253.6 / 254.8 | 95.1 / 108 / 110 | 61.6% | 3.2 | 21.6 | 93 → 93 | 2+8 → 1+2 |
| notifications | 170.9 / 173.9 / 182.9 | 93.7 / 94.3 / 108.7 | 45.2% | 2.8 | 19.8 | 2 → 2 | 2+4 → 1+2 |
| settings/business | 171.9 / 175.1 / 175.3 | 95.2 / 96.1 / 107.7 | 44.7% | 2.1 | 21.2 | 838 → 838 | 2+4 → 1+2 |
| sales/leads | 172 / 172.9 / 175.6 | 94.7 / 96.1 / 96.8 | 44.9% | 2.1 | 21.5 | 27 → 27 | 2+4 → 1+2 |
| marketing/campaigns | 169.8 / 171.1 / 174 | 95.2 / 96.2 / 96.7 | 43.9% | 2.7 | 21.4 | 16 → 16 | 2+4 → 1+2 |
| reminders | 234.9 / 239.3 / 276 | 121.5 / 128.2 / 132.8 | 48.3% | 18.4 | 27.6 | 110 → 110 | 2+5 → 1+3 |

Pooled 84 requests before and after measured 201.7 / 229 / 261.9 and 95 / 97.4 / 121.5. The larger overview now includes recent invoice rows for both finance views. Small payload increases can coexist with fewer upstream requests.

Server-Timing medians on the four RPC routes include actual time spent inside the Next handler.

| Route | Auth | Access | Database call | JSON | Total |
| --- | --- | --- | --- | --- | --- |
| dashboard/overview | 31 | 32.4 | 33.4 | 0.2 | 97.4 |
| clients?limit=12 | 21.1 | 32.2 | 32.3 | 0.2 | 86 |
| invoices?limit=12 | 21.1 | 32.3 | 32.3 | 0.1 | 87.2 |
| stats/sidebar | 23.9 | 33.2 | 30.9 | 0.1 | 88.4 |

### Other scenarios

Six observations each in the optimized build only. Search includes the debounce and browser locator waiting. Filtering checks the response and visible matching row. Writes, CSV and switch use the actual local API handlers. Switching includes reading the destination dashboard and verifying its invoice count. The API switch test does not time a full browser reload.

| Action | p50 / p75 / p95 |
| --- | --- |
| search | 339.4 / 832.7 / 848.5 |
| filter | 147.8 / 151.2 / 156.1 |
| invoice | 167.4 / 169.2 / 170.2 |
| expense | 153.7 / 154.8 / 162.3 |
| export | 163.6 / 167.3 / 168.2 |
| switch | 210.5 / 211.4 / 211.8 |

## D. SQL plans

Disposable PostgreSQL with 12,000 clients and 12,000 invoices. EXPLAIN ANALYZE with buffers supplies the plan execution time. Nine timed queries per row include fetching and deserializing the result in PGlite. Body size is the serialized local result, before PostgREST caps. Unbounded reads are workload models. Only the ordered window pairs use identical SQL on both sides. The dashboard and page functions compute additional aggregates. The RLS probe uses a temporary read grant in a disposable database.

| Workload | Plan and index | Plan ms | Shared hit/read blocks | Client p50 / p75 / p95 | Bytes |
| --- | --- | --- | --- | --- | --- |
| beforeinvoiceList | Sort → Hash Join → Seq Scan → Hash → Seq Scan | 48.505 | 700/0 | 511 / 519.8 / 530.3 | 8,365,789 |
| beforeinvoiceWindow | Limit → Sort → Hash Join → Seq Scan → Hash → Seq Scan | 39.21 | 454/0 | 17.8 / 18.1 / 18.9 | 8,363 |
| beforeclientList | Seq Scan | 6.597 | 207/0 | 271.6 / 272.4 / 286.1 | 4,381,789 |
| beforeclientWindow | Limit → Sort → Seq Scan | 8.701 | 207/0 | 3.5 / 3.5 / 3.7 | 4,385 |
| beforedashboardInvoices | Sort → Hash Join → Seq Scan → Hash → Seq Scan | 40.84 | 454/0 | 236.6 / 238.4 / 253 | 3,468,895 |
| rls | Limit → Sort → Seq Scan → Seq Scan → ProjectSet → Result → ProjectSet → Result | 14.107 | 248/0 | 7.4 / 7.5 / 7.8 | 553 |
| afterinvoiceWindow | Limit → Nested Loop → Index Scan cb_invoice_recent → Index Scan clients_pkey | 0.296 | 48/2 | 1.7 / 1.7 / 1.8 | 8,363 |
| afterclientWindow | Limit → Index Scan cb_client_directory | 0.079 | 4/2 | 1 / 1 / 1 | 4,385 |
| afterdashboard | Result | 34.79 | 900/15 | 27.1 / 27.3 / 28.6 | 2,792 |
| afterinvoice | Result | 10.042 | 314/0 | 9.4 / 9.6 / 10.7 | 4,989 |
| afterclient | Result | 7.192 | 221/0 | 6.9 / 7.2 / 10.5 | 4,900 |

The pre-index invoice and client probes required sorting. The new tenant and ordering indexes serve the default windows. The top-level Result node on an RPC does not expose the internal SQL plan. Verify nested work on staging. An earlier paired run measured the invoice probe at 83.643 → 0.774 ms, illustrating wall-clock variation. The table uses the last full run with recent invoices included. The migration is prepared locally only.

## E. Frontend work


| First dashboard document | Before | After |
| --- | --- | --- |
| TTFB | 1009.2 | 551.3 |
| Decoded JS bytes | 1,458,886 | 1,090,052 |
| API calls | 4 | 2 |
| Identity adapter calls | 35 | 4 |
| Database adapter calls | 78 | 8 |
| All emitted JS bytes | 2,897,391 | 2,953,299 |

Initial decoded JS fell 25.3%. Total emitted JS increased by 55,908 bytes. Initial traces include 600 ms after the dashboard marker and can include prefetches. The size change describes that window only. Lazy chart code may load later.

Across 44 repeat activations, 43 had no observed API request in the click-to-ready plus 125 ms window. Chrome recorded 65 before and 1 after. The original trace used the default resource timing buffer and undercounts late resources. The later run enlarges it. Counts exclude Next route requests, focus warming and requests outside the window. This is a proxy for reuse, not a cache hit counter.

| Scenario | Browser scripting before | Browser scripting after | Auth calls before → after | Data calls before → after |
| --- | --- | --- | --- | --- |
| first | 33.3 / 40.1 / 74.3 | 14.8 / 20.2 / 49.7 | 71 → 21 | 204 → 49 |
| repeat | 24.6 / 29 / 36.8 | 6.5 / 8.6 / 15 | 252 → 1 | 744 → 2 |
| intent | 24.5 / 37 / 39.6 | 6.1 / 7.1 / 13.5 | 63 → 0 | 186 → 0 |
| throttle | 215.4 / 251 / 364.1 | 49 / 60.8 / 164.3 | 63 → 4 | 186 → 10 |

Script duration uses Chrome Performance.getMetrics deltas. Adapter totals cover the measured activation windows. Background work can overlap or land outside those windows. No worker, global dynamic stale time, persisted financial snapshot or new polling loop was introduced.

## F. Desktop

[Earlier installed observations](desktop-diagnostics.md) measured 406–416 ms to window visibility and 1,143–1,231 ms to remote completion from the app diagnostics clock. The main working set was 104,878,080 bytes. A later installed log also recorded 663 ms visible, 3,216 ms remote-ready and 5,733 ms to the updater check. Those runs use the existing hosted site.

The compiled main and preload ran twice in Electron with a new profile and a local production-mode Next server. The existing development switch routes only the test windows to loopback and skips update checks. Process uptime includes harness setup. No comparison of these times to installed startup is valid. The first launch seeds the test session and the second restores it from the persistent partition. The native sandbox, context isolation, web security and disabled Node integration were asserted.

| Run | Visible | Load event | First clients / invoices / dashboard | Repeat p50 / p75 / p95 | Main working set KiB | Renderer KiB | Summed working set KiB | CPU sample % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Fresh | 320 | 1132 | 475 / 442 / 13 | 20 / 23 / 24 | 104188 | 144800 | 447848 | 0.070 |
| Relaunch | 260 | 653 | 445 / 426 / 15 | 19 / 21 / 23 | 101572 | 145192 | 465436 | 0.062 |

Process totals can double-count shared pages. CPU is a single short sample after 1.5 seconds idle. No sustained leak or power claim is possible. The table uses a MutationObserver to measure DOM availability while the document reported visible in both runs. It does not measure screen presentation. Native code was unchanged. Desktop performance against a future hosted release remains unverified.

The earlier frame-based Electron run observed 13–29 ms on repeats. Another attempt timed out awaiting animation frames after the window had loaded. A diagnostic timer fallback reported 763–821 ms on repeat checks, with no visibility record. The exact cause is unresolved. All completed runs are preserved in the raw samples. Timer polling cannot distinguish a late frame from a late inspection, so the final harness measures DOM completion separately and records document visibility.

## G. Correctness and security

- A real two-tab browser test checked that unrelated scope events caused no fetch, a matching invalidation caused one overview refresh, a network failure preserved the previous snapshot and a reset after switching loaded the other business. The optimized matrix predates the final sender ID added to prevent echoing local writes. A separate final smoke pass repeated 11 pages and 84 API reads. The smoke dashboard loaded 1,090,316 decoded JS bytes.
- Unit tests exercise scope keys, cancellation, late responses, failed and confirmed mutations, de-duplication, background refresh, access denial and cache clearing. A source check guards the proxy exception list. The browser verified anonymous rejection with no-store for all 15 private reads, plus 14 other access and request checks.
- Both seeded workspaces belonged to the same user. Switching checked the new business and invoice count. An unrelated ID and a mismatched header were rejected. Separate PostgreSQL tests exercise two users, financial rounding and atomic payment handling, duplicate provider references, invalid client or employee links, approval idempotency, finance redaction, RLS and denied direct execution.
- The large test checks exact 239,400 total invoiced across 12,000 invoices, disjoint adjacent pages and an empty second tenant. The browser actions created six invoices and six expenses and checked six 240-client CSV exports in the isolated database.
- Five public routes passed overflow checks across eight viewport widths. Permission tests in the cache and SQL harnesses do not substitute for a full signed-in employee or admin interaction suite.

### Engineering checks

| Check | Observed result |
| --- | --- |
| npm test | 106 passed, zero failures or skips |
| npx tsc --noEmit | Passed |
| npm run test:database | Passed in disposable PostgreSQL |
| npm run test:ui | Passed in Chrome against loopback production build |
| npm run build | Passed. The last build used the normal project environment and took 61.94 s. The earlier baseline was 108.42 s. Local build cache state varied. |
| npm run desktop:compile | Passed. No native code changed, so no installer was generated during this pass. |
| npm run lint | Failed with 213 errors and 329 warnings, down from 280 errors and 342 warnings. Remaining errors include 198 explicit any uses, 13 React effect issues and two prefer-const findings. No rule was suppressed. |
| Targeted ESLint | Passed for the cache, provider, new auth read helpers, chart component and types, performance harnesses and cache tests. |
| git diff --check | Passed |

## H. Limits and coverage

Unknowns include first successful password login, live Google OAuth and recovery, real token rotation and logout across devices, employee and admin workflows, production cold starts, production DB plan selection and external gateway, PDF, email, WhatsApp and update service latency. CRUD flows outside the measured scenarios, all-entry React commit times, true INP, CLS, LCP and a long desktop soak remain open. Direct cold contexts include a running server. The 18–50 ms target applies to warm feedback. Neither fresh loads nor throttled navigation consistently meet it. A release also depends on successful migration review and deployment.

### Route coverage

Source inventory of the local build. Timed reads use literal handler paths. Direct call sites are static counts across all methods in a file, excluding helpers. They cannot establish runtime query counts. A dash indicates no paired timing. Auth, administrative, callback and financial actions were not invoked against live services.

| Page | SPA pair | Cold context | Other check |
| --- | --- | --- | --- |
| /forgot-password | — | — | 8 widths |
| /login | — | 3 | 8 widths |
| /reset-password | — | — | — |
| /select-workspace | — | 3 | — |
| /signup | — | — | 8 widths |
| /approvals | Yes | — | — |
| /clients/[id] | — | — | — |
| /clients/new | — | 3 | — |
| /clients | Yes | 3 | — |
| /dashboard/finance | — | 3 | — |
| /dashboard/marketing | Yes | — | — |
| /dashboard | Yes | 3 | — |
| /dashboard/sales | Yes | — | — |
| /expenses | Yes | — | — |
| /invoices/[id] | — | — | — |
| /invoices/new | — | 3 | — |
| /invoices | Yes | 3 | — |
| /reminders | Yes | — | — |
| /settings/branding | — | 3 | — |
| /settings/departments | Yes | — | — |
| /settings/employees | Yes | — | — |
| /settings/exports | — | 3 | — |
| /settings/gateways | — | 3 | — |
| /settings | — | 3 | — |
| /settings/roles | — | 3 | — |
| /tasks | Yes | — | — |
| /admin/businesses/[businessId] | — | — | — |
| /admin/businesses | — | — | — |
| /admin/logs | — | — | — |
| /admin/overview | — | — | — |
| /admin | — | — | — |
| /admin/plans | — | — | — |
| /admin/subscriptions | — | — | — |
| /join | — | — | 8 widths |
| /onboarding | — | — | — |
| / | — | — | 8 widths |
| /pay/[invoiceId] | — | — | — |
| /pay/[invoiceId]/success | — | — | — |
| /privacy | — | — | — |
| /refund | — | — | — |
| /terms | — | — | — |

## I. Follow-up optimization pass (`local2`, 2026-12-23)

After adding Supabase singletons, minimal `businesses` projection on RPC reads, parallelized detail/settings queries, explicit column projections, lazy Sales employee fetching, dynamic `EmployeeProductivityChart`, memoized sidebar/KPI calculations, and SSR seeding of owner `cb_sidebar_counts` in `DashboardLayout`, the full local loopback suite (`performance.mjs local2`, `perf-pages.mjs`, `perf-actions.mjs`, `perf-events.mjs`, `test:ui`, `perf-sql.mjs`, `test:database`, `npm test`, `tsc --noEmit`, `desktop:compile`) was re-executed.

### Cold dashboard & navigation comparison

| Metric | Original baseline | Previous pass | Follow-up (`local2`) | Change vs baseline |
| --- | ---: | ---: | ---: | ---: |
| First dashboard TTFB | 1,009.2 ms | 551.3 ms | **461.2 ms** | **-54.3%** (-16.3% vs previous) |
| First dashboard client API calls | 4 | 2 | **1** | **-75.0%** (-50.0% vs previous) |
| First dashboard auth adapter calls | 35 | 4 | **3** | **-91.4%** |
| First dashboard DB adapter calls | 78 | 8 | **7** | **-91.0%** |
| Repeat SPA ready p50 / p75 / p95 (n=44) | 523.6 / 556.4 / 677.9 | 13.1 / 15.9 / 25.3 | **11.7 / 15.5 / 24.1 ms** | **-97.8%** p50 |
| Repeat feedback p50 / p75 / p95 (n=44) | — | 10.6 / 14.7 / 18.3 | **10.8 / 12.3 / 21.6 ms** | p75 below 18 ms target |
| Repeat scripting p50 / p75 / p95 | 24.6 / 29 / 36.8 | 6.5 / 8.6 / 15 | **6.3 / 7.2 / 15.0 ms** | **-74.4%** p50 |
| Intent SPA ready p50 / p75 / p95 (n=11) | 526.9 / 556 / 687.4 | 13.5 / 18 / 21.1 | **14.2 / 16.8 / 25.1 ms** | **-97.3%** p50 |
| Throttled SPA ready p50 / p75 / p95 (n=11) | 764.3 / 884.7 / 908.1 | 95.6 / 116.4 / 289.5 | **86.6 / 103.5 / 146.0 ms** | **-88.7%** p50 (p95 -49.6% vs previous) |
| Throttled scripting p50 / p75 / p95 | 215.4 / 251 / 364.1 | 49 / 60.8 / 164.3 | **41.2 / 70.7 / 87.7 ms** | **-80.9%** p50 |
| First `/dashboard/sales` API calls | — | 2 (`3a/9q`) | **1 (`2a/4q`)** | **-50.0%** API calls |

### Cold document API counts (`perf-documents.json`)

Every authenticated cold document load dropped by **1 full client API request** due to SSR `cb_sidebar_counts` seeding:

- `/dashboard`, `/dashboard/finance`, `/clients`, `/invoices`, `/settings/branding`, `/settings/gateways`, `/settings/roles`: **2 → 1** (-50%)
- `/clients/new`, `/settings/exports`: **1 → 0** (-100% client API calls)
- `/invoices/new`: **3 → 2** (-33%)
- `/settings`: **4 → 3** (-25%)

### Payload reductions from explicit column projections

- `GET /api/tasks`: **317 → 224 bytes (-29.3%)**
- `GET /api/expenses`: **370 → 258 bytes (-30.3%)**
- `GET /api/departments`: **197 → 144 bytes (-26.9%)**

### Observed trade-off / open follow-up

- Deferring `/api/employees` on `/dashboard/sales` cut Sales from `2` API calls (`3a/9q`) to `1` API call (`2a/4q`). However, in `perf-local2`, the first visit to `/settings/employees` recorded two `/api/employees` entries (`ready: 528.8 ms`, `3a/12q`, while repeat/intent/throttled visits had `0` requests and `9.7–17.8 ms` ready time). Investigate why `onNavigate` prefetch and initial route mount overlapped on `/settings/employees` in a future pass.
- Re-running `perf-sql.mjs` confirmed `cb_invoice_recent` (`invoiceWindow`: **40.901 → 0.360 ms**, `clientWindow`: **11.498 → 0.200 ms**) and exact aggregate invariants (239,400 across 12,000 invoices, RLS denying direct execution).

### Verification status (`local2`)

- `npm test`: **106 / 106 passed** (21 suites, 0 failures, 0 skipped)
- `npx tsc --noEmit`: **0 errors**
- `npm run test:database`: **passed**
- `npm run test:ui`: **passed** (5 public routes × 8 widths, 15 private reads rejected anonymously, 14 auth/request checks)
- `node tests/integration/perf-actions.mjs`: **passed**
- `node tests/integration/perf-events.mjs`: **passed**
- `npm run desktop:compile`: **passed** (no native Electron source changes required)
- Targeted ESLint on `serviceRole.ts`, `client.ts`, `readRequest.ts`, `WorkspaceData.tsx`, `EmployeeProductivityChart.tsx`, `(dashboard)/layout.tsx`: **0 errors, 0 warnings**
- `git diff --check`: **0 whitespace errors**
- Production `20261223_read_performance.sql` migration, production deploy, live OAuth, and real-region Supabase/Vercel timings remain **PENDING / NOT VERIFIED**.


| API | Methods | Direct from / rpc sites | Paired GET |
| --- | --- | --- | --- |
| /api/admin/businesses/[businessId]/features | GET, PATCH, POST | 7 / 0 | — |
| /api/admin/businesses/[businessId] | GET, PATCH, DELETE | 9 / 0 | — |
| /api/admin/businesses/[businessId]/subscription | GET, PATCH | 5 / 0 | — |
| /api/admin/businesses | GET, POST | 1 / 2 | — |
| /api/admin/logs | GET | 1 / 0 | — |
| /api/admin/plans/[planId] | GET, PUT, DELETE | 8 / 0 | — |
| /api/admin/plans | GET, POST | 3 / 0 | — |
| /api/admin/stats | GET | 6 / 0 | — |
| /api/approvals | GET, POST | 3 / 1 | Yes |
| /api/auth/callback | GET | 1 / 0 | — |
| /api/auth/desktop/exchange | POST | 0 / 0 | — |
| /api/auth/desktop/login | GET | 0 / 0 | — |
| /api/auth/route-user | POST | 1 / 0 | — |
| /api/auth/switch-workspace | POST | 0 / 0 | — |
| /api/auth/workspaces | GET | 0 / 0 | — |
| /api/clients/[id] | GET, PUT, DELETE | 8 / 0 | — |
| /api/clients | POST, GET | 2 / 0 | Yes |
| /api/cron/daily-summary | GET | 4 / 0 | — |
| /api/cron/reminders | GET | 0 / 0 | — |
| /api/dashboard/overview | GET | 0 / 0 | Yes |
| /api/departments/[id] | PUT, DELETE | 11 / 0 | — |
| /api/departments | GET, POST | 3 / 0 | Yes |
| /api/email/welcome | POST | 0 / 0 | — |
| /api/employees/[id] | PUT, DELETE | 9 / 0 | — |
| /api/employees/join | POST | 1 / 0 | — |
| /api/employees | GET, POST | 9 / 0 | Yes |
| /api/expenses | GET, POST | 2 / 1 | Yes |
| /api/exports/generate | POST | 4 / 0 | — |
| /api/health | GET | 2 / 0 | — |
| /api/invoices/[id]/cancel | POST | 0 / 1 | — |
| /api/invoices/[id]/mark-paid | POST | 1 / 1 | — |
| /api/invoices/[id]/pdf | POST | 4 / 0 | — |
| /api/invoices/[id]/remind | POST | 4 / 0 | — |
| /api/invoices/[id] | GET, PUT, DELETE | 2 / 2 | — |
| /api/invoices/[id]/send | POST | 4 / 0 | — |
| /api/invoices/[id]/status | POST | 3 / 2 | — |
| /api/invoices | POST, GET | 0 / 1 | Yes |
| /api/marketing/campaigns | GET, POST | 3 / 0 | Yes |
| /api/marketing/coupons | GET, POST | 3 / 0 | — |
| /api/notifications | GET | 1 / 0 | Yes |
| /api/pay/[invoiceId]/query | POST | 5 / 0 | — |
| /api/pay/[invoiceId] | GET | 1 / 0 | — |
| /api/payments/create-order | POST | 4 / 0 | — |
| /api/payments | GET, POST | 1 / 0 | — |
| /api/payments/verify | POST | 2 / 0 | — |
| /api/reminders | GET | 2 / 0 | Yes |
| /api/roles/[id] | PUT, DELETE | 9 / 0 | — |
| /api/roles | GET, POST | 6 / 0 | — |
| /api/sales/leads/[id] | PUT, DELETE | 7 / 0 | — |
| /api/sales/leads | GET, POST | 5 / 0 | Yes |
| /api/settings/branding | GET, PUT | 3 / 0 | — |
| /api/settings/business | GET, PUT, POST | 5 / 1 | Yes |
| /api/settings/gateways | GET, POST | 3 / 0 | — |
| /api/settings/logo | POST | 4 / 0 | — |
| /api/settings | GET, PUT | 3 / 0 | — |
| /api/settings/subscription/upgrade | POST | 3 / 0 | — |
| /api/settings/team | GET, POST, DELETE | 4 / 0 | — |
| /api/stats/sidebar | GET | 0 / 0 | Yes |
| /api/tasks/[id] | PUT, DELETE | 5 / 0 | — |
| /api/tasks | GET, POST | 4 / 0 | Yes |
| /api/webhooks/razorpay | POST | 1 / 1 | — |

