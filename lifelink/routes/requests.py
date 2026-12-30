"""Hospital requests: ask, reserve matching bags, issue after the cross-match."""

from datetime import date, timedelta

from flask import Blueprint, g, jsonify, request

from .. import notify
from ..auth import need
from ..db import get_db, insert, log, now, row, rows, today, value
from ..errors import ApiError, Form
from ..rules import COMPONENTS, GROUPS, choose_bags, donor_groups
from ..stock import by_group, expire_old, page
from .donors import matching

bp = Blueprint("requests", __name__, url_prefix="/api/requests")

URGENCY = ("Routine", "Urgent", "Emergency")
SELECT = """SELECT r.*, h.name AS hospital, h.city, h.phone,
            (SELECT COUNT(*) FROM bags WHERE request_id = r.id) AS bags FROM requests r JOIN hospitals h ON h.id = r.hospital_id"""


def find(request_id: int) -> dict:
    found = row(f"{SELECT} WHERE r.id = ?", request_id)
    # Another hospital's request looks the same as one that does not exist.
    if not found or (g.user["role"] == "hospital" and found["hospital_id"] != g.user["hospital_id"]):
        raise ApiError("This request does not exist.", 404)
    return found


@bp.get("")
@need("admin", "staff", "hospital")
def request_list():
    expire_old()
    where, args = ["1 = 1"], []
    if g.user["role"] == "hospital":
        where.append("r.hospital_id = ?")
        args.append(g.user["hospital_id"])
    scope = " AND ".join(where)
    counts = {c["status"]: c["n"] for c in rows(f"SELECT r.status, COUNT(*) AS n FROM requests r WHERE {scope} GROUP BY r.status", *args)}
    status = request.args.get("status", "open")
    if status == "open":
        where.append("r.status IN ('pending', 'reserved')")
        order = "CASE urgency WHEN 'Emergency' THEN 0 WHEN 'Urgent' THEN 1 ELSE 2 END, needed_by, id"
    else:
        where.append("r.status = ?")
        args.append(status)
        order = "closed_at DESC, id DESC"
    found = page(f"{SELECT} WHERE {' AND '.join(where)}", args, order, max(1, request.args.get("page", 1, int)))
    found["counts"] = counts
    if g.user["role"] == "hospital":
        found["stock"] = [{k: s[k] for k in ("group", "available", "minimum", "status")} for s in by_group()]
    return jsonify(found)


@bp.post("")
@need("admin", "staff", "hospital")
def ask():
    form = Form()
    hospital_id = g.user["hospital_id"] or form.number("hospital_id", "Hospital", 1, 10**9, whole=True)
    fields = {
        "patient_ref": form.text("patient_ref", "Patient number", longest=40),
        "blood_group": form.choice("blood_group", "Blood group", GROUPS),
        "component": form.choice("component", "Component", COMPONENTS),
        "units": form.number("units", "Bags", 1, 20, whole=True),
        "urgency": form.choice("urgency", "Urgency", URGENCY),
        "needed_by": form.day("needed_by", "Date"),
        "reason": form.text("reason", "Reason", required=False),
    }
    if fields["needed_by"] and not today() <= date.fromisoformat(fields["needed_by"]) <= today() + timedelta(days=60):
        form.problems["needed_by"] = "Choose a day in the next 60 days."
    form.check()
    if not value("SELECT 1 FROM hospitals WHERE id = ?", hospital_id):
        raise ApiError("This hospital does not exist.", 404)
    request_id = insert("requests", hospital_id=hospital_id, **fields, created_at=now())
    log(f"Asked for {fields['units']} × {fields['blood_group']} {fields['component']} ({fields['urgency'].lower()})", "request", request_id)
    return jsonify(id=request_id), 201


@bp.get("/<int:request_id>")
@need("admin", "staff", "hospital")
def show(request_id: int):
    expire_old()
    found = find(request_id)
    result = {
        "request": found,
        "bags": rows("SELECT id, number, blood_group, component, volume_ml, expires_on, status FROM bags WHERE request_id = ? ORDER BY expires_on", request_id),
        "steps": rows("SELECT at, who, what FROM events WHERE kind = 'request' AND ref_id = ? ORDER BY id", request_id),
        "groups": donor_groups(found["blood_group"], found["component"]),
    }
    if g.user["role"] != "hospital" and found["status"] in ("pending", "reserved"):
        missing = found["units"] - found["bags"]
        result["suggested"] = suggest(found, missing) if missing else []
        result["stock"] = {r["blood_group"]: r["n"] for r in rows(
            "SELECT blood_group, COUNT(*) AS n FROM bags WHERE status = 'available' AND component = ? AND expires_on >= ? GROUP BY blood_group", found["component"], found["needed_by"])}
        if len(result["suggested"]) < missing:
            result["donors"] = matching(found["blood_group"], found["component"])
    return jsonify(result)


