# Лабораторная работа №4 — SolarCalc Pro

Тема: контейнеризация серверного приложения с использованием Docker и написание
оптимального `Dockerfile`.

## Выполнение задания

Бэкенд SolarCalc Pro (FastAPI) упакован в Docker-образ. Код приложения не менялся:
настройки из лабораторной №3 уже читаются из переменных окружения, поэтому
контейнер настраивается флагами `-e` при запуске.

| Требование | Реализация |
|---|---|
| `.dockerignore` | [`.dockerignore`](../../.dockerignore) в корне: исключены `.env`, `.venv`, `node_modules`, тесты, логи, локальные БД, фронтенд и документация |
| Оптимизированный `Dockerfile` | [`Dockerfile`](../../Dockerfile) в корне: двухэтапная сборка на `python:3.14-slim` |
| Сборка образа | `docker build -t solarcalc-api:latest .` — без предупреждений |
| Запуск с пробросом порта и переменными | `docker run -p 8000:8000 -e SECRET_KEY=...` |
| Проверка `/health` | `GET /api/v1/health` отвечает 200 с хоста и изнутри контейнера; `HEALTHCHECK` показывает статус `healthy` |

## Как устроен Dockerfile

```text
Этап 1 (builder)                         Этап 2 (runtime)
python:3.14-slim                         python:3.14-slim
├── venv /opt/venv без pip               ├── пользователь solarcalc (не root)
├── COPY requirements.txt                ├── COPY --from=builder /opt/venv
└── pip install → /opt/venv  ──────────► ├── COPY backend/app
                                         ├── HEALTHCHECK /api/v1/health
                                         └── CMD python -m app
```

- **Базовый образ `python:3.14-slim`.** Минимальный Debian с Python, без компиляторов
  и лишних пакетов.
- **Два этапа.** На первом этапе пакеты ставятся в отдельное окружение `/opt/venv`.
  В финальный образ переносится только это окружение и код `backend/app`:
  без pip, `requirements.txt` и временных файлов установки.
- **Кэш слоёв.** `requirements.txt` копируется и устанавливается раньше кода. При правке
  кода Docker берёт слой с пакетами из кэша и пересобирает только последний слой.
- **Не root.** Приложение работает от системного пользователя `solarcalc`.
- **Настройки по умолчанию для контейнера.** `HTTP_HOST=0.0.0.0` — сервер слушает все
  интерфейсы, иначе проброшенный порт не дойдёт до приложения. `APP_ENV=production`,
  база SQLite лежит в `/app/data`.
- **`SECRET_KEY` в образе нет.** Ключ передаётся только при запуске; без него
  приложение не стартует.
- **`HEALTHCHECK`.** Docker каждые 30 секунд опрашивает `/api/v1/health` и показывает
  в `docker ps` статус `healthy` или `unhealthy`.
- **`CMD` в exec-форме.** Python работает как главный процесс контейнера и сразу
  получает сигнал остановки, поэтому `docker stop` завершает сервер корректно.

## Запуск

Команды выполняются из корня репозитория.

Сборка и проверка образа:

```bash
docker build -t solarcalc-api:latest .
docker images solarcalc-api
```

Запуск контейнера: порт 8000 пробрасывается наружу, ключ JWT генерируется на лету.

```bash
docker run -d --name solarcalc-api -p 8000:8000 -e SECRET_KEY=$(python -c "import secrets; print(secrets.token_urlsafe(48))") solarcalc-api:latest
```

В PowerShell команда записывается так же. Любую настройку из
[`backend/.env.example`](../../backend/.env.example) можно передать так же, через `-e`.
Например, порт, как в примере задания:

```bash
docker run -d --name solarcalc-api -p 8080:8080 -e HTTP_PORT=8080 -e SECRET_KEY=... solarcalc-api:latest
```

Проверка работоспособности (в Windows вместо `curl` — `curl.exe`):

```bash
curl http://localhost:8000/api/v1/health
docker exec solarcalc-api python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health').read().decode())"
docker ps
```

Swagger UI: <http://localhost:8000/docs>. Каталог оборудования при необходимости
заполняется внутри контейнера: `docker exec solarcalc-api python -m app.db.seed`.

Логи, остановка и удаление:

```bash
docker logs solarcalc-api
docker stop solarcalc-api
docker rm solarcalc-api
```

Данные SQLite хранятся внутри контейнера и удаляются вместе с ним. Чтобы сохранить
их между запусками, подключите том: `-v solarcalc-data:/app/data`.

## Результат проверки

- `docker build --check .`: `Check complete, no warnings found.`
- Сборка прошла без предупреждений. Благодаря `.dockerignore` контекст сборки
  занимает 252 КБ.
- Образ `solarcalc-api:latest` — 304 МБ, из них окружение с пакетами — 97 МБ,
  код приложения — 0,4 МБ.
- Запрос `curl -i http://localhost:8000/api/v1/health`:

  ```text
  HTTP/1.1 200 OK
  {"status":"pass","app_name":"SolarCalc Pro API (Docker)","version":"1.0.0","environment":"production","uptime_seconds":0.616}
  ```

  Имя приложения пришло из переданной переменной `-e APP_NAME=...`.
- Тот же ответ получен изнутри контейнера через `docker exec`.
- `docker ps`: `Up 28 seconds (healthy)   0.0.0.0:8000->8000/tcp`.
- `/docs` и `POST /api/v1/calculate` отвечают 200; запрос к NASA POWER из контейнера
  проходит.
- Вариант с `-p 8080:8080 -e HTTP_PORT=8080` отвечает на
  `http://localhost:8080/api/v1/health`.
- Без `SECRET_KEY` контейнер сразу завершается с ошибкой
  `SECRET_KEY: не задана` (до ЛР №5 — `secret_key Field required`).
- `docker stop` завершает контейнер за 1 секунду с кодом 0.
