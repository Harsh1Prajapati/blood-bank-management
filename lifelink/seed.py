"""Sample data: half a year of a made-up blood bank, always ending today.

Every name is invented and every phone number starts with zeros, so nobody can be called.
"""

import random
from datetime import UTC, datetime, time, timedelta

from werkzeug.security import generate_password_hash

from .db import today as current_day
from .rules import COMPONENTS, choose_bags, eligibility, expiry_date

DAYS = 190
SHARE = {"O+": 32, "B+": 31, "A+": 21, "AB+": 8, "O-": 3, "B-": 2, "A-": 2, "AB-": 1}
CITIES = ("Mumbai", "Thane", "Navi Mumbai", "Pune", "Kalyan", "Nashik")
MEN = "Aarav Rohan Imran Kabir Dev Arjun Nikhil Sameer Vivek Farhan Yash Aditya Kunal Joseph Manav Harpreet Tushar Omkar Rahul Siddharth".split()
WOMEN = "Ananya Meera Zoya Kavya Priya Ishita Fatima Neha Riya Sneha Tanvi Aditi Maria Simran Pooja Lakshmi Shreya Nandini Divya Rukmini".split()
FAMILY = "Kulkarni Shaikh Iyer Patil Fernandes Nair Joshi Khan Deshmukh Rao Mehta Singh Pillai Shah More Das Naik Gupta Bhosale Menon".split()
HOSPITALS = (("Lotus Care Hospital", "Mumbai"), ("Sahyadri Children's Clinic", "Pune"), ("Harbour Trauma Centre", "Navi Mumbai"),
             ("Green Valley Hospital", "Thane"), ("Asha Cancer Institute", "Mumbai"), ("Riverside Maternity Home", "Kalyan"))
REASONS = ("Planned surgery", "Road accident", "Thalassaemia care", "Childbirth", "Cancer treatment", "Dengue", "Severe anaemia", "Dialysis")
CAMPS = (("Campus Donation Day", "City College Hall"), ("Monsoon Blood Drive", "Community Centre"), ("Office Heroes Camp", "Tech Park Tower 2"),
         ("Festival of Giving", "Town Hall"), ("Railway Staff Camp", "Station Club"), ("Winter Reserve Drive", "Sports Complex"))
COMING = (("New Year Donation Drive", "Town Hall", "Mumbai", 5, 80),
          ("College Heroes Camp", "City College Hall", "Thane", 12, 60), ("Rare Group Sunday", "Community Centre", "Pune", 20, 40))


def sample_password(username: str) -> str:
    """admin123, lab123 and so on. They are shown on the login page, so a fast hash is enough."""
    return generate_password_hash(f"{username}123", "pbkdf2:sha256:1000")


