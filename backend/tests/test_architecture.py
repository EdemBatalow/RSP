"""Границы слоёв: HTTP и SQL не должны возвращаться в бизнес-логику."""

from __future__ import annotations

import ast
from pathlib import Path


APP = Path(__file__).resolve().parents[1] / "app"


def imports_in(path: Path) -> set[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    modules: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            modules.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            modules.add(node.module)
    return modules


def test_business_services_have_no_http_or_sql_dependency() -> None:
    violations = []
    forbidden = ("fastapi", "starlette", "sqlalchemy", "httpx", "app.api")
    for path in [*(APP / "services").rglob("*.py"), *(APP / "domain").rglob("*.py")]:
        for module in imports_in(path):
            if any(module == prefix or module.startswith(f"{prefix}.") for prefix in forbidden):
                violations.append(f"{path.name}: {module}")
    assert not violations, "Нарушены границы сервисного слоя: " + ", ".join(violations)


def test_http_routes_do_not_query_sqlalchemy() -> None:
    violations = []
    for path in (APP / "api" / "v1").rglob("*.py"):
        for module in imports_in(path):
            if module == "sqlalchemy" or module.startswith("sqlalchemy."):
                violations.append(f"{path.name}: {module}")
    assert not violations, "SQL-запросы должны находиться в репозиториях: " + ", ".join(violations)
