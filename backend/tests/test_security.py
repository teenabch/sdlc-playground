"""Spec R12 and D12: only this computer, and no other website, can use the API."""


def test_foreign_host_is_refused(client):
    reply = client.get("/api/meta", headers={"host": "evil.example"})
    assert reply.status_code == 400


def test_local_hosts_are_accepted(client):
    for host in ("localhost", "localhost:8765", "127.0.0.1", "127.0.0.1:5173"):
        assert client.get("/api/meta", headers={"host": host}).status_code == 200, host


def test_cross_origin_request_gets_no_cors_headers(client):
    reply = client.get("/api/meta", headers={"origin": "http://evil.example"})
    assert not [h for h in reply.headers if h.lower().startswith("access-control-")]


def test_cross_origin_preflight_is_not_approved(client):
    reply = client.options(
        "/api/meta",
        headers={
            "origin": "http://evil.example",
            "access-control-request-method": "POST",
            "access-control-request-headers": "content-type",
        },
    )
    assert "access-control-allow-origin" not in reply.headers


def test_text_plain_body_gets_415(client):
    reply = client.post("/api/meta", content="hello", headers={"content-type": "text/plain"})
    assert reply.status_code == 415


def test_form_body_gets_415(client):
    reply = client.post("/api/meta", data={"a": "b"})
    assert reply.status_code == 415


def test_body_without_content_type_gets_415(client):
    reply = client.post("/api/meta", content=b"{}")
    assert reply.status_code == 415


def test_json_body_passes_the_check(client):
    # No POST route on /meta, so getting past the check means 405, not 415.
    reply = client.post("/api/meta", json={})
    assert reply.status_code == 405


def test_test_reset_does_not_exist_without_accountable_test(client):
    assert client.post("/api/test/reset", json={"data": "empty"}).status_code == 404


def test_test_reset_works_with_accountable_test(monkeypatch):
    from fastapi.testclient import TestClient

    from accountable.main import create_app

    monkeypatch.setenv("ACCOUNTABLE_TEST", "1")
    with TestClient(create_app(), base_url="http://localhost") as c:
        assert c.post("/api/test/reset", json={"data": "empty"}).json()["deals"] == 0
        assert c.post("/api/test/reset", json={"data": "sample"}).json()["deals"] == 60
        assert c.post("/api/test/reset", json={"data": "nonsense"}).status_code == 422
