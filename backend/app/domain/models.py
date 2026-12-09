"""Доменные модели — то, чем оперируют сервисы.

Поля повторяют столбцы таблиц из миграций. Хеш пароля в ответы API не попадает:
DTO ответа его просто не содержит, а в repr он скрыт.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from typing import Any


@dataclass
class User:
    id: uuid.UUID
    email: str
    hashed_password: str = field(repr=False)
    full_name: str | None
    is_active: bool
    is_admin: bool
    created_at: datetime

    @property
    def role(self) -> str:
        return "admin" if self.is_admin else "user"


@dataclass
class Project:
    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    input_data: dict[str, Any]
    calculation_result: dict[str, Any] | None
    equipment_selection: dict[str, Any] | None
    roof_layout: dict[str, Any] | None
    created_at: datetime
    updated_at: datetime


#: Статусы коммерческого предложения.
OFFER_ACTIVE = "active"
OFFER_CANCELLED = "cancelled"
OFFER_EXPIRED = "expired"


@dataclass
class Offer:
    """Коммерческое предложение по проекту: цена фиксируется на дату выдачи."""

    id: uuid.UUID
    project_id: uuid.UUID
    configuration_key: str
    # Деньги — Decimal: двоичная плавающая точка даёт ошибки округления.
    total_price: Decimal
    status: str
    valid_until: datetime
    created_at: datetime
    updated_at: datetime
