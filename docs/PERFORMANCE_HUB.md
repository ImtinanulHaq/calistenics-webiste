# Performance Hub operations

Open `/performance-hub/` for the private dashboard. Guests use `/performance-hub/sign-up/` to register a member and training profile, followed by `/performance-hub/sign-in/` for password and email verification. Registration never signs someone in. Under **Profile → Account settings & trusted sessions** a member can edit account details or revoke sessions. The site account recovery page remains available for forgotten passwords.

The training API uses a dedicated HttpOnly Django session cookie scoped to `/api/v1/hub/`. Its server-side scope and member role must both match. Site authentication at `/login` continues to support existing event and account workflows. Its independent session and the original staff role restrictions protect the site's existing Django-backed management panel at `/admin`. Staff still complete any configured authenticator step. A staff email cannot be registered again for training. Use a separate personal address. Staff-owned journal entries from older releases stay in place and are inaccessible to Hub members. No account conversion is needed. Migration hub.0002_trusteddevice adds an independent device table without modifying journal entries.

Codes expire ten minutes after request, allow five attempts and have a 60-second resend cooldown. Resending invalidates the previous code. On an expired challenge, begin sign-in again. Members receive a persistent HttpOnly Django session with a 30-day lifetime refreshed on use at most daily, capped at 180 days. Staff retain 30-minute idle and eight-hour absolute limits. Closing a private window or clearing cookies loses the session. Only sign in on trusted devices. Logout revokes that browser session. Revoke all sessions if a device is lost. A stolen live cookie can grant access until expiry or revocation.

## Configuration

Compose reads the ignored root `.env`. Keep local and production values separate. Run `make up` after editing. In the existing Render web service, open **Environment**. Preserve existing values. The only new manual value for AI is a fresh key. Never put it in a frontend build variable. Revoke any key shared in chat.

| Render name | Purpose | Value to provide |
|---|---|---|
| GROQ_API_KEY | Server-side chat authorization | Optional. Set a new key for a free account only. Leave absent to disable AI. |
| GROQ_MODEL | Chat model | Optional, defaults to openai/gpt-oss-20b |
| GROQ_CONTEXT_CHARS | Maximum context characters before the question | Optional, defaults to 6000, bounded to 1500–12000 |
| DJANGO_SECRET_KEY | Django signing and existing authenticator encryption | Keep existing secret |
| OTP_PEPPER | Email code and recovery code protection | Keep existing independent secret |
| DATABASE_URL | Supabase session pooler URI, port 5432, encoded password, private fitness schema | Keep existing URI |
| SUPABASE_PROJECT_REF | Storage project | Keep existing project reference |
| S3_ACCESS_KEY_ID | Private bucket access | Keep existing key ID |
| S3_SECRET_ACCESS_KEY | Private bucket signing | Keep existing secret |
| S3_REGION | Bucket region | Keep the actual storage region |
| FROM_EMAIL | Verified sender for authentication email | Keep existing Brevo sender |
| BREVO_API_KEY | Transactional email API | Keep existing secret |
| SENDER_NAME | Email display name | Keep existing deployment setting |
| BRAND_NAME, BRAND_LOCATION, BRAND_TAGLINE | Public site fallbacks | Keep current values |
| RENDER_EXTERNAL_HOSTNAME | Allowed hostname and CSRF origin | Render supplies automatically |
| DOMAIN | Additional custom hostname | Only if already used |
| PGSSLROOTCERT | PostgreSQL certificate path for verify-full | Only with matching mounted CA |
| MAIL_LIMIT | Daily mail budget | Optional, default 290 |
| LOGIN_LIMIT, SEND_LIMIT, CONTACT_LIMIT, ANON_LIMIT | Abuse prevention | Keep existing defaults or overrides |
| IMAGE_MB, VIDEO_MB | Existing upload ceilings | Keep existing settings |
| MAPS_KEY, META_OEMBED_TOKEN, INSTAGRAM_ACCESS_TOKEN | Optional map and social integrations | Only if already used |

Do not copy the Compose database passwords, Redis or SMTP configuration into Render. The Render service uses Supabase and Brevo. Leave optional numeric overrides unset instead of supplying empty strings.

## Privacy and data

The existing hub_record table stores member journals. A record belongs to one account. Plans and skills can point to published CMS entries. Daily workouts and practices reference private parent records. Saves use a UUID and version for retries and conflicting edits. Dates use Pakistan time. Plans repeat weekly. Log actual work separately from prescribed targets. Completed replacements count toward completion. Pending and skipped exercises add no volume. A practice edit keeps a revision. Deleting that practice removes its revisions. Peak measurements in Analytics apply to the selected period. Body changes alone do not indicate improvement. Food totals are self-reported estimates.

Profile offers private JSON download, optional photo and password-confirmed erasure of all Hub entries including chat. Photo thumbnails are re-encoded as 144 px WebP and stored only in the private profile. Backups may retain previous data until retired. Do not share exports. Analytics supports browser Print → Save as PDF.

