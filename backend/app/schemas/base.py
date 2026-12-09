"""Общая основа DTO запросов."""

from __future__ import annotations

from typing import Any, ClassVar

from pydantic import AfterValidator, BaseModel, ConfigDict, ValidationInfo, field_validator


def _not_blank(value: str) -> str:
    if not value.strip():
        raise ValueError("не может состоять из одних пробелов")
    return value


#: Строка, в которой есть хотя бы один непробельный символ.
NotBlank = AfterValidator(_not_blank)


class RequestModel(BaseModel):
    """Тело запроса: поле, которого нет в контракте, отклоняется (защита от массового присваивания)."""

    model_config = ConfigDict(extra="forbid")


class PartialUpdate(RequestModel):
    """Частичное обновление (PATCH): поле можно не передавать, но нельзя обнулить обязательное."""

    #: Поля, которые в базе NOT NULL: явный null для них — ошибка клиента, а не 500 от БД.
    not_nullable: ClassVar[frozenset[str]] = frozenset()

    @field_validator("*", mode="after")
    @classmethod
    def _reject_null(cls, value: Any, info: ValidationInfo) -> Any:
        # Значения по умолчанию не проверяются, поэтому сюда попадает только явный null.
        if value is None and info.field_name in cls.not_nullable:
            raise ValueError("поле обязательно, null недопустим")
        return value
