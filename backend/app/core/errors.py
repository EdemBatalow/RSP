"""Ошибки сценариев приложения, независимые от HTTP и хранилища."""


class ApplicationError(Exception):
    def __init__(self, detail: str) -> None:
        super().__init__(detail)
        self.detail = detail


class NotFoundError(ApplicationError):
    pass


class ConflictError(ApplicationError):
    pass


class AuthenticationError(ApplicationError):
    pass


class PermissionDeniedError(ApplicationError):
    pass


class InputValidationError(ApplicationError):
    pass
