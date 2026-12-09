"""Запуск: python -m app. Адрес и порт берутся из окружения."""

import uvicorn

from app.core.config import settings
from app.core.request_context import configure_logging

if __name__ == "__main__":
    configure_logging()
    # Журнал запросов пишет AccessLogMiddleware (JSON, с requestId и userId), поэтому
    # собственный access log uvicorn отключён, а его служебные сообщения идут в тот же JSON.
    uvicorn.run(
        "app.main:app", host=settings.http_host, port=settings.http_port,
        access_log=False, log_config=None,
    )
