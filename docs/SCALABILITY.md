# Local scalability and production readiness

## Phase 1 audit at 95fddb8

The 12 logical CPUs share 6.8 GiB of RAM with the development desktop and other containers. Only about 1.1 GiB was available at inspection. Idle backend memory was about 43 MiB. PostgreSQL allowed 100 connections with nine processes visible including internal processes. Compose runs two synchronous Gunicorn workers with a 60 second timeout, no Django connection reuse and Caddy proxying to the application. Two slow requests can occupy all application slots. Caddy compresses responses and serves files from volumes. The local HTML path also fetches the current Vite shell from Caddy to keep release hashes in sync.

The public snapshot uses one revision read, with an existing transactional trigger and a two-minute signature refresh window. Cache misses can rebuild simultaneously. Each anonymous HTML response escapes the same directory again. Redis supports throttling and Celery. Its hit counters do not measure the process-local directory cache. A single test IP shares the anonymous API throttle. Real write operations require authentication and CSRF.

The SPA receives bootstrap data in HTML, paginates admin lists locally, filters public content locally, caches queries and refreshes the media view every five seconds. Pending admin reads can outlive a section. Responsive WebP, lazy loading, immutable Vite assets and the signed private storage configuration are already present. See PERFORMANCE.md for the previous query plans, transfer measurements and configuration.

The Render image uses a separate one-worker, two-thread configuration, the Supabase session pooler, a dedicated rate-limit connection alias and synchronous jobs. There is no free additional worker assumed. Local mail retries are bounded. Local media runs through Celery after commit. Import confirmation and reversal need atomic responses. Do not retry those writes automatically. The publication revision row serializes content writes and must be monitored during large imports. Reservations use a row lock and a database uniqueness constraint.

## Repeatable commands

Run only in a local test checkout with seeded data and loopback port 8080. Use the Compose file in the repository root. Existing Node, Linux /proc and Docker tools supply request timing, memory and health data. No paid tool or new runtime dependency is needed.

```sh
make verify
docker compose -f docker-compose.prod.yml config -q
node e2e/load.mjs
node e2e/load.mjs --burst
docker compose exec -T backend python manage.py shell < e2e/capacity.py
docker compose exec -T backend python manage.py shell < e2e/session_race.py
node e2e/flows.mjs
docker compose exec -T backend python manage.py shell < e2e/performance.py
make test-render
```

The read-only driver starts one task per virtual visitor, staggering initial visits. Each makes three requests through 200 users, two through 500, then one. The cycle lasts the greater of three seconds and 22 ms per visitor. Thus the high stages represent a population making about one request per person per 22 or 44 seconds. These are short arrival windows, not a sustained soak. They deliberately cap offered traffic around 45.5 requests per second. The separate burst mode starts all tasks together. Peak means client requests in flight, including queueing. Server threads actually executing may be far fewer.

Routes rotate through home, programs, skills, detail, community, events, athletes, shop, reels, FAQ and two local media slots. One in 70 requests exercises an API including filtered search and session lookup. The site normally bootstraps directly from HTML. No external links are followed. Authenticated write tests run separately with disposable accounts and event records. The session test uses Django test logins. The browser test uses the actual OTP flow with Mailpit. Cleanup removes the test records. Run them on a local test instance as synthetic events can be briefly visible.

Stop escalation on any error, a two second p95, a one second database probe, over 75 sampled database connections, below 300 MiB available memory or over 150 concurrent requests. In-flight requests have a five second timeout. Health sampling is once per second. CPU and available memory are host-wide, including unrelated services. The database probe measures the actual revision SELECT on a persistent connection and includes client time. Connection samples can miss short-lived sessions. Generator CPU is percent of a logical core. Lag is p99 event loop delay at 10 ms resolution.

## Load measurements

