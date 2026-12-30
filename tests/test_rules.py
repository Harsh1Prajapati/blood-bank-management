from datetime import date, timedelta

import pytest

from lifelink.rules import GROUPS, can_receive, choose_bags, donor_groups, eligibility

TODAY = date(2026, 6, 15)
DONOR = {"gender": "Male", "birth_date": "1990-01-01", "weight_kg": 70, "permanent": 0}


@pytest.mark.parametrize(("patient", "component", "expected"), [
    ("O-", "Red cells", {"O-"}),
    ("O+", "Red cells", {"O+", "O-"}),
    ("A-", "Red cells", {"A-", "O-"}),
    ("B+", "Red cells", {"B+", "B-", "O+", "O-"}),
    ("AB+", "Red cells", set(GROUPS)),
    ("AB-", "Red cells", {"AB-", "A-", "B-", "O-"}),
    ("O+", "Plasma", set(GROUPS)),
    ("A+", "Plasma", {"A+", "A-", "AB+", "AB-"}),
    ("AB+", "Plasma", {"AB+", "AB-"}),
    ("AB+", "Whole blood", {"AB+", "AB-"}),
    ("O-", "Whole blood", {"O-"}),
])
def test_who_can_receive_what(patient, component, expected):
    assert {g for g in GROUPS if can_receive(patient, g, component)} == expected


def test_the_same_group_is_first_and_o_negative_is_kept_for_last():
    for group in GROUPS:
        order = donor_groups(group)
        assert order[0] == group
        if group != "O-":
            assert order[-1] == "O-"


def bag(number, group, days, component="Red cells"):
    return {"id": number, "blood_group": group, "component": component, "expires_on": (TODAY + timedelta(days=days)).isoformat()}


def test_bags_that_expire_soonest_go_first():
    stock = [bag(1, "A+", 30), bag(2, "A+", 4), bag(3, "O-", 1), bag(4, "O+", 2), bag(5, "B+", 1), bag(6, "A+", 9, "Plasma")]
    assert [b["id"] for b in choose_bags(stock, "A+", "Red cells", 4, TODAY)] == [2, 1, 4, 3]


def test_a_bag_must_last_until_the_day_it_is_needed():
    assert choose_bags([bag(1, "A+", 3)], "A+", "Red cells", 1, TODAY + timedelta(days=4)) == []


@pytest.mark.parametrize(("changes", "hemoglobin", "ok"), [
    ({}, 13, True),
    ({}, 12.4, False),
    ({"birth_date": "2008-06-15"}, None, True),
    ({"birth_date": "2008-06-16"}, None, False),
    ({"birth_date": "1960-06-15"}, None, False),
    ({"weight_kg": 44}, None, False),
    ({"last_donation": (TODAY - timedelta(days=90)).isoformat()}, None, True),
    ({"last_donation": (TODAY - timedelta(days=89)).isoformat()}, None, False),
    ({"gender": "Female", "last_donation": (TODAY - timedelta(days=100)).isoformat()}, None, False),
    ({"deferred_until": (TODAY + timedelta(days=1)).isoformat()}, None, False),
    ({"permanent": 1}, None, False),
])
def test_who_can_donate(changes, hemoglobin, ok):
    assert eligibility(DONOR | changes, TODAY, hemoglobin)["ok"] is ok


def test_the_next_date_is_the_latest_of_all_waiting_times():
    donor = DONOR | {"last_donation": "2026-06-01", "deferred_until": "2026-07-01"}
    assert eligibility(donor, TODAY)["next_date"] == "2026-08-30"