def fill(db):
    rnd, today = random.Random(11), current_day()
    start = today - timedelta(days=DAYS)
    add = lambda table, names, found: db.executemany(f"INSERT INTO {table} ({names}) VALUES ({', '.join('?' * len(names.split(',')))})", found)  # noqa: E731
    # Never later than now, also when the day has just begun.
    stamp = lambda d, hour=10: min(datetime.combine(d, time(hour, rnd.randrange(60)), UTC), datetime.now(UTC) - timedelta(minutes=rnd.randrange(4, 55))).isoformat(timespec="seconds")  # noqa: E731

    add("hospitals", "id, name, city, phone", [(i + 1, n, c, f"00000 10{i:03d}") for i, (n, c) in enumerate(HOSPITALS)])

    donors, seen = [], set()
    while len(donors) < 340:
        gender = "Male" if rnd.random() < 0.62 else "Female"
        name = f"{rnd.choice(MEN if gender == 'Male' else WOMEN)} {rnd.choice(FAMILY)}"
        if name in seen:
            continue
        seen.add(name)
        i = len(donors) + 1
        donors.append({
            "id": i, "name": name, "gender": gender, "birth_date": (today - timedelta(days=rnd.randrange(20 * 365, 55 * 365))).isoformat(),
            "blood_group": rnd.choices(list(SHARE), SHARE.values())[0], "phone": f"00000 20{i:03d}", "city": rnd.choices(CITIES, (40, 18, 14, 14, 8, 6))[0],
            "weight_kg": round(rnd.uniform(48, 88)), "deferred_until": None, "deferral_reason": None, "permanent": 0, "last_donation": None,
            "created_at": stamp(start + timedelta(days=rnd.randrange(0, 40))),
        })
    # The sample donor has given before and may give again now.
    donors[0].update(name="Riya Kulkarni", gender="Female", blood_group="O+", city="Mumbai", weight_kg=58)

    camp_days = [start + timedelta(days=15 + 29 * i) for i in range(len(CAMPS))]
    camps = [(i + 1, n, v, CITIES[i % 4], camp_days[i].isoformat(), 25) for i, (n, v) in enumerate(CAMPS)]
    camps += [(len(CAMPS) + i + 1, n, v, c, (today + timedelta(days=d)).isoformat(), t) for i, (n, v, c, d, t) in enumerate(COMING)]

    donations, bags, requests, stock = [], [], [], []

    def donate(donor, day, camp=None):
        clear = rnd.random() > 0.015
        testing = day >= today - timedelta(days=1)
        number = len(donations) + 1
        donor["last_donation"] = day.isoformat()
        if not clear and not testing:
            donor.update(permanent=1, deferral_reason="Please speak to the blood bank counsellor.")
        donations.append((number, donor["id"], camp, day.isoformat(), round(rnd.uniform(12.6, 16.4), 1), "testing" if testing else "passed" if clear else "failed",
                          None if testing or clear else rnd.choice(("Hepatitis B", "Syphilis")), None if testing else (day + timedelta(days=1)).isoformat()))
        if testing or not clear:
            return
        parts = ["Red cells", "Plasma"] + (["Platelets"] if rnd.random() < 0.3 else [])
        for component in parts:
            letter = {"Red cells": "R", "Platelets": "P", "Plasma": "F"}[component]
            bag = {"id": len(bags) + 1, "number": f"LL{day:%y%m}{number:05d}{letter}", "donation_id": number, "blood_group": donor["blood_group"], "component": component,
                   "volume_ml": COMPONENTS[component]["volume"], "collected_on": day.isoformat(), "expires_on": expiry_date(component, day).isoformat(),
                   "status": "available", "request_id": None, "closed_on": None}
            bags.append(bag)
            stock.append(bag)

    def ask(day, group, component, units, urgency, status, hospital=None, wait=0):
        requests.append({"id": len(requests) + 1, "hospital_id": hospital or rnd.randrange(1, len(HOSPITALS) + 1), "patient_ref": f"IP-{rnd.randrange(10000, 99999)}",
                         "blood_group": group, "component": component, "units": units, "urgency": urgency, "needed_by": (day + timedelta(days=wait)).isoformat(),
                         "reason": rnd.choice(REASONS), "status": status, "received_by": None, "created_at": stamp(day, 8), "closed_at": None})
        return requests[-1]

    for offset in range(DAYS + 1):
        day = start + timedelta(days=offset)
        for bag in [b for b in stock if b["expires_on"] < day.isoformat()]:
            bag.update(status="expired", closed_on=bag["expires_on"])
            stock.remove(bag)
        camp = camp_days.index(day) + 1 if day in camp_days else None
        ready = [d for d in donors if eligibility(d, day)["ok"]]
        rnd.shuffle(ready)
        for donor in ready[: rnd.randrange(16, 26) if camp else rnd.choice((0, 1, 1, 2, 2, 3))]:
            if donor["id"] != 1 or offset < DAYS - 130:
                donate(donor, day, camp)
        if offset < 12 or offset >= DAYS - 1:
            continue
        for _ in range(rnd.choice((0, 1, 1, 2, 2, 3))):
            component = rnd.choices(("Red cells", "Platelets", "Plasma"), (62, 23, 15))[0]
            group = rnd.choices(list(SHARE), SHARE.values())[0]
            units = rnd.choices((1, 2, 3, 4), (48, 32, 14, 6))[0]
            chosen = choose_bags(stock, group, component, units, day)
            done = len(chosen) == units
            asked = ask(day, group, component, units, rnd.choices(("Routine", "Urgent", "Emergency"), (60, 30, 10))[0], "issued" if done else "cancelled")
            asked["closed_at"] = (datetime.fromisoformat(asked["created_at"]) + timedelta(minutes=rnd.randrange(25, 480))).isoformat(timespec="seconds")
            if done:
                asked["received_by"] = f"{rnd.choice(MEN + WOMEN)} {rnd.choice(FAMILY)}"
                for bag in chosen:
                    bag.update(status="issued", closed_on=day.isoformat(), request_id=asked["id"])
                    stock.remove(bag)

    for bag in rnd.sample([b for b in bags if b["status"] == "expired" and b["component"] == "Red cells"], 3):
        bag.update(status="discarded")

    yesterday = today - timedelta(days=1)
    ask(today, "O-", "Red cells", 6, "Emergency", "pending", 3)
    ask(today, "B+", "Platelets", 2, "Urgent", "pending", 5, 1)
    ask(yesterday, "A+", "Red cells", 2, "Urgent", "pending", 1, 1)
    ask(yesterday, "AB+", "Plasma", 3, "Routine", "pending", 4, 4)
    ask(today, "O+", "Red cells", 3, "Routine", "pending", 6, 5)
    held = ask(yesterday, "B+", "Red cells", 2, "Urgent", "reserved", 1, 1)
    for bag in choose_bags(stock, "B+", "Red cells", 2, today + timedelta(days=1)):
        bag.update(status="reserved", request_id=held["id"])

    names = "id, name, gender, birth_date, blood_group, phone, city, weight_kg, deferred_until, deferral_reason, permanent, created_at"
    add("donors", names, [[d[k] for k in names.split(", ")] for d in donors])
    add("camps", "id, name, venue, city, day, target", camps)
    add("camp_signups", "camp_id, donor_id", {(c, rnd.randrange(2, 340)) for c in range(7, 10) for _ in range(34 - 3 * c + 12)})
    add("donations", "id, donor_id, camp_id, collected_on, hemoglobin, status, reactive, tested_on", donations)
    add("requests", ", ".join(requests[0]), [list(r.values()) for r in requests])
    add("bags", ", ".join(bags[0]), [list(b.values()) for b in bags])
    add("users", "id, name, username, password_hash, role, hospital_id, donor_id, created_at", [
        (i, name, username, sample_password(username), role, hospital, donor, stamp(start)) for i, name, username, role, hospital, donor in (
            (1, "Anita Rao", "admin", "admin", None, None), (2, "Sameer Joshi", "lab", "staff", None, None),
            (3, "Dr. Maria Fernandes", "hospital", "hospital", 1, None), (4, donors[0]["name"], "donor", "donor", None, 1))])
    add("notices", "text, at", [("O negative stock is low. If you are O negative, please visit us this week.", stamp(yesterday))])
    history(add, requests, donations, today)


