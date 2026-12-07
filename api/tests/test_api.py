"""Integration tests. Point TEST_DATABASE_URL at a disposable database."""
import os
from datetime import date

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo

from main import app


@pytest.fixture
def client():
    dsn = os.getenv("TEST_DATABASE_URL")
    if not dsn:
        pytest.fail("Set TEST_DATABASE_URL to a disposable PostgreSQL database.")
    import uuid

    schema = "test_" + uuid.uuid4().hex
    with psycopg.connect(dsn, autocommit=True) as admin:
        admin.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
        try:
            with pytest.MonkeyPatch.context() as env:
                env.setenv("DATABASE_URL", make_conninfo(dsn, options=f"-c search_path={schema}"))
                with TestClient(app) as api:
                    yield api
        finally:
            admin.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))


def patient(**overrides):
    return {"first_name": "Robin", "last_name": "O'Harbor", "dob": "1995-04-21",
            "status": "active", **overrides}


def test_health_seeds_and_page_order(client):
    assert client.get("/health").json() == {"status": "ok"}
    params = {"page_size": 10, "sort": "name", "direction": "asc"}
    first = client.get("/patients", params=params).json()
    second = client.get("/patients", params={**params, "page": 2}).json()
    assert first["total"] == second["total"] == 20
    assert len(first["items"]) == len(second["items"]) == 10
    assert not {p["id"] for p in first["items"]} & {p["id"] for p in second["items"]}
    names = [p["last_name"] for p in first["items"] + second["items"]]
    assert names == sorted(names)


def test_stats_matches_seeded_counts(client):
    stats = client.get("/patients/stats").json()
    assert stats == {"total": 20, "active": 10, "follow_up": 5, "inactive": 5}


def test_crud_filter_summary_and_note_ownership(client):
    created = client.post("/patients", json=patient(conditions="Asthma"))
    assert created.status_code == 201
    pid = created.json()["id"]
    url = f"/patients/{pid}"
    assert created.headers["Location"] == url
    assert client.get(url).json()["conditions"] == "Asthma"
    assert client.get(url + "/summary").json()["note_count"] == 0
    updated = client.put(url, json=patient(status="follow_up", conditions="Asthma"))
    assert updated.status_code == 200
    assert client.get("/patients", params={"q":"o'harbor", "status":"follow_up"}).json()["total"] == 1
    assert client.get("/patients", params={"q":"o'harbor", "status":"active"}).json()["total"] == 0
    assert client.get("/patients", params={"q":"%"}).json()["total"] == 0
    note = client.post(url + "/notes", json={"recorded_at":"2026-01-01T12:00:00Z",
                                            "content":"Discussed follow-up questions."})
    assert note.status_code == 201
    nid = note.json()["id"]
    assert client.get(url + "/notes").json()[0]["id"] == nid
    summary = client.get(url + "/summary").json()
    assert summary["note_count"] == 1
    assert "Asthma" in summary["summary"] and "Discussed follow-up questions." in summary["summary"]
    another = next(p["id"] for p in client.get("/patients").json()["items"] if p["id"] != pid)
    assert client.delete(f"/patients/{another}/notes/{nid}").status_code == 404
    assert client.delete(url + f"/notes/{nid}").status_code == 204
    assert client.get(url + "/summary").json()["note_count"] == 0
    assert client.delete(url).status_code == 204
    assert client.get(url).status_code == 404


def test_validation_and_not_found(client):
    invalid = client.post("/patients", json=patient(first_name="  ", dob="2999-01-01"))
    assert invalid.status_code == 422
    assert {e["loc"][-1] for e in invalid.json()["detail"]} == {"first_name", "dob"}
    assert all("input" not in e for e in invalid.json()["detail"])
    assert client.get("/patients", params={"page":0}).status_code == 422
    assert client.get("/patients", params={"sort":"unrecognized"}).status_code == 422
    missing = "/patients/999999"
    assert client.post(missing + "/notes", json={"recorded_at":"2026-01-01T12:00:00Z", "content":"Test"}).status_code == 404
    assert client.get(missing + "/notes").status_code == 404
    assert client.put(missing, json=patient()).status_code == 404
    assert client.delete(missing).status_code == 404


def test_more_than_100_records_are_paged(client):
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        conn.execute("""
          INSERT INTO patients (first_name, last_name, dob, status)
          SELECT 'Bulk', 'Synthetic ' || n, %s, 'active' FROM generate_series(1,125) AS n
        """, (date(1990, 1, 1),))
    response = client.get("/patients", params={"q":"Bulk Synthetic","page":13,"page_size":10})
    assert response.status_code == 200
    result = response.json()
    assert result["total"] == 125
    assert len(result["items"]) == 5


def test_reinitialization_preserves_changes(client):
    first = client.get("/patients").json()["items"][0]
    assert client.delete(f"/patients/{first['id']}").status_code == 204
    with TestClient(app) as restarted:
        assert restarted.get("/patients").json()["total"] == 19
        assert restarted.get(f"/patients/{first['id']}").status_code == 404
