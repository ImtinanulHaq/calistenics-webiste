# Public navigation and Performance Hub review

31 December 2026 · Local production builds · Baseline `0c4f2fa`

## Findings

The signed-in dashboard previously opened two overlapping reports, including series used by charts. It also loaded chart, help and food code with the Hub. The new dashboard API derives the weekly calendar, three counts, four records and two guidance fields from one 30-day pass. The detailed report stays available. Public page rendering remains shared after a trial split delayed direct visits by roughly 300 ms in several samples.

### Paired browser comparison

Five fresh Chromium contexts per build and route, alternating build order, 390 × 844 CSS pixels at 2×. Playwright supplied the same locally rendered anonymous page data with each build's HTML head and served that build's assets from disk. Media and session requests used local Compose. Values are medians. This comparison isolates frontend changes from much of the variability of starting a local HTTP connection.

| Page | FCP before → after (ms) | LCP before → after (ms) | CLS before → after |
|---|---:|---:|---:|
| Home | 264 → 308 | 364 → 368 | 0.1793 → 0.0012 |
| Hub sign-in | 472 → 208 | 544 → 304 | 0.0021 → 0 |

The homepage became more stable with the display font preload. Its first paint was slower in this sample and its largest paint was essentially unchanged. Hub sign-in LCP fell 44%. These small lab runs cannot predict field INP or production latency.

### Full local HTTP runs

The following table uses three cold visits per public route at the same mobile viewport. The last column repeats the final build in a separate run. Other local tests overlapped part of the first final run. In a follow-up trace, two navigations waited about 1,000 ms before requestStart, then received the first byte 16–33 ms later. Short samples include this variability.

| Route | FCP before → after (ms) | LCP before → after (ms) | CLS before → after | Image bytes both builds | Resource entries both builds | Repeat final FCP / LCP (ms) |
|---|---:|---:|---:|---:|---:|---:|
| Home | 404 → 420 | 404 → 420 | .1793 → .0012 | 81,734 | 12 | 576 / 576 |
| About | 1,200 → 328 | 1,200 → 328 | .0386 → 0 | 12,064 | 8 | 312 / 312 |
| Programs | 360 → 524 | 460 → 628 | .0378 → 0 | 133,939 | 19 | 404 / 448 |
| Skills | 364 → 488 | 464 → 588 | 0 → 0 | 24,181 | 22 | 312 / 360 |
| Community | 396 → 308 | 396 → 308 | 0 → 0 | 125,308 | 11 | 396 / 396 |
| Hub sign-in | 604 → 372 | 688 → 528 | .0021 → 0 | 6,032 | 14 | 1,164 / 1,260 |

Resource Timing samples were taken 1.05 seconds after the first heading appeared. Entries exclude the document and can include cache hits. Images count WebP, SVG and JPG transfers. No uniform public speed gain is established. Long-task time above 50 ms per task had a median of zero on all baseline routes and 9, 38, 31 and 10 ms on Home, Programs, Skills and Community respectively in the first final run. Those became 19, 0, 0 and 0 ms in the repeat. This proxy uses a different window from Lighthouse TBT. Standard TBT and real-user INP were unavailable.

### Authenticated measurements

Three signed-in desktop navigations after local OTP login with a synthetic empty journal, reusing the browser cache. Median time to the visible Start assessment control fell from 912 to 196 ms. FCP changed from 408 to 104 ms, LCP from 496 to 188 ms and CLS from .1467 to 0. This measures the initial interface. Subsequent records arrive progressively.

