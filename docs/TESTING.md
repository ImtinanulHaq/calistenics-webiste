# Verification report

## Reproduce

Use Python 3.13, Node 26 LTS and Docker. In a checkout with a local .env run the following. For E2E use a development installation with Mailpit. The tests create temporary unique local records and clean up on normal exit. Never point them at production. Wait an hour after repeated runs if the authentication rate limit is reached.

```sh
python3.13 -m venv backend/.venv
backend/.venv/bin/pip install --require-hashes -r backend/dev.txt
cd frontend
npm ci --legacy-peer-deps
npx playwright install --with-deps chromium firefox webkit
cd ..
make verify
make test-pages
make test-directories
make test-render
make e2e
make security
scripts/persistence
scripts/backup backups/check
scripts/restore backups/check --verify
cd frontend
npx lighthouse http://localhost:8080 --chrome-flags='--headless' --output=json --output-path=/tmp/home-report.json
```

Run large scans and browser checks separately on memory-constrained machines. Only execute the persistence test if a temporary outage is acceptable. CI is defined for pushes and Monday at 03:20 UTC. Hosted CI has not run here.

## Community release checks — 2026-12-26

- Chromium saved and rendered title and body changes on all 26 seeded pages, a new page, the homepage, Planche, Beginner and Parallettes. A reserved slug was rejected without losing form values. Changing the WhatsApp setting in a temporary database updated the Community and Shop destinations.
- A Chromium smoke check captured the homepage at 390 and 1440 pixels in both themes.
- `make verify` passed locally. 36 Django tests with 81.03% statement coverage, 9 frontend tests, migration drift check, Vite, Compose health and HTTP checks passed. ESLint reported 11 object injection warnings and no errors. HSTS subdomains and preload are intentionally off.
- `node e2e/flows.mjs` passed staff login through Mailpit, event publishing, media upload, existing member booking and cancellation, password reset, mobile navigation and themes.
- `make test-directories` needs ffmpeg and Chromium. It uses an isolated database and synthetic media. Verified public rendering of manually added profiles, a cropped product album, WhatsApp order link, program PDF download, event cover, location, uploaded video and linked videos. Checked horizontal overflow at 320, 390, 768 and 1440 pixels. No order was sent.
- `make test-render` passed using a fresh production image, TLS PostgreSQL and an HTTPS S3 test double. Recreated the app container and verified persistent image, video and PDF reads, protected API denial and retired Gallery route. Live Render, Supabase, email delivery and Instagram account permissions require operator credentials.
- Bandit, npm audit and both Python dependency audits passed with the documented Pillow exception. See the GitHub Actions run for separate hosted security scans.

## Historical results — 2026-12-25

The following notes describe earlier builds. Public signup and applications have since been removed.


| Check | Observation |
|---|---|
| Compose | Both files passed config validation. Local build, migrations, static collection, seed, Gunicorn and workers started. Health checks passed. Used a generated .env and a hash-verified local wheel cache. Cold clone without the cache remains untested. |
| Django | Ruff passed. No pending model migrations. pytest ran 28 tests with 85.83% app statement coverage. Accounts service 92%, security 91%. Coverage excludes migrations and tests. SQLite, local memory cache and eager mail tasks isolate unit tests. |
| Frontend | Strict TypeScript and Vite build passed. Nine Vitest tests passed. ESLint had zero errors and eleven dynamic property warnings. |
| Page editor | Chromium saved and displayed title and body changes on 29 seeded pages, one new page, the home hero and three detail pages. A rejected reserved address retained both fields on retry. This test uses a temporary SQLite database with a signed-in owner and images disabled. |
| Integration | Playwright and Mailpit passed signup, email code, password creation, application submission, owner email second factor, approval, event publishing, image processing, login, reservation, cancellation, password reset, mobile drawer and theme changes. TOTP and recovery were exercised in pytest. |
| Capacity | Two simultaneous PostgreSQL transactions contested one seat. Exactly one succeeded. |
| Persistence | After down and rebuild, entry IDs and media hashes matched. Both scratch restore and separate empty Compose project restore succeeded. The latter restored 90 entries and all 104 referenced files. Migration check passed. Encryption and off-site storage were not exercised. |
| HTTP | scripts/verify passed the local configuration endpoint, detail metadata, real 404, CSP frame policy, migration state and Mailpit reachability. |
| Production checks | Generated test settings passed check --deploy with two explained HSTS warnings. Real domain, public certificates, DNS, real inbox delivery, Maps and Instagram playback are **not verified**. |
| Scans | npm audit found zero vulnerabilities. Bandit reported no medium or high issues. Gitleaks found no leaks in a committed snapshot. pip-audit identified one unpatched Pillow issue documented in SECURITY_CHECKLIST.md. The OSV image pull stalled for over seven minutes while the host was under memory pressure. The security job was stopped. Hadolint ran separately and reported two informational DL3066 notices for named container users. OSV, Semgrep, Trivy and ZAP have no complete results. |

## Visual and performance results

Playwright exercised 20 page paths in Chromium, Firefox and WebKit. Both themes were measured at widths 320, 360, 390, 430, 768, 1024, 1280, 1440 and 1920 with 844 × 390 landscape and a 640 × 450 narrow viewport. No horizontal overflow was reported on the completed runs. These checks preceded the last bootstrap and artwork changes. A reduced viewport is only a zoom approximation. Actual 200% browser zoom, real phones and exhaustive signed-in and admin coverage remain unverified.

