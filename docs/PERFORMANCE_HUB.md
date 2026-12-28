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
