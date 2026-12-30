"""SQLite access. One connection per web request, closed at the end."""

import sqlite3
from datetime import UTC, date, datetime, timedelta, timezone
from pathlib import Path

from flask import current_app, g

INDIA = timezone(timedelta(hours=5, minutes=30))
SCHEMA = (Path(__file__).parent / "schema.sql").read_text(encoding="utf-8")
MINIMUM_STOCK = {"O+": 14, "O-": 5, "A+": 12, "A-": 4, "B+": 14, "B-": 4, "AB+": 6, "AB-": 2}


def connect(path) -> sqlite3.Connection:
    db = sqlite3.connect(path, timeout=10, isolation_level=None)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    return db


def create(path) -> sqlite3.Connection:
    db = connect(path)
    db.executescript(SCHEMA)
    db.execute("INSERT OR IGNORE INTO meta VALUES ('version', '0')")
    for group, low in MINIMUM_STOCK.items():
        db.execute("INSERT OR IGNORE INTO meta VALUES (?, ?)", (f"minimum {group}", str(low)))
    return db


def get_db() -> sqlite3.Connection:
    if "db" not in g:
        # In the demo every visitor has a database of their own.
        g.db = connect(g.get("database") or current_app.config["DATABASE"])
    return g.db


def close_db(_error=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def rows(sql: str, *args) -> list[dict]:
    return [dict(r) for r in get_db().execute(sql, args)]


def row(sql: str, *args) -> dict | None:
    found = get_db().execute(sql, args).fetchone()
    return dict(found) if found else None


def value(sql: str, *args):
    found = get_db().execute(sql, args).fetchone()
    return found[0] if found else None


def insert(table: str, **fields) -> int:
    names = ", ".join(fields)
    marks = ", ".join("?" * len(fields))
    return get_db().execute(f"INSERT INTO {table} ({names}) VALUES ({marks})", tuple(fields.values())).lastrowid


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def today() -> date:
    """The day in India, wherever the server is."""
    return datetime.now(INDIA).date()


def log(what: str, kind: str, ref_id: int | None = None):
    """Keep a permanent record of who did what."""
    user = g.get("user")
    insert("events", at=now(), who=user["name"] if user else "System", what=what, kind=kind, ref_id=ref_id)
