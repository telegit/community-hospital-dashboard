# Patient Desk

A local patient-management dashboard built with React/TypeScript, FastAPI, and PostgreSQL. **Synthetic data only.** This exercise is not an authenticated clinical system and must not contain real patient data.

## Run locally

Requires Docker with the Compose plugin (https://docs.docker.com/compose/install/). From the project root directory:

```sh
docker compose up --build
```

- Dashboard: [http://localhost:3000](http://localhost:3000)
- API docs: [http://localhost:8000/docs](http://localhost:8000/docs)
- Liveness: [http://localhost:8000/health](http://localhost:8000/health)

- The default configuration works without a `.env` file. Copy `.env.example` to `.env` to change the host ports or local database settings.

- The app and API bind to loopback on the host. Postgres is reachable only on the Compose network. The API creates the schema and loads 20 fictional patient records on first start; it does not reinsert demo records on restart.

- Stopping Container
```sh
# To stop, run
docker compose down

# To **permanently delete the demo database** and reseed on the next startup
docker compose down -v
```

## Five-minute walkthrough

1. Open **Patients**. Search by name, filter by status, change sorting, and page the list.
2. Create a synthetic patient. Try a future birthdate, correct it, and save.
3. Open the new chart, edit the patient, add a note, and view the patient summary.
4. Delete the note and confirm the summary refreshes. Delete the demo patient if desired.

## Design choices

| Area | Choice and tradeoff |
| --- | --- |
| Frontend | Vite, React Router, TanStack Query for API data, and local state for form inputs. Native controls plus a small reusable component set and CSS keep the UI accessible and the dependency footprint modest. |
| List | PostgreSQL handles filtering, sorting and bounded offset pagination. Each page and its total come from one consistent snapshot. The secondary ID ordering makes ties deterministic. A debounced search and abortable requests keep typing responsive; the directory does not fetch contacts or clinical fields. Offset and substring search are enough for this demo; at much larger scale, investigate cursor paging and a trigram index. |
| Backend | FastAPI/Pydantic validates requests, including date relationships. Psycopg uses bound parameters and whitelisted sort columns; SQL lives alongside the route handlers to keep this small app traceable. The idempotent SQL file recreates the demo schema; add versioned migrations before evolving a deployed database. |
| Summary | A deterministic template uses chart fields and up to three recent, dated note excerpts. It labels missing information rather than inferring it and sends nothing to an external service. The summary is a reading aid, not a clinical decision tool. |
| Deletion and privacy | The demo confirms destructive actions and scopes note deletion to the patient. Real use would need authentication, authorization, audit logging, recovery/retention policy, and a deployment security review. |

Stretch work: server-side sorting/filtering and PostgreSQL-backed API integration tests. Not included: authentication, real-time features, production deployment, or a hosted demo.

## API and checks

- `GET /health` returns `{"status":"ok"}`.
- `GET /patients?q=rivera&status=active&sort=name&direction=asc&page=1&page_size=10` returns a page and matching total.
- Create, read, update and delete patients with `POST /patients` and `GET/PUT/DELETE /patients/{id}`.
- List/add notes at `GET/POST /patients/{id}/notes`, delete a note at `DELETE /patients/{id}/notes/{note_id}`, and read `GET /patients/{id}/summary`.
- `GET /patients/stats` returns patient counts by status (`total`, `active`, `follow_up`, `inactive`), powering the KPI cards on the overview page.

Frontend: in `web/`, run `npm ci && npm run lint && npm run build`. Use `npm run dev` with the API listening on port 8000 for Vite hot reload; Vite proxies the API for local development and Nginx does the same in Compose.

Backend: in `api/`, create and activate a Python 3.12 virtual environment and install `pip install -r requirements-dev.txt` (or, with [uv](https://docs.astral.sh/uv/) installed, `uv venv && uv pip install -r requirements-dev.txt`). Run `ruff check .` to lint and `ruff format .` to format. Set `TEST_DATABASE_URL` to a **disposable PostgreSQL database** with permission to create a schema, then run `python -m pytest -q`. The suite creates an isolated schema, seeds it through the app lifespan, and removes it after the tests.

`compose.yaml` does not publish the `db` service to the host, so if you'd rather not stand up a separate Postgres, run the suite inside the Compose network instead (with the stack already up):

```sh
docker compose run --rm --user root -v "$(pwd)/api:/app" api sh -c \
  "pip install --no-cache-dir --quiet -r requirements-dev.txt && \
   TEST_DATABASE_URL=postgresql://\${POSTGRES_USER:-patient_desk}:\${POSTGRES_PASSWORD:-local_demo_only}@db:5432/\${POSTGRES_DB:-patient_desk} \
   python -m pytest -q"
```

This mounts `api/` into a throwaway container (the built image only contains `main.py` and `schema.sql`, not `tests/` or dev dependencies) and runs against the live `db`; the isolated-schema setup means it's safe to run alongside your seeded demo data.

## Tools

- `api/scripts/seed_fake_patients.py` adds extra synthetic patients for manual testing/demo purposes, on top of the 20 loaded on first start. Not used by the app or test suite. With the stack already up:

```sh
docker compose run --rm --user root -v "$(pwd)/api/scripts:/app/scripts:ro" api \
    sh -c "pip install --quiet Faker && python scripts/seed_fake_patients.py"
```

  (the `api` image runs as an unprivileged, homeless user, so `--user root` is needed for `pip install` to have somewhere to write)

  Set `SEED_COUNT` to change how many patients are inserted (default 25), e.g. `docker compose run --rm -e SEED_COUNT=100 ...`.
