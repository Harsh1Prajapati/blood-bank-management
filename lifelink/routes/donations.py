"""Collection and testing. Blood enters the stock only after every test is clear."""

from datetime import date

from flask import Blueprint, jsonify, request

from ..auth import need
from ..db import get_db, insert, log, row, rows, today, value
from ..errors import ApiError, Form
from ..rules import COMPONENTS, TESTS, eligibility, expiry_date
from ..stock import page
from .donors import find

bp = Blueprint("donations", __name__, url_prefix="/api/donations")

SPLIT = ("Red cells", "Platelets", "Plasma")


@bp.get("")
@need("admin", "staff")
def donation_list():
    status = request.args.get("status", "testing")
    if status not in ("testing", "passed", "failed"):
        raise ApiError("Unknown status.", 404)
    found = page(
        """SELECT d.id, d.donor_id, d.collected_on, d.hemoglobin, d.status, d.reactive, d.tested_on, n.name AS donor, n.blood_group, c.name AS camp
           FROM donations d JOIN donors n ON n.id = d.donor_id LEFT JOIN camps c ON c.id = d.camp_id WHERE d.status = ?""",
        [status], "d.collected_on DESC, d.id DESC" if status != "testing" else "d.collected_on, d.id", max(1, request.args.get("page", 1, int)))
    found["tests"] = TESTS
    found["counts"] = {r["status"]: r["n"] for r in rows("SELECT status, COUNT(*) AS n FROM donations GROUP BY status")}
    return jsonify(found)


@bp.post("")
@need("admin", "staff")
def collect():
    form = Form()
    donor_id = form.number("donor_id", "Donor", 1, 10**9, whole=True)
    hemoglobin = form.number("hemoglobin", "Haemoglobin", 4, 25)
    camp_id = form.number("camp_id", "Camp", 1, 10**9, whole=True, required=False)
    form.check()
    donor = find(donor_id)
    check = eligibility(donor, today(), hemoglobin)
    if not check["ok"]:
        raise ApiError(f"{donor['name']} cannot donate today. {' '.join(check['reasons'])}", 409)
    if camp_id and not value("SELECT 1 FROM camps WHERE id = ?", camp_id):
        raise ApiError("This camp does not exist.", 404)
    donation_id = insert("donations", donor_id=donor_id, camp_id=camp_id, collected_on=today().isoformat(), hemoglobin=hemoglobin)
    log(f"Collected blood from {donor['name']} ({donor['blood_group']})", "donation", donation_id)
    return jsonify(id=donation_id), 201


@bp.post("/<int:donation_id>/results")
@need("admin", "staff")
def results(donation_id: int):
    donation = row("SELECT d.*, n.name, n.blood_group FROM donations d JOIN donors n ON n.id = d.donor_id WHERE d.id = ?", donation_id)
    if not donation:
        raise ApiError("This donation does not exist.", 404)
    form = Form()
    reactive = form.data.get("reactive")
    if not isinstance(reactive, list) or any(t not in TESTS for t in reactive):
        form.problems["reactive"] = "Enter the result of every test."
    separate = form.data.get("separate", True)
    form.check()

    db = get_db()
    db.execute("BEGIN IMMEDIATE")
    try:
        done = db.execute(
            "UPDATE donations SET status = ?, reactive = ?, tested_on = ? WHERE id = ? AND status = 'testing'",
            ("failed" if reactive else "passed", ", ".join(reactive) or None, today().isoformat(), donation_id)).rowcount
        if not done:
            raise ApiError("The results of this donation were already entered.", 409)
        numbers = []
        if reactive:
            # The donor hears this from a counsellor, so the log does not name the test.
            db.execute("UPDATE donors SET permanent = 1, deferral_reason = ? WHERE id = ?", ("Please speak to the blood bank counsellor.", donation["donor_id"]))
            log("Blood discarded after testing and the donor sent to a counsellor", "donation", donation_id)
        else:
            collected = date.fromisoformat(donation["collected_on"])
            for component in SPLIT if separate else ("Whole blood",):
                expires = expiry_date(component, collected)
                if expires < today():
                    continue
                numbers.append(add_bag(donation_id, donation["blood_group"], component, collected))
            log(f"Tests clear. Added {len(numbers)} {'bag' if len(numbers) == 1 else 'bags'} of {donation['blood_group']}", "donation", donation_id)
        db.execute("COMMIT")
    except Exception:
        db.execute("ROLLBACK")
        raise
    return jsonify(status="failed" if reactive else "passed", bags=numbers)


def add_bag(donation_id: int, group: str, component: str, collected: date) -> str:
    letter = {"Whole blood": "W", "Red cells": "R", "Platelets": "P", "Plasma": "F", "Cryoprecipitate": "C"}[component]
    number = f"LL{collected:%y%m}{donation_id:05d}{letter}"
    insert("bags", number=number, donation_id=donation_id, blood_group=group, component=component, volume_ml=COMPONENTS[component]["volume"],
           collected_on=collected.isoformat(), expires_on=expiry_date(component, collected).isoformat(), status="available")
    return number
