PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS hospitals (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    phone TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS donors (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    gender TEXT NOT NULL CHECK (gender IN ('Male', 'Female', 'Other')),
    birth_date TEXT NOT NULL,
    blood_group TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    city TEXT NOT NULL,
    weight_kg REAL,
    deferred_until TEXT,
    deferral_reason TEXT,
    permanent INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS donors_group ON donors (blood_group, city);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT,
    role TEXT NOT NULL CHECK (role IN ('admin', 'staff', 'hospital', 'donor')),
    hospital_id INTEGER REFERENCES hospitals (id),
    donor_id INTEGER REFERENCES donors (id),
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS login_failures (email TEXT NOT NULL COLLATE NOCASE, at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS camps (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    venue TEXT NOT NULL,
    city TEXT NOT NULL,
    day TEXT NOT NULL,
    target INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS camp_signups (
    camp_id INTEGER NOT NULL REFERENCES camps (id) ON DELETE CASCADE,
    donor_id INTEGER NOT NULL REFERENCES donors (id) ON DELETE CASCADE,
    PRIMARY KEY (camp_id, donor_id)
);

CREATE TABLE IF NOT EXISTS donations (
    id INTEGER PRIMARY KEY,
    donor_id INTEGER NOT NULL REFERENCES donors (id),
    camp_id INTEGER REFERENCES camps (id),
    collected_on TEXT NOT NULL,
    hemoglobin REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'testing' CHECK (status IN ('testing', 'passed', 'failed')),
    reactive TEXT,
    tested_on TEXT
);
CREATE INDEX IF NOT EXISTS donations_donor ON donations (donor_id);

CREATE TABLE IF NOT EXISTS requests (
    id INTEGER PRIMARY KEY,
    hospital_id INTEGER NOT NULL REFERENCES hospitals (id),
    patient_ref TEXT NOT NULL,
    blood_group TEXT NOT NULL,
    component TEXT NOT NULL,
    units INTEGER NOT NULL CHECK (units BETWEEN 1 AND 20),
    urgency TEXT NOT NULL CHECK (urgency IN ('Routine', 'Urgent', 'Emergency')),
    needed_by TEXT NOT NULL,
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reserved', 'issued', 'cancelled')),
    received_by TEXT,
    created_at TEXT NOT NULL,
    closed_at TEXT
);
CREATE INDEX IF NOT EXISTS requests_status ON requests (status, needed_by);

CREATE TABLE IF NOT EXISTS bags (
    id INTEGER PRIMARY KEY,
    number TEXT NOT NULL UNIQUE,
    donation_id INTEGER NOT NULL REFERENCES donations (id),
    blood_group TEXT NOT NULL,
    component TEXT NOT NULL,
    volume_ml INTEGER NOT NULL,
    collected_on TEXT NOT NULL,
    expires_on TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('available', 'reserved', 'issued', 'expired', 'discarded')),
    request_id INTEGER REFERENCES requests (id),
    closed_on TEXT
);
CREATE INDEX IF NOT EXISTS bags_stock ON bags (status, component, blood_group, expires_on);

CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY,
    at TEXT NOT NULL,
    who TEXT NOT NULL,
    what TEXT NOT NULL,
    kind TEXT NOT NULL,
    ref_id INTEGER
);
CREATE INDEX IF NOT EXISTS events_ref ON events (kind, ref_id);

CREATE TABLE IF NOT EXISTS notices (id INTEGER PRIMARY KEY, text TEXT NOT NULL, at TEXT NOT NULL);
