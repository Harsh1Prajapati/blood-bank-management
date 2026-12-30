"""A donor's own page."""

from flask import Blueprint, g, jsonify

from ..auth import need
from ..db import get_db
from ..errors import Form
from ..rules import GROUPS, can_receive
from .donors import detail

bp = Blueprint("me", __name__, url_prefix="/api/me")


@bp.get("/donor")
@need("donor")
def mine():
    found = detail(g.user["donor_id"])
    group = found["donor"]["blood_group"]
    found["helps"] = [p for p in GROUPS if can_receive(p, group, "Red cells")]
    return jsonify(found)


@bp.put("/donor")
@need("donor")
def change():
    """Donors can change contact details. The blood group is changed only by staff."""
    form = Form()
    fields = (form.phone(), form.text("city", "City", longest=60), form.number("weight_kg", "Weight", 30, 200, required=False))
    form.check()
    get_db().execute("UPDATE donors SET phone = ?, city = ?, weight_kg = ? WHERE id = ?", (*fields, g.user["donor_id"]))
    return jsonify(ok=True)
