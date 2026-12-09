"""HTTP-эндпоинты коммерческих предложений: разбор запроса, вызов сервиса, ответ."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Response, status

from app.api.deps import CurrentUser, OfferServiceDependency
from app.api.openapi import CONFLICT, NOT_FOUND
from app.core.config import settings
from app.schemas.offer import OfferCreate, OfferOut

router = APIRouter(prefix="/offers", tags=["Коммерческие предложения"])


@router.post(
    "", response_model=OfferOut, status_code=status.HTTP_201_CREATED,
    summary="Выдать коммерческое предложение по проекту", responses={**NOT_FOUND, **CONFLICT},
)
def create_offer(
    payload: OfferCreate, response: Response, service: OfferServiceDependency, user: CurrentUser
) -> OfferOut:
    offer = service.create(user.id, payload.project_id, payload.configuration_key, payload.valid_days)
    response.headers["Location"] = f"{settings.api_v1_prefix}/offers/{offer.id}"
    return OfferOut.model_validate(offer)


@router.get("/{offer_id}", response_model=OfferOut, summary="Коммерческое предложение")
def get_offer(offer_id: uuid.UUID, service: OfferServiceDependency, user: CurrentUser) -> OfferOut:
    return OfferOut.model_validate(service.get(user.id, offer_id))


@router.post("/{offer_id}/cancel", response_model=OfferOut, summary="Отменить предложение", responses=CONFLICT)
def cancel_offer(offer_id: uuid.UUID, service: OfferServiceDependency, user: CurrentUser) -> OfferOut:
    return OfferOut.model_validate(service.cancel(user.id, offer_id))
