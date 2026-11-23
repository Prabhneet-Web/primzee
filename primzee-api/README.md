# primzee-api

Django + DRF modular monolith behind `/api/v1` (see `../docs/ia.md`). The models mirror `primzee-blueprint/schema.sql`.

```sh
docker compose -f ../docker-compose.yml up -d     # Postgres 16 + Redis 7
cp .env.example .env && export UV_ENV_FILE=.env
uv sync
uv run python manage.py migrate                   # also syncs admin roles + permissions from identity/permissions.py
uv run python manage.py seed_demo                 # dev only: the mockup catalogue (10 products, 720 SKUs, Doha stock)
uv run python manage.py runserver                 # http://localhost:8000/api/v1/docs
```

Checks (the same as CI): `uv run ruff format --check . && uv run ruff check . && uv run mypy . && uv run pytest`.

Conventions: one Django app per domain; rules live in `services.py`; every error is `{"error": {code, message, fields, request_id}}` with a message that says how to fix it; JSON fields and tables are snake_case, as in the schema.
