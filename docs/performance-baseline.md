# Performance baseline before implementation

The existing local tree used Next 16.5.3 with webpack, React 19.2.4, Supabase SSR 0.12.0 and JS 2.110.1, Electron 45.3.0 and PGlite 0.6.3. TanStack Table was installed. No shared query library or authenticated data provider was mounted. The baseline production build took 108.42 s. Earlier engineering changes in this working tree are included.

## Measurement boundaries

The public hosted login was a Vercel cache hit at bom1. Four independent anonymous requests had TTFB of 1,213, 259, 229 and 239 ms. Anonymous /api/health returned 401 with TTFB of 263, 224, 237 and 225 ms. These measurements establish neither function placement nor database location. No production accounts or data were used.

tests/integration/performance.mjs measures a local optimized Next server in Chrome against an isolated loopback adapter and disposable PostgreSQL schema. The adapter provides an isolated test identity and a subset of read protocol behavior, with a fixed 18 ms wait per upstream call in both versions. This is an integration workload, not timing of live Supabase, authentication or real customer data. The authenticated test starts with 240 clients and invoices and a small set of reference records. The first dashboard document had TTFB 1,009 ms, 1,458,886 decoded JavaScript bytes and four API requests. The initial trace including automatic Link prefetching recorded 35 auth and 78 database adapter reads. Background counts depend on timing.

The first pass from dashboard through clients, invoices, tasks, expenses, departments, approvals, reminders, marketing, sales, employees and back to dashboard took 664, 552, 542, 704, 517, 526, 627, 495, 562, 585 and 551 ms respectively from programmatic anchor activation to the first matching frame. Repeats still requested sidebar and page data. Department rows were invisible because the UI expected a missing status field. Its baseline measures the empty state. See performance-benchmark-results.md for full sample distributions.

## Database

tests/integration/perf-sql.mjs used 12,000 invoices and 12,000 clients in PGlite. Unbounded invoice listing and dashboard invoice reads sorted joined rows and returned 8,365,789 and 3,468,895 serialized bytes respectively. Execution plans reported 105.39 and 97.53 ms. Client listing scanned all rows and returned 4,381,789 bytes. Ordered 12-row probes before optimization measured 93.56 ms for invoices and 21.27 ms for clients. The restricted invoice read plan measured 30.15 ms under an isolated test grant. These are local plans. PostgreSQL in a hosted project can select different plans.

Earlier installed desktop observations were 416 and 406 ms to window visibility, 1,231 and 1,143 ms to hosted load from the diagnostics clock, and 104,878,080 bytes main-process working set. No deployment of local web code is included.
