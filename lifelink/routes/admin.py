"""Reports, history, accounts and settings."""

import csv
import io
from datetime import date

from flask import Blueprint, Response, g, jsonify, request

from ..auth import add_user, need, read_password
from ..db import get_db, insert, log, now, rows, today, value
from ..errors import ApiError, Form
from ..rules import COMPONENTS, GROUPS
from ..stock import expire_old, minimums, page

bp = Blueprint("admin", __name__, url_prefix="/api")

EXPORTS = {
    "stock": """SELECT number, blood_group, component, volume_ml, collected_on, expires_on, status, closed_on FROM bags ORDER BY id""",
    "requests": """SELECT r.id, h.name AS hospital, r.patient_ref, r.blood_group, r.component, r.units, r.urgency, r.needed_by, r.status, r.created_at, r.closed_at
                   FROM requests r JOIN hospitals h ON h.id = r.hospital_id ORDER BY r.id""",
    "donations": """SELECT d.id, n.name AS donor, n.blood_group, d.collected_on, d.hemoglobin, d.status, d.tested_on, c.name AS camp
                    FROM donations d JOIN donors n ON n.id = d.donor_id LEFT JOIN camps c ON c.id = d.camp_id ORDER BY d.id""",
}


@bp.get("/reports")
@need("admin", "staff")
def reports():
    expire_old()
    count = max(3, min(12, request.args.get("months", 6, int)))
    day, months = today(), []
    for back in range(count - 1, -1, -1):
        whole = day.year * 12 + day.month - 1 - back
        months.append(date(whole // 12, whole % 12 + 1, 1).isoformat()[:7])
    start = f"{months[0]}-01"
    table = {m: {"month": m, "donations": 0, "issued": 0, "expired": 0, "discarded": 0} for m in months}
    for r in rows("SELECT substr(collected_on, 1, 7) AS m, COUNT(*) AS n FROM donations WHERE collected_on >= ? GROUP BY 1", start):
        table[r["m"]]["donations"] = r["n"]
    for r in rows("""SELECT substr(closed_on, 1, 7) AS m, status, COUNT(*) AS n FROM bags
                     WHERE status IN ('issued', 'expired', 'discarded') AND closed_on >= ? GROUP BY 1, 2""", start):
        if r["m"] in table:
            table[r["m"]][r["status"]] = r["n"]
    waits = [r["hours"] for r in rows("""SELECT (julianday(closed_at) - julianday(created_at)) * 24 AS hours FROM requests
                                         WHERE status = 'issued' AND created_at >= ? ORDER BY 1""", start)]
    return jsonify(
        months=list(table.values()),
        components=rows("""SELECT component, SUM(status = 'issued') AS issued, SUM(status = 'expired') AS expired, SUM(status = 'discarded') AS discarded
                           FROM bags WHERE status IN ('issued', 'expired', 'discarded') AND closed_on >= ? GROUP BY component ORDER BY issued DESC""", start),
        hospitals=rows("""SELECT h.name, COUNT(*) AS requests, SUM(CASE r.status WHEN 'issued' THEN r.units ELSE 0 END) AS units FROM requests r JOIN hospitals h ON h.id = r.hospital_id
                          WHERE r.created_at >= ? GROUP BY h.id ORDER BY units DESC""", start),
        donors=rows("SELECT blood_group AS name, COUNT(*) AS n FROM donors GROUP BY 1 ORDER BY n DESC"),
        middle_wait=round(waits[len(waits) // 2], 1) if waits else None,
        repeat=value("SELECT ROUND(100.0 * SUM(n > 1) / COUNT(*), 0) FROM (SELECT COUNT(*) AS n FROM donations GROUP BY donor_id)"),
    )


@bp.get("/reports/<kind>.csv")
@need("admin", "staff")
def export(kind: str):
    if kind not in EXPORTS:
        raise ApiError("There is no such report.", 404)
    found = rows(EXPORTS[kind])
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(found[0].keys() if found else [])
    for r in found:
        # A leading = + - @ would run as a formula in Excel.
        writer.writerow([f"'{v}" if isinstance(v, str) and v[:1] in "=+-@" else v for v in r.values()])
    log(f"Exported the {kind} list", "report")
    return Response(out.getvalue(), mimetype="text/csv", headers={"Content-Disposition": f"attachment; filename=lifelink-{kind}-{today()}.csv"})


@bp.get("/audit")
@need("admin")
def audit():
    where, args = "1 = 1", []
    if request.args.get("q"):
        like = f"%{request.args['q'].strip()}%"
        where, args = "(who LIKE ? OR what LIKE ?)", [like, like]
    return jsonify(page(f"SELECT * FROM events WHERE {where}", args, "id DESC", max(1, request.args.get("page", 1, int)), 40))


@bp.get("/hospitals")
@need("admin", "staff")
def hospitals():
    return jsonify(rows("SELECT * FROM hospitals ORDER BY name"))


@bp.post("/hospitals")
@need("admin")
def add_hospital():
    form = Form()
    fields = {"name": form.text("name", "Name", longest=120), "city": form.text("city", "City", longest=60), "phone": form.phone()}
    form.check()
    hospital_id = insert("hospitals", **fields)
    log(f"Added the hospital {fields['name']}", "hospital", hospital_id)
    return jsonify(id=hospital_id), 201


@bp.get("/settings")
@need("admin")
def settings():
    return jsonify(
        minimums=minimums(),
        users=rows("""SELECT u.id, u.name, u.username, u.role, u.active, u.created_at, h.name AS hospital FROM users u LEFT JOIN hospitals h ON h.id = u.hospital_id
                      WHERE u.role != 'donor' ORDER BY u.role, u.name"""),
        hospitals=rows("SELECT * FROM hospitals ORDER BY name"),
        notice=value("SELECT text FROM notices ORDER BY id DESC LIMIT 1"),
        components=[{"name": k, **v} for k, v in COMPONENTS.items()],
    )


@bp.put("/settings/minimums")
@need("admin")
def set_minimums():
    form = Form()
    found = {group: form.number(group, f"{group} minimum", 0, 500, whole=True) for group in GROUPS}
    form.check()
    for group, low in found.items():
        get_db().execute("UPDATE meta SET value = ? WHERE key = ?", (str(low), f"minimum {group}"))
    log("Changed the minimum stock levels", "settings")
    return jsonify(found)


@bp.post("/notices")
@need("admin")
def notice():
    form = Form()
    text = form.text("text", "Notice", longest=240)
    form.check()
    insert("notices", text=text, at=now())
    log("Changed the public notice", "settings")
    return jsonify(ok=True), 201


@bp.post("/users")
@need("admin")
def new_user():
    form = Form()
    name, username = form.text("name", "Name", longest=80), form.username()
    role = form.choice("role", "Role", ("admin", "staff", "hospital"))
    password = read_password(form)
    hospital_id = form.number("hospital_id", "Hospital", 1, 10**9, whole=True) if role == "hospital" else None
    form.check()
    if hospital_id and not value("SELECT 1 FROM hospitals WHERE id = ?", hospital_id):
        raise ApiError("This hospital does not exist.", 404)
    user_id = add_user(name, username, password, role, hospital_id=hospital_id)
    log(f"Made a {role} account for {name}", "user", user_id)
    return jsonify(id=user_id), 201


@bp.post("/users/<int:user_id>/active")
@need("admin")
def set_active(user_id: int):
    if user_id == g.user["id"]:
        raise ApiError("You cannot switch off your own account.", 409)
    active = Form().data.get("active") is True
    if not get_db().execute("UPDATE users SET active = ? WHERE id = ?", (int(active), user_id)).rowcount:
        raise ApiError("This account does not exist.", 404)
    if not active:
        get_db().execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
    log(f"Switched {'on' if active else 'off'} the account of {value('SELECT name FROM users WHERE id = ?', user_id)}", "user", user_id)
    return jsonify(ok=True)
