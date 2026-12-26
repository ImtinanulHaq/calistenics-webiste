# Faisalabad calisthenics platform

Django, PostgreSQL and React on a single browser origin. This repository contains a working development deployment. See [test evidence and release gaps](docs/TESTING.md) before publishing.

## Free deployment

Start with the [English walkthrough](docs/DEPLOYMENT.md) or [Roman Urdu walkthrough including local commands](docs/DEPLOYMENT_URDU.md). The root Dockerfile and render.yaml use one Render service, Supabase and Brevo. Keep `.env.render` separate from the local `.env`. Local accounts and files stay local.

## Local setup

Install Docker Engine with Compose v2 or later. From the repository root on a new checkout, run

```sh
scripts/setup
docker compose up --build
```

Open [the site](http://localhost:8080) and [Mailpit](http://127.0.0.1:8025). The first build needs registry access. Wait for the migrations, image derivatives and health checks. For a detached start use `docker compose up -d --build --wait`.

Run setup only on a new installation **before initialising volumes**. With an existing environment, use `docker compose up -d --wait` for daily starts, `docker compose stop` to stop and `docker compose up -d --build --wait` after edits. The script requires OpenSSL and refuses to overwrite an existing file. Keep the generated environment outside Git and back it up securely. Do not rotate the database password by editing the file alone. The stored PostgreSQL password must match. Losing the Django key also prevents decrypting existing authenticator keys.

## First owner

```sh
docker compose exec backend python manage.py create_owner
```

Enter your own email and a unique passphrase of 15–128 characters twice. Both entries stay hidden. Invalid or mismatched passwords prompt you again. If the email is already registered, the command exits without changing that account. The password check needs outbound HTTPS to api.pwnedpasswords.com. Visit [sign in](http://localhost:8080/account), read your code in Mailpit and open the staff dashboard from Account. Enrol an authenticator under Security and store recovery codes offline. No owner is seeded. Public registration is closed. Publish profiles manually through Community members and Athletes. Under Brand settings, replace the email and social placeholders and verify your WhatsApp number. Review inventory before enabling orders.

## Operation

- Inspect health with `docker compose ps -a` and `docker compose logs --tail=60 migrate backend worker proxy`. Successful migration containers exit with status 0.
- If an email is missing, check Mailpit and worker health. Codes expire in 10 minutes and resends have a 60-second cooldown. Check the system clock for authenticator codes.
- For a blocked password check, restore outbound HTTPS and DNS. A dependency outage can produce a 503. Do not turn off TLS verification.
- Migrations and seed run automatically. After a model change use `cd backend && .venv/bin/python manage.py makemigrations --settings=config.settings.test`, review the migration and rebuild. The test settings use SQLite.
- `docker compose down` retains named volumes. **`docker compose down -v` destroys the database, uploads and certificates.**
- Make a backup using `scripts/backup`. Restore only to a fresh target following [Docker and recovery](docs/DOCKER.md).
- See [the editor guide](docs/ADMIN_GUIDE.md) for content and [verification](docs/TESTING.md) for checks.

## Alternative self-hosted deployment with Caddy and SMTP

Generate a separate environment. Set DOMAIN, all secrets, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD and FROM_EMAIL. Configure public DNS and ports 80 and 443. Use the production file on its own, for example

```sh
docker compose -f docker-compose.prod.yml config -q
docker compose -f docker-compose.prod.yml up -d --build --wait
docker compose -f docker-compose.prod.yml exec backend python manage.py check --deploy
docker compose -f docker-compose.prod.yml exec backend python manage.py create_owner
```

Read [security](docs/SECURITY.md) first. Verify DNS, certificate renewal, header behaviour, mail delivery, privacy obligations and backup recovery on staging. Review the [checklist](docs/SECURITY_CHECKLIST.md). The owner still needs to approve the brand, photos, local information, policies and training material. A restricted Maps Embed key is optional.

For bulk editing see [Add Data Using Code](docs/IMPORTS.md).
