"""Donation camps."""

from flask import Blueprint, g, jsonify

from ..auth import need
from ..db import get_db, insert, log, row, rows, today
from ..errors import ApiError, Form

bp = Blueprint("camps", __name__, url_prefix="/api/camps")


@bp.get("")
@need()
def camp_list():
    found = rows(
        """SELECT c.*, (SELECT COUNT(*) FROM camp_signups WHERE camp_id = c.id) AS signups,
                  (SELECT COUNT(*) FROM donations WHERE camp_id = c.id) AS collected,
                  EXISTS (SELECT 1 FROM camp_signups WHERE camp_id = c.id AND donor_id = ?) AS joined
           FROM camps c ORDER BY c.day DESC""", g.user["donor_id"])
    day = today().isoformat()
    return jsonify(upcoming=[c for c in reversed(found) if c["day"] >= day], past=[c for c in found if c["day"] < day][:12])


@bp.post("")
@need("admin", "staff")
def add():
    form = Form()
    fields = {
        "name": form.text("name", "Name", longest=80), "venue": form.text("venue", "Place", longest=120), "city": form.text("city", "City", longest=60),
        "day": form.day("day", "Date"), "target": form.number("target", "Target", 5, 2000, whole=True),
    }
    if fields["day"] and fields["day"] < today().isoformat():
        form.problems["day"] = "Choose today or a later day."
    form.check()
    camp_id = insert("camps", **fields)
    log(f"Planned the camp {fields['name']} on {fields['day']}", "camp", camp_id)
    return jsonify(id=camp_id), 201


@bp.post("/<int:camp_id>/join")
@need("donor")
def join(camp_id: int):
    camp = row("SELECT * FROM camps WHERE id = ? AND day >= ?", camp_id, today().isoformat())
    if not camp:
        raise ApiError("This camp is over or does not exist.", 404)
    left = get_db().execute("DELETE FROM camp_signups WHERE camp_id = ? AND donor_id = ?", (camp_id, g.user["donor_id"])).rowcount
    if not left:
        insert("camp_signups", camp_id=camp_id, donor_id=g.user["donor_id"])
    return jsonify(joined=not left)
