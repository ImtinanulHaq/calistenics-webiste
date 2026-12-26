# Performance audit

## Baseline at 222154f on 26 December 2026

The local production build serves React 19 through Caddy with gzip/zstd, fingerprinted immutable assets, local fonts, route chunks and a Django bootstrap. TanStack Query keeps site data fresh for 30 seconds with one retry and no focus refetch. A direct valid page issued zero additional site API requests. The SPA uses the complete public directory for navigation, related entries and search. Kind endpoints already page by 30. Private responses carry no-store. Redis handles local cache and Celery transport. Images already pass validation, EXIF correction and WebP conversion at up to 2,000 and 720 pixels. Cards are lazy with reserved space and the hero uses a matching responsive preload.

The free Render blueprint has auto-deployment off. The multi-stage Docker build separates dependencies and includes FFmpeg. Bootstrap serializes migrations and seeds once. Gunicorn uses one worker and two threads. WhiteNoise serves Vite assets. Render runs jobs inline with smaller file limits, PostgreSQL cache and rate limits, the Supabase session pooler over TLS with 60 second connection reuse, and private S3 objects with 900 second signed URLs. No cloud account usage or billing telemetry is available locally.

|Priority|Evidence and impact|Recommended action|
|---|---|---|
|High|Mobile Skills and FAQ showed 0.919 layout shift. Even a warm visit paints the footer during route suspension. The public chunk is only 4.9 KB raw.|Reserve space while loading and remove the public route waterfall. Keep large authenticated chunks separate.|
|High|98 live non-settings items. Home runs 9 SQL calls and takes 82.47 ms median in Django. FAQ uses 10 and takes 97.14 ms. Each request repeats brand, metadata, media serialization and on Render URL signing.|Reuse public data for SEO and hydration. Cache only public values with transactional invalidation, bounded memory and lifetime below URL expiry.|
|Medium|Media listing takes 51.56 ms for 16,869 bytes. It constructs serializers repeatedly and loads full related entries for titles. Admin entries join images but can fetch videos individually. Overview uses five queries.|Project usage titles, reuse serializers, join videos and combine counts.|
|Medium|Home delivers 248,156 image bytes on desktop. Card sizes assume 40vw regardless of actual dimensions. Local media lacks explicit freshness. Render assets lack explicit Vite fingerprint matching.|Use actual slot sizes, cache versioned files, compress built assets and handle failed images. Preserve signed access.|
|Medium|Owner overview loads importer code and CSS before use. Admin media polls every five seconds.|Split importer. Preserve automatic media refresh for other editors.|
|Low|PostgreSQL EXPLAIN ANALYZE returned the sorted content rows in 0.63 ms. Kind, publication, deletion and unique route indexes already exist. Main JS is 317,300 bytes raw. Lighthouse mobile home scored 95.|Avoid speculative indexes, additional workers, font removal or replacing core libraries.|

## Changes and operating boundaries

