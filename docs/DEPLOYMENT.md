# Free deployment from a computer

This is a new installation. Your local users, uploads and edits stay on your computer. Use a dedicated empty Supabase project. Keep your existing local `.env` unchanged. Never send keys, passwords, connection URLs or screenshots of secret values in chat. Revoke and replace any exposed key.

## 1. Accounts and tools

1. Sign up at [GitHub](https://github.com), [Supabase](https://supabase.com/dashboard), [Brevo](https://app.brevo.com) and [Render](https://dashboard.render.com). Verify your inbox. Choose Free or Hobby with a Free instance. Stop if asked to accept charges.
2. Open your profile on each service. On GitHub use Settings → Password and authentication, on Supabase Account → Security, on Brevo My profile → Security, on Render Account Settings → Security. Enable two-factor authentication, scan the QR code in your authenticator and enter a code. Store recovery codes offline. For social sign-in secure the identity provider too. Confirm a second sign-in before logging out everywhere.
3. Open the project folder in VS Code → Terminal → New Terminal. You need Docker with Compose, Python 3, OpenSSL and age. On Ubuntu use `sudo apt install age openssl python3`. Run `docker info` and `age --version`. If Docker is unavailable, start Docker first. Run `scripts/render-secrets` once. It creates a private `.env.render` and an age key pair. If files already exist, preserve them. Save a secure offline copy of `secrets/backup.key`, the Django key and OTP pepper. Without the keys, restores or enrolled authenticators may fail.

## 2. Supabase

1. Dashboard → New project → select your Free organization → name it `fitness` → choose Singapore if available → generate and save a database password → Create new project. Wait for green status. A long random alphanumeric password avoids URL encoding issues.
2. Before deploying open Project Settings → Data API (also found under Integrations → Data API). Turn **Enable Data API** off and save. Leave it off. Never add `fitness` to exposed schemas. The application uses PostgreSQL directly, creates its own schema and revokes public schema access. If you cannot confirm the setting, pause deployment.
3. Project → Connect → Connection String → Session pooler → URI. Copy the full `postgresql://` string with `postgres.PROJECTREF`, the pooler host, port **5432** and `/postgres`. Replace the password placeholder including brackets with your URL-encoded password. Remove query parameters. Put it after `DATABASE_URL=` in `.env.render`. Use plain single-line values without shell quotes. A timeout often means the wrong host or port. TLS is required. For certificate verification, obtain a CA valid for the pooler hostname, add it to Render → Environment → Secret Files as `pooler.crt` and set `PGSSLROOTCERT=/etc/secrets/pooler.crt`. Verify the pooler certificate matches first.
4. Project Settings → General → Reference ID goes into `SUPABASE_PROJECT_REF`. Storage → New bucket → `fitness-media` → Public off → Create. Allow JPEG, PNG, WebP and MP4 (`image/jpeg`, `image/png`, `image/webp`, `video/mp4`) for originals and processed media, limit to 25 MB. Storage → Settings → S3 Connection → enable the protocol if needed → New access key. Save the ID, secret and displayed region in `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION`. Expect Singapore to use `ap-southeast-1`. S3 keys can access all buckets. Keep them server-side. The single private bucket uses 15-minute signed URLs. Reload a stale page to renew links. Never publish private information as website content.
5. After deployment, open Project Settings → API Keys → Publishable key. Run `scripts/check-data-api` in the project and enter the reference and publishable key locally. Expect only denied or unexposed results. A network error or invalid key proves nothing. If access succeeds, disable Data API immediately and inspect schema grants. Use SQL Editor → New query → Run with `select has_schema_privilege('anon','fitness','usage'), has_schema_privilege('authenticated','fitness','usage');` and expect two false values.

## 3. Brevo

Settings → Senders, Domains, IPs → Senders → Add a sender. Enter the display name and a mailbox you control. Confirm the code from the inbox and wait for verified status. Settings → SMTP & API → API Keys → Generate a new API key → name it `fitness-render` → Generate. Save it once as `BREVO_API_KEY`. Fill `FROM_EMAIL` with the verified address and `SENDER_NAME` with the name. An SMTP password will fail. Check account activation if transactional sending is blocked.

Without a domain, Brevo may replace the transactional sender domain with a subdomain of `t-sender-sib.com`. Check spam. For launch, use your own domain and follow Domains → Authenticate for DKIM and DMARC. [Sender rules](https://help.brevo.com/hc/en-us/articles/14925263522578-Comply-with-Gmail-Yahoo-and-Microsoft-s-requirements-for-email-senders)

## 4. GitHub

Open [the repository](https://github.com/ImtinanulHaq/calistenics-webiste). Private is recommended. To change it open Settings → General → Danger Zone → Change visibility → Private and review GitHub's warning. Settings → Secrets and variables → Actions → New repository secret. Create **DATABASE_URL** from step 2 and **AGE_RECIPIENT** from the one public line in `secrets/recipient`. Check that both names appear. Never upload `backup.key`. Public repository artifacts may be visible to others. Only encrypted dumps are uploaded. Restrict write access and review workflow changes.

## 5. Render service

Dashboard → New → Blueprint → Connect GitHub → allow this repository → select `ImtinanulHaq/calistenics-webiste` → branch `main` → `render.yaml`. Review one Docker web service, Free, Singapore. No paid database, worker or disk. If the repository is missing, edit GitHub App permissions. If the name is taken, change the service name in the Blueprint before applying.

## 6. Environment

Enter each secret in the matching Blueprint prompt. Later use service → Environment → Edit → Save and deploy. Copy values individually from `.env.render`. Keep local Compose settings separate.

| Setting | Value |
|---|---|
| DJANGO_SECRET_KEY, OTP_PEPPER | Two different generated values |
| DATABASE_URL, SUPABASE_PROJECT_REF | Session URI and project reference |
| S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_REGION | Private storage credentials and region |
| FROM_EMAIL, BREVO_API_KEY, SENDER_NAME | Verified sender and HTTPS key |
| BRAND_NAME, BRAND_TAGLINE, BRAND_LOCATION | Your public brand, description and location |
| MAPS_KEY | Optional browser key restricted to Maps Embed API and your HTTPS referrers. Leave blank to avoid billing setup. |
| RENDER_EXTERNAL_HOSTNAME | Render provides it automatically. Keep localhost only in the local command file. |

## 7. Deploy and inspect

Click Apply Blueprint or Deploy. Open service → Events → latest deploy → Logs. Look for migrations, Gunicorn listening and Live. Initial WebP uploads take time. A migration error stops startup. Fix the first error and use Manual Deploy → Deploy latest commit. Open the assigned HTTPS address, then `/healthz` and `/readyz`. Expect true on both. Perform step 2.5. Refresh `/skills/planche`. Check browser developer tools → Network → document → Response Headers for CSP and HSTS and Console for blocked resources. Trust Cloudflare client IP only on this [public free service](https://render.com/articles/host-pocketbase-on-render). Reassess proxy trust before adding private callers.

## 8. First Owner

From the project terminal run `scripts/render-admin create_owner`. This builds the Docker image and connects to the database in `.env.render`. Confirm that file points to your deployed project. Type your email and a unique 15–128 character password twice. Nothing appears as you type. Expect “Owner created”. Existing accounts are never promoted. Check the pooler URL or outbound breach-check connectivity if prompted. Do not create a regular account using that email first.

## 9. Mail and OTP

Run `scripts/render-admin send_test_email` and enter your own inbox. Accepted means Brevo accepted the request. Verify actual delivery and check Brevo → Transactional → Logs. Open the live `/account`, enter your Owner credentials and email code. Test logout, password reset and session expiry with an existing test account. Codes last 10 minutes with five guesses. Wait 60 seconds before resending. Check spam, sender status and remaining quota. Enrol an authenticator under Account → Security and save recovery codes. Test throttling on a separate test account.

## 10. Admin

Open `/admin` → Brand settings, Homepage, Pages, Navigation and Social. Replace placeholders and review consent, sample events and legal pages. Follow [the staff guide](ADMIN_GUIDE.md). Test a small image upload, reload after a redeploy, and check light and dark modes on phone and desktop. Uploads are capped at 6 MB and 8 megapixels for photos, 25 MB and 720p for video. Follow the [local preparation instructions](#preparing-videos-for-render).

## 11. Optional domain

Keep the free onrender.com URL unless you own a domain. Render → service → Settings → Custom Domains → Add. Copy the DNS records exactly to your registrar. Set `DOMAIN` in Environment to the exact hostname without scheme or path. Click Verify. Wait for HTTPS. If verification fails, compare DNS and wait for propagation. Website DNS and sender authentication are separate.

## 12. Updates

Admin edits appear after saving and refreshing. For code changes run `make test` after [developer setup](TESTING.md), inspect `git status`, stage only intended files, commit and `git push origin main`. Review GitHub → Actions. Use Render → Manual Deploy → Deploy latest commit after checks. Automatic code deploys are off. If checks fail, fix them first.

## 13. Rollback

Pause edits. Render → Events → previous successful deploy → Rollback if available. Otherwise use `git revert COMMIT_ID`, push and manually deploy the revert. Check both health endpoints. A code rollback does not undo database or storage changes. Confirm migration compatibility before switching.

## 14. Backup and restore

1. GitHub → Actions → Daily encrypted database backup → Run workflow → main → Run workflow. Wait for green, open the run and download the artifact. Unzip to get `fitness.dump.age`. Runs daily at 21:17 UTC. Artifacts expire after seven days. Save offline copies. If red, inspect the first failing step, both secret names and Supabase status. Cleanup removes expired challenges, sessions and counters. Until OTP verification and password setup, registrations exist only as challenges.
2. For a manual copy use `scripts/cloud-db backup backup.dump.age` and paste the pooler URL into the hidden terminal prompt. Use `scripts/storage backup media.tar.age` separately while edits are paused. It uses `.env.render` and the same age recipient. Keep both encrypted files together and keep the private key separately. Use fresh filenames.
3. Create a new empty Free project if quota allows, disable Data API and create the empty private bucket. Run `scripts/cloud-db restore fitness.dump.age` and enter **the new pooler URL**. Expect a row count. Existing fitness schemas are refused. Copy `.env.render` to `.env.restore` and replace project reference, region, database URI and S3 keys with the new project's values. Run `scripts/storage restore media.tar.age`. The bucket must be empty. Check object counts in Storage. If interrupted, retry with a clean target.
4. Preserve original Django and OTP secrets. Test the restored project before replacing Render settings, local command settings and the GitHub database secret. Redeploy and check login, media and both health endpoints. Keep the old project until verified. A lost private age key cannot be recovered.

## 15. Monthly checks and limits

Check [Render](https://render.com/docs/free) usage, deploys and logs. Free sleeps after 15 idle minutes, cold starts may take a minute or longer and 750 hours are shared per workspace monthly. Check [Supabase](https://supabase.com/pricing) usage, backups and status. Free includes 500 MB database, 1 GB Storage and a [50 MB object maximum](https://supabase.com/docs/guides/storage/uploads/file-limits). Projects may pause after a week of inactivity. Daily jobs may help, without guaranteeing uptime. Check [Brevo](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan) delivery and quota. Free allows 300 emails daily. The app budgets 290 attempts per UTC day. Review Actions minutes, artifact storage and schedules. Test a restore. Consider paid capacity near 80% usage or when cold starts, missed emails or downtime affect members.

## 16. Common failures

- 502 or slow first page — wait, then check Events and Logs. A 503 on readiness means check project pause, port, password and TLS.
- CSRF 403 — use the exact HTTPS hostname, check DOMAIN, refresh and sign in again.
- Broken photo — refresh signed links, verify bucket, S3 region and credentials. Resize large files. Check storage quota.
- Lost OTP — check delivery logs and daily allowance. After-response delivery has no durable queue. A restart can interrupt a send.
- Leaked credential — revoke it immediately, issue a replacement and update each location. Protect the Django key especially because it encrypts authenticator secrets.

## Publishing and media integration

Set the public contact destinations under **Admin → Brand settings** after the first login. Confirm the draft address and map under Locations. Enable product availability only after checking stock. Use the [staff guide](ADMIN_GUIDE.md) for details.

Optional server variables belong in local `.env` or **Render → service → Environment**. Keep them out of the React build and Git. Set `META_OEMBED_TOKEN` for permitted [Instagram oEmbed](https://developers.facebook.com/docs/graph-api/reference/instagram-oembed/) data. A cover or caption is not guaranteed. Set `INSTAGRAM_ACCESS_TOKEN` for a professional account authorized to read its own media via Instagram Login. The importer checks up to 100 recent media records for the exact Reel. It can save a matching cover in the library. Use manual title, description and cover if access expires or the post is elsewhere. YouTube uses public [oEmbed](https://oembed.com/) data. Uploaded clips need the same persistent bucket as photos. PDFs are in PostgreSQL.

Before release, run `make test-render` locally. Then sign in on the actual service, upload a disposable program PDF, photo and video, record the public URLs and redeploy. Open the files again in a private browser, check download bytes and playback, verify email and provider access, and remove test data. The local TLS and storage fixtures cannot verify cloud permissions.

## Preparing videos for Render

Use your local FFmpeg and ffprobe installation with libx264. From the project root choose a new output filename. Keep your source file.

```sh
scripts/prepare-video loop training.mov homepage.mp4
scripts/prepare-video reel training.webm reel.mp4
```

Upload the prepared MP4 using the existing media editor. Loops are silent and limited to 20 seconds. Reels can retain AAC audio and last up to 180 seconds. The server checks the actual H.264 stream, yuv420p, at most 30 fps, maximum 1280 × 720 or 720 × 1280 and 25 MB. The script targets 24 fps. Trim longer footage before conversion. If the server cannot check a dense clip within its time budget, shorten it or use a smaller source. Wait for one upload to finish before starting another. HTTP 409 means the upload was declined while another was running. Retry after it finishes. The server still generates the loop poster.
