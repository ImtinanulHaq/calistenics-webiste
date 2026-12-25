.PHONY: setup up test verify security backup restore e2e
setup:
	./scripts/setup
up:
	docker compose up -d --build --wait
test:
	cd backend && .venv/bin/ruff check && .venv/bin/python manage.py makemigrations --check --dry-run --settings=config.settings.test && .venv/bin/pytest --cov=apps --cov-fail-under=80
	cd frontend && npm run lint && npm test && npm run build
	./scripts/check-deploy
verify: test up
	./scripts/verify
security:
	./scripts/security
backup:
	./scripts/backup
restore:
	./scripts/restore "$(BACKUP)"
e2e:
	node e2e/flows.mjs
	cd frontend && node visual.mjs
