"""The public demo: every visitor gets a private copy with sample data.

A serverless host keeps no files, so the browser holds the copy. After each change
the server returns the whole database, compressed, and the browser stores it. When
another server answers later and does not know the copy, it asks for it once.
Nothing a visitor types reaches another visitor.
"""

import base64
import contextlib
import json
import sqlite3
import tempfile
import threading
import time
import uuid
import zlib
from pathlib import Path

from flask import Blueprint, current_app, g, jsonify, request

from . import seed
from .auth import start_session
from .db import connect, create, get_db, value
from .errors import ApiError

FOLDER = Path(tempfile.gettempdir()) / "lifelink-demo"
KEEP_SECONDS, KEEP_COPIES = 3 * 3600, 200
MAX_BYTES, MAX_ROWS = 6_000_000, 40_000
# Parents before children, so that the links between tables hold while loading.
TABLES = ("meta", "hospitals", "donors", "users", "sessions", "camps", "camp_signups", "donations", "requests", "bags", "events", "notices")

_making = threading.Lock()

bp = Blueprint("demo", __name__, url_prefix="/api/demo")


def register(app):
    app.before_request(open_copy)
    app.after_request(send_copy)
    app.register_blueprint(bp)


def open_copy():
    if not request.path.startswith("/api/") or request.path == "/api/health":
        return
    try:
        name = uuid.UUID(request.headers.get("X-Workspace", "")).hex
        version = int(request.headers.get("X-Version", "0"))
    except ValueError:
        raise ApiError("This address works only from the website.", 400, code="workspace") from None
    path = FOLDER / f"{name}.db"
    g.database = path
    if request.path == "/api/demo/restore":
        return
    if not path.exists():
        if version:
            raise ApiError("Send your copy again.", 409, code="restore")
        # A page asks for several things at once. Only the first of them builds the copy.
        with _making:
            if not path.exists():
                make(path)
    elif stored_version() < version:
        raise ApiError("Send your copy again.", 409, code="restore")


def make(path: Path, fill=seed.fill):
    """Build under another name first, so two requests at once cannot see half a database."""
    FOLDER.mkdir(parents=True, exist_ok=True)
    clean()
    part = path.with_suffix(f".{uuid.uuid4().hex[:8]}.part")
    db = create(part)
    try:
        db.execute("BEGIN")
        fill(db)
        db.execute("COMMIT")
    except Exception:
        db.close()
        part.unlink(missing_ok=True)
        raise
    db.close()
    part.replace(path)


def clean():
    files = sorted((f for f in FOLDER.iterdir() if f.is_file()), key=lambda f: f.stat().st_mtime, reverse=True)
    for i, file in enumerate(files):
        if i >= KEEP_COPIES or file.stat().st_mtime < time.time() - KEEP_SECONDS:
            with contextlib.suppress(OSError):
                file.unlink()


def stored_version() -> int:
    return int(value("SELECT value FROM meta WHERE key = 'version'") or 0)


def send_copy(response):
    """Add the new copy to the answer of every successful change."""
    if request.method == "GET" or response.status_code >= 400 or not response.is_json or "database" not in g or request.path == "/api/demo/restore":
        return response
    db = get_db()
    db.execute("DELETE FROM events WHERE id <= (SELECT MAX(id) FROM events) - 400")
    db.execute("UPDATE meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'version'")
    body = response.get_json()
    body["_copy"] = {"version": stored_version(), "data": pack(db)}
    response.set_data(json.dumps(body))
    return response


def pack(db: sqlite3.Connection) -> str:
    tables = {}
    for table in TABLES:
        cursor = db.execute(f"SELECT * FROM {table}")
        tables[table] = [[c[0] for c in cursor.description], [list(r) for r in cursor]]
    return base64.b64encode(zlib.compress(json.dumps(tables, separators=(",", ":")).encode(), 6)).decode()


def unpack(text: str) -> dict:
    reader = zlib.decompressobj()
    raw = reader.decompress(base64.b64decode(text, validate=True), MAX_BYTES)
    if reader.unconsumed_tail:
        raise ValueError("too large")
    return json.loads(raw)


@bp.post("/restore")
def restore():
    try:
        tables = unpack((request.get_json(silent=True) or {})["data"])

        def fill(db):
            total = 0
            db.execute("DELETE FROM meta")
            for table in TABLES:
                names, found = tables[table]
                known = {r["name"] for r in db.execute(f"PRAGMA table_info({table})")}
                if not set(names) <= known:
                    raise ValueError("unknown column")
                total += len(found)
                if total > MAX_ROWS:
                    raise ValueError("too many rows")
                db.executemany(f"INSERT INTO {table} ({', '.join(names)}) VALUES ({', '.join('?' * len(names))})", found)

        with _making:
            make(g.database, fill)
        # Fails here, and not later, if the version is not a number.
        db = connect(g.database)
        version = int(db.execute("SELECT value FROM meta WHERE key = 'version'").fetchone()[0])
        db.close()
    except (KeyError, TypeError, ValueError, zlib.error, sqlite3.Error) as error:
        current_app.logger.info("Copy not accepted: %s", error)
        raise ApiError("Your demo copy is too old. A new one is needed.", 422, code="reset") from None
    return jsonify(version=version)


@bp.post("/start")
def start():
    """Enter as one of the sample people, without a password."""
    role = (request.get_json(silent=True) or {}).get("role")
    user = value("SELECT id FROM users WHERE role = ? ORDER BY id LIMIT 1", role)
    if not user:
        raise ApiError("Choose a role.", 422)
    start_session(user)
    return jsonify(user=g.user)
