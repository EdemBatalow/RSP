"""ЛР 8: проверка входных данных и единый формат ошибок на уровне HTTP."""

from __future__ import annotations

import logging
import uuid

import pytest
from fastapi.testclient import TestClient

from app.api.deps import get_project_service
from app.main import app
from tests.test_api import authorization, client, register  # noqa: F401 — фикстура client

UUID_LENGTH = 36


def assert_error(response, status: int, code: str) -> dict:
    assert response.status_code == status, response.text
    error = response.json()["error"]
    assert error["code"] == code
    assert error["message"]
    assert error["requestId"] == response.headers["x-request-id"]
    assert error["timestamp"].endswith("Z")
    return error


def test_every_response_has_its_own_request_id(client: TestClient) -> None:
    first = client.get("/api/v1/health")
    second = client.get("/api/v1/health")
    assert len(first.headers["x-request-id"]) == UUID_LENGTH
    assert first.headers["x-request-id"] != second.headers["x-request-id"]


def test_validation_error_lists_every_invalid_field(client: TestClient) -> None:
    headers = authorization(register(client, "fields@example.com"))
    response = client.post(
        "/api/v1/offers",
        json={"project_id": "not-a-uuid", "configuration_key": "Bad Key", "valid_days": 0},
        headers=headers,
    )
    error = assert_error(response, 400, "VALIDATION_ERROR")
    assert {item["field"] for item in error["details"]} == {"project_id", "configuration_key", "valid_days"}


def test_relation_between_fields_is_checked_in_dto(client: TestClient) -> None:
    admin = authorization(register(client, "admin@example.com"))
    response = client.post(
        "/api/v1/admin/inverters",
        json={
            "slug": "weak-peak", "name": "Инвертор", "manufacturer": "Test", "type": "hybrid",
            "power_w": 5000, "peak_power_w": 3000, "price": 50000,
        },
        headers=admin,
    )
    error = assert_error(response, 400, "VALIDATION_ERROR")
    assert "peak_power_w" in error["details"][0]["issue"]


def test_unknown_field_and_broken_json_are_malformed(client: TestClient) -> None:
    unknown = client.post(
        "/api/v1/auth/register",
        json={"email": "role@example.com", "password": "solar-test-password", "role": "admin"},
    )
    error = assert_error(unknown, 400, "MALFORMED_JSON")
    assert error["details"] == [{"field": "role", "issue": "неизвестное поле"}]

    broken = client.post(
        "/api/v1/auth/login", content='{"email":', headers={"Content-Type": "application/json"}
    )
    assert assert_error(broken, 400, "MALFORMED_JSON")["details"][0]["field"] == "body"

    wrong_type = client.post("/api/v1/auth/login", json={"email": "a@example.com", "password": 123})
    assert_error(wrong_type, 400, "MALFORMED_JSON")


@pytest.mark.parametrize(
    ("url", "field"),
    [("/api/v1/projects?limit=1000", "limit"), ("/api/v1/projects?offset=-1", "offset"), ("/api/v1/projects/abc", "project_id")],
)
def test_query_and_path_parameters_are_validated(client: TestClient, url: str, field: str) -> None:
    headers = authorization(register(client, "params@example.com"))
    error = assert_error(client.get(url, headers=headers), 400, "VALIDATION_ERROR")
    assert error["details"][0]["field"] == field


def test_missing_resource_and_unknown_path_return_not_found(client: TestClient) -> None:
    headers = authorization(register(client, "missing@example.com"))
    missing = client.get(f"/api/v1/projects/{uuid.uuid4()}", headers=headers)
    assert assert_error(missing, 404, "NOT_FOUND")["message"] == "Проект не найден"
    assert_error(client.get("/api/v1/no-such-path"), 404, "NOT_FOUND")
    assert_error(client.delete("/api/v1/health"), 405, "METHOD_NOT_ALLOWED")


def test_business_rule_from_service_is_invalid_input(client: TestClient) -> None:
    headers = authorization(register(client, "rule@example.com"))
    project = client.post("/api/v1/projects", json={"title": "Без сметы", "input_data": {}}, headers=headers)
    response = client.post("/api/v1/offers", json={"project_id": project.json()["id"]}, headers=headers)
    assert_error(response, 400, "INVALID_INPUT")


class BrokenProjects:
    def get_owned(self, *_):
        raise RuntimeError('relation "projects" does not exist')


def test_internal_error_hides_details_but_logs_them(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    headers = authorization(register(client, "broken@example.com"))
    app.dependency_overrides[get_project_service] = BrokenProjects
    with caplog.at_level(logging.ERROR, logger="solarcalc.errors"):
        response = client.get(f"/api/v1/projects/{uuid.uuid4()}", headers=headers)

    error = assert_error(response, 500, "INTERNAL_ERROR")
    assert "relation" not in response.text
    assert error["details"] == []
    record = next(item for item in caplog.records if item.name == "solarcalc.errors")
    assert record.exc_info is not None and "relation" in str(record.exc_info[1])
    assert record.request_id == error["requestId"]
