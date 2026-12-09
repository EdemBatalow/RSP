"""Промежуточное ПО: идентификатор запроса и перехват непредвиденных ошибок."""

from __future__ import annotations

import uuid

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.api.errors import unexpected_error_response
from app.core.request_context import request_id_var

REQUEST_ID_HEADER = "X-Request-ID"


class RequestContextMiddleware:
    """Выполняется до обработчика: присваивает запросу UUID и возвращает его в X-Request-ID.

    Идентификатор лежит в contextvar, поэтому попадает в тело ошибки и в каждую строку журнала.
    Исключение, которое не обработал ни один обработчик, превращается здесь в ответ 500
    единого формата: так ответ проходит через CORS и тоже получает X-Request-ID.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request_id = str(uuid.uuid4())
        scope.setdefault("state", {})["request_id"] = request_id
        token = request_id_var.set(request_id)
        response_started = False

        async def send_with_request_id(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
                MutableHeaders(scope=message)[REQUEST_ID_HEADER] = request_id
            await send(message)

        try:
            await self.app(scope, receive, send_with_request_id)
        except Exception as exc:
            if response_started:
                raise
            await unexpected_error_response(exc)(scope, receive, send_with_request_id)
        finally:
            request_id_var.reset(token)