* `backend/apps/core/snapshot.py` and `migrations/0005_public_revision.py` add a PostgreSQL revision token. Statement triggers rotate it on entry, media, gallery relation and PDF writes, including bulk updates. Changes and the token commit or roll back together. Each public read checks the token. An old in-flight read cannot populate the new cache key. Each process retains one settings result and one content result, keyed by token and a 120 second time window. No serialized directory is written into the Supabase cache table. This avoids repeated data transfer and signing work. Concurrent misses can rebuild twice. Writes contend on one row, a tradeoff for a read-heavy directory. Monitor write latency before expanding bulk publishing.
* PostgreSQL migrations run through the existing startup commands. No existing rows, indexes, relationships or credentials need conversion. To reverse, stop the new workers and run `python manage.py migrate core 0004` with this release before restoring the previous code. The reverse operation drops only the added triggers, function and token table. SQLite and explicit transactions bypass caching. A local database and media backup was checksum-verified before migration.
* `backend/apps/core/{models,views,seo}.py` reuse public content for metadata and HTML, reduce brand and media fields, join videos and aggregate counts. Settings and unfiltered content use the cache. Filtered and paged APIs, staff responses, sessions and CSRF stay request-specific. HTML stays private with no-store. Existing tabs use normal query invalidation after edits or reload for another editor's changes. There is no live push to other tabs. Signed storage URLs keep their original expiry.
* `frontend/src/app/App.tsx`, `pages/Admin.tsx`, `components/importer.css` and `theme/site.css` deliver the small public route with the entry bundle, keep member and staff routes lazy, load the JSON importer on demand and reserve space while data loads. The footer waits for the route. Query retry, freshness, media polling and invalidation policies remain intact.
* `frontend/src/components/Common.tsx` and `layouts/Nav.tsx` use thumbnail sizes based on the rendered card when supported, explicit dimensions for cropped slots and the logo, asynchronous decoding for secondary photos and a local fallback on image failure. New image URLs can replace failed ones. Natural dimensions remain unrestricted on uncropped uploads. Existing WebP variants avoid new storage or conversion cost. `proxy/Caddyfile` gives UUID media one day of private browser freshness. Replacements use new keys. This policy does not apply to Supabase signed objects.
* `Dockerfile` and `backend/config/settings/render.py` precompress production assets with the existing WhiteNoise package and mark fingerprinted Vite JS, CSS and fonts immutable. No dependency, hosting, pool, worker, plan or environment variable changes. No keep-alive jobs. No paid tools or services.

### Image selection at large widths

A separate Chromium test at 1920 × 1080 and 1× compared the previous 40vw rule with the new auto sizing rule using the same production JS and data. Only the size rule was toggled. The test scrolled through and decoded every card and summed encoded image bytes.

|Directory|Cards|Previous bytes|New bytes|
|---|---:|---:|---:|
|Skills|11|272488|97050|
|Programs|3|564064|114834|
|Athletes|3|302782|121496|
|Shop|5|71286|37904|

The smaller viewport samples already selected these thumbnails. No image byte reduction was measured there. No originals were rewritten.

## Measurements

Local Chromium through the production Compose proxy. Widths 390 at 2× and 1440 at 1×, height 844. Each route had one fresh browser context and one repeat navigation. Admin measurements use the isolated editor server, a test owner and SQLite with synthetic images. This server sends uncompressed assets. Its results are comparable only to its own baseline. Aggregate medians below exclude admin. Times are milliseconds and payloads use bytes.

|Width and browser cache|TTFB|FCP|LCP|CLS|Image transfer|Total transfer|
|---|---:|---:|---:|---:|---:|---:|
| 390 fresh | 295 → 203|448 → 376|752 → 492|0.919 → 0.003|112414 → 112414|319230 → 318384 |
| 390 repeat | 127 → 56|208 → 144|488 → 148|0.919 → 0|0 → 0|16096 → 16102 |
| 1440 fresh | 236 → 173|468 → 392|700 → 476|0.52 → 0.0|112414 → 112414|343782 → 342936 |
| 1440 repeat | 139 → 57|244 → 156|532 → 164|0.52 → 0|0 → 0|16096 → 16102 |

### Fresh context by route

