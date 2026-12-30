import pytest

from lifelink import auth, create_app
from lifelink.db import insert, today


@pytest.fixture
def app(tmp_path):
    app = create_app(TESTING=True, DEMO=False, HASH_METHOD="pbkdf2:sha256:1000", DATABASE=str(tmp_path / "test.db"))
    with app.app_context():
        for i, city in ((1, "Mumbai"), (2, "Pune")):
            insert("hospitals", id=i, name=f"Hospital {i}", city=city, phone="00000 00001")
        for name, role, link in (("Admin", "admin", {}), ("Lab", "staff", {}), ("One", "hospital", {"hospital_id": 1}), ("Two", "hospital", {"hospital_id": 2})):
            auth.add_user(name, f"{name.lower()}@test.example", "long-password", role, **link)
        insert("camps", id=1, name="Camp", venue="Hall", city="Pune", day=today().isoformat(), target=20)
    return app


@pytest.fixture
def login(app):
    def enter(name: str):
        client = app.test_client()
        reply = client.post("/api/auth/login", json={"email": f"{name}@test.example", "password": "long-password"})
        assert reply.status_code == 200, reply.json
        return client
    return enter


@pytest.fixture
def donor():
    def make(number=1, group="O+", **changes):
        return {"name": f"Donor {number}", "gender": "Male", "birth_date": "1995-05-05", "blood_group": group,
                "phone": f"00000 {number:05d}", "city": "Pune", "weight_kg": 70} | changes
    return make


@pytest.fixture
def give(donor):
    """Register a donor, collect blood and enter clear results."""
    def run(staff, number=1, group="O+", reactive=()):
        donor_id = staff.post("/api/donors", json=donor(number, group)).json["id"]
        reply = staff.post("/api/donations", json={"donor_id": donor_id, "hemoglobin": 14.1})
        assert reply.status_code == 201, reply.json
        return donor_id, staff.post(f"/api/donations/{reply.json['id']}/results", json={"reactive": list(reactive)}).json
    return run
