"""Ошибки предметной области.

Их поднимают сервисы и репозитории. В HTTP-статусы их переводит один
централизованный обработчик в API-слое, поэтому бизнес-логика не знает про HTTP,
а обработчики — про драйвер базы данных.
"""


class ApplicationError(Exception):
    def __init__(self, detail: str) -> None:
        super().__init__(detail)
        self.detail = detail


class NotFoundError(ApplicationError):
    """Запись не найдена."""


class ConflictError(ApplicationError):
    """Конфликт: на запись ссылаются другие данные или она в неподходящем состоянии."""


class AlreadyExistsError(ConflictError):
    """Нарушена уникальность: такая запись уже есть."""


class InvalidInputError(ApplicationError):
    """Данные нарушают правило: ограничение базы или бизнес-правило сервиса."""


class AuthenticationError(ApplicationError):
    """Пользователь не аутентифицирован."""


class PermissionDeniedError(ApplicationError):
    """Аутентифицирован, но действие запрещено."""


#: Прежнее имя ошибки неверных данных, оставлено для совместимости.
InputValidationError = InvalidInputError