Chromium axe checks for home, skills, programs, signup and join at 1440 in both themes reported no violations for the selected tags. A repeat completed those checks again before the browser run was interrupted. These results do not establish full WCAG compliance. [Home](screenshots/home-Light-1440.jpg), [mobile home](screenshots/home-Dark-390.jpg), [tablet programs](screenshots/programs-Light-768.jpg) and [skills](screenshots/skills-Dark-1440.jpg) are among the inspected screenshots.

The first overlapping browser run overloaded this 6.5 GiB machine. A Caddy upstream DNS timeout produced a transient 502 on a later parallel run. The isolated Mailpit rerun passed. No unrelated programs were stopped. An isolated Lighthouse mobile run measured 91 performance, 100 accessibility, 100 best practices and 100 SEO, with 3.58 s LCP. After mobile image sizing and Django bootstrap changes, another measured **96 / 100 / 100 / 100**, 1.65 s LCP and 0 CLS. These are individual local lab measurements, not production field data.

## Remaining release work

Complete the outstanding scanners and review high findings. Validate headers and mail on staging. Review guardian verification, retention and recovery. The permission suite covers reads across roles and representative writes. It does not exhaust every mutation or simulated infrastructure outage. Full ASVS L2 and WCAG reviews are outstanding. The dashboard shares generic fields and summary previews. The system has no dedicated rich-text editor, crop canvas, independent approval evidence upload or payment flow.

A generated quarter-second colour clip passed ffprobe and FFmpeg processing inside the worker. This was a processing smoke check. No public test clips remain. The final skill and product pictograms were checked separately in Chromium at desktop, tablet and phone sizes. The post-optimisation metric export is in [lighthouse-summary.json](lighthouse-summary.json).

## Free service checks — 2026-12-25

| Check | Result and evidence |
|---|---|
| Local Compose | Pass. `make verify` rebuilt the services and returned HTTP checks passed. Ruff and migration drift checks passed. 32 Django tests, 82.29% app coverage, nine Vitest tests, TypeScript and Vite passed. ESLint reported 11 warnings and zero errors. |
| Render image | Pass locally. Built the root Dockerfile, started as app with a 512 MB Docker limit, DEBUG false, one Gunicorn worker and a custom port. Two clean PostgreSQL 18 runs used a temporary TLS certificate with verify-full. The storage endpoint was a local TLS test double accepting WebP PUT requests. Django check --deploy had W005 and W021 warnings. Subdomain HSTS and preload are intentionally off. |
| Routes and headers | Pass locally. Home, About, Planche, admin, login, content API, theme.js, index.html, JS and CSS returned 200. The error route returned 404. Observed CSP with the exact test storage origin and HSTS over simulated forwarded HTTPS. Health and readiness returned 200. With the database stopped, health stayed at 200 and readiness returned 503. |
| Storage and state | Pass with simulated S3. The initial seed emitted 104 WebP PUTs. After restart the total stayed 104, the rate counter advanced from one to two, and a separate inline PNG upload produced signed WebP links. A mock object survived the storage archive stream round trip. |
| Authentication | Pass with Brevo mocked. Signup returned 200, the provider received one call and one challenge digest was stored. Immediate repeat returned 429. Tests cover queue timing, quota and provider rejection. |
| Isolation and recovery | Pass locally. Both anon and authenticated lacked schema usage. Zero tables were created in public. An age-encrypted PostgreSQL archive restored into a separate empty database with 106 entries and 52 media records. Cleanup removed an expired login attempt. The secret generator refused a second run. |
| Dependency checks | pip-audit found no known findings in render.txt. The existing Pillow exception in SECURITY_CHECKLIST.md still applies to requirements.txt. Bandit and npm audit completed without blocking findings. |
| Live launch | Not tested. Real Render proxy, Supabase Data API using the publishable key, persistent file downloads, storage recovery, real Brevo delivery, GitHub scheduled backups and live cross-device checks require configured accounts. Use the [deployment guide](DEPLOYMENT.md) before launch. |

## JSON importer verification — 2026-12-26

| Check | Evidence |
|---|---|
| Local build | Pass. `make verify` ran 46 Django tests at 83.82% coverage, 9 frontend tests, migration checks, the production frontend build and local Compose HTTP checks. There were 11 existing ESLint warnings. Migration 0004 applied. Anonymous template requests returned 403. |
| API | Pass. Validated the JSON Schema for all 18 sections and exercised section examples, rejection of malformed files, roles, duplicate slugs, stale confirmations, linked bookings, media cleanup on transaction failure and rollback. |
| Browser | Pass. `make test-imports` used a temporary database. Chromium downloaded the template, corrected a missing value in the form, skipped a duplicate, checked approvals, imported a file, confirmed draft and public visibility, reviewed a before-and-after update and rolled it back. Checked 320, 390, 768 and 1280 pixel layouts. |
| Media | Pass locally. A live public HTTPS PNG decoded to WebP. Other tests used synthetic media, simulated HTTPS responses and test storage. |
| Production configuration | Pass locally. `make test-render` imported 100 entries, updated and reversed one entry and verified records and history after replacing the container. This used TLS PostgreSQL, an HTTPS S3 test double and an authenticated test client. |
| Hosted services | Untested for this release. Confirm database permissions, storage, a disposable draft and rollback after deploying. The preceding hosted image scan reported high-severity dependencies in the Caddy proxy and pip's bundled packages. The new Python runtime omits pip. Caddy still needs follow-up. |
