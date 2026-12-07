CREATE TABLE IF NOT EXISTS patients (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    first_name varchar(80) NOT NULL,
    last_name varchar(80) NOT NULL,
    dob date NOT NULL,
    email varchar(254),
    phone varchar(40),
    address varchar(250),
    last_visit date,
    status text NOT NULL CHECK (status IN ('active', 'inactive', 'follow_up')),
    blood_type text CHECK (blood_type IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
    allergies varchar(500),
    conditions varchar(500)
);
CREATE INDEX IF NOT EXISTS patients_name_idx ON patients (last_name, first_name, id);
CREATE TABLE IF NOT EXISTS notes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    patient_id bigint NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
    recorded_at timestamptz NOT NULL,
    content text NOT NULL CHECK (length(btrim(content)) BETWEEN 1 AND 4000)
);
CREATE INDEX IF NOT EXISTS notes_patient_idx
    ON notes (patient_id, recorded_at DESC, id DESC);
CREATE TABLE IF NOT EXISTS demo_seed (version integer PRIMARY KEY);