AI requires both a configured key and member consent. Questions, up to four truncated prior exchanges and selected summaries may leave the site for Groq. Personal context may include goals, age, training assessments, skill targets, workout summaries, sleep, recovery or limitation text, nutrition estimates and measurements depending on the question. Never enter secrets or identifying medical information. Turn off sharing to stop future requests. Each conversation has separate context. Delete individual conversations in the chat panel. Clearing local history cannot retract previous provider requests. Review the provider's data handling and free account limits before enabling. A process lock limits simultaneous coach calls and per-user limits apply. No automatic retries or paid fallback.

## Coach troubleshooting

The backend maps the retired `llama-3.1-8b-instant` value to `openai/gpt-oss-20b` before calling Groq. Set `GROQ_MODEL=openai/gpt-oss-20b` explicitly in Render to keep the environment consistent. Other explicit models are preserved. The Hub requires opt-in under **Profile → Edit assessment & goals**.

A 400 can indicate invalid journal data or missing consent. A 429 indicates throttling. A 502, 503 or 504 indicates a provider, availability, configuration or timeout issue. Use the safe error shown in the chat. Do not paste keys, cookies, private messages or complete request bodies into logs.

## Release checks

1. Run `make verify`, `make e2e`, and `make test-render` locally. Use an encrypted backup of the confirmed Supabase project before migrating.
2. Push main and check GitHub Actions. Under Render → faisalabad-calisthenics → Manual Deploy → Deploy latest commit, confirm the exact commit. The existing bootstrap applies pending migrations. No paid shell is necessary.
3. Verify an authenticated administrator still sees Hub sign-in. Verify a Hub-only browser gets a 403 from the admin overview API. Confirm healthz and readyz, then visit /performance-hub in a clean browser. Verify the login redirect, code delivery and return to the Hub. Save a real measurement with consent and reload. Confirm logout blocks the Hub. Test a non-sensitive coach question only after enabling a fresh free key and opting in.
4. If necessary redeploy the previous working commit. Keep the additive table in place to preserve journal entries. Do not reverse the migration on a populated system.

## Remembered browsers and journal upgrades

Selecting **Remember this device** during successful Hub email verification adds a separate HttpOnly, SameSite=Strict cookie under the Hub authentication path. Render uses Secure cookies. Only the keyed digest is stored in the device table. Password verification is still mandatory for each fresh login. Trust expires 90 days after verification, independently of logout. Session renewal does not extend device trust. A linked session ends on its next request if the device expires or is forgotten. Password changes, account email changes and global session revocation invalidate old device credentials through the account version. Browser and OS labels help distinguish devices and play no part in authentication.

Weekly schedules repeat on calendar weekdays. New schedule edits preserve previous versions from the date of the edit. New linked workouts retain a prescription snapshot. Earlier entries keep their recorded details. Unlogged prescriptions lost in edits before this version cannot be reconstructed. Program percentages use scheduled sessions inside the selected range. Parallel programs may share calendar dates, but only workouts linked to a plan count toward its completion. Skill and body observations are contextual. Ladder charts use the current ordered list, skip unmatched variations and do not promote members automatically. Recommendations use a private process-local cache for up to five minutes keyed by account, dates and inputs.

