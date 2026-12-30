"""Stock: every bag from collection to patient."""

from datetime import timedelta

from flask import Blueprint, jsonify, request

from ..auth import need
from ..db import get_db, log, row, rows, today, value
from ..errors import ApiError, Form
from ..rules import COMPONENTS, GROUPS
from ..stock import ALERT_DAYS, by_group, expire_old, page

bp = Blueprint("bags", __name__, url_prefix="/api")

DISCARD_REASONS = ("Damaged bag", "Storage temperature problem", "Clot or colour change", "Returned after issue", "Other")


@bp.get("/dashboard")
@need("admin", "staff")
def dashboard():
    expire_old()
    day = today()
    month, before = (day - timedelta(days=30)).isoformat(), (day - timedelta(days=60)).isoformat()
    soon = (day + timedelta(days=ALERT_DAYS)).isoformat()
    count = lambda sql, *args: value(f"SELECT COUNT(*) FROM {sql}", *args)  # noqa: E731
    flow = {}
    for name, sql in {
        "collected": "SELECT collected_on AS day, COUNT(*) AS n FROM donations WHERE collected_on >= ? GROUP BY 1",
        "issued": "SELECT closed_on AS day, COUNT(*) AS n FROM bags WHERE status = 'issued' AND closed_on >= ? GROUP BY 1",
    }.items():
        flow[name] = {r["day"]: r["n"] for r in rows(sql, month)}
    days = [(day - timedelta(days=i)).isoformat() for i in range(29, -1, -1)]
    return jsonify(
        stock=by_group(),
        figures={
            "available": count("bags WHERE status = 'available'"),
            "expiring": count("bags WHERE status = 'available' AND expires_on <= ?", soon),
            "open_requests": count("requests WHERE status IN ('pending', 'reserved')"),
            "emergencies": count("requests WHERE status = 'pending' AND urgency = 'Emergency'"),
            "testing": count("donations WHERE status = 'testing'"),
            "donations": count("donations WHERE collected_on > ?", month),
            "donations_before": count("donations WHERE collected_on > ? AND collected_on <= ?", before, month),
            "issued": count("bags WHERE status = 'issued' AND closed_on > ?", month),
            "issued_before": count("bags WHERE status = 'issued' AND closed_on > ? AND closed_on <= ?", before, month),
        },
        flow=[{"day": d, "collected": flow["collected"].get(d, 0), "issued": flow["issued"].get(d, 0)} for d in days],
        expiring=rows(
            """SELECT id, number, blood_group, component, expires_on FROM bags
               WHERE status = 'available' AND expires_on <= ? ORDER BY expires_on LIMIT 6""", soon),
        requests=rows(
            """SELECT r.id, r.units, r.blood_group, r.component, r.urgency, r.needed_by, r.status, h.name AS hospital
               FROM requests r JOIN hospitals h ON h.id = r.hospital_id WHERE r.status IN ('pending', 'reserved')
               ORDER BY r.status = 'reserved', CASE r.urgency WHEN 'Emergency' THEN 0 WHEN 'Urgent' THEN 1 ELSE 2 END, r.needed_by LIMIT 6"""),
        events=rows("SELECT id, at, who, what, kind, ref_id FROM events ORDER BY id DESC LIMIT 7"),
    )


@bp.get("/bags")
@need("admin", "staff")
def bag_list():
    expire_old()
    a = request.args
    where, args = ["1 = 1"], []
    for name, allowed in (("blood_group", GROUPS), ("component", COMPONENTS), ("status", ("available", "reserved", "issued", "expired", "discarded"))):
        if a.get(name) in allowed:
            where.append(f"{name} = ?")
            args.append(a[name])
    if a.get("expiring"):
        where.append("status = 'available' AND expires_on <= ?")
        args.append((today() + timedelta(days=ALERT_DAYS)).isoformat())
    if a.get("q"):
        where.append("number LIKE ?")
        args.append(f"%{a['q'].strip()}%")
    order = "expires_on, id" if a.get("status") in (None, "available", "reserved") else "closed_on DESC, id DESC"
    found = page(f"SELECT id, number, blood_group, component, volume_ml, collected_on, expires_on, status, request_id, closed_on FROM bags WHERE {' AND '.join(where)}",
                 args, order, max(1, a.get("page", 1, int)))
    found["stock"] = rows("SELECT component, COUNT(*) AS available FROM bags WHERE status = 'available' GROUP BY component")
    return jsonify(found)


@bp.get("/bags/<int:bag_id>")
@need("admin", "staff")
def bag_detail(bag_id: int):
    """The full path of one bag, from the donor to the hospital."""
    expire_old()
    bag = row(
        """SELECT b.*, d.donor_id, d.hemoglobin, d.tested_on, n.name AS donor, c.name AS camp, h.name AS hospital, r.patient_ref, r.received_by
           FROM bags b JOIN donations d ON d.id = b.donation_id JOIN donors n ON n.id = d.donor_id
           LEFT JOIN camps c ON c.id = d.camp_id LEFT JOIN requests r ON r.id = b.request_id LEFT JOIN hospitals h ON h.id = r.hospital_id
           WHERE b.id = ?""", bag_id)
    if not bag:
        raise ApiError("This bag does not exist.", 404)
    steps = [{"at": bag["collected_on"], "text": f"Collected from {bag['donor']}" + (f" at {bag['camp']}" if bag["camp"] else "")}]
    if bag["tested_on"]:
        steps.append({"at": bag["tested_on"], "text": "Passed all five screening tests and added to stock"})
    steps += [{"at": e["at"][:10], "text": e["what"], "who": e["who"]} for e in rows("SELECT at, who, what FROM events WHERE kind = 'bag' AND ref_id = ? ORDER BY id", bag_id)]
    if bag["status"] == "reserved":
        steps.append({"at": today().isoformat(), "text": f"Reserved for {bag['hospital']}, patient {bag['patient_ref']}"})
    if bag["status"] == "issued":
        steps.append({"at": bag["closed_on"], "text": f"Issued to {bag['hospital']} for patient {bag['patient_ref']}" + (f", received by {bag['received_by']}" if bag["received_by"] else "")})
    if bag["status"] == "expired":
        steps.append({"at": bag["closed_on"], "text": "Expired"})
    bag["store"] = COMPONENTS[bag["component"]]["store"]
    bag["siblings"] = rows("SELECT id, number, component, status FROM bags WHERE donation_id = ? AND id != ?", bag["donation_id"], bag_id)
    return jsonify(bag=bag, steps=steps, discard_reasons=DISCARD_REASONS)


@bp.post("/bags/<int:bag_id>/discard")
@need("admin", "staff")
def discard(bag_id: int):
    form = Form()
    reason = form.choice("reason", "Reason", DISCARD_REASONS)
    form.check()
    done = get_db().execute("UPDATE bags SET status = 'discarded', closed_on = ? WHERE id = ? AND status = 'available'", (today().isoformat(), bag_id)).rowcount
    if not done:
        raise ApiError("Only a bag that is in stock can be discarded.", 409)
    log(f"Discarded: {reason.lower()}", "bag", bag_id)
    return jsonify(ok=True)
