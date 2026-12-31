"""LifeLink: a blood bank management system."""

import os
import sqlite3
from pathlib import Path

from flask import Flask, send_from_directory

from . import auth, db, demo, errors
from .routes import admin, bags, camps, donations, donors, me, public, requests

FRONTEND = Path(__file__).resolve().parent.parent / "frontend" / "dist"


def create_app(**settings) -> Flask:
    app = Flask(__name__, static_folder=None)
    app.json.sort_keys = False
    # Without a DATABASE_PATH on Vercel there is no disk to keep, so visitors get private demo copies.
    is_demo = os.environ.get("DEMO_MODE", "1" if os.environ.get("VERCEL") else "") == "1"
    app.config.update(
        DEMO=is_demo,
        DATABASE=os.environ.get("DATABASE_PATH", str(Path("data") / "lifelink.db")),
        SECURE_COOKIES=bool(os.environ.get("VERCEL")) or os.environ.get("SECURE_COOKIES") == "1",
        HASH_METHOD="scrypt",
        MAX_CONTENT_LENGTH=3 * 1024 * 1024,
    )
    app.config.update(settings)

    if not app.config["DEMO"]:
        prepare(app)

    errors.register(app)
    if app.config["DEMO"]:
        demo.register(app)
    app.before_request(auth.load_user)
    app.after_request(auth.set_cookie)
    app.after_request(security_headers)
    app.teardown_appcontext(db.close_db)

    for part in (public, bags, donors, donations, requests, camps, admin, me):
        app.register_blueprint(part.bp)
    app.register_blueprint(auth.bp)

    @app.get("/", defaults={"path": ""})
    @app.get("/<path:path>")
    def pages(path: str):
        """Serve the built website, so one container is enough."""
        if path.startswith("api/"):
            raise errors.ApiError("There is no such address.", 404)
        if not FRONTEND.exists():
            return "Build the website first: cd frontend && npm ci && npm run build", 503
        return send_from_directory(FRONTEND, path if path and (FRONTEND / path).is_file() else "index.html")

    return app


def prepare(app: Flask):
    """Make the database and the first admin account."""
    path = Path(app.config["DATABASE"])
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = db.create(path)
    connection.close()
    username, password = os.environ.get("ADMIN_USERNAME", "admin"), os.environ.get("ADMIN_PASSWORD")
    with app.app_context():
        if db.value("SELECT 1 FROM users WHERE role = 'admin'"):
            return
        if username and password:
            if len(password) < 8:
                raise SystemExit("ADMIN_PASSWORD needs at least 8 characters.")
            try:
                auth.add_user("Admin", username.lower(), password, "admin")
            except sqlite3.IntegrityError:
                # Another server process starting at the same moment made the account first.
                if not db.value("SELECT 1 FROM users WHERE role = 'admin'"):
                    raise
        elif not app.testing and not app.config.get("TESTING"):
            app.logger.warning("There is no admin yet. Set ADMIN_PASSWORD, then start again.")


def security_headers(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "same-origin")
    if response.mimetype == "application/json":
        response.headers["Cache-Control"] = "no-store"
    return response
