"""Patient dashboard API. Run only with synthetic data."""
import logging
import os
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Annotated, Literal

import psycopg
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi import Path as PathParam
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from psycopg import sql
from psycopg.rows import dict_row
from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
)

LOG = logging.getLogger(__name__)
Status = Literal["active", "inactive", "follow_up"]
BloodType = Literal["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]
Name = Annotated[str, StringConstraints(min_length=1, max_length=80)]
PositiveId = Annotated[int, PathParam(gt=0)]
PATIENT_FIELDS = (
    "first_name", "last_name", "dob", "email", "phone", "address",
    "last_visit", "status", "blood_type", "allergies", "conditions",
)
SORT_COLUMNS = {
    "name": ("last_name", "first_name"), "age": ("dob",),
    "last_visit": ("last_visit",), "status": ("status",),
}


class PatientInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    first_name: Name
    last_name: Name
    dob: date
    email: str | None = Field(default=None, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    phone: str | None = Field(default=None, max_length=40)
    address: str | None = Field(default=None, max_length=250)
    last_visit: date | None = None
    status: Status = "active"
    blood_type: BloodType | None = None
    allergies: str | None = Field(default=None, max_length=500)
    conditions: str | None = Field(default=None, max_length=500)

    @field_validator("dob", "last_visit")
    @classmethod
    def no_future_dates(cls, value: date | None) -> date | None:
        if value and value > datetime.now(UTC).date():
            raise ValueError("Date cannot be in the future")
        return value

    @field_validator("last_visit")
    @classmethod
    def visit_after_birth(cls, value, info):
        if value and info.data.get("dob") and value < info.data["dob"]:
            raise ValueError("Last visit cannot be before date of birth")
        return value


class Patient(PatientInput):
    id: int
    age: int


class PatientListItem(BaseModel):
    id: int
    first_name: Name
    last_name: Name
    age: int
    last_visit: date | None
    status: Status


class PatientPage(BaseModel):
    items: list[PatientListItem]
    total: int
    page: int
    page_size: int


class PatientStats(BaseModel):
    total: int
    active: int
    follow_up: int
    inactive: int


class NoteInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    recorded_at: AwareDatetime
    content: str = Field(min_length=1, max_length=4000)


class Note(NoteInput):
    id: int


def connect():
    return psycopg.connect(os.environ["DATABASE_URL"], row_factory=dict_row, connect_timeout=5)


def database():
    with connect() as conn:
        yield conn


DB = Annotated[psycopg.Connection, Depends(database)]
PATIENT_INSERT = sql.SQL("INSERT INTO patients ({}) VALUES ({}) RETURNING *").format(
    sql.SQL(", ").join(map(sql.Identifier, PATIENT_FIELDS)),
    sql.SQL(", ").join(sql.Placeholder() for _ in PATIENT_FIELDS),
)


def initialize(conn):
    # This is a first-run schema, not a migration system. Seed only once per database.
    conn.execute("SELECT pg_advisory_xact_lock(324710)")
    conn.execute(Path(__file__).with_name("schema.sql").read_text())
    seeded = conn.execute(
        "INSERT INTO demo_seed VALUES (1) ON CONFLICT DO NOTHING RETURNING version"
    ).fetchone()
    if not seeded:
        return
    first = ["Morgan", "Avery", "Jordan", "Cameron", "Casey", "Riley", "Taylor", "Quinn"]
    last = ["Alder", "Marsh", "Park", "Wren", "Reed", "Vale", "Stone", "Bennett", "Finch",
            "Rivera", "Shaw", "Banks", "Bell", "Ellis", "Gray", "Hart", "Lane", "Pike", "Fox", "West"]
    for i, family in enumerate(last):
        person = PatientInput(
            first_name=first[i % len(first)], last_name=family,
            dob=date(1949 + (i * 7) % 58, i % 12 + 1, i % 24 + 1),
            email=f"demo{i+1}@example.test", last_visit=date(2025, i % 12 + 1, 10),
            status=("active", "active", "follow_up", "inactive")[i % 4],
            blood_type=("O+", "A+", "B-", "AB+")[i % 4],
            allergies="Latex" if i % 6 == 0 else None,
            conditions="Hypertension" if i % 5 == 0 else None,
        )
        row = conn.execute(PATIENT_INSERT, tuple(getattr(person, k) for k in PATIENT_FIELDS)).fetchone()
        if i < 4:
            conn.execute(
                "INSERT INTO notes (patient_id, recorded_at, content) VALUES (%s, %s, %s)",
                (row["id"], datetime(2025, 6, 12, 14, tzinfo=UTC),
                 "Reviewed the visit history and recorded the patient's questions for follow-up."),
            )


@asynccontextmanager
async def lifespan(_app):
    with connect() as conn:
        initialize(conn)
    yield


app = FastAPI(title="Patient Dashboard", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def invalid_request(_request: Request, exc: RequestValidationError):
    # Never echo input, such as the contents of a note, in a validation response.
    return JSONResponse({"detail": [
        {"loc": e["loc"], "msg": e["msg"], "type": e["type"]} for e in exc.errors()
    ]}, status_code=422)


@app.exception_handler(psycopg.Error)
async def database_error(_request: Request, exc: psycopg.Error):
    LOG.error("Database error: %s", type(exc).__name__)
    return JSONResponse({"detail": "The database is temporarily unavailable."}, status_code=503)


def patient_from(row):
    today = datetime.now(UTC).date()
    dob = row["dob"]
    age = today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))
    return {**row, "age": age}


def find_patient(conn, patient_id):
    row = conn.execute("SELECT * FROM patients WHERE id = %s", (patient_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "Patient not found.")
    return row


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/patients", response_model=PatientPage)
def list_patients(
    conn: DB, q: Annotated[str, Query(max_length=100)] = "", status: Status | None = None,
    page: Annotated[int, Query(ge=1, le=100000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
    sort: Literal["name", "age", "last_visit", "status"] = "name",
    direction: Literal["asc", "desc"] = "asc",
):
    clauses, values = [], []
    # A literal substring search keeps %, _ and apostrophes as typed.
    for term in q.lower().split():
        clauses.append(sql.SQL("strpos(lower(first_name || ' ' || last_name), %s) > 0"))
        values.append(term)
    if status:
        clauses.append(sql.SQL("status = %s"))
        values.append(status)
    where = sql.SQL(" WHERE ") + sql.SQL(" AND ").join(clauses) if clauses else sql.SQL("")
    order_direction = ("desc" if direction == "asc" else "asc") if sort == "age" else direction
    order = sql.SQL(", ").join(
        sql.SQL("{} {} NULLS LAST").format(
            sql.Identifier(field), sql.SQL("ASC" if order_direction == "asc" else "DESC")
        ) for field in SORT_COLUMNS[sort]
    )
    # One snapshot for the page and count, even if another request writes concurrently.
    conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
    total = conn.execute(sql.SQL("SELECT count(*) AS total FROM patients") + where, values).fetchone()
    rows = conn.execute(sql.SQL(
        "SELECT id, first_name, last_name, dob, last_visit, status FROM patients{} "
        "ORDER BY {}, id ASC LIMIT %s OFFSET %s"
    ).format(where, order), [*values, page_size, (page - 1) * page_size]).fetchall()
    return {"items": [patient_from(row) for row in rows],
            "total": total["total"], "page": page, "page_size": page_size}


@app.get("/patients/stats", response_model=PatientStats)
def patient_stats(conn: DB):
    # Declared ahead of /patients/{patient_id}: that route has no int
    # converter, so it would otherwise greedily match "stats" first.
    counts = {
        row["status"]: row["n"]
        for row in conn.execute(
            "SELECT status, count(*) AS n FROM patients GROUP BY status"
        ).fetchall()
    }
    return {
        "total": sum(counts.values()),
        "active": counts.get("active", 0),
        "follow_up": counts.get("follow_up", 0),
        "inactive": counts.get("inactive", 0),
    }


@app.get("/patients/{patient_id}", response_model=Patient)
def get_patient(patient_id: PositiveId, conn: DB):
    return patient_from(find_patient(conn, patient_id))


@app.post("/patients", response_model=Patient, status_code=201)
def create_patient(payload: PatientInput, response: Response, conn: DB):
    row = conn.execute(PATIENT_INSERT, tuple(getattr(payload, k) for k in PATIENT_FIELDS)).fetchone()
    conn.commit()
    response.headers["Location"] = f"/patients/{row['id']}"
    return patient_from(row)


@app.put("/patients/{patient_id}", response_model=Patient)
def update_patient(patient_id: PositiveId, payload: PatientInput, conn: DB):
    assignments = sql.SQL(", ").join(
        sql.SQL("{} = %s").format(sql.Identifier(field)) for field in PATIENT_FIELDS
    )
    row = conn.execute(sql.SQL("UPDATE patients SET {} WHERE id = %s RETURNING *").format(assignments),
                       (*[getattr(payload, k) for k in PATIENT_FIELDS], patient_id)).fetchone()
    if row is None:
        raise HTTPException(404, "Patient not found.")
    conn.commit()
    return patient_from(row)


@app.delete("/patients/{patient_id}", status_code=204)
def delete_patient(patient_id: PositiveId, conn: DB):
    if not conn.execute("DELETE FROM patients WHERE id = %s", (patient_id,)).rowcount:
        raise HTTPException(404, "Patient not found.")
    conn.commit()
    return Response(status_code=204)


@app.get("/patients/{patient_id}/notes", response_model=list[Note])
def get_notes(patient_id: PositiveId, conn: DB):
    find_patient(conn, patient_id)
    return conn.execute("""SELECT id, recorded_at, content FROM notes
        WHERE patient_id = %s ORDER BY recorded_at DESC, id DESC""", (patient_id,)).fetchall()


@app.post("/patients/{patient_id}/notes", response_model=Note, status_code=201)
def add_note(patient_id: PositiveId, payload: NoteInput, conn: DB):
    try:
        row = conn.execute("""INSERT INTO notes (patient_id, recorded_at, content)
            VALUES (%s, %s, %s) RETURNING id, recorded_at, content""",
            (patient_id, payload.recorded_at, payload.content)).fetchone()
        conn.commit()
    except psycopg.errors.ForeignKeyViolation as exc:
        raise HTTPException(404, "Patient not found.") from exc
    return row


@app.delete("/patients/{patient_id}/notes/{note_id}", status_code=204)
def delete_note(patient_id: PositiveId, note_id: PositiveId, conn: DB):
    if not conn.execute("DELETE FROM notes WHERE id = %s AND patient_id = %s",
                        (note_id, patient_id)).rowcount:
        raise HTTPException(404, "Note not found for this patient.")
    conn.commit()
    return Response(status_code=204)


class Summary(BaseModel):
    summary: str
    note_count: int
    excerpts_included: int


@app.get("/patients/{patient_id}/summary", response_model=Summary)
def get_summary(patient_id: PositiveId, conn: DB):
    conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
    patient = patient_from(find_patient(conn, patient_id))
    n = conn.execute("SELECT count(*) AS n FROM notes WHERE patient_id = %s",
                     (patient_id,)).fetchone()["n"]
    notes = conn.execute("""SELECT recorded_at, content FROM notes WHERE patient_id = %s
        ORDER BY recorded_at DESC, id DESC LIMIT 3""", (patient_id,)).fetchall()
    intro = (
        f"{patient['first_name']} {patient['last_name']} is {patient['age']} years old. "
        f"Blood type: {patient['blood_type'] or 'not recorded'}. "
        f"Recorded conditions: {patient['conditions'] or 'not documented'}. "
        f"Recorded allergies: {patient['allergies'] or 'not documented'}."
    )
    excerpts = []
    for note in reversed(notes):
        day = note["recorded_at"].astimezone(UTC).date().isoformat()
        content = " ".join(note["content"].split())
        excerpt = content if len(content) <= 240 else content[:239].rstrip() + "…"
        excerpts.append(f'On {day} the note recorded: “{excerpt}”')
    narrative = (
        f"{n} clinical note{'s' if n != 1 else ''} on file. " + " ".join(excerpts)
        if notes else "No clinical notes are on file."
    )
    return {"summary": intro + "\n\n" + narrative, "note_count": n,
            "excerpts_included": len(excerpts)}
