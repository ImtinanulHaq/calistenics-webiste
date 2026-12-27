# The Cali Crew production performance audit

27 December 2026 · [Production](https://faisalabad-calisthenics.onrender.com) · Baseline `60ddf206` (GitHub deployment 8881698075, entry script `index-CH1fdnJP.js`).

## What visitors experienced

Chromium visited 41 distinct paths from the sitemap, navigation, linked detail pages and account/error routes at 390 px. The intentional /404 returned 404. The other documents returned 200, including the guest access-denied screen at /admin and sign-in at /account. Both the admin overview and member APIs returned 403 to guests. Health and readiness returned 200. No horizontal overflow appeared in that pass. Rapid navigation interrupted some image and API requests. Separate scrolling checks allowed more time on home, skills, events, reels and shop. One homepage image was initially incomplete. A follow-up scroll loaded all 15. The published content had no shop items or reel entries to exercise product details or Instagram playback.

The initial probe had a 3.93 s TTFB. In another visit after inactivity, home, skills and events returned 502 and reels and shop returned 503. A subsequent homepage request returned 200 after 40.55 s to first byte. All five subsequently returned 200. [Render Free](https://render.com/docs/free) spins down after 15 idle minutes and can take about a minute to restart. This pattern fits a wake-up delay. Without Render events and logs we cannot establish the cause of each failure or divide the wait between provisioning, Django bootstrap and database connections. No artificial keep-alive traffic was added.

### Production baseline

Fresh browser contexts, then a second navigation within each context. Times in milliseconds. Resource Timing transfer sizes include response overhead. Counts include the document and cache hits. Below-the-fold transfers can continue after sampling. Slow used 150 ms latency and 200 kB/s down. A fresh browser does not establish that the server was asleep.

| Width and visit | TTFB | FCP | LCP | CLS | Load | Bytes | Entries |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1440 first | 1142 | 2684 | 2760 | .0091 | 2220 | 624557 | 14 |
| 1440 repeat | 552 | 952 | 952 | 0 | 665 | 12647 | 14 |
| 390 first | 920 | 1796 | 1876 | .0027 | 1470 | 506223 | 14 |
| 390 repeat | 553 | 888 | 888 | 0 | 765 | 170995 | 20 |
| 320 slow first | 817 | 1964 | 1996 | .002 | 1751 | 506223 | 14 |
| 320 slow repeat | 483 | 768 | 768 | 0 | 596 | 12647 | 14 |

Desktop transferred 102506 bytes of entry JS, 8833 CSS, 98448 fonts and 401106 WebP. Hero selection was already responsive. On the same browser context desktop shop, skills and reels LCP measured 780, 2716 and 2280 ms. Standalone GETs took 2022 ms each for site config and content, and 586 ms for session. HTML already includes initial public data. All three APIs sent private, no-store. Lighthouse mobile lab scored 73 with FCP 1882 ms, LCP 2215 ms, CLS .0032 and blocking time 1064 ms. Single runs are noisy. No CrUX or field INP measurement was available.

## Implementation decisions

- `backend/apps/media_library/delivery.py` stores up to 32 complete WebP payloads of at most 256 KiB for five minutes per process. The 8 MiB limit covers payloads only. The live database reference, ready state, visibility and filename are checked on every guest read. Keys include the asset version. Staff, ranges, HEAD, large objects and videos bypass this cache. Private storage, signing, FFmpeg, validation and upload workflows are unchanged.
- `backend/apps/core/snapshot.py` reuses the public snapshot across the two-minute boundary on Render, where the public serializer uses stable same-origin paths. The PostgreSQL revision check still runs on each request. The existing trigger invalidates edits. Transactions bypass the snapshot and signed-link environments retain periodic expiry. No schema changes.
- `frontend/src/components/HomeVisual.tsx` defers distant story photos until within 400 px of the viewport. The hero remains eager. Existing frame sizes, video controls, motion preferences and fallback behavior without IntersectionObserver are preserved. A trial display-font preload delayed first paint on a constrained network and was discarded.
- `e2e/render-smoke` checks repeated poster bytes, poster ranges and denial immediately after hiding a cached asset.

## Local comparisons

An instrumented copy of the Render smoke test used a 512 MiB container, local TLS PostgreSQL and a private S3 test double. After container recreation it fetched the homepage and poster 11 times each. Repeat timings below are medians of ten. This measures the local storage path only.

| Measure | Baseline | Candidate |
|---|---:|---:|
| Object reads across the same scenario | 15 | 4 |
| First poster, ms | 202.17 | 308.62 |
| Repeat poster, ms | 57.19 | 11.62 |
| First HTML, ms | 7.75 | 8.36 |
| Repeat HTML, ms | 6.44 | 8.92 |

Cold object access still depends on storage. The candidate saved 11 reads and about 80% of repeat poster latency in this fixture. HTML timing and the first poster were slower in this run. No measured server startup or HTML speedup is claimed.

For a frontend comparison, a loopback fixture replayed the same local homepage data and media with the baseline and candidate built assets, gzip and no external hosting. Chromium alternated the two variants in fresh 390 px contexts under the slow profile above. After one warm-up pair, medians across six runs per version were:

| Measure | Baseline | Candidate |
|---|---:|---:|
| Initial transfer, bytes | 357183 | 308624 |
| Resource entries including navigation | 14 | 13 |
| FCP and LCP, ms | 1436 | 1434 |
| Load event, ms | 1245.5 | 1189.5 |
| TTFB, ms | 279.5 | 225.5 |

The reliable change is 13.6% fewer initial bytes in this fixture. Scrolling still downloads the photo. There is no meaningful paint difference. Loopback TTFB variation alone could account for the load-event difference.

## Operational boundaries

Render starts with database bootstrap under an advisory lock, then one Gunicorn worker with two threads and a 90 s timeout. Liveness uses /healthz. Check /readyz for database readiness. The configured Supabase session pool uses health checks and up to 60 s of Django connection reuse. Slow storage, a request validating video, or startup database round trips can still delay other requests. Prepare clips locally using the [existing FFmpeg workflow](DEPLOYMENT.md#preparing-videos-for-render). The cache lives only in RAM and does not replace the private bucket. No new infrastructure, dependencies, storage copies, migrations or subscriptions.

Production checks were read-only. No test accounts, OTP messages, contact submissions, bookings, storage mutations or load tests were sent to production. Live CPU, memory, connection counts, regional latency, storage quotas and delivery to real Brevo inboxes require provider telemetry or an authorized live workflow. The local mail and storage tests cannot verify those. The existing [Pillow advisory exception](ENGINEERING_REVIEW.md) remains in the audit command. Django deployment checks warn about HSTS subdomains and preload. Enabling either requires reviewing domain ownership and HTTPS coverage.

## Release checks

The repository blueprint disables auto-deploy. After CI passes, open the Render service matching the production hostname and use [Manual Deploy → Deploy latest commit](https://render.com/docs/deploys). Verify the SHA and Live status, check both health paths, inspect the entry script, open the homepage in a fresh mobile browser, scroll to each story image, and confirm that guest admin API access still returns 403. Repeat the lab checks on that SHA before attributing any production change to it. If needed, restore the prior working deploy using the existing rollback procedure. No data rollback is required for these code changes.

## Verification notes

- A local Django shell using Render serialization and a controlled clock read the same 98 public entries at seconds 119 and 121. The old and new implementations both made three SQL queries on the first read. The next read fell from three queries to one. The Render smoke test independently exercised committed changes, rollback and process recreation.
- Local query instrumentation reported one SQL query for each warmed homepage, skills page, FAQ, site configuration and combined content request. Skills filtering and the admin overview used three each and admin media used four. These are local fixture counts.
- The suite covered 57 backend tests (85% coverage), 11 frontend tests, lint, migration drift, TypeScript, production build and deployment checks. Browser workflows exercised staff login, event publishing, upload, member registration, OTP, reservation cancellation, password reset, mobile navigation and themes with local mail. Homepage checks covered image/video replacement, preview, pause, resume, visibility, ordering and removal. Motion checks covered 390, 768 and 1440 px with both motion preferences.
- An initial local load attempt hit a 502 on /programs while Compose was replacing the backend. With the stack healthy, the standalone Compose load generator ran 25 paced guest visitors for 45 seconds (1125 requests, p50/p95/p99 14.82/29.93/43.39 ms) then eight authenticated visitors including one staff session for 30 seconds (240 requests, 35.40/68.10/98.45 ms). Both stages completed without errors, peaking at two simultaneous requests and five observed database connections. Highest sampled backend memory was 165 MiB. This establishes neither restart continuity nor production capacity.
- Local Compose fresh homepage transfer fell from 481591 to 433043 bytes at 1440 px and 363257 to 314709 bytes at 390 and 320 px. Lighthouse scored 99 before and 85 during the candidate run with concurrent load and container tests. Blocking time rose from 18 to 556 ms. Shared-host timings varied widely, including a 4.32 s candidate desktop repeat LCP. Use the paired comparison above for a more controlled assessment.
- An idle Compose rerun scored 91. To investigate this variability, Lighthouse also ran on the same loopback replay in baseline, candidate, candidate, baseline order. The baseline scored 85 and 98, the candidate 97 and 98. Candidate LCP was 1802 and 1801 ms versus baseline 1840 and 1801 ms. The score variation on unchanged code is too large to establish a score improvement.
