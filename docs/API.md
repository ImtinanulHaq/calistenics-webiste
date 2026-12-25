# API guide

All routes below are under `/api/v1/` and end in a slash. Send JSON unless uploading a file. Use a cookie jar. First GET `auth/session/`, then send the csrftoken cookie value as X-CSRFToken on every unsafe request. Read the new cookie after authentication. API failures usually return an error string under `error`. Honour Retry-After for 429 responses.

| Route | Method | Purpose |
|---|---|---|
| site-config/ | GET | Public brand settings, asset records and optional map key |
| auth/session/ | GET | Current user or null, sets the CSRF cookie |
| auth/signup/ | POST | name, email, age and guardian for minors |
| auth/login/ | POST | email and password, follow next and purpose |
| auth/reset/ | POST | Request reset by email |
| auth/resend/, auth/verify/, auth/finish/ | POST | Resend, submit code or set new_password in the same session |
| auth/email/, auth/password/ | POST | password plus email or new_password |
| auth/enroll/ | POST | Staff password to begin, repeat with authenticator code |
| auth/logout/, auth/revoke/, auth/delete/ | POST | Current session, all sessions or member deletion. Last two require password |
| content/ | GET | Published non-settings items and consented people |
| content/{kind}/ | GET | Filter by q, order by title, starts or -starts, page size 30. Athletes returns a list |
| content/{kind}/{slug}/ | GET | Editorial detail |
| contact/ | POST | name, email, body, blank website |
| me/, me/export/ | GET | Private profile, application and events or JSON download |
| me/ | PATCH | name, bio and consent. Editing resets approval |
| me/apply/ | POST | name, age, phone, area, level, goals, medical, consent and guardian if needed |
| me/events/{uuid}/ | POST, DELETE | Reserve with medical true or cancel |
| admin/{section}/ | GET, POST | Permitted records or create one |
| admin/{section}/{uuid}/ | PATCH, DELETE | Update or remove within the permitted section |
| schema/ | GET | Local drf-spectacular schema. Generic bodies for polymorphic routes |

Use multipart form data for media with upload, alt, category, description and permission set to yes. Video needs gallery as its category. The status moves from processing to ready or failed. Public thumbnails and file URLs appear only for visible ready items. Dashboard search and paging operate in the browser.
