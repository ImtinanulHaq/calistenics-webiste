# Containers and recovery

Compose separates the frontend and internal networks. PostgreSQL and Redis attach only to internal. Mailpit joins frontend for loopback access. Gunicorn, scheduler and worker run as UID 10001 with read-only root filesystems, dropped capabilities and writable temporary space. The proxy runs as a non-root user. Services use log rotation and no-new-privileges.

Local ports are 8080 and 8025 on loopback. Production exposes HTTP and HTTPS, serves DOMAIN with Caddy and omits Mailpit. Set COMPOSE_FILE=docker-compose.prod.yml for all production commands, including scripts. Retain the project name on recreation. Changing directory names can select different volumes.

PostgreSQL 18 mounts /var/lib/postgresql. Other volumes hold media, pending files, static files and Caddy data. Redis holds operational state. Drain the worker before recovery because queued jobs and counters are outside the backup. Start optional scanning with `docker compose --profile scan up -d`. Set SCAN_UPLOADS=1 and wait for antivirus signatures before accepting files. Scan failures reject processing.

The API build downloads hash-checked wheels. A prefilled backend/wheels directory with the Django wheel enables an offline install and requires the entire wheel set for the target architecture. Wheels are ignored by Git and excluded from the runtime image.

## Backup

Pause writes. Wait for processing jobs to finish. Use a private directory outside the web root.

```sh
scripts/backup backups/recovery
scripts/restore backups/recovery --verify
```

The first command creates a custom-format pg_dump, a compressed media archive and SHA256SUMS. The second checks hashes and restores to a new temporary database and a scratch directory inside the running backend. It checks file references and drops only its test database.

With age installed and an independently verified recipient key, encrypt before sending off-server.

```sh
tar -C backups -cf - recovery | age -r "$BACKUP_RECIPIENT" -o recovery.tar.age
scp recovery.tar.age "$BACKUP_DESTINATION"
```

Protect the environment and recovery key separately. Track retention and deletion obligations. Never upload the unencrypted directory. Test decryption regularly.

## New host restore

Recover the matching environment and trusted archives. Use a separate Compose project or empty host. Restore refuses an occupied database or non-empty media directory.

```sh
docker compose build backend
docker compose up -d --wait db
scripts/restore backups/recovery
docker compose up -d --build --wait
```

Verify row counts, sign-in and media before switching traffic. Use a fresh empty target if restore fails midway. **docker compose down -v deletes volumes.** The persistence script stops services briefly, rebuilds and compares IDs and file hashes. Run it during a maintenance window.
