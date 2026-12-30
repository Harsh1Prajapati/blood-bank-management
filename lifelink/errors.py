"""One shape for every error, and small checks for incoming data."""

from datetime import date

from flask import jsonify, request
from werkzeug.exceptions import HTTPException


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400, fields: dict | None = None, code: str | None = None):
        super().__init__(message)
        self.message, self.status, self.fields, self.code = message, status, fields, code


def register(app):
    @app.errorhandler(ApiError)
    def known(error: ApiError):
        return jsonify(error=error.message, fields=error.fields, code=error.code), error.status

    @app.errorhandler(HTTPException)
    def http(error: HTTPException):
        return jsonify(error=error.description), error.code

    @app.errorhandler(Exception)
    def unexpected(error: Exception):
        app.logger.exception("Unexpected error: %s", error)
        return jsonify(error="Something went wrong on the server. Please try again."), 500


class Form:
    """Reads a JSON body, collects every problem, and reports them together."""

    def __init__(self):
        self.data = request.get_json(silent=True) or {}
        if not isinstance(self.data, dict):
            raise ApiError("The request is not valid.")
        self.problems: dict[str, str] = {}

    def text(self, name: str, label: str, required=True, longest=200) -> str | None:
        found = self.data.get(name)
        found = found.strip() if isinstance(found, str) else ""
        if not found:
            if required:
                self.problems[name] = f"{label} is needed."
            return None
        if len(found) > longest:
            self.problems[name] = f"{label} can have at most {longest} characters."
        return found

    def choice(self, name: str, label: str, allowed, required=True):
        found = self.data.get(name)
        if found in allowed:
            return found
        if required or found:
            self.problems[name] = f"Choose a {label.lower()}."
        return None

    def number(self, name: str, label: str, low: float, high: float, whole=False, required=True):
        found = self.data.get(name)
        if found in (None, "") and not required:
            return None
        try:
            found = int(found) if whole else float(found)
        except (TypeError, ValueError):
            self.problems[name] = f"{label} is needed."
            return None
        if not low <= found <= high:
            self.problems[name] = f"{label} must be from {low:g} to {high:g}."
        return found

    def day(self, name: str, label: str, required=True) -> str | None:
        found = self.data.get(name)
        if not found and not required:
            return None
        try:
            return date.fromisoformat(str(found)).isoformat()
        except ValueError:
            self.problems[name] = f"{label} is needed."
            return None

    def email(self, name="email", required=True) -> str | None:
        found = self.text(name, "Email", required)
        if found and ("@" not in found[1:] or "." not in found.split("@")[-1] or " " in found):
            self.problems[name] = "This email address is not complete."
        return found.lower() if found else None

    def phone(self, name="phone") -> str | None:
        found = self.text(name, "Phone number", longest=20)
        if found and not 10 <= sum(c.isdigit() for c in found) <= 13:
            self.problems[name] = "Use a phone number with 10 digits."
        return found

    def check(self):
        if self.problems:
            raise ApiError(next(iter(self.problems.values())), 422, self.problems)