|Run|VUs|Requests|Peak active|RPS|Mean ms|p50|p95|p99|Error %|Timeout %|CPU %|Min free MiB|DB connections|SQL ms|Redis MiB|Redis hits / misses|Driver CPU %|Driver RSS MiB|Lag ms|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|Before|50|150|2|16.77|36.76|41.69|51.51|104.37|0|0|11.37|1071|2|0.87|1.56|4 / 0|10.03|98.01|11.43|
|Before|100|300|3|33.28|32.37|37.13|46.97|54.64|0|0|15.57|1037|2|0.58|1.56|5 / 0|14.29|107.01|11.28|
|Before|200|600|4|45.41|31.12|35.84|46.15|50.44|0|0|19.25|1017|3|0.47|1.56|9 / 0|16.9|116.26|11.03|
|Before|300|600|15|45.29|39.1|35.59|49.87|330.89|0|0|18.14|1010|2|0.51|1.56|9 / 0|15.24|116.39|11|
|Before|500|1000|5|45.4|33.05|35.03|59.94|74.33|0|0|25.56|801|3|0.47|1.56|17 / 1|15.99|119.87|11.04|
|Before|1000|1000|5|45.42|35.58|37.24|64.25|77.85|0|0|24|1087|3|0.49|1.56|15 / 0|15.21|147.07|11.02|
|Before|2000|2000|5|45.45|33.87|36.93|56.16|73.58|0|0|25.19|1122|3|0.55|1.56|30 / 0|15.68|158.99|11.21|
|After|50|150|1|16.77|14.25|14.87|21.76|29.82|0|0|16.11|1326|3|0.9|1.59|3 / 0|13.06|97.15|11.13|
|After|100|300|2|33.39|12.95|13.98|19.65|27.82|0|0|21.07|1284|3|0.64|1.58|5 / 0|20.59|107.95|11.11|
|After|200|600|2|45.49|11.79|12.76|18.19|21.18|0|0|20.68|1003|3|0.67|1.58|9 / 0|26.01|116.7|11.19|
|After|300|600|4|45.47|12.88|13.44|20.52|32.93|0|0|20.77|978|5|0.79|1.6|11 / 0|23.94|118.7|11.5|
|After|500|1000|2|45.48|12.41|13.28|19.02|26.01|0|0|18.67|984|5|0.7|1.6|15 / 1|22.85|127.45|11.26|
|After|1000|1000|2|45.47|11.72|12.83|17.24|22.36|0|0|19.72|940|5|0.68|1.59|15 / 0|22.63|127.7|11.4|
|After|2000|2000|3|45.47|11.71|12.9|17.26|24.73|0|0|20.09|910|5|0.73|1.59|30 / 0|22.92|135.45|11.31|
|Burst|50|50|50|276.78|84.46|82.71|165.6|169.84|0|0|51.69|1090|5|0.88|1.6|1 / 0|149.67|92.07|17.61|
|Burst|100|100|100|336.34|152.18|156.04|275.28|282.56|0|0|51.18|1097|5|0.75|1.59|2 / 0|149.98|109.47|11.92|

Two workers now use two threads each in the Compose backend. This bounds simultaneous handling at four application threads with comparatively little additional memory. Render remains at one worker with two threads. Both Compose environments reuse database connections for up to 60 seconds with health checks and a five second connect timeout. Cached public builders serialize cold misses inside each process. The anonymous Django-escaped bootstrap script is reused under the existing transactional revision and expiry rules. Personal profiles, sessions, CSRF and HTML responses stay separate. Superseded TanStack admin and importer reads now cancel in supporting browsers. Mutations retain existing semantics.

At 2,000 paced visitors p95 fell from 56.16 to 17.26 ms. Across seven stages each run completed 5,650 requests. At that final rate, only three optimized client requests overlapped at peak. The separate 100-request burst reached 100 in flight with 275.28 ms p95. No errors or timeouts were seen. Bursts were shorter than the monitor interval so resource peaks may be missed. Queuing and driver overhead were visible under bursts. The pacing ceiling was reached before the database limit. These results do not establish 2,000 simultaneous request capacity or a maximum sustainable RPS. The generator and application share a host. Use an independent private generator, long soaks and realistic signed-in traffic before planning production capacity.

PostgreSQL reported zero deadlocks and conflicts. The full live query returned 98 rows in about 0.29 ms in EXPLAIN ANALYZE. Median warm homepage handling in the Django harness was 2.71 ms with one query. No new indexes or database services were justified. Authentication and rate limits were not relaxed. API write retries remain manual. No claims about live Supabase connection limits, storage latency or Render throughput are derived from these tests.

## Phase 2 homepage media

In Admin → Homepage, edit a section. Keep Image for existing photos or choose Video, upload a clip, enter its description, confirm rights and attach. Choose a ready loop to reuse it. Preview and save. Hero slide order uses Earlier and Later. Section order still uses Display order. Remove video switches back to photos. Delete unreferenced files from Media library. Use a separate upload and attach after processing to keep the previous clip available during encoding.

Each homepage entry can reference one loop via the existing video relation. The hero can combine it with the existing image gallery. The reversible core 0006 migration adds a JSON array of selected slide IDs, defaulting to an empty list. Existing photo paths, entry relations and reel audio remain intact. Reverting this migration loses custom ordering. Remove homepage video selections before reverting to an image-only release.

MP4 and WebM inputs require matching MIME and file signatures, a description and rights confirmation. Limits are 25 MB, 20 seconds and the existing pixel caps. FFmpeg decodes and re-encodes with two threads, 24 fps, H.264, yuv420p, no audio, fast start, 1.8 Mbps target ceiling and up to 1280 × 720 inside the original aspect ratio. The first decoded frame becomes a WebP poster. One version limits processing and storage. Reduced motion and browser data saving suppress automatic playback. The poster is separate from the lazy video source. Only the most visible loop is selected. Admin controls preview the actual video.

