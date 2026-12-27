# Engineering review · 27 December 2026

## Release follow-up · 27 December 2026

**The two original blockers passed focused local retests.** Configure and verify the actual hosting environment before release. No deployment, provider traffic, billing change or paid dependency was involved. The earlier review below is retained for comparison.

### Media changes and evidence

The previous transaction wrote the revision row before encoding and let another upload occupy the second thread waiting on it. The single-process Render middleware now admits one multipart admin media write at a time, before parsing the body. A concurrent upload receives HTTP 409 with a retry message. This is process-local and assumes the existing single worker. Do not increase the worker count without revisiting admission control.

Prepare video with [the local FFmpeg command](DEPLOYMENT.md#preparing-videos-for-render). Render validates MP4 container and stream metadata with ffprobe, decodes the selected content with strict FFmpeg error handling and remuxes compatible streams without re-encoding video. It drops loop audio and creates the WebP poster. Local Compose retains Celery encoding. No new worker, persistent disk or queue is assumed.

Storage writes and validation run outside the database write transaction. Before committing, the application locks and verifies the current replacement row, rechecks reference restrictions, and writes the asset and audit record together. Replacement files are retired after commit. Failed staging or a rolled-back transaction triggers cleanup of new keys. An unacknowledged PUT and an aborted database write were simulated. Both preserved the old files. A hard process kill or a storage outage during deletion can still require manual object reconciliation.

Run `INLINE_LOAD=1 ARCHIVE_TEST=1 make test-render` with age installed. The isolated TLS database and S3 double used one Gunicorn worker with two threads, 0.1 CPU and 512 MiB. Each batch scheduled one health and four home reads during the upload. The new 720p clips were prepared at 24 fps using the local encoding profile. Their sizes differ from the original source clips, so timings compare workflows.

|Case|Before|After|New health ms|New home range ms|
|---|---|---|---:|---:|
|One 2 s clip|200 in 29.40 s|200 in 5.88 s|122|113–306|
|Two 2 s clips|Health delayed 41.48 s|200 in 5.79 s, competing request 409 in 0.19 s|334|140–537|
|One 20 s clip|503 in 56.89 s|200 in 23.48 s|21|26–313|

Peak container memory was 254,099,456 bytes (242 MiB), with zero OOM events and zero sampled DB lock waits. All three batches of 30 concurrent-client home, poster and video reads succeeded. Mixed-read p95 ranged from 2.80 to 4.11 s. Media still shares CPU, bandwidth and threads. The tests establish no universal response-time guarantee. Long reels or high-complexity inputs may hit the 42 s decode budget and require lower resolution or shorter clips.

Malformed, truncated and 25,000,001-byte submissions returned HTTP 400 without adding rows. Tests also rejected MPEG-4 Part 2 video, checked silent H.264 output, poster decoding, replacement, HTTP byte ranges, visibility, restart persistence and encrypted archive restoration. Local admin browser tests covered photo cropping, preview, playback, reduced motion, ordering and removal.

### Container and dependency findings

The existing Trivy policy scans fixable high and critical findings. On the rebuilt proxy, Alpine went from 13 high findings to zero and Caddy from eight to zero. The local API and Render images also returned zero under this filter. No scanner or severity gate changed. This does not cover every severity or prove absence of vulnerabilities.

- Three BusyBox advisories (CVE-2026-124747, CVE-2026-140044, CVE-2026-38754) repeated across busybox, busybox-binsh and ssl_client. Two OpenSSL advisories (CVE-2026-107494, CVE-2026-124709) repeated across libssl3 and libcrypto3. The 13 rows represent five distinct advisories. Installed Alpine 3.24 packages now use BusyBox 1.37.0-r35 and OpenSSL 3.5.10-r0. The proxy uses Go TLS and has no application route that shells out to wget. No finding was dismissed on that basis.
- Caddy's eight rows represent seven advisories. CVE-2026-97044 applied to both x/net and Go. The others were CVE-2026-116591, CVE-2026-78661, CVE-2026-97048, CVE-2026-97049, CVE-2026-97050 and CVE-2026-97053. Compression output alone does not establish use of a vulnerable decoder. No false positive was assumed. The official image still contained older dependencies. Rebuilt [Caddy v2.11.9](https://github.com/caddyserver/caddy/releases/tag/v2.11.9) from its standard entry point with [Go 1.27.5](https://go.dev/doc/devel/release#go1.27.5), x/net 0.64.0 and klauspost/compress 1.20.2. Module verification, version identification, all 136 standard modules, non-root startup and local HTTP checks passed. Return to the official binary once an equivalent patched image passes the same checks.
- The unfiltered Python audit still reports Pillow 13.0.0. The [advisory](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9) lists no patched release at review time. Keep the existing single-CVE exception only in the configured production lock audit. No use of the affected ImageMath operations was identified. Keep the upload format restrictions, review the advisory weekly and run the unfiltered audit on every dependency update. Remove the exception as soon as a fixed release is verified.

### Focused regression

`make test` passed 57 backend tests (86.17% coverage), 11 frontend tests, migration consistency, lint, TypeScript and production bundling. ESLint reported ten warnings. The deployment check retained its existing HSTS subdomain and preload warnings. Verify domain control before opting into either. Authentication, permissions, media management, backup and local proxy checks were exercised separately. No schema migration was added. Actual Render, Supabase, Brevo and account quota checks remain outstanding.

---

## Original review before fixes

**Original decision was to hold.** Two overlapping media uploads blocked public requests for roughly 41 seconds in the local free-tier simulation. A valid 20-second clip failed to encode within the available time. Hosting and billing dashboards were unavailable. No cloud load was sent and no deployment or plan change was made.

## Scope and findings

The comparison spans the 37 files from `95fddb8` through `a1a55af`. Run `git diff --stat 95fddb8 a1a55af` for the manifest. This review changes backup compatibility, Redis counter atomicity, verification scripts, tests and documentation. The UI and Render request processing are unchanged.

- The Compose backend bounds execution at four Gunicorn threads. The public data lock coalesces cold reads within one process. Revision reads still reach PostgreSQL. Guest JSON is escaped and reused separately from authenticated profiles. Django transactions bypass that cache. Asset and directory reads can be cancelled, while writes retain their original semantics.
- Entry migration 0006 adds an ordered list of slide IDs. Serializer checks reject foreign or duplicate IDs and remove unavailable IDs from public output. Hero ordering drives poster preload. The fallback image and reduced-motion path still matter when autoplay or decoding fails.
- The new loop storage paths exposed a recovery defect. The cloud archive rejected loop files and the local persistence script tried to hash directories as files. The archive now accepts only generated 32-character lowercase hex loop names with MP4 or WebP extensions, in addition to the existing keys. Local persistence checks traverse nested media and hash file contents. No data was moved.
- Existing native motion uses one-time intersection observation and short CSS transitions. It adds main-thread work. [The original measurement series](SCALABILITY.md) documents this cost, along with limitations of desktop browser emulation. No visual changes were made.

## Render-style media stress test

Run `INLINE_LOAD=1 make test-render` in a local checkout. The fixture uses isolated TLS PostgreSQL and an in-memory S3 protocol double. After boot and container recreation, Docker limits the web container to 0.1 CPU and 512 MiB. A separate client container uses two test staff sessions, CSRF and multipart uploads. It submits synthetic H.264 1280 × 720 clips and probes health plus four homepages 450 ms after starting each batch. Times below include queueing. This is a local approximation, with no external storage latency or real provider ingress.

|Clip and input bytes|HTTP and upload seconds|Health ms|Homepage range ms|DB connections / waiting on lock|
|---|---|---:|---:|---:|
|One 2 s, 670,072|200 in 29.40|537|343–634|4 / 0|
|Two 2 s, 670,072 each|200 in 30.95 and 59.83|41,480|40,489–41,286|4 / 1|
|One 20 s, 6,602,261|503 in 56.89|134|41–337|3 / 0|

The last response is a **failed upload**. The diagnostic script permits a 503 for the boundary case to capture the result. The 55-second encoder timeout is consistent with the elapsed time. The generic error does not identify the precise subprocess failure. After each successful batch ten client threads fetched ten each of home, poster and full video. The 30 responses totaled 6,755,460 bytes per batch with p95 of 2,503 and 2,303 ms. Range checks separately confirmed 206 and rejection of multiple ranges. The recreated web container peaked at 334,336,000 bytes (319 MiB), including startup checks. No cgroup OOM events occurred.

The single worker has two request threads. The admin transaction writes media before processing. A database trigger updates a shared revision row. A second writer can wait on that row even before reaching the process-local media lock. Inline processing holds the request and transaction through storage writes. One database lock wait was observed. The lock target was not sampled. Both request threads can be occupied, including the path serving health checks. Mail completion and streaming also use worker time.

The configured 20 s probe, 55 s encode and 10 s poster timeouts are separate. Storage connects time out after 4 s and reads after 10 s with one retry configured. Gunicorn has a 90 s worker timeout and 30 s graceful timeout. These do not enforce a single end-to-end request deadline. The upload client allows 300 s, ordinary API calls 30 s. A waiting browser can give up before a server operation finishes.

Until a separately tested fix exists, keep public use of this configuration on hold. Serialize uploads operationally and prefer a still image for this host. A follow-up should reject overlapping inline uploads before any transaction or lock wait, bound total processing time, and measure smaller pre-encoded inputs. Re-run the same health and full-length checks before release. No paid worker or service is assumed.

## Hosting and data integrity

- [Render Free](https://render.com/docs/free) sleeps after 15 idle minutes, has ephemeral local storage and shares 750 instance-hours per workspace each month. The rehearsal uses the published [free compute allocation](https://render.com/articles/from-side-project-to-production-scaling-your-first-app). [Hobby pricing](https://render.com/pricing) includes 5 GB of bandwidth. Verify the actual workspace entitlement and usage before enabling traffic. Render describes charges for supplemental bandwidth where a payment method exists, and suspension without one. Keep paid overages unavailable. A free plan alone does not guarantee availability or zero billing under all conditions.
- [Supabase Free](https://supabase.com/pricing) lists a 500 MB database, 1 GB object storage and 5 GB egress plus 5 GB cached egress. Treat the signed S3 origin reads as uncached for budgeting. Each application-proxied transfer uses storage and web-service bandwidth. At 5 MB per full transfer, 1,000 transfers consume 5 GB before counting other pages, posters or retries. Bucket occupancy, actual object caps, regional latency, provider usage, pooler host and billing controls were not available for inspection.
- [Nano defaults](https://supabase.com/docs/guides/platform/compute-and-disk) list 60 database connections, 200 pooler clients and a default pool size of 15. The two request threads can each open the default and limits aliases. Budget up to four persistent request connections, plus migrations, maintenance and any other processes. Django requests 60 s reuse, health checks and an 8 s connection timeout with TLS. Port 5432 alone cannot distinguish the [session pooler from a direct database](https://supabase.com/docs/guides/database/connecting-to-postgres). Verify the host, pool metrics and CA validation in the actual environment. The local Render fixture uses direct TLS PostgreSQL with certificate verification.
- `migrate --check` passed with 32 applied migrations. A fresh Render rehearsal bootstrapped the schema. Local `scripts/backup` and `scripts/restore BACKUP_FOLDER --verify` verified checksums, 127 entries and 106 referenced files. A second disposable database restored from that dump migrated back to core 0005 then forward to 0006, retaining 127 entries. Reversing 0006 deletes custom ordering. Forward migration initializes empty lists.
- Against the isolated TLS fixture, `scripts/cloud-db backup` and `restore` using a temporary age identity restored 207 entries and 32 migrations into a separate empty database. Different fixture counts reflect the Render import rehearsal. The scheduled database job excludes media. For a full backup also run `scripts/storage backup`. The local test used the existing project's age tool extracted temporarily from the Ubuntu BSD-licensed package. No project dependency was added.
- Run `ARCHIVE_TEST=1 make test-render` with age and age-keygen available. The actual S3 archive code streamed objects through age, restored into a second mock bucket, and produced a byte-identical archive including the MP4 and WebP loop pair. Tests rejected a nonempty destination and a traversal name. Real hosted backups, key custody and provider restore permissions are unverified.

### Rollback procedure

Pause writes and let pending jobs drain before taking coordinated database and media copies. Keep the release SHA and offline decryption identity separately. Restore both into empty, isolated destinations and compare entry IDs, file references, file hashes, access restrictions and sample byte ranges. Never start the new bootstrap against a rollback copy before selecting the matching application version. If rolling back across 0006, prefer the paired pre-change data and application. Record and reconcile later writes separately. Reverting only the application or only the schema risks broken writes or missing media. Route traffic back only after checking admin login, homepage, media and bookings. See [deployment procedures](DEPLOYMENT.md).

## Security review

Both running Compose and the Render image reported Pillow 13.0.0. The production and development locks pin it. An unfiltered pip-audit of the production lock found CVE-2026-137940 with no fixed version. The [GitHub advisory](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9) includes 13.0.0. This is an affected dependency. The vulnerable ImageMath divide/modulo operations were absent from application code. Admin and importer uploads pass JPEG/PNG/WebP checks, orientation, conversion, thumbnail and encoding steps. The poster path decodes an FFmpeg frame. No reachable use of the affected operation was identified. This does not establish absence of risk from future or transitive calls.

The existing audit exception remains limited to that advisory in the production lock audit. Keep the independent unfiltered check, revisit on every Pillow change, and remove the exception once a fixed, hash-pinned version can be verified. Configured pip-audit, Bandit and npm audit passed. The proxy scan reported 13 high-severity Alpine findings and 8 in the Caddy binary, zero critical in those groups. These are scanner findings and can repeat across packages. They are independent of Pillow. Keep the security gate enabled and verify patched base images before release.

## Burst investigation

Five repetitions of the original `node e2e/load.mjs --burst` gave 100-request p95 values of 554.94, 364.03, 365.18, 302.14 and 363.29 ms. Median 364.03 ms. The earlier increase from 275.28 to 375.98 ms was about 37%. The new spread exceeds that absolute increase on one build.

Next, ten runs alternated the original command with `node e2e/load.mjs --burst --identity`, reversing the order in each successive pair. Both issue a 50-request stage followed by 100 simultaneous client requests. The identity option requests uncompressed responses and checks that there is no content encoding. The original client negotiates gzip for HTML. All 15 runs completed without request errors or timeouts.

|100 in flight|Five p95 values in ms|Median p95 ms|Median driver CPU % of one core|Median host CPU %|Median DB probe ms|
|---|---|---:|---:|---:|---:|
|Normal|307.76, 407.82, 411.19, 352.54, 486.96|407.82|141.80|49.88|0.88|
|Identity|308.36, 630.71, 321.97, 308.05, 349.52|321.97|89.45|37.63|0.86|

The lower identity median and CPU suggest that compression and client decompression contribute to shared-host work. Identity was slower in two pairs and had the worst single sample. Disabling compression would increase network bytes. Leave it enabled. With only four Gunicorn threads behind Caddy, a burst of dynamic HTML requests can queue. The DB sample includes five connections at the median and no corresponding latency jump. The one-second probe can miss subsecond pressure. The driver does not render JavaScript, so animations cannot directly explain its timing. No isolated cause of the original two-run difference is established. A dedicated second machine and repeated release-by-release trials would improve attribution.

## Regression and recovery checks

- `make verify` passed. 55 backend tests with 86.23% coverage, 11 frontend tests, Ruff, ESLint, TypeScript, production builds, migration consistency, deployment configuration and HTTP checks. Production Compose configuration parsed successfully.
- All four editor exercises passed, including 31 saved and rendered pages, homepage media workflows, directories and JSON importer conflict handling and rollback. Staff login, OTP, event publishing, member registration, password reset, mobile navigation and themes passed. Concurrent one-seat and two-seat booking tests preserved capacity.
- Chromium, Firefox and WebKit each covered 20 routes in both themes across 11 widths. Ten automated axe scans returned no violations. No browser overflow or console errors appeared in that run. Six motion preference checks passed across 390, 768 and 1440 px. The separate 44 cold/warm browser samples and six paint samples completed. No sampled frame gap exceeded 33.5 ms in the paint runs. These are browser simulations, with no field INP or physical device validation.
- `make test-render` passed with mock services, including TLS, access isolation, cache invalidation, rollback, container recreation, media publication and hiding. The deployment check warns about HSTS subdomains and preload. Confirm control of all subdomains before enabling either. No live deployment was performed.
- `scripts/persistence` passed in a disposable Compose project with no host ports and a nested loop fixture. Entry IDs and media hashes matched across teardown and rebuild. This script stops its target stack. Use a disposable project.

## Sustained traffic and worker checks

Run only on seeded local Compose with the local mail sink. The commands create temporary staff and member sessions and remove them on normal completion. Use a disposable test database. No traffic goes to a public hostname.

```sh
docker compose run --rm --no-deps -T backend python manage.py shell < e2e/sustained.py
node e2e/load.mjs --burst
node e2e/load.mjs --burst --identity
```

The sustained generator ran inside a separate ephemeral client container against Caddy. The Docker host, CPU, RAM and network remain shared. No independent physical generator was available. One request per second per client was staggered across each second and reused HTTP sessions. Browser journeys, writes and seat contention were separate exercises. Counts in flight include waiting on the network. They are not worker counts. The five-minute combined target is a short sustained exercise, with no endurance or production capacity claim.

- Anonymous users browse home, a WebP, programs, a skill detail, community and events. One client issues a filtered API query every other second. A first 180 s run completed 7,200 requests with p50/95/99 of 13.29/24.08/34.49 ms, peak eight requests in flight and five sampled DB connections. That run used synchronized route order and shared the host with other checks. A host time discontinuity invalidated the following authenticated stage. Its results were discarded.
- Staggering route selection across users on the next run exposed an HTTP 503 on skills search about 120 s in. The harness correctly failed that stage. It stops the failing client, so the target count is not a valid denominator for that run. A standalone repeat failed around 123 s on the same route. The backend logged service unavailable without the underlying exception. An isolated one-second test key reproduced 503 when expiry was deliberately allowed between cache add and increment. This is a plausible mechanism, not a proven cause. The local limiter fails closed on cache errors. The fix batches INCR and EXPIRE NX in a Redis transaction, retaining Django’s key format and the original expiry. This relies on the pinned Django Redis client interface and Redis 8. Recheck it on upgrades. Render already uses a separate PostgreSQL UPSERT counter.
- The standalone authenticated repeat used 11 members and one administrator for 120 s at 12 requests/s. The driver checks each identity and private response headers. Routes include session, account, profile, events, programs, overview and media. All 1,440 requests succeeded. Peak three in flight, five sampled DB connections, p50/95/99 of 30.46/39.29/52.38 ms. Django test logins prepared the sessions. They do not measure login or OTP throughput.
- A separate local Celery exercise submitted four simultaneous staff uploads of two-second 720p clips. Responses arrived within 0.16 s and all four loops and posters were ready by 3.18 s. Each output pair was 512,175 and 29,794 bytes. Six guest clients completed 240 home reads with p95 109.6 ms during this exercise. The clips remained unattached and were cleaned up. Render has no Celery worker. Its separate inline measurements above are the relevant warning for that environment.

### Final repeat after the counter fix

`docker compose exec -T backend python manage.py shell < e2e/window.py` exercised real Redis with a temporary key. Exactly five of 20 concurrent attempts were admitted at a test limit of five. A throttled request did not extend an existing one-second window. The subsequent request started a fresh count of one. This check is included in `make e2e`. No configured limits, session durations or permissions changed.

|Workload|Paced clients|Seconds|Successful requests|Scheduled requests/s|Peak in flight|p50 ms|p95 ms|p99 ms|Sampled peak DB connections|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|Anonymous|40|180|7,200|40|4|13.11|15.94|27.22|5|
|Authenticated|12|120|1,440|12|2|29.87|37.89|44.04|5|

All 8,640 requests completed in the final sequential repeat. No server error was logged in the sampled interval. The earlier failures remain part of the record. The previous 2,000-visitor exercise was a staggered arrival test with only three requests overlapping at peak in its final stage. The highest simultaneous client burst tested here was 100. Neither exercise demonstrates 2,000 concurrent requests.

The post-fix regression rerun passed the checks listed above, including all 31 editor saves, both browser motion modes and the Redis check. A final normal burst of 100 requests reached 100 in flight, p50 164.76 ms, p95 360.61 ms and p99 377.81 ms with zero errors or timeouts. The rate limiter correction did not eliminate burst variability.
