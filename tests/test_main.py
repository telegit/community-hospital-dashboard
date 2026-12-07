import psycopg
from fastapi.testclient import TestClient

import main

client = TestClient(main.app)


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_docs():
    assert client.get("/docs").status_code == 200


def test_ready_when_database_is_down(monkeypatch):
    def offline():
        raise psycopg.OperationalError("internal connection details")

    monkeypatch.setattr(main, "connect", offline)
    response = client.get("/ready")
    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}