Local encoding uses the existing Celery worker. Render retains bounded inline encoding. It can occupy a request thread. The private bucket stays private. Public representations use same-origin versioned URLs with reference and visibility checks and single-range delivery. This adds application bandwidth and occupied threads compared with direct storage reads. It avoids handing visitors signed bucket URLs. Browser caching on Render is private for five minutes, so already fetched files may remain on a device until expiry. Newly uploaded loop paths are excluded from local direct file service. Existing local public image delivery is unchanged.

Run `backend/.venv/bin/python e2e/page_editor.py --homepage` after a frontend build. The isolated browser uploaded and cropped a photo, attached a 2 s synthetic 640 × 360 video, tested autoplay rejection and a stalled transfer, viewport and tab pausing, reduced motion, slide reordering and removal. Backend tests checked invalid metadata, excessive duration, replacement, old file cleanup, in-use deletion, range access and unpublication. The Render rehearsal used TLS PostgreSQL and a local S3 protocol test double. Recreated containers served the poster and 206 response. Direct signing information was absent from homepage HTML.

|Isolated test|Image LCP ms|Loop LCP ms|Image / loop CLS|Image bytes with photo / loop|Video bytes with photo / loop|
|---|---:|---:|---:|---:|---:|
|390 px|320|144|0.003 / 0.003|42180 / 10940|0 / 143063|
|1440 px|204|152|0.010 / 0.010|75810 / 10940|0 / 143063|

One local sample per configuration on the test fixture. The photo was measured first and the video used the same browser context. The smaller poster rendered early but total bytes increased. These samples cannot establish a speed advantage for real clips. No administrator content was replaced with sample footage.

## Phase 3 motion and verification

The existing React Router shell, theme variables, hero, native dialogs and CSS breakpoints remain in place. The app observes section headings, cards and story copy once per mounted element. They remain readable if observation is unavailable. Navigation, touch feedback, disclosure panels, carousel progress and keyboard focus share short transitions. Reduced motion skips the observer, dialog exit animation and decorative effects. No animation package, continuous JavaScript scroll handler or external service was added.

An initial design animated large images and more card content. Lighthouse fell from 99 to 92 and total blocking time increased from 30 to 346 ms. The initial image zoom was removed. The desktop image effect now depends on manual carousel focus. Section reveals target text and accents. The revised design scored 99 before shortening transition durations further.

Run against the seeded Compose site from the repository root with the existing Playwright browsers installed.

```sh
node e2e/motion.mjs
node e2e/paint.mjs
backend/.venv/bin/python e2e/page_editor.py --homepage
backend/.venv/bin/python e2e/page_editor.py --imports
backend/.venv/bin/python e2e/page_editor.py --directories
backend/.venv/bin/python e2e/page_editor.py
node e2e/flows.mjs
make test-render
```

Motion checks passed at 390, 768 and 1440 px in both preference modes, including touch input, Escape, one-time reveals, console errors and overflow. The 390 px motion test used fourfold CPU throttling. The separate paint benchmark used unthrottled headless Chromium with GPU acceleration disabled, three fresh contexts per size, an 844 px viewport height and device scale factors of two on mobile and one on desktop. It samples paint after the headline appears, switches theme and scrolls in 24 px steps. Event Timing measures the theme interaction only. It cannot establish field INP. Task duration is cumulative browser main-thread work across the exercise. Heap measures JavaScript memory at the end.

|Build|Width|Median LCP ms|CLS|Theme event ms|Frame gaps over 33.5 ms across 270 intervals|Task ms|Heap MiB|
|---|---:|---:|---:|---:|---:|---:|---:|
|Before motion|390|384|0.0027|32|0|442|5|
|Before motion|1440|448|0.0102|40|0|411|5|
|Final|390|492|0.0027|40|0|570|5|
|Final|1440|464|0.0102|56|0|626|5|

The final build added 330 transferred JavaScript bytes and 964 CSS bytes on the homepage. Media transfer was unchanged. The three final Lighthouse performance scores were 98, 99 and 99. Median LCP was 1,803 ms versus 1,802 ms before motion. FCP was 1,125 versus 1,111 ms. CLS stayed at 0.0032. Total blocking time increased from 30 to 89 ms. The baseline was one local run.

To check timing variance, a second exercise alternated the saved before and final JS and CSS bundles through Playwright request interception three times per viewport. At 390 px median LCP changed from 440 to 408 ms, theme response stayed at 48 ms and task time rose from 520 to 613 ms. At 1440 px LCP changed from 540 to 524 ms, theme response from 64 to 56 ms and task time from 527 to 606 ms. There were zero sampled gaps over 33.5 ms. Interception changes transfer behavior. Compare only within this exercise. The direction of the paint difference varied across runs. Extra browser work was consistent, even after the simplifications. The frame threshold cannot detect every missed refresh.

