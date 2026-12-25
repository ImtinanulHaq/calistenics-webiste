# Decisions and limits

- Use the temporary environment name. No real local records or dates were supplied. Avoiding invented events takes priority over sample scheduling. The event picture is illustrative. No member is represented by a stock image.
- Collect age and guardian confirmation at signup because age rules precede membership. This is an attestation. There is no independent guardian verification.
- Use plain text, React escaping, nh3 cleaning and structured fields. No uploaded HTML or arbitrary iframe markup.
- [Meta Instagram oEmbed documentation](https://developers.facebook.com/docs/instagram-platform/oembed/) retrieved on 2026-12-25 covers Reels and excludes accounts that disable embedding. The app constructs a click-to-load frame from a validated shortcode. It does not obtain or store provider HTML. Real playback was not verified.
- The optional [Maps Embed API](https://developers.google.com/maps/documentation/embed/get-api-key) uses a browser-visible key. Restrict it to this API and exact site referrers. Without it, the address and Maps search link remain.
- Python 3.13, Django 5.2 and PostgreSQL 18 follow the requested release lines. Node 26 LTS builds the interface. The installed typescript-eslint parser rejected TypeScript 7. TypeScript 6.0.3 passed. Package managers resolved stable releases. A separate support audit of every transitive component was not completed.
- Public routes receive server-rendered metadata and escaped bootstrap data. Prerendering the entire body would require invalidation for every publication and settings change. The body still requires JavaScript.
- Trust Caddy for forwarding. Do not expose Gunicorn. HSTS subdomains and preload need owner approval. These explain Django deployment warnings W005 and W021.
- Enforce CSP locally. For production staging set CSP_HEADER to Content-Security-Policy-Report-Only and review browser violations before enforcing Content-Security-Policy. Inline styles allow focal positioning. Inline executable scripts and eval are excluded.
