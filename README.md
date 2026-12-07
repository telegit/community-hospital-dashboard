# community-hospital-dashboard

FastAPI and PostgreSQL starter. The containers bind to loopback for local
development; add authentication and a deployment security review before
exposing the app or storing sensitive data.

## Run with Docker Compose

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD in .env before the first run.
docker compose up --build
```

- API docs: http://localhost:8000/docs
- Liveness (no DB dependency): `curl -fsS http://localhost:8000/health`
- Database readiness (executes a query): `curl -fsS http://localhost:8000/ready`

The database volume persists after `docker compose down`. To deliberately
delete the local database, use `docker compose down -v`. Changing
`POSTGRES_USER`, `POSTGRES_PASSWORD`, or `POSTGRES_DB` in `.env` does not
reinitialize an existing volume. The API is published on a fixed host port
(8000). If that port is in use, free it or change the mapping in
`compose.yaml`. If the Postgres host port is in use, change `POSTGRES_PORT`
in `.env` before starting.

## Develop with uv, run only Postgres in Docker

After copying and editing `.env`:

```bash
docker compose up -d db
uv venv --allow-existing
uv pip install -r requirements-dev.txt
source .venv/bin/activate
uvicorn main:app --reload
python -m pytest -q
ruff check .
```

The host-side API listens on port 8000 by default. Use `uvicorn main:app
--reload --port 8001` if that port is taken. `db.py` uses the published
Postgres port when the API runs on your host; Compose uses the service name
and port 5432 inside the network.

## Where to add code

- `main.py`: routes and application entry point.
- `db.py`: connection helper. Use `with connect() as conn:` for a short unit
  of work and pass query parameters separately from SQL.
- `tests/`: endpoint smoke tests. The default tests do not require a database.
- Add versioned migrations when the project needs application tables. No
  schema or sample data is imposed by this starter.
- Runtime and development dependencies are separate. Compile and commit a
  dependency lock when you need reproducible deployments.
