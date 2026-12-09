# Образ бэкенда SolarCalc Pro (FastAPI).
#
# Сборка:  docker build -t solarcalc-api:latest .
# Запуск:  docker run -d --name solarcalc-api -p 8000:8000 \
#            -e JWT_SECRET=<случайная строка от 32 символов> solarcalc-api:latest

# --- Этап 1: сборка зависимостей ---
FROM python:3.14-slim AS builder

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# Зависимости ставятся в отдельное окружение, которое целиком переносится в финальный образ.
# Само окружение создаётся без pip: пакеты ставит pip базового образа, и в финальный образ
# лишний установщик не попадает.
RUN python -m venv --without-pip /opt/venv

# Сначала копируется только список зависимостей. Пока requirements.txt не меняется,
# Docker берёт этот слой из кэша, и правка кода не запускает установку пакетов заново.
COPY backend/requirements.txt /tmp/requirements.txt
RUN pip --python /opt/venv/bin/python install -r /tmp/requirements.txt


# --- Этап 2: финальный образ ---
FROM python:3.14-slim AS runtime

# HTTP_HOST=0.0.0.0: внутри контейнера сервер должен слушать все интерфейсы,
# иначе проброшенный порт не достучится до приложения.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:$PATH" \
    APP_ENV=production \
    HTTP_HOST=0.0.0.0 \
    HTTP_PORT=8000 \
    DATABASE_URL=sqlite:////app/data/solarcalc.db

# Приложение работает не от root.
RUN useradd --system --no-create-home solarcalc

WORKDIR /app

# Из этапа сборки берётся только готовое окружение с пакетами.
COPY --from=builder /opt/venv /opt/venv
COPY backend/app ./app

# Каталог для файла SQLite; его можно подключить как том: -v solarcalc-data:/app/data
RUN mkdir data && chown solarcalc:solarcalc data

USER solarcalc

EXPOSE 8000

# Docker сам периодически опрашивает /api/v1/health и помечает контейнер healthy или unhealthy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ['HTTP_PORT'] + '/api/v1/health', timeout=3)"

CMD ["python", "-m", "app"]
