"""Pages anyone can see, without personal details."""

from flask import Blueprint, jsonify, request

from ..auth import need
from ..db import row, rows, today, value
from ..errors import ApiError
from ..rules import COMPONENTS, GROUPS, donor_groups
from ..stock import by_group, expire_old

bp = Blueprint("public", __name__, url_prefix="/api")


@bp.get("/health")
def health():
    return jsonify(ok=True)


@bp.get("/public/overview")
def overview():
    expire_old()
    return jsonify(
        stock=[{k: s[k] for k in ("group", "available", "minimum", "status")} for s in by_group()],
        camps=rows("SELECT id, name, venue, city, day, target FROM camps WHERE day >= ? ORDER BY day LIMIT 4", today().isoformat()),
        notice=row("SELECT text, at FROM notices ORDER BY id DESC LIMIT 1"),
        donors=value("SELECT COUNT(*) FROM donors"),
        issued=value("SELECT COUNT(*) FROM bags WHERE status = 'issued'"),
    )


@bp.get("/public/compatibility")
def compatibility():
    component = request.args.get("component", "Red cells")
    if component not in COMPONENTS:
        raise ApiError("Unknown component.", 404)
    return jsonify({g: donor_groups(g, component) for g in GROUPS})


@bp.get("/search")
@need("admin", "staff")
def search():
    text = request.args.get("q", "").strip()
    if len(text) < 2:
        return jsonify(items=[])
    like = f"%{text}%"
    number = text.lstrip("RDrd-").lstrip("0") or "0"
    items = (
        [{"kind": "donor", "id": r["id"], "title": r["name"], "note": f"{r['blood_group']} · {r['city']}"} for r in rows(
            "SELECT id, name, blood_group, city FROM donors WHERE name LIKE ? OR phone LIKE ? ORDER BY name LIMIT 5", like, like)]
        + [{"kind": "bag", "id": r["id"], "title": r["number"], "note": f"{r['blood_group']} {r['component']} · {r['status']}"} for r in rows(
            "SELECT id, number, blood_group, component, status FROM bags WHERE number LIKE ? ORDER BY id DESC LIMIT 5", like)]
        + [{"kind": "request", "id": r["id"], "title": f"R-{r['id']:04d} {r['hospital']}", "note": f"{r['units']} × {r['blood_group']} {r['component']} · {r['status']}"} for r in rows(
            """SELECT r.id, r.units, r.blood_group, r.component, r.status, h.name AS hospital FROM requests r JOIN hospitals h ON h.id = r.hospital_id
               WHERE h.name LIKE ? OR r.patient_ref LIKE ? OR r.id = ? ORDER BY r.id DESC LIMIT 5""", like, like, number)]
    )
    return jsonify(items=items)