|Page|Mobile LCP|Desktop LCP|Mobile CLS|Desktop CLS|Mobile image bytes|Desktop image bytes|
|---|---:|---:|---:|---:|---:|---:|
| / | 1708 → 1524|540 → 560|0.003 → 0.003|0.009 → 0.009|129822 → 129822|248156 → 248156 |
| /programs | 1652 → 1260|700 → 360|0.85 → 0.038|0.471 → 0.0|127798 → 127798|127798 → 127798 |
| /skills | 776 → 1280|664 → 336|0.919 → 0|0.844 → 0.0|112414 → 112414|112414 → 112414 |
| /community | 720 → 1252|672 → 516|0.919 → 0.008|0.52 → 0.001|125308 → 125308|125308 → 125308 |
| /athletes | 752 → 344|680 → 476|0.919 → 0.02|0.905 → 0.0|139584 → 139584|139584 → 139584 |
| /events | 752 → 328|772 → 428|0.571 → 0|0.332 → 0.0|122526 → 122526|122526 → 122526 |
| /shop | 636 → 376|1580 → 392|0.919 → 0|0.893 → 0.0|51468 → 51468|51468 → 51468 |
| /reels | 820 → 492|1560 → 484|0.919 → 0|0.687 → 0.0|17188 → 17188|17188 → 17188 |
| /contact | 744 → 636|660 → 568|0.749 → 0|0.373 → 0.0|12064 → 12064|12064 → 12064 |
| /admin | 828 → 684|692 → 668|0.512 → 0.022|0.774 → 0.0|772 → 1158|772 → 1158 |
| /locations | 1236 → 392|748 → 1280|0.572 → 0.035|0.362 → 0.0|17188 → 17188|17188 → 17188 |
| /faq | 664 → 404|1556 → 432|0.919 → 0.035|0.905 → 0.0|17188 → 17188|17188 → 17188 |

### Django request timings

Nine requests per route through Django's local test client against PostgreSQL. Rows report median SQL statement count, summed cursor execution time and entire request duration including rendering. The first request in the process is included. Staff API checks used a synthetic authenticated owner. No browser, proxy, external network or password verification time is included.

|Route|Queries|SQL ms|Request ms|
|---|---:|---:|---:|
| / | 9 → 1|14.9 → 0.7|82.5 → 21.0 |
| /skills | 8 → 1|14.8 → 0.6|92.7 → 21.0 |
| /faq | 10 → 1|16.5 → 0.6|97.1 → 18.4 |
| /api/v1/content/ | 2 → 1|5.2 → 0.5|46.3 → 3.9 |
| /api/v1/content/skills/ | 3 → 3|7.6 → 4.5|31.0 → 19.8 |
| /api/v1/site-config/ | 2 → 1|3.5 → 0.4|15.7 → 2.6 |
| /api/v1/admin/media/ | 4 → 4|4.5 → 4.0|51.6 → 19.5 |
| /api/v1/admin/overview/ | 5 → 3|5.9 → 1.7|14.8 → 5.2 |

### Lighthouse

Single local mobile performance run per revision on the homepage using the repository's Lighthouse CLI in headless Chromium.

|Metric|Before|After|
|---|---:|---:|
|Score| 95|97 |
| largest-contentful-paint | 1803.848|1805.462 |
| first-contentful-paint | 1087.848|1159.462 |
| total-blocking-time | 234.576|183.769 |
| cumulative-layout-shift | 0|0 |
| total-byte-weight | 647746|649865 |

## Interpretation and follow-up

* Browser figures are directional lab samples. Paint and layout observations cover the initial load until 400 ms after the main region appears. CLS here sums non-input shifts during that short window. TTFB includes fresh connection setup. Mobile Skills and Community both saw first-byte delays above a second in the second run. Desktop Locations and some other single navigations also regressed. No claim of a universal speedup is warranted.
* A theme click produced a median 32 ms Event Timing sample on fresh visits in both runs. Durations below 16 ms may be omitted. This single-action check cannot establish field INP. No real-user telemetry or public PageSpeed measurements were available.
* Homepage JS transfer rose from 106,016 to 107,498 bytes, while Skills dropped from 108,476 to 107,498 bytes and lost its secondary script request. Entry JS grew from 317,300 to about 322,500 bytes raw. Homepage CSS transfer was 8,367 then 8,493 bytes. The extra entry code trades a small increase on home for earlier rendering across public routes. Lighthouse home LCP was essentially flat and FCP increased. No extra site fetch was observed on direct public visits. Repeat visits transferred zero local media bytes at the median.
* The first homepage in a new Django benchmark process ran five queries in 143 ms after the change, including first-time setup. The median for subsequent traffic benefits from the cache. Kind-specific queries were retained to preserve pagination, ordering and filtering. Their timing differences reflect run variability.
* The directory remains embedded for immediate search, detail links and SPA navigation. Revisit per-section loading if content grows materially. Track media library size before introducing server pagination that would change admin selection and search. Local Compose still reads HTML from the proxy to avoid serving obsolete script hashes. Production reads the built file directly.
* Startup measurements cover local Docker container creation through the first successful readiness probe, sampled about every two seconds. The system runs one worker under a 512 MiB cap against isolated TLS PostgreSQL and a storage test double. These measurements cannot predict a provider wake-up, network latency, storage egress, quota use or plan availability. The initial seed and subsequent migration checks remain in place. No attempt was made to bypass idle suspension.

