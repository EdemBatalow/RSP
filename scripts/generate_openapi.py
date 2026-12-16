"""Generate the OpenAPI 3.0 contract from the FastAPI application."""

from __future__ import annotations

import sys
from copy import deepcopy
from pathlib import Path
from typing import Any

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.main import app  # noqa: E402


def normalize_schema(schema: dict[str, Any]) -> dict[str, Any]:
    """Translate the JSON Schema features emitted by Pydantic to OpenAPI 3.0.

    A nullable reference stays an anyOf union. Its null-only branch uses an
    explicitly nullable type plus enum, so reference constraints remain intact.
    """
    result = deepcopy(schema)
    for key in ("allOf", "anyOf", "oneOf"):
        if key in result:
            result[key] = [normalize_schema(item) for item in result[key]]
    if "properties" in result:
        result["properties"] = {
            key: normalize_schema(value) for key, value in result["properties"].items()
        }
    for key in ("items", "not", "additionalProperties"):
        if isinstance(result.get(key), dict):
            result[key] = normalize_schema(result[key])
    if result.get("type") == "null":
        result.update(type="string", nullable=True, enum=[None])
    if "const" in result:
        result["enum"] = [result.pop("const")]
    for bound, limit in (("exclusiveMinimum", "minimum"), ("exclusiveMaximum", "maximum")):
        value = result.get(bound)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            result[limit] = value
            result[bound] = True
    return result


def normalize_openapi30(document: dict[str, Any]) -> dict[str, Any]:
    """Normalize actual schema objects, leaving examples and defaults untouched."""
    result = deepcopy(document)

    def visit(node: Any) -> None:
        if isinstance(node, list):
            for item in node:
                visit(item)
        elif isinstance(node, dict):
            for key, value in node.items():
                if key in {"example", "examples", "default", "enum"}:
                    continue
                if key == "schema" and isinstance(value, dict):
                    node[key] = normalize_schema(value)
                elif key == "schemas" and isinstance(value, dict):
                    node[key] = {name: normalize_schema(schema) for name, schema in value.items()}
                else:
                    visit(value)

    visit(result)
    result["openapi"] = "3.0.3"
    return result


def main() -> None:
    # Pydantic выдаёт JSON Schema 2020-12 (type: null, const) — приводим к OpenAPI 3.0.
    spec = normalize_openapi30(app.openapi())
    schemas = spec.setdefault("components", {}).setdefault("schemas", {})
    schemas["ErrorResponse"] = {
        "type": "object",
        "required": ["detail"],
        "properties": {
            "detail": {
                "type": "string",
                "description": "Человеко-читаемое описание ошибки",
            },
            "errors": {
                "type": "array",
                "description": "Детали ошибок валидации полей",
                "items": {"type": "object", "additionalProperties": True},
            },
        },
    }
    for path_item in spec.get("paths", {}).values():
        for operation in path_item.values():
            if not isinstance(operation, dict):
                continue
            responses = operation.setdefault("responses", {})
            if "422" in responses:
                responses["422"] = {
                    "description": "Ошибка валидации входных данных",
                    "content": {
                        "application/json": {
                            "schema": {"$ref": "#/components/schemas/ErrorResponse"}
                        }
                    },
                }
    output = yaml.safe_dump(spec, sort_keys=False, allow_unicode=True, width=120)
    (ROOT / "openapi.yaml").write_bytes(output.encode("utf-8"))


if __name__ == "__main__":
    main()
