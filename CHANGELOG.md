# Changelog

All notable changes to this project are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- CU Community Hospital logo in the dashboard header, replacing the
  placeholder mark.
- `api/scripts/seed_fake_patients.py`, a dev-only script using Faker to
  insert additional synthetic patients for manual testing.
- `ruff` added to `api/requirements-dev.txt` for backend linting
  (`ruff check .`), matching the project's usual Python tooling.
- README note on running backend tests when `db` isn't published to the
  host (the default in `compose.yaml`).
- Executive KPI cards (total, active, follow-up, inactive patient counts)
  on the overview page, backed by a new `GET /patients/stats` endpoint
  that aggregates counts in Postgres rather than on the client.
- All four KPI cards now link to `/patients`, pre-applying that card's
  status as the list filter (Total links to the unfiltered list). The
  "Follow-up" card is relabeled "Needs follow-up" to read as an action.

### Changed

- `api/main.py` updated to satisfy `ruff check .`: sorted imports and
  `datetime.now(timezone.utc)` → `datetime.now(UTC)`. No behavior change.
- KPI card and status-pill colors reworked for clarity: the Total card is
  now neutral (not tinted green, so it doesn't read as another status),
  and the Active color moved to a more muted green (`#EAF4ED`/`#24583D`)
  applied consistently to both the pill and the KPI card.

### Fixed

- Header padding used a viewport-relative value (`5vw`) while the sidebar
  and content below sit in a `max-width: 1440px` centered container, so
  the logo and nav never lined up with the page content. The header now
  matches that container's left edge at every width.

## [2026-12-07]

### Added

- Full Patient Desk application: React/TypeScript frontend (`web/`) and
  FastAPI + PostgreSQL backend (`api/`), restructured from the earlier
  starter template. Covers patient CRUD, clinical notes, a generated
  patient summary, search/filter/sort, pagination, and form validation.
- `docker-compose.yaml` now runs all three services (`db`, `api`, `web`)
  with healthchecks.
- `uv` documented as an alternative to `pip`/`venv` for backend setup.

### Changed

- `README.md` replaced with instructions for the full app (local run,
  walkthrough, design choices, API reference).

### Fixed

- Host API port mapping in `compose.yaml`/`README.md` inconsistency
  (`API_PORT` was referenced but not actually wired up).

## [Initial]

- FastAPI + PostgreSQL starter project scaffolding.
