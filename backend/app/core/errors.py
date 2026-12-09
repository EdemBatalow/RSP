"""Совместимость: ошибки предметной области живут в app.domain.errors."""

from app.domain.errors import (  # noqa: F401
    AlreadyExistsError,
    ApplicationError,
    AuthenticationError,
    ConflictError,
    InputValidationError,
    InvalidInputError,
    NotFoundError,
    PermissionDeniedError,
)