def history(add, requests, donations, today):
    """Write the log that this work would have left behind in the last ten days."""
    lines, since = [], (today - timedelta(days=10)).isoformat()
    for r in requests:
        if r["created_at"] < since:
            continue
        lines.append((r["created_at"], "Hospital desk", f"Asked for {r['units']} × {r['blood_group']} {r['component']} ({r['urgency'].lower()})", "request", r["id"]))
        size = f"{r['units']} {'bag' if r['units'] == 1 else 'bags'}"
        if r["status"] == "issued":
            lines.append((r["closed_at"], "Sameer Joshi", f"Cross-match clear. Issued {size} to {r['received_by']}", "request", r["id"]))
        if r["status"] == "reserved":
            lines.append((r["created_at"], "Sameer Joshi", f"Reserved {r['units']} bags", "request", r["id"]))
        if r["status"] == "cancelled":
            lines.append((r["closed_at"], "Sameer Joshi", "Cancelled the request, no matching bags", "request", r["id"]))
    for d in donations:
        if d[3] >= since and d[5] == "passed":
            lines.append((f"{d[7]}T09:30:00+00:00", "Sameer Joshi", "Tests clear. Bags added to stock", "donation", d[0]))
    add("events", "at, who, what, kind, ref_id", sorted(lines))
