"""Blood bank rules without any database or web code, so they are easy to read and test.

Figures follow common Indian blood bank practice. A real centre must check them
against its own licence conditions before use.
"""

from datetime import date, timedelta

GROUPS = ("O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-")

# How long each component keeps, how much is in a bag and where it is stored.
COMPONENTS = {
    "Whole blood": {"days": 35, "volume": 350, "store": "Refrigerator, 2 to 6 °C"},
    "Red cells": {"days": 42, "volume": 280, "store": "Refrigerator, 2 to 6 °C"},
    "Platelets": {"days": 5, "volume": 50, "store": "Agitator, 20 to 24 °C"},
    "Plasma": {"days": 365, "volume": 200, "store": "Freezer, below -30 °C"},
    "Cryoprecipitate": {"days": 365, "volume": 20, "store": "Freezer, below -30 °C"},
}

TESTS = ("HIV", "Hepatitis B", "Hepatitis C", "Syphilis", "Malaria")

MIN_AGE, MAX_AGE = 18, 65
MIN_WEIGHT = 45
MIN_HEMOGLOBIN = 12.5
WAIT_DAYS = {"Male": 90, "Female": 120, "Other": 120}

# Rarer groups come later, so they are kept for the patients who have no other choice.
_KEEP = {"O+": 1, "A+": 1, "B+": 1, "AB+": 0, "A-": 3, "B-": 3, "AB-": 2, "O-": 9}


def _split(group: str) -> tuple[str, str]:
    return group[:-1], group[-1]


def can_receive(patient: str, bag: str, component: str) -> bool:
    """Is a bag of this group safe for this patient?"""
    (p_abo, p_rh), (b_abo, b_rh) = _split(patient), _split(bag)
    if component == "Whole blood":
        return p_abo == b_abo and (p_rh == "+" or b_rh == "-")
    if component == "Red cells":
        return (b_abo == "O" or b_abo == p_abo or p_abo == "AB") and (p_rh == "+" or b_rh == "-")
    # Plasma carries antibodies, so the direction is reversed and Rh does not matter.
    return b_abo == "AB" or b_abo == p_abo or p_abo == "O"


def donor_groups(patient: str, component: str = "Red cells") -> list[str]:
    """Groups this patient can receive, best choice first."""
    fits = [g for g in GROUPS if can_receive(patient, g, component)]
    return sorted(fits, key=lambda g: (g != patient, _split(g)[0] != _split(patient)[0], _KEEP[g]))


def expiry_date(component: str, collected: date) -> date:
    return collected + timedelta(days=COMPONENTS[component]["days"])


def age_on(birth: date, day: date) -> int:
    return day.year - birth.year - ((day.month, day.day) < (birth.month, birth.day))


def eligibility(donor: dict, today: date, hemoglobin: float | None = None) -> dict:
    """Can this person donate today? If not, say why and from when they can."""
    reasons, wait_until = [], None
    if donor.get("permanent"):
        return {"ok": False, "reasons": [donor.get("deferral_reason") or "Cannot donate for medical reasons."], "next_date": None}

    age = age_on(date.fromisoformat(donor["birth_date"]), today)
    if age < MIN_AGE:
        reasons.append(f"Donors must be at least {MIN_AGE} years old.")
    elif age > MAX_AGE:
        reasons.append(f"Donors can be at most {MAX_AGE} years old.")
    if donor.get("weight_kg") and donor["weight_kg"] < MIN_WEIGHT:
        reasons.append(f"Weight must be at least {MIN_WEIGHT} kg.")
    if hemoglobin is not None and hemoglobin < MIN_HEMOGLOBIN:
        reasons.append(f"Haemoglobin must be at least {MIN_HEMOGLOBIN} g/dL.")
    fixed = not reasons

    if donor.get("deferred_until"):
        until = date.fromisoformat(donor["deferred_until"])
        if until > today:
            wait_until = until
            reasons.append(donor.get("deferral_reason") or "Asked to wait.")
    if donor.get("last_donation"):
        gap = WAIT_DAYS.get(donor.get("gender"), 120)
        until = date.fromisoformat(donor["last_donation"]) + timedelta(days=gap)
        if until > today:
            wait_until = max(until, wait_until or until)
            reasons.append(f"{gap} days are needed between two donations.")
    return {"ok": not reasons, "reasons": reasons, "next_date": wait_until.isoformat() if wait_until and fixed else None}


def choose_bags(bags: list[dict], patient: str, component: str, units: int, needed_by: date) -> list[dict]:
    """Pick bags for a request: best matching group first, then the bag that expires soonest."""
    order = {g: i for i, g in enumerate(donor_groups(patient, component))}
    usable = [
        b for b in bags
        if b["component"] == component and b["blood_group"] in order and date.fromisoformat(b["expires_on"]) >= needed_by
    ]
    usable.sort(key=lambda b: (order[b["blood_group"]], b["expires_on"], b["id"]))
    return usable[:units]