### Reproduce locally

With the existing local setup running, collect the public browser samples and the Django query medians separately. The browser script switches the theme on both visits and returns one JSON line per visit. The Django script uses a test client and a synthetic unsaved owner for staff view timings. Run these on local test infrastructure.

```sh
make verify
node e2e/performance.mjs
docker compose exec -T backend python manage.py shell < e2e/performance.py
make test-render
cd frontend
CHROME_PATH=$(node -p "require('playwright').chromium.executablePath()") \
  ./node_modules/.bin/lighthouse http://localhost:8080/ --only-categories=performance \
  --chrome-flags='--headless --no-sandbox --disable-dev-shm-usage' \
  --output=json --output-path=/tmp/fitness-performance.json --quiet
```

## Verification and limitations

Initial startup measured 25 → 24 seconds and restart measured 4 → 4 seconds. Web container memory sampled at readiness went from 112.7 to 114.8 MiB initially and 79.13 to 79.16 MiB after restart. These are single samples, not peaks. There is no demonstrated startup improvement beyond sampling noise. The local owner overview transferred 357,718 → 345,254 JS bytes. Its synthetic test server served one additional 386-byte image response. Mobile admin CLS fell from 0.512 to 0.022 after reserving space for the overview request.

* The final local verification passed 52 backend tests at 83.90% coverage, 10 frontend tests, Ruff, migration checks, TypeScript, Vite production build and HTTP checks. ESLint had 11 warnings and zero errors. Django retained two warnings on HSTS subdomains and preload. Local Bandit, npm audit and the configured pip audits passed with the repository's existing exception.
* Regression coverage in `backend/apps/core/test_core.py`, `frontend/src/components/Common.test.tsx` and `e2e/render-smoke` covers user isolation, query counts, replacement images, cross-process cache invalidation on imports, rollback, gallery and visibility changes, HTTP headers, static gzip and immutable caching. The production image retained data after recreation, including PDF, WebP and MP4 reads. No live Supabase writes were performed.
* Browser workflows passed for staff and member sign-in, OTP and password reset, media upload, publishing, event reservation and cancellation, mobile navigation and themes. Concurrent booking for the last seat passed. Isolated editor tests verified 31 saved and rendered routes, plus directory management and JSON import review, correction, duplicate conflict and reversal.
* The visual suite covered 20 routes in Chromium, Firefox and WebKit, two themes and 11 widths. No overflow or browser script errors were reported. Ten targeted Chromium axe scans returned no violations. WebKit needed four temporary Ubuntu runtime libraries extracted outside the project with package checksums verified. No system installation or application dependency change was made. Backend logs reviewed during verification showed no tracebacks.
* `e2e/performance.mjs` and `e2e/performance.py` provide repeatable public browser and server checks. The final 44 public browser samples completed without horizontal overflow or additional bootstrap API calls. The tabulated public comparison used the build before the final admin-only skeleton adjustment. Owner figures use that adjustment.
* Hosted Render and Supabase performance, real email delivery, external social providers and every possible permission and data combination remain unverified. GitHub deployment records were empty at review time. The repository blueprint disables automatic deployment. No paid resource or live deployment was enabled.
