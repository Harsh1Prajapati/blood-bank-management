"""Accounts and sessions.

A session is a random token in an HttpOnly cookie. Only its hash is stored, so a
copy of the database cannot be used to log in, and logging out ends it at once.
"""

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from functools import wraps

from flask import Blueprint, current_app, g, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

from .db import get_db, insert, log, now, row, value
from .errors import ApiError, Form
from .rules import GROUPS

COOKIE = "lifelink_session"
SESSION_DAYS = 7
MAX_FAILURES, FAILURE_MINUTES = 5, 15

bp = Blueprint("auth", __name__, url_prefix="/api/auth")
_DUMMY = generate_password_hash(secrets.token_hex(8))


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def load_user():
    g.setdefault("user", None)
    if not request.path.startswith("/api/") or request.path == "/api/demo/restore":
        return
    token = request.cookies.get(COOKIE)
    g.user = row(
        """SELECT u.id, u.name, u.username, u.role, u.hospital_id, u.donor_id, h.name AS hospital
           FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN hospitals h ON h.id = u.hospital_id
           WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1""",
        _hash(token), now(),
    ) if token else None


def need(*roles):
    """Allow a route only for these roles."""
    def wrap(view):
        @wraps(view)
        def inner(*args, **kwargs):
            if not g.user:
                raise ApiError("Please log in first.", 401)
            if roles and g.user["role"] not in roles:
                raise ApiError("Your account cannot do this.", 403)
            return view(*args, **kwargs)
        return inner
    return wrap


def start_session(user_id: int):
    token = secrets.token_urlsafe(32)
    db = get_db()
    db.execute("DELETE FROM sessions WHERE expires_at < ?", (now(),))
    ends = (datetime.now(UTC) + timedelta(days=SESSION_DAYS)).isoformat(timespec="seconds")
    insert("sessions", token_hash=_hash(token), user_id=user_id, expires_at=ends)
    g.new_session = token
    request.cookies = {**request.cookies, COOKIE: token}
    load_user()


def set_cookie(response):
    """Runs after every request, so start_session can be called from anywhere."""
    if "new_session" in g:
        response.set_cookie(
            COOKIE, g.new_session, max_age=SESSION_DAYS * 86400, httponly=True, samesite="Lax",
            secure=current_app.config["SECURE_COOKIES"],
        )
    return response


def check_free(username: str):
    if value("SELECT 1 FROM users WHERE username = ?", username):
        raise ApiError("This user ID is already taken.", 422, {"username": "This user ID is already taken."})


def add_user(name, username, password, role, **links) -> int:
    check_free(username)
    return insert("users", name=name, username=username, password_hash=generate_password_hash(password, current_app.config["HASH_METHOD"]) if password else None,
                  role=role, created_at=now(), **links)


def read_password(form: Form) -> str:
    password = form.data.get("password")
    if not isinstance(password, str) or not 8 <= len(password) <= 200:
        form.problems["password"] = "Use at least 8 characters."
        return ""
    return password


@bp.get("/me")
def me():
    return jsonify(user=g.user, demo=current_app.config["DEMO"])


@bp.post("/login")
def login():
    form = Form()
    username = form.username()
    password = str(form.data.get("password") or "")
    form.check()
    since = (datetime.now(UTC) - timedelta(minutes=FAILURE_MINUTES)).isoformat(timespec="seconds")
    db = get_db()
    db.execute("DELETE FROM login_failures WHERE at < ?", (since,))
    if value("SELECT COUNT(*) FROM login_failures WHERE username = ?", username) >= MAX_FAILURES:
        raise ApiError(f"Too many wrong tries. Please wait {FAILURE_MINUTES} minutes.", 429)
    user = row("SELECT id, password_hash FROM users WHERE username = ? AND active = 1", username)
    # The hash is checked even for unknown user IDs, so the timing does not show who has an account.
    good = check_password_hash((user and user["password_hash"]) or _DUMMY, password)
    if not user or not user["password_hash"] or not good:
        insert("login_failures", username=username, at=now())
        raise ApiError("The user ID or the password is wrong.", 401)
    db.execute("DELETE FROM login_failures WHERE username = ?", (username,))
    start_session(user["id"])
    return jsonify(user=g.user)


@bp.post("/signup")
def signup():
    """Donors make their own account. Staff and hospital accounts are made by an admin."""
    form = Form()
    donor = read_donor(form)
    username, password = form.username(), read_password(form)
    form.check()
    check_free(username)
    donor_id = insert("donors", **donor, created_at=now())
    user_id = add_user(donor["name"], username, password, "donor", donor_id=donor_id)
    start_session(user_id)
    log(f"{donor['name']} registered as a donor", "donor", donor_id)
    return jsonify(user=g.user), 201


@bp.post("/logout")
def logout():
    token = request.cookies.get(COOKIE)
    if token:
        get_db().execute("DELETE FROM sessions WHERE token_hash = ?", (_hash(token),))
    response = jsonify(ok=True)
    response.delete_cookie(COOKIE)
    return response


def read_donor(form: Form) -> dict:
    fields = {
        "name": form.text("name", "Name", longest=80),
        "gender": form.choice("gender", "Gender", ("Male", "Female", "Other")),
        "birth_date": form.day("birth_date", "Date of birth"),
        "blood_group": form.choice("blood_group", "Blood group", GROUPS),
        "phone": form.phone(),
        "city": form.text("city", "City", longest=60),
        "weight_kg": form.number("weight_kg", "Weight", 30, 200, required=False),
    }
    if fields["birth_date"] and not "1920-01-01" < fields["birth_date"] < now()[:10]:
        form.problems["birth_date"] = "Check the date of birth."
    return fields
