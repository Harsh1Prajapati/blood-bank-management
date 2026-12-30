"""Stock figures used by several pages."""

from datetime import timedelta

from .db import get_db, rows, today, value
from .rules import GROUPS

ALERT_DAYS = 7


def expire_old():
    """Bags past their date leave the stock, also when they were reserved."""
    get_db().execute(
        """UPDATE bags SET status = 'expired', closed_on = expires_on, request_id = NULL
           WHERE status IN ('available', 'reserved') AND expires_on < ?""", (today().isoformat(),))
    get_db().execute(
        """UPDATE requests SET status = 'pending' WHERE status = 'reserved'
           AND units > (SELECT COUNT(*) FROM bags WHERE request_id = requests.id)""")


def minimums() -> dict[str, int]:
    return {g: int(value("SELECT value FROM meta WHERE key = ?", f"minimum {g}") or 0) for g in GROUPS}


def by_group(component: str = "Red cells") -> list[dict]:
    """Stock, need and days left for every blood group."""
    expire_old()
    day = today()
    soon, month = (day + timedelta(days=ALERT_DAYS)).isoformat(), (day - timedelta(days=30)).isoformat()
    found = {r["blood_group"]: r for r in rows(
        """SELECT blood_group,
                  SUM(status = 'available') AS available,
                  SUM(status = 'reserved') AS reserved,
                  SUM(status = 'available' AND expires_on <= ?) AS expiring,
                  SUM(status = 'issued' AND closed_on >= ?) AS used
           FROM bags WHERE component = ? GROUP BY blood_group""", soon, month, component)}
    low = minimums()
    result = []
    for group in GROUPS:
        r = found.get(group, {"available": 0, "reserved": 0, "expiring": 0, "used": 0})
        per_day = r["used"] / 30
        result.append({
            "group": group, "available": r["available"], "reserved": r["reserved"], "expiring": r["expiring"],
            "minimum": low[group], "days_left": round(r["available"] / per_day, 1) if per_day else None,
            "status": "empty" if not r["available"] else "low" if r["available"] < low[group] else "good",
        })
    return result


def page(sql: str, args: list, order: str, number: int, size: int = 25) -> dict:
    """One page of a list, with the total."""
    total = value(f"SELECT COUNT(*) FROM ({sql})", *args)
    items = rows(f"{sql} ORDER BY {order} LIMIT ? OFFSET ?", *args, size, (number - 1) * size)
    return {"items": items, "total": total, "page": number, "pages": max(1, -(-total // size))}
