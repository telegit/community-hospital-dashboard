#!/usr/bin/env python3
"""Insert additional synthetic patients for manual testing/demo purposes.

Not used by the app itself. Run against a running `db` service, e.g.:

    docker compose run --rm -v "$(pwd)/api/scripts:/app/scripts:ro" api \\
        sh -c "pip install --quiet Faker && python scripts/seed_fake_patients.py"

Set SEED_COUNT to change how many patients are inserted (default 25).
"""
import os
import random

import psycopg
from faker import Faker
from psycopg import sql

COUNT = int(os.environ.get("SEED_COUNT", "25"))
STATUSES = ("active", "inactive", "follow_up")
BLOOD_TYPES = ("A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-")
CONDITIONS = (None, None, None, "Hypertension", "Type 2 diabetes", "Asthma", "Migraine")
ALLERGIES = (None, None, None, "Penicillin", "Latex", "Peanuts", "Shellfish")
FIELDS = (
    "first_name", "last_name", "dob", "email", "phone", "address",
    "last_visit", "status", "blood_type", "allergies", "conditions",
)

fake = Faker()


def fake_patient():
    dob = fake.date_of_birth(minimum_age=1, maximum_age=96)
    has_visit = random.random() < 0.85
    return (
        fake.first_name()[:80],
        fake.last_name()[:80],
        dob,
        fake.email()[:254],
        fake.phone_number()[:40],
        fake.address().replace("\n", ", ")[:250],
        fake.date_between(start_date=dob, end_date="today") if has_visit else None,
        random.choice(STATUSES),
        random.choice(BLOOD_TYPES) if random.random() < 0.8 else None,
        random.choice(ALLERGIES),
        random.choice(CONDITIONS),
    )


def main():
    insert = sql.SQL("INSERT INTO patients ({}) VALUES ({})").format(
        sql.SQL(", ").join(map(sql.Identifier, FIELDS)),
        sql.SQL(", ").join(sql.Placeholder() for _ in FIELDS),
    )
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        conn.cursor().executemany(insert, [fake_patient() for _ in range(COUNT)])
        conn.commit()
    print(f"Inserted {COUNT} synthetic patients.")


if __name__ == "__main__":
    main()
