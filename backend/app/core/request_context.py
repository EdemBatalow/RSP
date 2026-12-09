"""Идентификатор текущего запроса: попадает в заголовок, тело ошибки и каждую строку журнала."""

from __future__ import annotations

import logging
from contextvars import ContextVar

#: Вне HTTP-запроса (старт приложения, скрипты) идентификатора нет.
NO_REQUEST = "-"

request_id_var: ContextVar[str] = ContextVar("request_id", default=NO_REQUEST)


def current_request_id() -> str:
    return request_id_var.get()


_base_factory = logging.getLogRecordFactory()


def _record_with_request_id(*args, **kwargs) -> logging.LogRecord:
    record = _base_factory(*args, **kwargs)
    record.request_id = request_id_var.get()
    return record


def configure_logging(level: int = logging.INFO) -> None:
    """Каждая запись журнала — любого логгера и обработчика — получает поле request_id."""
    logging.setLogRecordFactory(_record_with_request_id)
    handler = logging.StreamHandler()
    handler.setFormatter(
        logging.Formatter("%(asctime)s %(levelname)s [%(request_id)s] %(name)s: %(message)s")
    )
    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(level)
