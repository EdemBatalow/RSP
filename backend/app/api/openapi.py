"""OpenAPI: ответы об ошибках описываются одной общей схемой Error."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI
from fastapi.openapi.utils import get_openapi

from app.schemas.error import Error

ERROR_REF = {"$ref": "#/components/schemas/Error"}
REQUEST_ID_REF = {"$ref": "#/components/headers/X-Request-ID"}

DESCRIPTIONS = {
    "400": "Ошибка в запросе: VALIDATION_ERROR, MALFORMED_JSON или INVALID_INPUT",
    "401": "Нет токена, подпись неверна или срок истёк: UNAUTHORIZED",
    "403": "Роль не допускает операцию или ресурс принадлежит другому пользователю: FORBIDDEN",
    "404": "Ресурс не найден: NOT_FOUND",
    "409": "Конфликт с состоянием ресурса: CONFLICT",
    "500": "Непредвиденная ошибка: INTERNAL_ERROR, подробности только в журнале",
    "503": "Сервис или база данных недоступны",
}

#: Для явного описания в декораторах: responses={**NOT_FOUND, **CONFLICT}.
NOT_FOUND: dict[int | str, dict[str, Any]] = {404: {"description": DESCRIPTIONS["404"]}}
CONFLICT: dict[int | str, dict[str, Any]] = {409: {"description": DESCRIPTIONS["409"]}}
FORBIDDEN: dict[int | str, dict[str, Any]] = {403: {"description": DESCRIPTIONS["403"]}}

HTTP_METHODS = {"get", "put", "post", "delete", "patch", "options", "head", "trace"}


def document_errors(schema: dict[str, Any]) -> dict[str, Any]:
    """Заменяет стандартный 422 FastAPI на 400 и подставляет схему Error во все ответы 4xx/5xx."""
    components = schema.setdefault("components", {})
    schemas = components.setdefault("schemas", {})
    for name in ("HTTPValidationError", "ValidationError"):
        schemas.pop(name, None)
    error_schema = Error.model_json_schema(ref_template="#/components/schemas/{model}")
    schemas.update(error_schema.pop("$defs", {}))
    schemas["Error"] = error_schema
    components.setdefault("headers", {})["X-Request-ID"] = {
        "description": "Идентификатор запроса; совпадает с error.requestId и записью в журнале",
        "schema": {"type": "string", "format": "uuid"},
    }

    for path, item in schema.get("paths", {}).items():
        for method, operation in item.items():
            if method not in HTTP_METHODS:
                continue
            responses: dict[str, Any] = operation.setdefault("responses", {})
            if responses.pop("422", None) is not None:
                responses.setdefault("400", {})
            if "{" in path:
                responses.setdefault("404", {})
            if not operation.get("security"):
                # Публичная операция: явно, а не по умолчанию.
                operation["security"] = []
            else:
                responses.setdefault("401", {})
                # 403: администрирование (роль) и записи по id (владелец или admin).
                if "/admin/" in path or "{" in path:
                    responses.setdefault("403", {})
            responses.setdefault("500", {})
            for status, response in responses.items():
                response.setdefault("headers", {})["X-Request-ID"] = REQUEST_ID_REF
                if status[0] in "45":
                    response["description"] = response.get("description") or DESCRIPTIONS.get(status, "Ошибка")
                    response["content"] = {"application/json": {"schema": ERROR_REF}}
            operation["responses"] = dict(sorted(responses.items()))
    return schema


def install_openapi(app: FastAPI) -> None:
    def openapi() -> dict[str, Any]:
        if app.openapi_schema is None:
            app.openapi_schema = document_errors(get_openapi(
                title=app.title, version=app.version, description=app.description, routes=app.routes,
                # Относительный адрес: Swagger UI обращается к тому же хосту, с которого открыт.
                servers=[{"url": "/", "description": "Текущий хост; в Docker Compose — http://localhost:8000"}],
            ))
        return app.openapi_schema

    app.openapi = openapi  # type: ignore[method-assign]
