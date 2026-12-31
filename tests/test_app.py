import os
import subprocess
import sys
from datetime import timedelta
from pathlib import Path

from lifelink.db import get_db, today, value


def ask(client, **changes):
    body = {"patient_ref": "IP-1", "blood_group": "O+", "component": "Red cells", "units": 1, "urgency": "Urgent", "needed_by": today().isoformat()}
    return client.post("/api/requests", json=body | changes)


def test_blood_from_donor_to_patient(login, give):
    lab, hospital = login("lab"), login("one")
    donor_id, result = give(lab)
    assert result["status"] == "passed" and len(result["bags"]) == 3

    request_id = ask(hospital).json["id"]
    assert [b["blood_group"] for b in lab.get(f"/api/requests/{request_id}").json["suggested"]] == ["O+"]
    assert lab.post(f"/api/requests/{request_id}/issue", json={"crossmatch": True, "received_by": "Nurse"}).status_code == 409
    assert lab.post(f"/api/requests/{request_id}/reserve").json == {"reserved": 1, "complete": True}
    assert lab.post(f"/api/requests/{request_id}/issue", json={"received_by": "Nurse"}).status_code == 422
    assert lab.post(f"/api/requests/{request_id}/issue", json={"crossmatch": True, "received_by": "Nurse"}).status_code == 200

    shown = hospital.get(f"/api/requests/{request_id}").json
    assert shown["request"]["status"] == "issued"
    path = lab.get(f"/api/bags/{shown['bags'][0]['id']}").json["steps"]
    assert path[0]["text"].startswith("Collected from Donor 1") and "received by Nurse" in path[-1]["text"]
    assert lab.get(f"/api/donors/{donor_id}").json["history"][0]["used"] == 1


def test_reactive_blood_never_reaches_the_stock(login, give):
    lab = login("lab")
    donor_id, result = give(lab, reactive=["Hepatitis B"])
    assert result == {"status": "failed", "bags": []}
    assert lab.get("/api/bags").json["total"] == 0
    assert lab.get(f"/api/donors/{donor_id}").json["donor"]["eligibility"]["ok"] is False
    assert "Hepatitis" not in login("admin").get("/api/audit").get_data(as_text=True)


def test_results_are_entered_once_and_completely(login, donor):
    lab = login("lab")
    donor_id = lab.post("/api/donors", json=donor()).json["id"]
    donation = lab.post("/api/donations", json={"donor_id": donor_id, "hemoglobin": 14}).json["id"]
    assert lab.post(f"/api/donations/{donation}/results", json={}).status_code == 422
    assert lab.post(f"/api/donations/{donation}/results", json={"reactive": ["Flu"]}).status_code == 422
    assert lab.post(f"/api/donations/{donation}/results", json={"reactive": []}).status_code == 200
    assert lab.post(f"/api/donations/{donation}/results", json={"reactive": []}).status_code == 409


def test_a_donor_has_to_wait_after_donating(login, give):
    lab = login("lab")
    donor_id, _ = give(lab)
    reply = lab.post("/api/donations", json={"donor_id": donor_id, "hemoglobin": 14})
    assert reply.status_code == 409 and "90 days" in reply.json["error"]


def test_a_part_of_a_request_can_be_reserved(login, give):
    lab, hospital = login("lab"), login("one")
    give(lab, 1, "O-")
    request_id = ask(hospital, units=2).json["id"]
    assert lab.post(f"/api/requests/{request_id}/reserve").json == {"reserved": 1, "complete": False}
    assert lab.post(f"/api/requests/{request_id}/reserve").status_code == 409
    give(lab, 2, "O+")
    assert lab.post(f"/api/requests/{request_id}/reserve").json == {"reserved": 1, "complete": True}


def test_two_requests_never_get_the_same_bag(login, give):
    lab, hospital = login("lab"), login("one")
    give(lab)
    first, second = ask(hospital).json["id"], ask(hospital).json["id"]
    assert lab.post(f"/api/requests/{first}/reserve").status_code == 200
    assert lab.post(f"/api/requests/{second}/reserve").status_code == 409
    assert hospital.post(f"/api/requests/{first}/cancel").status_code == 200
    assert lab.post(f"/api/requests/{second}/reserve").status_code == 200


def test_expired_bags_leave_the_stock_and_the_request(app, login, give):
    lab, hospital = login("lab"), login("one")
    give(lab)
    request_id = ask(hospital).json["id"]
    lab.post(f"/api/requests/{request_id}/reserve")
    with app.app_context():
        get_db().execute("UPDATE bags SET expires_on = ? WHERE component = 'Red cells'", ((today() - timedelta(days=1)).isoformat(),))
    shown = lab.get(f"/api/requests/{request_id}").json
    assert shown["request"]["status"] == "pending" and shown["bags"] == []
    assert lab.get("/api/bags?status=expired").json["total"] == 1


