"""Коммерческие предложения: бизнес-правила без HTTP и SQL.

Правила:
1. Предложение выдаётся по существующему проекту владельца          → NotFoundError (404),
   чужой проект — PermissionDeniedError (403), администратору доступен любой
2. В проекте должен быть расчёт с ценой больше нуля                  → InvalidInputError (400)
3. У проекта не больше одного действующего предложения               → ConflictError (409)
4. Отменить можно только действующее и ещё не истёкшее предложение   → ConflictError (409)

Текущее время приходит зависимостью (clock): правила со сроком действия
проверяются в тестах без ожидания и без подмены системных часов.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

from app.domain.errors import ConflictError, InvalidInputError, PermissionDeniedError
from app.domain.models import OFFER_ACTIVE, OFFER_CANCELLED, OFFER_EXPIRED, Actor, Offer, Project
from app.domain.repositories import OfferRepository, ProjectRepository

STATUS_LABEL = {OFFER_ACTIVE: "действует", OFFER_CANCELLED: "отменено", OFFER_EXPIRED: "истекло"}
DEFAULT_VALID_DAYS = 14


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def aware(moment: datetime) -> datetime:
    """SQLite отдаёт время без часового пояса; в базе оно всегда в UTC."""
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def offer_price(project: Project) -> Decimal:
    """Цена предложения: итог подобранного комплекта, а без него — смета расчёта."""
    sources: list[Any] = [
        ((project.equipment_selection or {}).get("totals") or {}).get("total"),
        ((project.calculation_result or {}).get("budget") or {}).get("total"),
    ]
    for value in sources:
        if value is None:
            continue
        try:
            price = Decimal(str(value)).quantize(Decimal("0.01"))
        except (InvalidOperation, ValueError):
            continue
        if price > 0:
            return price
    raise InvalidInputError("В проекте нет расчёта со сметой — сначала рассчитайте систему")


class OfferService:
    def __init__(
        self,
        offers: OfferRepository,
        projects: ProjectRepository,
        clock: Callable[[], datetime] = utc_now,
    ) -> None:
        self.offers = offers
        self.projects = projects
        self.clock = clock

    def _owned_project(self, actor: Actor, project_id: uuid.UUID) -> Project:
        """Предложения проекта видит и меняет его владелец или администратор; иначе 403."""
        project = self.projects.get_by_id(project_id)
        if not actor.can_access(project.user_id):
            raise PermissionDeniedError("Нет доступа к предложениям чужого проекта")
        return project

    def create(
        self,
        actor: Actor,
        project_id: uuid.UUID,
        configuration_key: str = "recommended",
        valid_days: int = DEFAULT_VALID_DAYS,
    ) -> Offer:
        project = self._owned_project(actor, project_id)     # правило 1
        price = offer_price(project)                           # правило 2
        now = self.clock()

        active = self.offers.find_active(project.id)           # правило 3
        if active is not None:
            if aware(active.valid_until) > now:
                raise ConflictError(
                    "У проекта уже есть действующее предложение — отмените его или дождитесь "
                    "окончания срока"
                )
            # Срок прошлого предложения вышел: закрываем его и выдаём новое.
            self.offers.change_status(active.id, OFFER_ACTIVE, OFFER_EXPIRED)

        return self.offers.create(
            project_id=project.id,
            configuration_key=configuration_key,
            total_price=price,
            valid_until=now + timedelta(days=valid_days),
        )

    def get(self, actor: Actor, offer_id: uuid.UUID) -> Offer:
        offer = self.offers.get_by_id(offer_id)
        self._owned_project(actor, offer.project_id)
        return offer

    def cancel(self, actor: Actor, offer_id: uuid.UUID) -> Offer:
        offer = self.get(actor, offer_id)
        if offer.status != OFFER_ACTIVE:                       # правило 4
            raise ConflictError(f"Предложение уже {STATUS_LABEL.get(offer.status, offer.status)}")
        if aware(offer.valid_until) <= self.clock():
            raise ConflictError("Срок действия предложения истёк — отменять нечего")
        # Смена статуса атомарна: при гонке второй запрос получит ConflictError.
        return self.offers.change_status(offer.id, OFFER_ACTIVE, OFFER_CANCELLED)
