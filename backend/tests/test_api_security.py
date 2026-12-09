"""ЛР 9: аутентификация (JWT) и авторизация (роли и владение ресурсом) на уровне HTTP."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from tests.test_api import authorization, client, register  # noqa: F401 — фикстура client

PASSWORD = "solar-test-password"
PANEL = {
    "slug": "test-panel", "name": "Панель 450", "manufacturer": "Test",
    "power_w": 450, "width_mm": 1134, "height_mm": 1762, "price": 9900,
}


@pytest.fixture
def accounts(client: TestClient) -> dict[str, dict]:
    """Первый аккаунт в пустой базе — администратор, остальные — роль user."""
    return {name: register(client, f"{name}@example.com") for name in ("admin", "alice", "bob")}


def assert_error(response, status: int, code: str) -> dict:
    assert response.status_code == status, response.text
    assert response.json()["error"]["code"] == code
    return response.json()["error"]


def test_register_and_login_issue_jwt_with_user_id_and_role(client: TestClient, accounts) -> None:
    registered = client.post(
        "/api/v1/auth/register", json={"email": "new@example.com", "password": PASSWORD}
    )
    assert registered.status_code == 201
    user = registered.json()["user"]
    assert user["role"] == "user" and user["email"] == "new@example.com"
    assert "password" not in registered.text and "hashed_password" not in registered.text

    login = client.post("/api/v1/auth/login", json={"email": "new@example.com", "password": PASSWORD})
    assert login.status_code == 200
    body = login.json()
    assert body["token_type"] == "bearer" and body["expires_in"] == settings.jwt_ttl
    claims = jwt.decode(body["access_token"], settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    assert claims["userId"] == claims["sub"] == user["id"]
    assert claims["role"] == "user"
    assert claims["exp"] - claims["iat"] == settings.jwt_ttl
    assert PASSWORD not in str(claims)

    admin_claims = jwt.decode(
        accounts["admin"]["access_token"], settings.jwt_secret, algorithms=[settings.jwt_algorithm]
    )
    assert admin_claims["role"] == "admin"


def test_wrong_password_and_unknown_email_get_the_same_401(client: TestClient, accounts) -> None:
    wrong = client.post("/api/v1/auth/login", json={"email": "alice@example.com", "password": "wrong-password"})
    unknown = client.post("/api/v1/auth/login", json={"email": "ghost@example.com", "password": PASSWORD})
    assert assert_error(wrong, 401, "UNAUTHORIZED")["message"] == assert_error(unknown, 401, "UNAUTHORIZED")["message"]
    assert wrong.headers["www-authenticate"] == "Bearer"


def _token(secret: str, *, expires_in: timedelta, user_id: str, role: str = "user") -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": user_id, "userId": user_id, "role": role, "iat": now, "exp": now + expires_in, "type": "access"}
    return jwt.encode(payload, secret, algorithm="HS256")


def test_protected_endpoint_requires_a_valid_token(client: TestClient, accounts) -> None:
    alice_id = accounts["alice"]["user"]["id"]
    assert_error(client.get("/api/v1/projects"), 401, "UNAUTHORIZED")
    for token in (
        "invalid.token",
        _token("another-secret-that-is-at-least-32-characters", expires_in=timedelta(hours=1), user_id=alice_id),
        _token(settings.jwt_secret, expires_in=timedelta(seconds=-5), user_id=alice_id),
    ):
        response = client.get("/api/v1/projects", headers={"Authorization": f"Bearer {token}"})
        assert_error(response, 401, "UNAUTHORIZED")

    valid = _token(settings.jwt_secret, expires_in=timedelta(hours=1), user_id=alice_id)
    assert client.get("/api/v1/projects", headers={"Authorization": f"Bearer {valid}"}).status_code == 200


def test_public_endpoints_work_without_token(client: TestClient) -> None:
    assert client.get("/api/v1/health").status_code == 200
    assert client.get("/api/v1/reference/system-types").status_code == 200
    assert client.get("/api/v1/equipment/panels").status_code == 200


def test_admin_operations_are_forbidden_for_user_role(client: TestClient, accounts) -> None:
    as_user = client.post("/api/v1/admin/panels", json=PANEL, headers=authorization(accounts["alice"]))
    assert_error(as_user, 403, "FORBIDDEN")
    assert_error(client.get("/api/v1/admin/stats", headers=authorization(accounts["alice"])), 403, "FORBIDDEN")

    as_admin = client.post("/api/v1/admin/panels", json=PANEL, headers=authorization(accounts["admin"]))
    assert as_admin.status_code == 201


def test_foreign_resource_is_forbidden_but_admin_may_open_it(client: TestClient, accounts) -> None:
    alice, bob, admin = (authorization(accounts[name]) for name in ("alice", "bob", "admin"))
    project = client.post("/api/v1/projects", json={"title": "Дом Алисы", "input_data": {}}, headers=alice)
    uri = project.headers["location"]

    assert_error(client.get(uri, headers=bob), 403, "FORBIDDEN")
    assert_error(client.put(uri, json={"title": "Чужое", "input_data": {}}, headers=bob), 403, "FORBIDDEN")
    assert_error(client.delete(uri, headers=bob), 403, "FORBIDDEN")
    offer = client.post("/api/v1/offers", json={"project_id": project.json()["id"]}, headers=bob)
    assert_error(offer, 403, "FORBIDDEN")

    assert client.get(uri, headers=admin).json()["title"] == "Дом Алисы"
    assert client.get(uri, headers=alice).status_code == 200
