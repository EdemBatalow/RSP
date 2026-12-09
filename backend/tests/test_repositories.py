"""Интеграционные тесты слоя доступа к данным (ЛР №6).

Запуск на PostgreSQL:
    TEST_DATABASE_URL=postgresql+psycopg://USER:PASSWORD@localhost:5432/solarcalc_test pytest tests/test_repositories.py
Без TEST_DATABASE_URL тесты идут на SQLite в памяти.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from app.domain.errors import AlreadyExistsError, ConflictError, InvalidInputError, NotFoundError
from app.domain.models import OFFER_ACTIVE, OFFER_CANCELLED
from app.repositories.offers import SqlAlchemyOfferRepository
from app.repositories.projects import SqlAlchemyProjectRepository
from app.repositories.users import SqlAlchemyUserRepository
from tests.db_support import clear, make_engine


@pytest.fixture(scope="module")
def engine() -> Iterator[Engine]:
    engine = make_engine()
    yield engine
    engine.dispose()


@pytest.fixture
def session(engine: Engine) -> Iterator[Session]:
    clear(engine)
    with Session(engine, expire_on_commit=False) as session:
        yield session


def new_user(session: Session, email: str = "anna@example.com"):
    return SqlAlchemyUserRepository(session).create(
        email=email, hashed_password="bcrypt-hash", full_name="Анна", is_admin=False
    )


def in_days(days: int) -> datetime:
    return datetime.now(timezone.utc) + timedelta(days=days)


# --------------------------------------------------------------------------- пользователи


def test_create_fills_generated_fields_and_reads_back(session: Session) -> None:
    users = SqlAlchemyUserRepository(session)
    created = new_user(session)

    assert isinstance(created.id, uuid.UUID)
    assert created.created_at is not None
    assert users.get_by_id(created.id).email == "anna@example.com"
    assert users.get_by_email("ANNA@example.com").id == created.id


def test_missing_records_raise_not_found(session: Session) -> None:
    with pytest.raises(NotFoundError):
        SqlAlchemyUserRepository(session).get_by_id(uuid.uuid4())
    with pytest.raises(NotFoundError):
        SqlAlchemyProjectRepository(session).get_by_id(uuid.uuid4())
    with pytest.raises(NotFoundError):
        SqlAlchemyOfferRepository(session).get_by_id(uuid.uuid4())


def test_duplicate_email_raises_already_exists(session: Session) -> None:
    new_user(session)
    with pytest.raises(AlreadyExistsError):
        new_user(session)


def test_list_respects_limit_and_stable_order(session: Session) -> None:
    users = SqlAlchemyUserRepository(session)
    for index in range(5):
        new_user(session, f"user{index}@example.com")

    first, second, rest = users.list(2, 0), users.list(2, 2), users.list(10, 4)
    assert len(first) == 2 and len(second) == 2 and len(rest) == 1
    assert {u.id for u in first}.isdisjoint({u.id for u in second})
    assert len(users.list(100, 0)) == 5


def test_delete_then_read_raises_not_found(session: Session) -> None:
    users = SqlAlchemyUserRepository(session)
    user = new_user(session)
    users.delete(user.id)
    with pytest.raises(NotFoundError):
        users.get_by_id(user.id)
    with pytest.raises(NotFoundError):
        users.delete(user.id)


@pytest.mark.parametrize("payload", ["' OR '1'='1", "x'; DROP TABLE users; --"])
def test_sql_injection_in_email_finds_nothing(session: Session, payload: str) -> None:
    users = SqlAlchemyUserRepository(session)
    new_user(session)
    with pytest.raises(NotFoundError):
        users.get_by_email(payload)
    assert users.count() == 1  # таблица цела, данные не раскрыты


# ------------------------------------------------------------------------------ проекты


def test_project_update_and_owner_filter(session: Session) -> None:
    projects = SqlAlchemyProjectRepository(session)
    owner, stranger = new_user(session), new_user(session, "boris@example.com")
    project = projects.create(owner.id, {"title": "Дом", "input_data": {"kwh": 280}})
    projects.create(stranger.id, {"title": "Чужой", "input_data": {}})

    updated = projects.update(project.id, {"title": "Дом у моря"})
    assert updated.title == "Дом у моря"
    assert updated.updated_at >= project.updated_at
    assert [p.title for p in projects.list(user_id=owner.id, limit=10, offset=0)] == ["Дом у моря"]
    with pytest.raises(NotFoundError):
        projects.update(uuid.uuid4(), {"title": "Нет такого"})


def test_project_of_unknown_user_violates_foreign_key(session: Session) -> None:
    with pytest.raises(ConflictError):
        SqlAlchemyProjectRepository(session).create(uuid.uuid4(), {"title": "Сирота", "input_data": {}})


# ---------------------------------------------------------------------------- предложения


def project_with_owner(session: Session):
    return SqlAlchemyProjectRepository(session).create(
        new_user(session).id, {"title": "Дом", "input_data": {}}
    )


def test_check_constraint_becomes_invalid_input(session: Session) -> None:
    project = project_with_owner(session)
    with pytest.raises(InvalidInputError):
        SqlAlchemyOfferRepository(session).create(
            project_id=project.id, configuration_key="recommended",
            total_price=Decimal("-1"), valid_until=in_days(14),
        )


def test_only_one_active_offer_per_project_and_atomic_status_change(session: Session) -> None:
    offers = SqlAlchemyOfferRepository(session)
    project = project_with_owner(session)
    offer = offers.create(project_id=project.id, configuration_key="recommended",
                          total_price=Decimal("450042.00"), valid_until=in_days(14))
    assert offer.total_price == Decimal("450042.00") and offer.status == OFFER_ACTIVE

    with pytest.raises(ConflictError):
        offers.create(project_id=project.id, configuration_key="winter",
                      total_price=Decimal("500000"), valid_until=in_days(14))

    cancelled = offers.change_status(offer.id, OFFER_ACTIVE, OFFER_CANCELLED)
    assert cancelled.status == OFFER_CANCELLED
    with pytest.raises(ConflictError):
        offers.change_status(offer.id, OFFER_ACTIVE, OFFER_CANCELLED)

    # После отмены можно выдать новое предложение.
    assert offers.create(project_id=project.id, configuration_key="winter",
                         total_price=Decimal("500000"), valid_until=in_days(14)).status == OFFER_ACTIVE


def test_project_with_offers_cannot_be_deleted(session: Session) -> None:
    project = project_with_owner(session)
    SqlAlchemyOfferRepository(session).create(
        project_id=project.id, configuration_key="recommended",
        total_price=Decimal("100000"), valid_until=in_days(14),
    )
    with pytest.raises(ConflictError):
        SqlAlchemyProjectRepository(session).delete(project.id)
