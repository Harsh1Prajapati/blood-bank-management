"""Donors, their history and whether they can donate now."""

from datetime import timedelta

from flask import Blueprint, jsonify, request

from ..auth import need, read_donor
from ..db import get_db, insert, log, now, row, rows, today
from ..errors import ApiError, Form
from ..rules import GROUPS, donor_groups, eligibility
from ..stock import page

bp = Blueprint("donors", __name__, url_prefix="/api/donors")

SELECT = """SELECT d.*, (SELECT MAX(collected_on) FROM donations WHERE donor_id = d.id) AS last_donation,
            (SELECT COUNT(*) FROM donations WHERE donor_id = d.id) AS donations FROM donors d"""


def with_status(donor: dict) -> dict:
    return donor | {"eligibility": eligibility(donor, today())}


def find(donor_id: int) -> dict:
    donor = row(f"{SELECT} WHERE d.id = ?", donor_id)
    if not donor:
        raise ApiError("This donor does not exist.", 404)
    return with_status(donor)


def detail(donor_id: int) -> dict:
    donor = find(donor_id)
    history = rows(
        """SELECT d.id, d.collected_on, d.hemoglobin, d.status, c.name AS camp,
                  (SELECT COUNT(*) FROM bags WHERE donation_id = d.id) AS bags,
                  (SELECT COUNT(*) FROM bags WHERE donation_id = d.id AND status = 'issued') AS used
           FROM donations d LEFT JOIN camps c ON c.id = d.camp_id WHERE d.donor_id = ? ORDER BY d.collected_on DESC""", donor_id)
    return {"donor": donor, "history": history}


def matching(group: str, component: str, limit: int = 8) -> list[dict]:
    """Donors who can give now for a patient of this group."""
    groups = donor_groups(group, component)
    found = [with_status(d) for d in rows(f"{SELECT} WHERE d.permanent = 0 AND d.blood_group IN ({','.join('?' * len(groups))})", *groups)]
    ready = [d for d in found if d["eligibility"]["ok"]]
    ready.sort(key=lambda d: (groups.index(d["blood_group"]), d["last_donation"] or "", d["id"]))
    return [{k: d[k] for k in ("id", "name", "blood_group", "phone", "city", "last_donation", "donations")} for d in ready[:limit]]


@bp.get("")
@need("admin", "staff")
def donor_list():
    a = request.args
    where, args = ["1 = 1"], []
    if a.get("blood_group") in GROUPS:
        where.append("d.blood_group = ?")
        args.append(a["blood_group"])
    if a.get("q"):
        like = f"%{a['q'].strip()}%"
        where.append("(d.name LIKE ? OR d.phone LIKE ? OR d.city LIKE ?)")
        args += [like, like, like]
    if a.get("ready"):
        # The same waiting times as in rules.eligibility, written for SQL so that paging works.
        day = today()
        where.append("""d.permanent = 0 AND (d.deferred_until IS NULL OR d.deferred_until <= ?)
            AND d.birth_date BETWEEN ? AND ? AND (d.weight_kg IS NULL OR d.weight_kg >= 45)
            AND NOT EXISTS (SELECT 1 FROM donations x WHERE x.donor_id = d.id AND x.collected_on > CASE d.gender WHEN 'Male' THEN ? ELSE ? END)""")
        years = lambda n: day.replace(year=day.year - n, day=min(day.day, 28)).isoformat()  # noqa: E731
        args += [day.isoformat(), years(65), years(18), (day - timedelta(days=90)).isoformat(), (day - timedelta(days=120)).isoformat()]
    found = page(f"{SELECT} WHERE {' AND '.join(where)}", args, "name", max(1, a.get("page", 1, int)))
    found["items"] = [with_status(d) for d in found["items"]]
    return jsonify(found)


@bp.post("")
@need("admin", "staff")
def add():
    form = Form()
    fields = read_donor(form)
    fields["email"] = form.email(required=False)
    form.check()
    if row("SELECT id FROM donors WHERE phone = ? AND name = ? COLLATE NOCASE", fields["phone"], fields["name"]):
        raise ApiError("This donor is already registered.", 409)
    donor_id = insert("donors", **fields, created_at=now())
    log(f"Registered donor {fields['name']}", "donor", donor_id)
    return jsonify(find(donor_id)), 201


@bp.get("/<int:donor_id>")
@need("admin", "staff")
def show(donor_id: int):
    return jsonify(detail(donor_id))


@bp.put("/<int:donor_id>")
@need("admin", "staff")
def change(donor_id: int):
    find(donor_id)
    form = Form()
    fields = read_donor(form)
    fields["email"] = form.email(required=False)
    form.check()
    names = ", ".join(f"{k} = ?" for k in fields)
    get_db().execute(f"UPDATE donors SET {names} WHERE id = ?", (*fields.values(), donor_id))
    log("Changed the donor details", "donor", donor_id)
    return jsonify(find(donor_id))


@bp.post("/<int:donor_id>/defer")
@need("admin", "staff")
def defer(donor_id: int):
    find(donor_id)
    form = Form()
    days = form.number("days", "Days", 0, 3650, whole=True)
    reason = form.text("reason", "Reason", required=bool(days))
    form.check()
    until = (today() + timedelta(days=days)).isoformat() if days else None
    get_db().execute("UPDATE donors SET deferred_until = ?, deferral_reason = ? WHERE id = ?", (until, reason if days else None, donor_id))
    log(f"Asked to wait until {until}: {reason}" if days else "Waiting period removed", "donor", donor_id)
    return jsonify(find(donor_id))
