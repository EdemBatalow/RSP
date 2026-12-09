"""HTTP-контракт после разделения API, сервисов и репозиториев.

База каждого теста живёт только в памяти; startup основной базы не запускается.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.session import Base, get_db
from app.main import app


@pytest.fixture
def client() -> Iterator[TestClient]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)

    def isolated_db() -> Iterator[Session]:
        with factory() as session:
            yield session

    previous = app.dependency_overrides.copy()
    app.dependency_overrides[get_db] = isolated_db
    # Без `with TestClient(...)` lifespan не обращается к локальной solarcalc.db.
    test_client = TestClient(app)
    try:
        yield test_client
    finally:
        test_client.close()
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous)
        engine.dispose()


def register(client: TestClient, email: str) -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "solar-test-password", "full_name": "Тест"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def authorization(account: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {account['access_token']}"}


def test_authentication_and_registration_conflict(client: TestClient) -> None:
    account = register(client, "owner@example.com")
    assert account["token_type"] == "bearer"
    assert account["user"]["is_admin"] is True
    assert "hashed_password" not in account["user"]

    duplicate = client.post(
        "/api/v1/auth/register",
        json={"email": "OWNER@example.com", "password": "solar-test-password"},
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "CONFLICT"

    login = client.post(
        "/api/v1/auth/login",
        json={"email": "OWNER@example.com", "password": "solar-test-password"},
    )
    assert login.status_code == 200
    me = client.get("/api/v1/auth/me", headers=authorization(login.json()))
    assert me.status_code == 200
    assert me.json()["id"] == account["user"]["id"]

    wrong_password = client.post(
        "/api/v1/auth/login",
        json={"email": "owner@example.com", "password": "incorrect"},
    )
    assert wrong_password.status_code == 401


def test_protected_routes_distinguish_missing_identity_and_missing_rights(
    client: TestClient,
) -> None:
    assert client.get("/api/v1/projects").status_code == 401
    invalid_token = client.get(
        "/api/v1/projects", headers={"Authorization": "Bearer invalid-token"}
    )
    assert invalid_token.status_code == 401

    admin = register(client, "admin@example.com")
    user = register(client, "user@example.com")
    assert user["user"]["is_admin"] is False
    assert client.get("/api/v1/admin/stats", headers=authorization(admin)).status_code == 200
    forbidden = client.get("/api/v1/admin/stats", headers=authorization(user))
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "FORBIDDEN"


def test_project_lifecycle_and_owner_isolation(client: TestClient) -> None:
    owner_headers = authorization(register(client, "owner@example.com"))
    stranger_headers = authorization(register(client, "stranger@example.com"))
    payload = {
        "title": "Первоначальное название",
        "input_data": {"manual_daily_kwh": 10},
        "calculation_result": {"array": {"power_kw": 4.5}},
    }
    created = client.post("/api/v1/projects", json=payload, headers=owner_headers)
    assert created.status_code == 201
    project = created.json()
    uri = f"/api/v1/projects/{project['id']}"

    listing = client.get("/api/v1/projects", headers=owner_headers)
    assert listing.status_code == 200
    assert listing.json()[0]["array_power_kw"] == 4.5
    assert client.get("/api/v1/projects", headers=stranger_headers).json() == []

    assert client.get(uri, headers=stranger_headers).status_code == 404
    assert client.patch(uri, json={"title": "Чужое"}, headers=stranger_headers).status_code == 404
    assert client.delete(uri, headers=stranger_headers).status_code == 404

    patched = client.patch(uri, json={"title": "Дом в Симферополе"}, headers=owner_headers)
    assert patched.status_code == 200
    assert patched.json()["title"] == "Дом в Симферополе"
    assert patched.json()["input_data"] == payload["input_data"]
    assert patched.json()["calculation_result"] == payload["calculation_result"]

    duplicate = client.post(f"{uri}/duplicate", headers=owner_headers)
    assert duplicate.status_code == 200
    assert duplicate.json()["id"] != project["id"]
    assert duplicate.json()["input_data"] == payload["input_data"]
    assert duplicate.json()["title"].endswith(" — копия")

    deleted = client.delete(uri, headers=owner_headers)
    assert deleted.status_code == 204
    assert deleted.content == b""
    assert client.get(uri, headers=owner_headers).status_code == 404
    assert client.delete(uri, headers=owner_headers).status_code == 404


def test_validation_error_keeps_the_documented_shape(client: TestClient) -> None:
    response = client.post(
        "/api/v1/auth/register", json={"email": "invalid", "password": "short"}
    )
    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert {item["field"] for item in error["details"]} == {"email", "password"}
    assert error["requestId"] == response.headers["x-request-id"]


def test_offer_lifecycle_and_project_crud(client: TestClient) -> None:
    headers = authorization(register(client, "offers@example.com"))

    created = client.post("/api/v1/projects", json={"title": "Без расчёта", "input_data": {}}, headers=headers)
    assert created.status_code == 201
    empty_id = created.json()["id"]
    assert created.headers["location"] == f"/api/v1/projects/{empty_id}"

    # Бизнес-правило: без расчёта предложение не выдаётся.
    assert client.post("/api/v1/offers", json={"project_id": empty_id}, headers=headers).status_code == 400

    project = client.post(
        "/api/v1/projects",
        json={"title": "С расчётом", "input_data": {}, "calculation_result": {"budget": {"total": 450042}}},
        headers=headers,
    ).json()
    offer = client.post("/api/v1/offers", json={"project_id": project["id"]}, headers=headers)
    assert offer.status_code == 201
    offer_id = offer.json()["id"]
    assert offer.headers["location"] == f"/api/v1/offers/{offer_id}"
    assert offer.json()["total_price"] == 450042.0
    assert client.get(f"/api/v1/offers/{offer_id}", headers=headers).status_code == 200

    # Второе действующее предложение — конфликт; отмена работает один раз.
    assert client.post("/api/v1/offers", json={"project_id": project["id"]}, headers=headers).status_code == 409
    assert client.post(f"/api/v1/offers/{offer_id}/cancel", headers=headers).status_code == 200
    assert client.post(f"/api/v1/offers/{offer_id}/cancel", headers=headers).status_code == 409

    assert len(client.get("/api/v1/projects?limit=1", headers=headers).json()) == 1
    replaced = client.put(
        f"/api/v1/projects/{empty_id}", json={"title": "Заменён", "input_data": {"kwh": 280}}, headers=headers
    )
    assert replaced.status_code == 200 and replaced.json()["title"] == "Заменён"
    assert client.get(f"/api/v1/projects/{uuid.uuid4()}", headers=headers).status_code == 404
    deleted = client.delete(f"/api/v1/projects/{empty_id}", headers=headers)
    assert deleted.status_code == 204 and deleted.content == b""
