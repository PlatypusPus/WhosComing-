from fastapi.testclient import TestClient

from app.main import app


def test_backend_starts():
    assert TestClient(app).get("/health").json() == {"status": "ok"}
