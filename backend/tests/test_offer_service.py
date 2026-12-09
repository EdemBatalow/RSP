"""Модульные тесты сервиса коммерческих предложений: заглушки вместо базы, часы — зависимость."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest

from app.domain.errors import ConflictError, InvalidInputError, NotFoundError, PermissionDeniedError
from app.domain.models import (
    OFFER_ACTIVE, OFFER_CANCELLED, OFFER_EXPIRED, ROLE_ADMIN, ROLE_USER, Actor, Offer, Project,
)
from app.services.offers import OfferService

NOW = datetime(2026, 12, 9, 12, 0, tzinfo=timezone.utc)


class Clock:
    def __init__(self, moment: datetime) -> None:
        self.moment = moment

    def __call__(self) -> datetime:
        return self.moment


class FakeProjects:
    def __init__(self) -> None:
        self.records: dict[uuid.UUID, Project] = {}

    def add(self, owner: uuid.UUID, calculation: dict | None) -> Project:
        project = Project(uuid.uuid4(), owner, "Дом", {}, calculation, None, None, NOW, NOW)
        self.records[project.id] = project
        return project

    def get_by_id(self, project_id):
        if project_id not in self.records:
            raise NotFoundError("Проект не найден")
        return self.records[project_id]


class FakeOffers:
    def __init__(self) -> None:
        self.records: dict[uuid.UUID, Offer] = {}

    def create(self, *, project_id, configuration_key, total_price, valid_until):
        offer = Offer(uuid.uuid4(), project_id, configuration_key, total_price, OFFER_ACTIVE,
                      valid_until, NOW, NOW)
        self.records[offer.id] = offer
        return offer

    def get_by_id(self, offer_id):
        if offer_id not in self.records:
            raise NotFoundError("Предложение не найдено")
        return self.records[offer_id]

    def find_active(self, project_id):
        return next((o for o in self.records.values()
                     if o.project_id == project_id and o.status == OFFER_ACTIVE), None)

    def change_status(self, offer_id, expected, status):
        offer = self.get_by_id(offer_id)
        if offer.status != expected:
            raise ConflictError("статус уже изменён")
        offer.status = status
        return offer


CALCULATION = {"budget": {"total": 450042}}


@pytest.fixture
def setup():
    projects, offers, clock = FakeProjects(), FakeOffers(), Clock(NOW)
    owner = Actor(uuid.uuid4(), ROLE_USER)
    return OfferService(offers, projects, clock), projects, offers, clock, owner


def test_offer_fixes_price_and_validity(setup) -> None:
    service, projects, _, _, owner = setup
    project = projects.add(owner.user_id, CALCULATION)

    offer = service.create(owner, project.id, valid_days=10)

    assert offer.total_price == Decimal("450042.00")
    assert offer.valid_until == NOW + timedelta(days=10)
    assert offer.status == OFFER_ACTIVE


def test_project_without_calculation_is_rejected(setup) -> None:
    service, projects, _, _, owner = setup
    project = projects.add(owner.user_id, None)
    with pytest.raises(InvalidInputError):
        service.create(owner, project.id)


def test_second_active_offer_is_a_conflict(setup) -> None:
    service, projects, _, _, owner = setup
    project = projects.add(owner.user_id, CALCULATION)
    service.create(owner, project.id)
    with pytest.raises(ConflictError):
        service.create(owner, project.id)


def test_expired_offer_is_closed_and_replaced(setup) -> None:
    service, projects, offers, clock, owner = setup
    project = projects.add(owner.user_id, CALCULATION)
    first = service.create(owner, project.id, valid_days=1)

    clock.moment = NOW + timedelta(days=2)
    second = service.create(owner, project.id)

    assert offers.get_by_id(first.id).status == OFFER_EXPIRED
    assert second.status == OFFER_ACTIVE


def test_cancel_once_then_conflict(setup) -> None:
    service, projects, _, _, owner = setup
    offer = service.create(owner, projects.add(owner.user_id, CALCULATION).id)

    assert service.cancel(owner, offer.id).status == OFFER_CANCELLED
    with pytest.raises(ConflictError):
        service.cancel(owner, offer.id)


def test_expired_offer_cannot_be_cancelled(setup) -> None:
    service, projects, _, clock, owner = setup
    offer = service.create(owner, projects.add(owner.user_id, CALCULATION).id, valid_days=1)
    clock.moment = NOW + timedelta(days=3)
    with pytest.raises(ConflictError):
        service.cancel(owner, offer.id)


def test_foreign_project_is_forbidden_but_admin_may_issue(setup) -> None:
    service, projects, _, _, owner = setup
    project = projects.add(uuid.uuid4(), CALCULATION)
    with pytest.raises(PermissionDeniedError):
        service.create(owner, project.id)
    with pytest.raises(NotFoundError):
        service.create(owner, uuid.uuid4())

    admin = Actor(uuid.uuid4(), ROLE_ADMIN)
    offer = service.create(admin, project.id)
    assert service.get(admin, offer.id).project_id == project.id
    with pytest.raises(PermissionDeniedError):
        service.cancel(owner, offer.id)