def suggest(found: dict, units: int) -> list[dict]:
    stock = rows("SELECT id, number, blood_group, component, volume_ml, expires_on, status FROM bags WHERE status = 'available' AND component = ?", found["component"])
    return choose_bags(stock, found["blood_group"], found["component"], units, date.fromisoformat(found["needed_by"]))


@bp.post("/<int:request_id>/reserve")
@need("admin", "staff")
def reserve(request_id: int):
    expire_old()
    db = get_db()
    db.execute("BEGIN IMMEDIATE")
    try:
        found = find(request_id)
        if found["status"] != "pending":
            raise ApiError("This request is already handled.", 409)
        chosen = suggest(found, found["units"] - found["bags"])
        if not chosen:
            raise ApiError("There is no matching bag in stock. Call one of the listed donors.", 409)
        for bag in chosen:
            db.execute("UPDATE bags SET status = 'reserved', request_id = ? WHERE id = ?", (request_id, bag["id"]))
        total = found["bags"] + len(chosen)
        complete = total == found["units"]
        if complete:
            db.execute("UPDATE requests SET status = 'reserved' WHERE id = ?", (request_id,))
        log(f"Reserved {len(chosen)} {'bag' if len(chosen) == 1 else 'bags'}" + ("" if complete else f", {found['units'] - total} still missing"), "request", request_id)
        db.execute("COMMIT")
    except Exception:
        db.execute("ROLLBACK")
        raise
    if complete:
        notify.hospital(found, "Blood is reserved", f"All {found['units']} bags for patient {found['patient_ref']} are reserved.")
    return jsonify(reserved=len(chosen), complete=complete)


@bp.post("/<int:request_id>/release")
@need("admin", "staff")
def release(request_id: int):
    found = find(request_id)
    if found["status"] not in ("pending", "reserved") or not found["bags"]:
        raise ApiError("There are no reserved bags to release.", 409)
    free_bags(request_id)
    get_db().execute("UPDATE requests SET status = 'pending' WHERE id = ?", (request_id,))
    log("Put the reserved bags back into stock", "request", request_id)
    return jsonify(ok=True)


@bp.post("/<int:request_id>/issue")
@need("admin", "staff")
def issue(request_id: int):
    expire_old()
    form = Form()
    received_by = form.text("received_by", "Name of the person who takes the bags", longest=80)
    if form.data.get("crossmatch") is not True:
        form.problems["crossmatch"] = "Confirm the cross-match first."
    form.check()
    found = find(request_id)
    if found["status"] != "reserved":
        raise ApiError("Reserve every bag before issuing.", 409)
    db, day = get_db(), today().isoformat()
    db.execute("BEGIN IMMEDIATE")
    db.execute("UPDATE bags SET status = 'issued', closed_on = ? WHERE request_id = ? AND status = 'reserved'", (day, request_id))
    db.execute("UPDATE requests SET status = 'issued', received_by = ?, closed_at = ? WHERE id = ?", (received_by, now(), request_id))
    log(f"Cross-match clear. Issued {found['units']} {'bag' if found['units'] == 1 else 'bags'} to {received_by}", "request", request_id)
    db.execute("COMMIT")
    notify.hospital(found, "Blood is issued", f"{found['units']} bags for patient {found['patient_ref']} were given to {received_by}.")
    return jsonify(ok=True)


@bp.post("/<int:request_id>/cancel")
@need("admin", "staff", "hospital")
def cancel(request_id: int):
    found = find(request_id)
    if found["status"] not in ("pending", "reserved"):
        raise ApiError("This request is already closed.", 409)
    free_bags(request_id)
    get_db().execute("UPDATE requests SET status = 'cancelled', closed_at = ? WHERE id = ?", (now(), request_id))
    log("Cancelled the request", "request", request_id)
    return jsonify(ok=True)


def free_bags(request_id: int):
    get_db().execute("UPDATE bags SET status = 'available', request_id = NULL WHERE request_id = ? AND status = 'reserved'", (request_id,))
