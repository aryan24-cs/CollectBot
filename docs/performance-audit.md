# Performance observations

## Browser timings

Single local Chrome navigation samples in milliseconds from navigation start through DOMContentLoaded. The first pass preceded the visual revision but already included earlier engineering work. The second pass used the final optimized build. These were sequential pages with different cache state and concurrent local work. They do not establish statistical significance.

| Route | Earlier | Final | Change |
|---|---:|---:|---:|
| /login | 479 | 1,095 | +616 |
| /signup | 82 | 258 | +176 |
| / | 408 | 270 | −138 |
| /join | 165 | 259 | +94 |
| /forgot-password | Unavailable | 143 | New |

Login and signup were slower in this sample. Repeat at least 20 cold and warm navigations on the same runner, capturing server timing, hydration, long tasks, transferred JS, LCP, INP and CLS. No claim of general web acceleration is supported.

## Installed app

| Measurement | Run 1 | Run 2 |
|---|---:|---:|
| Window visible from diagnostics module start | 416 ms | 406 ms |
| Hosted page finished loading | 1,231 ms | 1,143 ms |

The start marker excludes OS process initialization. Main-process working set at about ten seconds was 104,878,080 bytes. It excludes renderer and GPU processes. The blocked-host path reached the local offline page in 855 ms. No comparable measurements exist for the reported failing binary. Do not infer a memory leak or leak fix from one sample.

## Workload changes and open checks

- Workspace lookups overlap independent queries. The shared shell removes duplicate account retrieval. Invoice counts for non-finance users are skipped. The sidebar no longer executes an unused slow-payer count.
- Expense approval details use a batched lookup. Admin business filtering precedes pagination and business totals run inside PostgreSQL. These are structural changes. No production query-latency measurement was made.
- The baseline Node run was 7.81 s for 90 tests and the final run was 10.054 s for 99 tests. The final webpack build took 117.240 s and the corrected installer build took 110.294 s. These are development validation costs.
- Record EXPLAIN ANALYZE on a disposable representative dataset, especially for listings and aggregate reads. Reconcile totals beyond the PostgREST page cap, measure report and PDF generation, add cursor paging and examine renderer memory over repeated navigation, login, reload and sleep/resume. No production performance budget was verified.