def test_short_stock_lists_donors_who_can_give_today(login, donor, give):
    lab, hospital = login("lab"), login("one")
    ready = lab.post("/api/donors", json=donor(1, "O-")).json["id"]
    lab.post("/api/donors", json=donor(2, "B+"))
    give(lab, 3, "O-")
    request_id = ask(hospital, blood_group="O-", units=3).json["id"]
    assert [d["id"] for d in lab.get(f"/api/requests/{request_id}").json["donors"]] == [ready]


def test_hospitals_see_only_their_own_requests(login):
    one, two = login("one"), login("two")
    request_id = ask(one).json["id"]
    assert two.get("/api/requests").json["total"] == 0
    assert two.get(f"/api/requests/{request_id}").status_code == 404
    assert two.post(f"/api/requests/{request_id}/cancel").status_code == 404
    assert ask(two, hospital_id=1).status_code == 201
    assert one.get("/api/requests").json["total"] == 1


def test_every_address_checks_the_role(app, login):
    guest, hospital, lab = app.test_client(), login("one"), login("lab")
    for path in ("dashboard", "bags", "donors", "donations", "requests", "camps", "reports", "audit", "settings", "me/donor", "search", "reports/stock.csv"):
        assert guest.get(f"/api/{path}").status_code == 401, path
    for path in ("dashboard", "bags", "donors", "donations", "reports", "audit", "settings", "me/donor", "search"):
        assert hospital.get(f"/api/{path}").status_code == 403, path
    for path in ("audit", "settings"):
        assert lab.get(f"/api/{path}").status_code == 403, path
    assert guest.get("/api/unknown").status_code == 404


def test_signup_login_and_logout(app, donor):
    client = app.test_client()
    body = donor(username="Asha.K", password="long-password")
    assert client.post("/api/auth/signup", json=body | {"password": "short"}).json["fields"] == {"password": "Use at least 8 characters."}
    assert client.post("/api/auth/signup", json=body).status_code == 201
    assert client.get("/api/me/donor").json["donor"]["name"] == "Donor 1"
    assert client.post("/api/auth/signup", json=body).status_code == 422
    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").json["user"] is None
    with app.app_context():
        assert "long-password" not in value("SELECT password_hash FROM users WHERE role = 'donor'")
        assert value("SELECT COUNT(*) FROM sessions") == 0


def test_user_ids_are_simple_and_unique(login):
    admin = login("admin")
    new = {"name": "Ravi", "role": "staff", "password": "long-password"}
    for username in ("ab", "with space", "ravi@mail.example", "x" * 31, ""):
        assert set(admin.post("/api/users", json=new | {"username": username}).json["fields"]) == {"username"}, username
    assert admin.post("/api/users", json=new | {"username": "Ravi.1"}).status_code == 201
    assert admin.post("/api/users", json=new | {"username": "RAVI.1"}).json["fields"] == {"username": "This user ID is already taken."}
    assert "ravi.1" in [u["username"] for u in admin.get("/api/settings").json["users"]]


def test_too_many_wrong_passwords(app):
    client = app.test_client()
    tries = [client.post("/api/auth/login", json={"username": "admin", "password": "wrong"}).status_code for _ in range(6)]
    assert tries == [401] * 5 + [429]
    assert client.post("/api/auth/login", json={"username": "admin", "password": "long-password"}).status_code == 429


def test_switching_off_an_account_ends_its_session(login):
    admin, lab = login("admin"), login("lab")
    user_id = next(u["id"] for u in admin.get("/api/settings").json["users"] if u["name"] == "Lab")
    assert admin.post(f"/api/users/{user_id}/active", json={"active": False}).status_code == 200
    assert lab.get("/api/dashboard").status_code == 401


def test_exported_files_cannot_run_formulas(login):
    lab, hospital = login("lab"), login("one")
    ask(hospital, patient_ref="=1+1")
    assert "'=1+1" in lab.get("/api/reports/requests.csv").get_data(as_text=True)


def test_camps_and_reports(login, app, donor):
    lab, person = login("lab"), app.test_client()
    person.post("/api/auth/signup", json=donor(username="donor1", password="long-password"))
    assert person.post("/api/camps/1/join").json == {"joined": True}
    assert person.get("/api/camps").json["upcoming"][0]["signups"] == 1
    assert person.post("/api/camps/1/join").json == {"joined": False}
    assert len(lab.get("/api/reports?months=12").json["months"]) == 12


def test_two_server_processes_can_start_together(tmp_path):
    start = "from wsgi import app; print(app.test_client().get('/api/health').status_code)"
    env = os.environ | {"DATABASE_PATH": str(tmp_path / "new.db"), "ADMIN_USERNAME": "admin",
                        "ADMIN_PASSWORD": "only-for-this-test", "DEMO_MODE": "0"}
    root = Path(__file__).resolve().parent.parent
    started = [subprocess.Popen([sys.executable, "-c", start], cwd=root, env=env, stdout=subprocess.PIPE, text=True) for _ in range(3)]
    assert [process.communicate(timeout=60)[0].strip() for process in started] == ["200"] * 3
