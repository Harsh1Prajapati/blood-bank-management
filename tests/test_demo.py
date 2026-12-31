import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest

from lifelink import create_app, demo


@pytest.fixture
def visit(tmp_path, monkeypatch):
    """A visitor whose browser keeps the copy, like the real website does."""
    monkeypatch.setattr(demo, "FOLDER", tmp_path / "copies")
    app = create_app(TESTING=True, DEMO=True)
    client = app.test_client()

    class Visitor:
        def __init__(self):
            self.name, self.version, self.data = str(uuid.uuid4()), 0, None

        def look(self):
            return app.test_client().get("/api/public/overview", headers={"X-Workspace": self.name, "X-Version": "0"}).status_code

        def call(self, method, path, **body):
            reply = client.open(path, method=method, json=body or None, headers={"X-Workspace": self.name, "X-Version": str(self.version)})
            if reply.is_json and isinstance(reply.json, dict) and "_copy" in reply.json:
                self.version, self.data = reply.json["_copy"]["version"], reply.json["_copy"]["data"]
            return reply

    return Visitor


def test_every_visitor_has_a_private_copy(visit):
    first, second = visit(), visit()
    first.call("POST", "/api/demo/start", role="admin")
    first.call("POST", "/api/notices", text="Only for me")
    assert first.call("GET", "/api/public/overview").json["notice"]["text"] == "Only for me"
    assert second.call("GET", "/api/public/overview").json["notice"]["text"] != "Only for me"


def test_another_server_continues_from_the_browser_copy(visit):
    visitor = visit()
    visitor.call("POST", "/api/demo/start", role="admin")
    visitor.call("POST", "/api/notices", text="Still here")
    for file in demo.FOLDER.iterdir():
        file.unlink()
    reply = visitor.call("GET", "/api/settings")
    assert reply.status_code == 409 and reply.json["code"] == "restore"
    assert visitor.call("POST", "/api/demo/restore", data=visitor.data).json == {"version": visitor.version}
    assert visitor.call("GET", "/api/settings").json["notice"] == "Still here"


def test_a_page_that_asks_for_many_things_at_once(visit):
    visitor = visit()
    with ThreadPoolExecutor(8) as pool:
        replies = list(pool.map(lambda _: visitor.look(), range(16)))
    assert replies == [200] * 16


def test_a_broken_copy_is_refused(visit):
    visitor = visit()
    for data in ("", "not base64", "aGVsbG8="):
        assert visitor.call("POST", "/api/demo/restore", data=data).json["code"] == "reset"


def test_every_sample_role_opens_its_first_page(visit):
    for role, page in (("admin", "/api/dashboard"), ("staff", "/api/donations"), ("hospital", "/api/requests"), ("donor", "/api/me/donor")):
        visitor = visit()
        assert visitor.call("POST", "/api/demo/start", role=role).status_code == 200
        assert visitor.call("GET", page).status_code == 200


def test_the_sample_logins_work(visit):
    for username, role in (("admin", "admin"), ("lab", "staff"), ("hospital", "hospital"), ("donor", "donor")):
        visitor = visit()
        assert visitor.call("POST", "/api/auth/login", username=username, password="wrong").status_code == 401
        assert visitor.call("POST", "/api/auth/login", username=username, password=f"{username}123").json["user"]["role"] == role


def test_sample_data_is_consistent(visit):
    visitor = visit()
    visitor.call("POST", "/api/demo/start", role="admin")
    for item in visitor.call("GET", "/api/requests?status=issued").json["items"]:
        assert item["bags"] == item["units"] and item["received_by"]
    assert any(s["status"] == "low" for s in visitor.call("GET", "/api/dashboard").json["stock"])


def test_the_website_itself_needs_no_copy(visit):
    visitor = visit()
    visitor.call("POST", "/api/demo/start", role="admin")
    visitor.name = "none"
    assert visitor.call("GET", "/app/stock").status_code in (200, 503)


def test_requests_without_a_workspace_are_refused(visit):
    visitor = visit()
    visitor.name = "../../etc"
    assert visitor.call("GET", "/api/public/overview").status_code == 400
