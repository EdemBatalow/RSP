"""DTO коммерческих предложений."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer

from app.schemas.base import RequestModel

#: Деньги в домене — Decimal, в JSON — число с двумя знаками.
Money = Annotated[Decimal, PlainSerializer(lambda value: float(value), return_type=float)]


class OfferCreate(RequestModel):
    project_id: uuid.UUID = Field(description="Проект, по которому выдаётся предложение")
    configuration_key: str = Field(
        default="recommended", min_length=1, max_length=40, pattern=r"^[a-z_]+$",
        description="Вариант комплектации: recommended, no_battery, winter…",
    )
    valid_days: int = Field(default=14, ge=1, le=30, description="Срок действия, дней")


class OfferOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    configuration_key: str
    total_price: Money
    status: Literal["active", "cancelled", "expired"]
    valid_until: datetime
    created_at: datetime
    updated_at: datetime
