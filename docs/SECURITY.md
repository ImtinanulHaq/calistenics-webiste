# Security operations

Treat the current release as a staging candidate. Keep personal data out of demos. Review legal drafts and retention, privacy and image consent practices before opening registration. Public profiles require an adult age declaration, explicit opt-in and staff approval. The guardian field records a statement, not independent proof. Contact text is untrusted. Protect backups, application data, private account exports, audit rows and Mailpit access.

## Authentication

Signup credentials are established after an email challenge. Login uses Argon2 and Django sessions. Common-password validation runs locally. Breach screening sends the first five hex characters of a SHA-1 digest to the [Pwned Passwords range service](https://haveibeenpwned.com/API/v3#PwnedPasswords). SHA-1 is used only for that lookup. An unavailable lookup blocks password creation. OTP email tasks receive a challenge ID. The worker creates the code and stores a peppered HMAC. The challenge is session-bound and locked during verification. TOTP material uses Fernet derived from the environment secret. Recovery codes use peppered digests. Password or privilege changes rotate the stored user version.

Use TLS in production. Caddy overwrites real IP at the only published ingress. If adding a CDN, redesign proxy trust and test limits before switching. Do not expose Redis, PostgreSQL, Gunicorn or the internal template listener. Redis availability is required for authentication. Restore it before retrying sensitive operations. Axes tracks account and IP pairs. Limit env overrides include LOGIN_LIMIT, SIGNUP_LIMIT, SEND_LIMIT, CONTACT_LIMIT and ANON_LIMIT.

## Mail setup

Set a real sender at your own domain and STARTTLS SMTP credentials, normally port 587. Follow your provider's current quota and sender verification rules. Do not put passwords into shell history. Test with `docker compose exec backend python manage.py send_test_email address@your-domain` using an authorised recipient.

- Maintain one SPF TXT record authorising the actual sending provider. Merge its instructions with any existing authorised senders.
- Enable provider DKIM signing and publish the exact selector records issued for your domain.
- Publish DMARC at _dmarc with an owner-controlled aggregate report destination. Start with monitoring, verify From alignment and all legitimate senders, then consider quarantine or reject.
- Inspect delivery headers, spam placement, rate limits and retries. A successful worker dispatch does not prove inbox delivery.

## Hardening and response

Start with a short HSTS window. After validating certificate renewal set HSTS_SECONDS=31536000. Obtain approval before extending to subdomains or preload. Validate the edge CSP in staging. No third-party scripts are loaded. Instagram and Maps load after interaction.

The API accepts JPEG, PNG and WebP up to 10 MB and gallery video up to 100 MB by default. IMAGE_MB and VIDEO_MB adjust backend thresholds. Caddy has a 105 MB body ceiling. Incoming files are staged separately. JPEG, PNG and WebP decoders are explicitly selected. Video receives a probe and transcode. Review worker isolation and storage quotas before accepting untrusted staff.

On suspicious activity disable the account, preserve audit data, review the worker and proxy logs and revoke sessions. Use incident-specific credential rotation. Django key rotation also requires an authenticator migration plan. The API offers no audit edits. A database operator can still modify records. Central append-only log shipping, monitoring and an independent security assessment are outstanding.
