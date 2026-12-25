# Security evidence — 25 December 2026

This is an implementation review against the requested risk categories. ASVS 5.0 Level 2 certification or a complete requirement-by-requirement assessment has not been performed. Fail includes missing proof. Narrow passes apply only to the controls and evidence shown.

| OWASP 2025 area | Control and implementation | Evidence | Status |
|---|---|---|---|
| A01 Access control | Authenticated DRF default, role and section checks, object ownership, profile consent | pytest role matrix, cross-member cancellation, age and visibility tests | Pass |
| A01 Access control | All mutations in every role and all ownership permutations | Incomplete write matrix | Fail |
| A01 Access control | Same origin, CSRF including public forms and login, no credentialed CORS | Missing-token signup and foreign-origin contact tests, browser flow | Pass |
| A01 Access control | No server fetch from submitted links, no external login redirects | Fixed request destinations reviewed, Reel host rejection tested. Full redirect test absent | Fail |
| A02 Misconfiguration | Minimal exposed ports, read-only media, TLS configuration, clickjacking protection | Local Compose status and header checks. Public certificate and CSP report rollout untested | Fail |
| A03 Supply chain | Hash locks, action and image pins, Dependabot, scanner workflow | npm audit, pip-audit and Gitleaks run. Full image and static scans incomplete | Fail |
| A04 Cryptography | Argon2, OTP HMAC, encrypted authenticator seeds, hashed recovery | Signup, OTP, recovery reuse and TOTP tests | Pass |
| A04 Cryptography | Production secret checks and transport policy | Deployment check with generated test values. No real TLS deployment | Fail |
| A05 Injection | ORM, filter whitelist, escaped text and JSON, nh3 cleaning, URL parsing | Query payload and stored script tests. No Semgrep result | Fail |
| A06 Design | Atomic code attempts, expiry and cooldown, locked event capacity | pytest expiry, resend and attempt tests, two simultaneous PostgreSQL requests for one seat | Pass |
| A06 Design | Minors, health notices, contact privacy | Age limits and consent tested. Guardian process and legal review outstanding | Fail |
| A07 Authentication | Staff second factor, reset and revocation | Mailpit Playwright flow and pytest TOTP, recovery, email change and revocation | Pass |
| A07 Authentication | Member and staff timeouts, throttles, breach checks | Login lockout and Redis failure tests. Full timeout and timing-equivalence evidence incomplete | Fail |
| A08 Integrity | Upload type validation, re-encoding, no public staging directory | Valid and spoofed image tests plus worker upload. A generated MP4 passed worker probe and transcode. Full video and ClamAV coverage absent | Fail |
| A09 Logging and alerting | Audit records and repeated-failure owner notification | Observed structured events. Tamper resistance and notification delivery not fully tested | Fail |
| A10 Exceptional conditions | Fail-closed throttling and transaction rollback | Simulated cache failure. SMTP and database outage suite outstanding | Fail |
| Payment handling | No payments or checkout | Catalogue preview only | Not applicable |

## Findings to revisit by 2027-01-08 or before launch

- pip-audit reported [CVE-2026-137940](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9) in Pillow 13.0.0 and listed no fix. Temporarily excluded only in the pip-audit command. The affected ImageMath division and modulo operations are not used. Image upload formats exclude TIFF. Upgrade and remove the exception when fixed.
- ESLint security reported dynamic property accesses in form assembly, lookup tables and fixed image and code positions. These are local control names, predefined mappings and numeric indices. Staff form payloads use a null-prototype object. Server writes use explicit fields. Keep the warnings visible and review when changing these inputs.
- Django W005 and W021 remain deliberate until approval for subdomains and preload. No other deployment warnings in the recorded configuration.
- The Trivy image is 0.77.0 pinned by registry digest. The [official compromise advisory](https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23) identifies the malicious 0.69.4 release and compromised action references. The workflow uses neither those releases nor the affected action tags. Digest selection does not independently verify build provenance.
- Hadolint reported DL3066 at informational severity on both Dockerfiles. The users are created in the respective runtime images at UID 10001 before the USER instructions. The threshold for failure is error.