The editable food estimates in frontend/src/features/hub/foods.json use the [USDA FoodData Central SR Legacy April 2018 CSV](https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip). IDs are FDC IDs. Values per 100 g use nutrient IDs 1008 (kcal), 1003 (protein), 1005 (carbohydrate) and 1004 (fat), with macronutrients in grams. [USDA terms](https://fdc.nal.usda.gov/api-guide/) publish the data under CC0. The live API normally requires a key and limits requests to 1,000 per IP per hour. The bundled selection avoids external lookups and quota usage. These are estimates for specific preparations. Use manual entries for different ingredients or recipes. Members who enable AI sharing may also share dietary preferences, restrictions, budget and recorded targets with Groq when relevant.

## Using the redesigned workspace

After verification, the desktop rail groups training, performance, wellness and account pages. On screens up to 900 CSS pixels wide, use the bottom bar for Overview, Workout, Skills and Analytics. **More** opens the remaining sections. The section and open program or skill use URL fragments so browser history works without exposing journal contents to the public router. An identifier in a fragment grants no access. Each API request still requires a verified member session.

- **Settings** controls Dark, Light or System, Gold or Copper, greeting time zone and optional Overview sections. Appearance choices are stored per member in this browser. They do not sync between devices. Restore defaults returns to dark and gold. Journal entries, OTPs and conversations are excluded from this preference store. The greeting can use local time while schedules and reporting periods continue to use Pakistan time.
- **Overview** prioritizes the scheduled workout and weekly completion. Setup shows the first unfinished step and can be skipped. A missing duration or measurement displays a dash. Weekly workout counts include completed custom sessions. Scheduled completion only counts completed sessions linked to the program.
- **Programs** shows recurring schedules, pauses, dates and progress through today. View details to review exercises and recent linked history. A duplicate starts a new draft. A scheduled session can be marked **Rest instead** and reopened with **Resume planned workout**. This records recovery against that session without crediting a completed workout or counting a missed one. An independent rest log leaves the scheduled session unchanged. Save pending work to resume it later. Unsaved drafts are held in memory.
- **Skills** provides guide search, filters, progression steps, stage changes and best holds or repetitions for the last 30 days. A review prompt requires two distinct controlled days at the current stage among the last three practices in that window, a controlled latest session at that stage, no discomfort among those practices and no reported limitations. Members decide when to update a progression. This rule describes the training log and cannot assess physical readiness.
- **Analytics** provides metric groups and a calendar. Use **More dates** for longer periods or custom dates, and **View data** to read plotted observations as text. **Personal records** shows peaks within the chosen dates. **Activity** filters journal entries in pages of 40. **Recovery** uses logged recovery and profile information. **Nutrition** separates estimates from targets.

### Implementation and verification

The former horizontal tab row competed with the workout and put secondary actions outside the initial mobile viewport. The authenticated Hub now owns its navigation and theme. The public layout, site login and Hub access checks are unchanged. The session check gates private queries. The summary, week-to-date dashboard and lifetime overview can load concurrently. The editor, training library, reports, help and chat are separate on-demand JavaScript modules.

The authenticated `plan-progress/` action under `/api/v1/hub/` uses the same calendar rules as analytics. The calculation reads all member plans and linked workout logs in two queries when plans exist. The `report/` action accepts `section=body`, `records`, `nutrition`, `recommendations` or `recovery` in addition to the existing skills view. Omitting the section preserves the full report. Body trends need one measurement query. Other focused responses still share the report calculations. Query counts exclude session and permission checks.

In a 30-day window on one synthetic journal, the full report was 5,866 bytes of decoded JSON. The same range returned 111 bytes for body measurements, 490 for records, 1,242 for nutrition, 620 for recommendations and 55 for recovery. Payloads vary with the journal. All six responses were private and marked no-store.

Local verification covered the following workflows.

- The 73 Django tests cover member ownership, role and device checks, private cache policy, journal changes, historical plans, projections and mocked coach responses. The cohort test uses 12 members. No migration or new environment variable is required.
- The frontend suite has 20 tests. The browser flow in `e2e/flows.mjs` uses generated accounts and local Mailpit. It exercises signup, OTP, trusted sessions, admin isolation, journal edits, progress, recovery against a schedule, appearance persistence and reset, media uploads, event registration and password reset.
- An additional Chromium sweep opened all 14 Hub sections at 320, 360, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 CSS pixels. A separate public regression check visited 15 routes at 320 and 1440 pixels. No document overflow was observed. This does not establish device, browser or screen reader coverage beyond these checks.
- A local coach check exercised the panel, sizing, keyboard close and draft retention. No real Groq request was made for this release. The local checks do not establish production mail delivery, Render performance or live service availability.

### Local performance measurements

The comparison uses commit `4ba0471` as the baseline. Each column below shows the median of three Chromium navigations through the local Docker proxy. Mobile sign-in used a fresh browser context at 390 × 844 and device scale 2. The desktop Overview used a signed-in synthetic member with an empty journal and a warm browser cache. Paint and layout observations ended 1.05 seconds after the heading or Start assessment action appeared.

| Metric | Baseline | Updated |
| --- | ---: | ---: |
| Hub entry JavaScript, raw bytes | 50,164 | 46,259 |
| Hub CSS, raw bytes | 11,883 | 22,174 |
| Shared entry JavaScript, raw bytes | 335,188 | 335,201 |
| Mobile sign-in JavaScript transferred, bytes | 130,269 | 128,989 |
| Mobile sign-in resource entries | 14 | 14 |
| Mobile sign-in FCP / LCP, ms | 316 / 364 | 344 / 440 |
| Mobile sign-in CLS | 0 | 0 |
| Dashboard resource entries / API requests | 16 / 5 | 16 / 5 |
| Dashboard FCP / LCP, ms | 72 / 124 | 80 / 216 |
| Dashboard CLS | 0 | 0.000134 |
| Start assessment visible, ms | 131 | 233 |

The final HTTP samples were slower despite the smaller JavaScript transfer. The median signed-in session request also rose from 9 to 17 ms. The runs took place at different times. A repeatable speed gain on production has not been established. Replacing a shifting workout placeholder reduced dashboard CLS from 0.011232 in an intermediate build to 0.000134.

A second test alternated the two frontend builds in six pairs, reversing order each pair. Playwright served each build’s HTML head and assets from disk with the same local backend, member and page data. Request interception disables the HTTP cache, so compare only within this test. Dashboard median FCP went from 130 to 118 ms, LCP from 256 to 264 ms and time to the visible Start assessment action from 241 to 264 ms. This comparison reduces variation between runs but still shows mixed results. These are local lab observations. Field INP, real network conditions and production timings were outside this check.
