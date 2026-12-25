# Architecture

The browser talks to Caddy. Caddy serves immutable Vite assets and read-only media, sends API requests and page navigations to Gunicorn, and overwrites the real-IP header. Its internal port 9091 provides the built HTML template to Django. The host publishes no port for that listener. Static script and font files are local.

Django resolves public routes, prepares canonical URLs and structured metadata, and embeds escaped initial data in a non-executable JSON script. The React entry point primes TanStack Query before rendering. Further refreshes load public configuration, content and the session separately. Staff, member and secondary public screens use dynamic imports. Cookie authentication is same-origin.

The accounts app owns email identity, challenges, OTP generation in the worker, password policy, session versioning and the audit trail. Core contains shared editorial records, serializers, public views, membership and staff operations. The media service handles files. Reel validation lives in its own module. Several planned domain folders are namespace placeholders. The API shares one editorial model across content types with type-specific validation.

PostgreSQL owns business data, Django sessions and audit rows. Redis database 0 is the Celery broker, database 1 is the cache for counters and Axes. Worker processes send mail and process uploads. Beat schedules hourly cleanup. The seed ledger records initialisation separately from the content itself.

The initial payload includes all published content. As the library grows, move large collections to the paginated routes and load individual records on demand. React renders the body. Metadata is rendered server-side, full page prerendering remains unimplemented.