- Dashboard resource entries fell from 17 to 16, including six Hub requests before and five after. Two concurrent report responses of 363 bytes each became one 184-byte dashboard response on the empty journal. Median response times for the two previous report requests, ordered by duration within each run, were 39 and 42 ms. The new dashboard took 38 ms. Concurrent durations cannot be added.
- Hub Programs and Skills opened without additional API requests on the empty journal. With tracked skills, a dedicated projection reads practice rows only. Analytics still requests a range report and paginated history. In the first final run the report median increased from 27 to 32 ms and history from 18 to 19 ms. The first visit also transferred 4,122 bytes for deferred analytics code. Nutrition opens on today with the full date controls available.
- In local PostgreSQL, a rollback-only synthetic 30-workout fixture compared the two report calls against the dashboard calculation, 12 iterations per build. SQL statements fell from 8 to 4 and median calculation time from 22.40 to 9.89 ms, with a 10.51 ms recheck. Compact JSON fell from 9,141 to 693 bytes, a 92.4% reduction. These figures exclude authentication, connection setup and transport.
- Raw Hub JavaScript fell from 66,591 to 50,164 bytes. The shared entry increased from 331,723 to 335,188 bytes. Cold mobile JavaScript transfer rose from 110,787 to 111,960 bytes on public pages and fell from 134,766 to 130,269 bytes on Hub entry.

## Loading and data boundaries

- The hero retains its responsive high-priority source. Story photos within 400 px mount immediately. Up to two additional story frames within 1,100 px become eligible after 120 ms, then two per 300 ms. Native lazy loading still controls transfer. Local inspection found 106 WebP files, the largest about 640 KiB. The existing 720 and 2,000 pixel bounding boxes, focal points, originals, media access checks and video pipeline remain intact.
- Idle work follows Home → About → Programs → Skills → Community, one step per visit. At most one reduced same-origin image is prepared per route. Guide code can warm for Programs or a guide page. Keyboard focus, pointer down or a 90 ms hover can prepare Hub, contact or guide code. The browser reuses identical module URLs and image responses. Desktop inspection with a fast connection override recorded six WebP entries, 281,670 transferred bytes and zero duplicate URLs.
- Optional work skips hidden tabs, Save-Data, reported connection classes below 4G and reported downlinks below 2 Mbps. Browser network hints may be absent. Visibility-driven rendering and normal navigation remain available.
- Only route entry checks the training session. The session check can overlap the Hub download. Journal requests require the verified member and retain owner-specific query keys, cancellation, immediate garbage collection after unmount and private no-store responses. Chat writes refresh chat queries. Other journal writes invalidate the member's data. Reading a program guide or exporting data no longer refreshes the journal. Public exercise guides can be reused for 30 seconds.
- Compact summaries omit expired schedule details until Programs or earlier workouts need them. The original summary contract is available without the compact flag. Calendar logic and active plans remain shared. The lifetime overview still reads historical rows, and the compact dashboard still calculates 30-day trends server-side. No new index, migration, external dependency or service was introduced.
- Ten destinations share an aligned keyboard-accessible tab row with horizontal scrolling and active-item centering on small screens. Loading states reserve space and respect reduced motion. Numeric cards, labels, chart spacing and history units follow the existing dark and gold design.

## Verification

Run against a local Compose stack with seeded content and Mailpit. Use disposable test accounts. No deployment or live operations were performed.

| Check | Result |
|---|---|
| Django checks, migration drift and Ruff | Passed, no migration required |
| Backend pytest with coverage | 70 passed, 87.75% coverage |
| Frontend Vitest, TypeScript and Vite production build | 19 passed and build passed |
| ESLint | Zero errors and ten existing object-injection warnings in Admin and Member |
| node e2e/locality.mjs | Desktop and simulated 3G with Save-Data, 120 ms latency and 200 KB/s download. Verified hero priority, no speculative private request, cache reuse, menu navigation, history, refresh and scrolling |
| node e2e/flows.mjs | Staff OTP, publishing, upload, member registration, access separation, workout, skill, nutrition, analytics, program, coach UI, logout, revocation, event reservation, password reset and mobile navigation passed |
| Additional local Chromium checks | 15 routes at 320 and 1,440 px returned 200 with a heading and no horizontal overflow. Hub checks included 360 and 768 px, delayed summary and dashboard responses, program duplication, meal portions, Help, browser restart, hover prefetch and recovery after a simulated missing chunk |
| Privacy and integration scope | Synthetic cohort and ownership tests ran locally. Mailpit and test doubles cover verification and provider paths. No live Groq, Brevo, Supabase or Render verification |

Deployment is manual.
