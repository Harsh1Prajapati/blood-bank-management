import os
import sqlite3
import tempfile

os.environ["DB_PATH"] = os.path.join(tempfile.mkdtemp(), "test.db")
os.environ["ADMIN_PASSWORD"] = "test-admin"

from app import DB_PATH, app  # noqa: E402

USER = {"username": "asha", "password": "test-user", "email": "asha@example.com", "phone": "0000000000"}


def query(sql):
    with sqlite3.connect(DB_PATH) as conn:
        return conn.execute(sql).fetchall()


def test_donor_is_approved_and_deleted_by_the_admin():
    user, admin = app.test_client(), app.test_client()
    user.post("/signup", data=USER)
    assert query("SELECT password FROM users")[0][0] != USER["password"]

    assert user.post("/login", data={"username": "asha", "password": "wrong"}).status_code == 200
    assert user.post("/login", data=USER).location == "/user_dashboard"
    assert user.get("/user_dashboard").status_code == 200
    donor = {"name": "Asha", "gender": "Female", "blood_group": "O+", "contact": "0000000000", "location": "Mumbai"}
    user.post("/donor_form", data=donor)

    user.post("/approve/donors/1")
    assert query("SELECT approved FROM donors") == [(0,)]

    assert admin.post("/login", data={"username": "admin", "password": "test-admin"}).location == "/admin_dashboard"
    for page in ("admin_dashboard", "admin_users", "admin_donors", "admin_requests", "admin_hospital_requests", "admin_notices"):
        assert admin.get(f"/{page}").status_code == 200
    admin.post("/admin_notices", data={"notice_text": "Camp on Sunday"})
    assert b'notice-message">Camp on Sunday' in user.get("/user_dashboard").data
    admin.post("/approve/donors/1")
    assert query("SELECT approved FROM donors") == [(1,)]
    assert admin.post("/approve/donors/99").status_code == 302

    assert admin.post("/delete/notices/1").location == "/admin_dashboard"
    admin.post("/delete/donors/1")
    assert query("SELECT * FROM donors") == []


def test_pages_need_a_login():
    client = app.test_client()
    for page in ("user_dashboard", "admin_dashboard", "admin_users"):
        assert client.get(f"/{page}").location == "/login"