### Final load verification

|Run|VUs|Requests|Peak active|RPS|Mean ms|p50|p95|p99|Error %|Timeout %|CPU %|Min free MiB|DB connections|SQL ms|Redis MiB|Redis hits / misses|Driver CPU %|Driver RSS MiB|Lag ms|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|Final|50|150|1|16.77|14.08|14.85|20.95|36.2|0|0|11.64|2033|5|1.07|1.6|2 / 0|13.69|97.47|11.37|
|Final|100|300|4|33.39|14.01|13.98|17.41|29.67|0|0|10.38|2071|5|0.83|1.59|6 / 1|20.65|106.77|11.17|
|Final|200|600|3|45.48|12.05|13.21|16.28|21.61|0|0|10.72|2093|5|0.67|1.59|11 / 0|25.56|125.52|11.41|
|Final|300|600|2|45.49|12.01|13.21|16.56|20.12|0|0|12.43|1918|5|0.69|1.59|9 / 0|23.62|126.64|11.23|
|Final|500|1000|2|45.47|12.33|13.16|18.49|25.69|0|0|11.19|1947|5|0.72|1.59|14 / 0|22.51|129.27|11.28|
|Final|1000|1000|4|45.47|12.65|13.32|18.3|22.34|0|0|10.4|1930|5|0.74|1.6|17 / 0|21.34|133.27|11.35|
|Final|2000|2000|3|45.46|12.38|13.27|18.62|23.91|0|0|11.73|1918|5|0.74|1.6|29 / 1|22.22|144.89|11.5|
|Burst|50|50|50|252.86|139.99|148.77|174.03|174.69|0|0|48.46|1979|5|1.6|1.6|3 / 0|171.16|94.66|22.23|
|Burst|100|100|100|230.72|203.02|204.87|375.98|399.28|0|0|54.88|1952|5|0.97|1.59|2 / 0|143.5|104.77|23.35|

The final 5,650 paced reads and 150 burst reads completed without errors or timeouts. At 2,000 paced visitors p95 was 18.62 ms, about 67% below the original 56.16 ms. Peak overlap was three at this stage. The largest simultaneous burst tested was 100 requests with 375.98 ms p95. This was slower than the earlier 275.28 ms burst. Client event-loop lag also increased from 11.92 to 23.35 ms. The short shared-host runs cannot isolate a cause. Do not extrapolate this burst result to a continuous rate.

## Verification and release notes

- `make verify` passed with 55 backend tests, 86.23% backend coverage, 11 frontend tests, migration consistency, linting, type checking, production bundling and local HTTP checks. The production Compose configuration validated.
- The page editor saved and rendered 31 pages. The homepage, importer and directory exercises passed. Browser flows covered login, staff OTP, publishing, media upload, registration, password reset, mobile navigation and themes. Both booking race tests passed. No backend or worker errors appeared in the sampled Compose logs.
- The visual suite exercised 20 routes per engine in Chromium, WebKit and Firefox, both themes and 11 widths between 320 and 1920 px. It logged no overflow or browser errors. Ten desktop axe scans reported no violations. These are automated checks with browser emulation. Physical devices, screen reader review and field vitals remain unverified.
- The local Render rehearsal passed with persistent poster and range reads across container replacement, unpublication, TLS database checks, protected administration and PDF access. No production deployment or load test against a hosted provider was performed.
- Bandit and npm audit passed. Python dependency checks passed under the repository's existing exception for CVE-2026-137940. Review that exception before release. No dependency or plan changes were made.

### Changed files by responsibility

The full file list is available with `git diff --name-status 95fddb8 HEAD` at this revision.

- Backend Dockerfile, base settings, core snapshot, SEO and views handle connection reuse, request workers and directory rendering. Frontend API, Admin and Importer handle cancellable reads.
- Core migration 0006, models, serializers and validation store and check slide order. Media service, delivery, edge settings, URLs and Caddy configure conversion and access. Admin, MediaEditor, HomeVisual, Home, shared types and theme support upload, preview and presentation.
- App, motion, Common, Nav, Home and site CSS implement transitions and reduced-motion handling. Core, media and API tests plus the e2e directory cover regression, load, race, motion, paint and storage checks.
- Back up PostgreSQL and media before release. Apply migrations before switching traffic. Keep encoder limits in place. Verify actual storage and bandwidth quotas, connection pool limits, worker memory and upstream timeouts with the intended hosting configuration. Roll back application and database together if needed. Migration reversal drops custom slide order.
