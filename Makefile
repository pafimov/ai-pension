UV ?= uv
PYTHON ?= python3
.PHONY: help init-env install up down logs user url check backend-check frontend-check format db-docs db-docs-check requirements requirements-check \
	contract contract-check swagger board board-check task desk demo e2e e2e-guest \
	hooks hooks-check index-check lock-check infra-check base-check
help:
	@echo "init-env install up url user check contract db-docs requirements swagger board task desk demo e2e e2e-guest down logs hooks hooks-check"
init-env:
	$(PYTHON) scripts/init_env.py
lock-check:
	$(UV) lock --directory backend --check
install: lock-check
	$(UV) sync --directory backend --frozen
	cd frontend && npm ci
up down logs user url e2e e2e-guest:
	@$(PYTHON) scripts/stand.py $@
db-docs: lock-check
	$(UV) run --directory backend --frozen python manage.py sync_db_docs --settings=config.test_settings
db-docs-check: lock-check
	$(UV) run --directory backend --frozen python manage.py sync_db_docs --check --settings=config.test_settings
backend-check: lock-check db-docs-check
	$(UV) run --directory backend --frozen ruff check .
	$(UV) run --directory backend --frozen ruff format --check .
	$(UV) run --directory backend --frozen mypy
	$(UV) run --directory backend --frozen python manage.py check --settings=config.test_settings
	$(UV) run --directory backend --frozen python manage.py makemigrations --check --dry-run --settings=config.test_settings
	$(UV) run --directory backend --frozen pytest --cov=pension --cov-report=term-missing --cov-fail-under=85
frontend-check:
	cd frontend && npm run format:check && npm run lint && npm run test && npm run build
contract:
	$(UV) run --directory backend --frozen python manage.py export_contract ../contracts/openapi.json --settings=config.test_settings
	cd frontend && npm run api:generate
	$(PYTHON) scripts/check_contract.py --write-service
contract-check:
	$(PYTHON) scripts/check_contract.py
base-check:
ifdef BASE_SHA
	$(PYTHON) scripts/check_migrations.py "$$BASE_SHA"
	git diff --check "$$BASE_SHA"
	node scripts/delivery-plan/review.mjs "$$BASE_SHA"
	$(UV) run --directory backend --frozen python ../scripts/check_api_compat.py "$$BASE_SHA"
else
	@echo "BASE_SHA не задан. Пропущены сравнение API и миграций с базой PR и проверка решений о документации."
endif
swagger:
	node scripts/build_swagger.mjs
requirements:
	node scripts/delivery-plan/requirements.mjs
requirements-check:
	node scripts/delivery-plan/requirements.mjs --check
board: requirements
	node scripts/delivery-plan/build.mjs
demo: board swagger
task:
	node scripts/delivery-plan/task.mjs $(ARGS)
desk:
	node scripts/delivery-plan/task.mjs serve
board-check: requirements-check
	node scripts/delivery-plan/build.mjs --check
	node scripts/build_swagger.mjs --check
	node --test scripts/delivery-plan/*.test.mjs
infra-check:
	$(PYTHON) -m unittest discover -s scripts -p 'test_infra.py'
	$(PYTHON) scripts/check_portability.py
index-check:
	$(PYTHON) scripts/check_portability.py --index
	git diff --cached --check
check: backend-check frontend-check contract-check base-check board-check infra-check
format:
	$(UV) run --directory backend --frozen ruff check --fix .
	$(UV) run --directory backend --frozen ruff format .
	cd frontend && npm run format
hooks:
	git config core.hooksPath .githooks
	@$(MAKE) hooks-check
hooks-check:
	@test "$$(git config --get core.hooksPath)" = .githooks && test -x .githooks/pre-commit && test -x .githooks/commit-msg || \
		{ echo "Проверьте права на хуки и выполните make hooks." >&2; exit 1; }
	@echo "Git hooks enabled"
