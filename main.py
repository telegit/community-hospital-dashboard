#!/usr/bin/env python3
"""Starter API for local development."""
import logging

import psycopg
from fastapi import FastAPI, HTTPException

from db import connect

app = FastAPI(title="Starter API")
log = logging.getLogger(__name__)


@app.get("/")
def index() -> dict[str, str]:
    return {"message": "FastAPI is running", "docs": "/docs"}


@app.get("/health")
def health() -> dict[str, str]:
    """Liveness does not depend on the database."""
    return {"status": "ok"}


@app.get("/ready")
def ready() -> dict[str, str]:
    """Check that PostgreSQL accepts authenticated queries."""
    try:
        with connect() as conn:
            conn.execute("SELECT 1").fetchone()
    except psycopg.Error as exc:
        log.warning("PostgreSQL readiness check failed: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Database unavailable") from exc
    return {"status": "ready", "database": "postgresql"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="127.0.0.1", port=8000)
