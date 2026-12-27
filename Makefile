.PHONY: setup up test verify security backup restore e2e test-pages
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
	backend/.venv/bin/python e2e/page_editor.py --imports
	docker compose exec -T backend python manage.py shell < e2e/capacity.py
	docker compose exec -T backend python manage.py shell < e2e/window.py
	node e2e/flows.mjs
	cd frontend && node visual.mjs
test-pages:
	cd frontend && npm run build
	backend/.venv/bin/python e2e/page_editor.py

.PHONY: test-directories test-render
test-directories:
	cd frontend && npm run build
	backend/.venv/bin/python e2e/page_editor.py --directories
test-render:
	docker build -t fitness-render .
	e2e/render-smoke

.PHONY: test-imports
test-imports:
	cd frontend && npm run build
	backend/.venv/bin/python e2e/page_editor.py --imports
