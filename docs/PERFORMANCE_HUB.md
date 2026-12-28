# Performance Hub operations

The private route is `/performance-hub`. Use **Account** to change credentials, sign out or revoke sessions. Public registration stays closed. Existing members and staff sign in with a password and an email code. Staff with an authenticator also complete that step. A legacy session must sign out and sign in again to open the Hub.

Codes expire ten minutes after request, allow five attempts and have a 60-second resend cooldown. Resending invalidates the previous code. On an expired challenge, begin sign-in again. Members receive a persistent HttpOnly Django session with a 30-day lifetime refreshed on use at most daily, capped at 180 days. Staff retain 30-minute idle and eight-hour absolute limits. Closing a private window or clearing cookies loses the session. Only sign in on trusted devices. Logout revokes that browser session. Revoke all sessions if a device is lost. A stolen live cookie can grant access until expiry or revocation.

## Configuration

Compose reads the ignored root `.env`. Keep local and production values separate. Run `make up` after editing. In the existing Render web service, open **Environment**. Preserve existing values. The only new manual value for AI is a fresh key. Never put it in a frontend build variable. Revoke any key shared in chat.

| Render name | Purpose | Value to provide |
|---|---|---|
| GROQ_API_KEY | Server-side chat authorization | Optional. Set a new key for a free account only. Leave absent to disable AI. |
| GROQ_MODEL | Chat model | Optional, defaults to llama-3.1-8b-instant |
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

The additive migration creates hub_record and its indexes. A record belongs to one account. Plans and skills can point to published CMS entries. Daily workouts and practices reference private parent records. Saves use a UUID and version for retries and conflicting edits. Dates use Pakistan time. Plans repeat weekly. Log actual work separately from prescribed targets. Completed replacements count toward completion. Pending and skipped exercises add no volume. A practice edit keeps a revision. Deleting that practice removes its revisions. Peak measurements in Analytics apply to the selected period. Body changes alone do not indicate improvement. Food totals are self-reported estimates.

Profile offers private JSON download, optional photo and password-confirmed erasure of all Hub entries including chat. Photo thumbnails are re-encoded as 144 px WebP and stored only in the private profile. Backups may retain previous data until retired. Do not share exports. Analytics supports browser Print → Save as PDF.

AI requires both a configured key and member consent. Questions, up to four truncated prior exchanges and selected summaries may leave the site for Groq. Personal context may include goal names, an underage flag, training history, sleep and limitation flags, or nutrition and body measurements. Never enter secrets or identifying medical information. Turn off sharing to stop future requests. Clear chat separately. Clearing local history cannot retract previous provider requests. Review the provider's data handling and free account limits before enabling. A process lock limits simultaneous coach calls and per-user limits apply. No automatic retries or paid fallback.

## Release checks

1. Run `make verify`, `make e2e`, and `make test-render` locally. Use an encrypted backup of the confirmed Supabase project before migrating.
2. Push main and check GitHub Actions. Under Render → faisalabad-calisthenics → Manual Deploy → Deploy latest commit, confirm the exact commit. The existing bootstrap applies pending migrations. No paid shell is necessary.
3. Confirm healthz and readyz, then visit /performance-hub in a clean browser. Verify the login redirect, code delivery and return to the Hub. Save a real measurement with consent and reload. Confirm logout blocks the Hub. Test a non-sensitive coach question only after enabling a fresh free key and opting in.
4. If necessary redeploy the previous working commit. Keep the additive table in place to preserve journal entries. Do not reverse the migration on a populated system.
