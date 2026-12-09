"""The exported laboratory contract is a valid OpenAPI 3.0 document."""

from __future__ import annotations

import importlib.util
from pathlib import Path

import yaml
from openapi_schema_validator import OAS30Validator
from openapi_spec_validator import OpenAPIV30SpecValidator

ROOT = Path(__file__).resolve().parents[2]
_module_spec = importlib.util.spec_from_file_location(
    "generate_openapi", ROOT / "scripts" / "generate_openapi.py"
)
assert _module_spec is not None and _module_spec.loader is not None
generator = importlib.util.module_from_spec(_module_spec)
_module_spec.loader.exec_module(generator)


def test_exported_contract_is_valid_openapi30() -> None:
    document = yaml.safe_load((ROOT / "openapi.yaml").read_text(encoding="utf-8"))
    OpenAPIV30SpecValidator(document).validate()
    assert "/api/v1/health" in document["paths"]
    assert "/api/v1/calculate" in document["paths"]


def test_nullable_reference_accepts_only_null_or_a_valid_record() -> None:
    document = generator.normalize_openapi30({
        "components": {"schemas": {
            "Record": {"type": "object", "required": ["id"], "properties": {"id": {"type": "integer"}}},
            "OptionalRecord": {"anyOf": [{"$ref": "#/components/schemas/Record"}, {"type": "null"}]},
        }},
    })
    validator = OAS30Validator({"$ref": "#/components/schemas/OptionalRecord", **document})
    assert validator.is_valid(None)
    assert validator.is_valid({"id": 1})
    assert not validator.is_valid({})
    assert not validator.is_valid("unexpected string")


def test_normalization_preserves_numeric_and_literal_constraints() -> None:
    schema = generator.normalize_schema({
        "type": "object", "properties": {
            "power": {"type": "number", "exclusiveMinimum": 0.0},
            "status": {"type": "string", "const": "pass"},
        },
    })
    validator = OAS30Validator(schema)
    assert validator.is_valid({"power": 1, "status": "pass"})
    assert not validator.is_valid({"power": 0, "status": "pass"})
    assert not validator.is_valid({"power": 1, "status": "fail"})


def test_exported_contract_is_in_sync_with_the_application() -> None:
    """openapi.yaml пересобирается scripts/generate_openapi.py; расхождение с кодом — ошибка."""
    from app.main import app

    expected = yaml.safe_load(yaml.safe_dump(generator.normalize_openapi30(app.openapi()), allow_unicode=True))
    document = yaml.safe_load((ROOT / "openapi.yaml").read_text(encoding="utf-8"))
    assert document == expected, "openapi.yaml устарел: выполните python scripts/generate_openapi.py"


def test_contract_documents_security_and_error_responses() -> None:
    document = yaml.safe_load((ROOT / "openapi.yaml").read_text(encoding="utf-8"))
    assert document["components"]["securitySchemes"]["bearerAuth"]["scheme"] == "bearer"
    assert "Error" in document["components"]["schemas"]
    statuses = {
        status for item in document["paths"].values() for operation in item.values()
        for status in operation["responses"]
    }
    assert {"400", "401", "403", "404", "409", "500", "503"} <= statuses
    offers = document["paths"]["/api/v1/offers"]["post"]
    assert offers["security"] == [{"bearerAuth": []}]
    assert offers["responses"]["409"]["content"]["application/json"]["schema"] == {"$ref": "#/components/schemas/Error"}
