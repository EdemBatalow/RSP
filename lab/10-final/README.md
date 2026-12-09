# Лабораторная работа №10 (итоговая) — SolarCalc Pro

Тема: тестирование API, эксплуатационная готовность и финальная сборка сквозного проекта.

**Вариант:** сервис расчёта солнечной электростанции для частного дома с сохранением
проектов и выдачей коммерческих предложений. Репозиторий: <https://github.com/EdemBatalow/RSP>, тег `lab10`.

## Выполнение задания

| № | Требование | Реализация |
|---|---|---|
| Ф1 | `/health` проверяет PostgreSQL | `SELECT 1` через пул ([`app/db/health.py`](../../backend/app/db/health.py)); 200 `{"status":"UP","db":"UP"}` или 503 `{"status":"DOWN","db":"DOWN"}` |
| Ф2 | Журнал запросов | [`AccessLogMiddleware`](../../backend/app/api/middleware.py) сразу после `RequestContextMiddleware`: JSON с `requestId`, `method`, `path`, `status`, `latency_ms`, `userId`; заголовки, строка запроса и тело не пишутся |
| Ф3 | Healthcheck и запуск с чистого листа | у `db` — `pg_isready`, у `app` — запрос к `/api/v1/health`; цепочка `db` (healthy) → `migrate` (миграции) → `app` (наполняет пустой каталог `seed --if-empty` и запускает API) |
| Ф4 | Сквозной тест | [`tests/test_e2e.py`](../../backend/tests/test_e2e.py): регистрация → вход → расчёт → проект → список и карточка → предложение → 409 и 400 → удаление; на PostgreSQL со схемой из миграций при `TEST_DATABASE_URL` |
| Ф5 | Модульные тесты сервисов | [`test_offer_service.py`](../../backend/tests/test_offer_service.py) (7), [`test_project_service.py`](../../backend/tests/test_project_service.py) (3) — на заглушках, без базы |
| Ф6 | `openapi.yaml` синхронизирован | генерируется из кода (`scripts/generate_openapi.py`); тест сравнивает файл с приложением; `bearerAuth`, схема `Error`, ответы 400/401/403/404/409/500/503 |
| Ф7 | README — документация продукта | вариант, стек, архитектура, запуск с нуля, переменные окружения, тесты, примеры curl, журнал |
| Ф8 | Чистый репозиторий, тесты одной командой | `.env`, `__pycache__`, `node_modules`, `.next`, базы SQLite не отслеживаются; `cd backend && python -m pytest` |

## Архитектура и функциональность

Многослойный монолит на FastAPI:

```
HTTP ─► CORS → RequestContextMiddleware (X-Request-ID, перехват 500) → AccessLogMiddleware
     ─► api/v1: маршруты, DTO Pydantic (extra="forbid"), проверка JWT и роли
     ─► services: бизнес-правила и владение ресурсом (без HTTP и SQL)
     ─► domain: модели, ошибки, интерфейсы репозиториев
     ◄─ repositories: SQLAlchemy Core, перевод ошибок БД в ошибки домена ─► PostgreSQL 16
```

Сущности (3НФ, схема — [ARCHITECTURE.md](../../ARCHITECTURE.md)): `users`, `projects`
(владелец — пользователь), `offers` (по проекту, частичный уникальный индекс на одно
действующее предложение), каталог `solar_panels`, `inverters`, `batteries`, `insolation_cache`.

Роли: гость — расчёт, справочники и каталог на чтение; `user` — свои проекты и предложения;
`admin` — управление каталогом и доступ к записям всех пользователей.

Ключевые бизнес-правила: предложение выдаётся по своему проекту с готовой сметой (иначе 403
или 400); у проекта не больше одного действующего предложения (409); отменить можно только
действующее и не истёкшее (409); проект с предложениями удалить нельзя (409).

Эндпоинты API:

| Группа | Эндпоинты |
|---|---|
| Сервис | `GET /health`, `GET /api/v1/health` |
| Авторизация | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` |
| Расчёт | `POST /calculate`, `POST /calculate/tilt` |
| Каталог | `GET /equipment/panels\|inverters\|batteries`, `POST /equipment/select`, `POST /equipment/configurations` |
| Справочники | `GET /reference/regions\|appliances\|appliance-categories\|system-types\|battery-types\|azimuth-presets\|insolation` |
| Проекты | `GET\|POST /projects`, `GET\|PUT\|PATCH\|DELETE /projects/{id}`, `POST /projects/{id}/duplicate` |
| Предложения | `POST /offers`, `GET /offers/{id}`, `POST /offers/{id}/cancel` |
| Администрирование | `POST /admin/panels\|inverters\|batteries`, `PATCH\|DELETE /admin/…/{id}`, `GET /admin/stats` |

## Наблюдаемость

Проверка состояния ([`app/services/health.py`](../../backend/app/services/health.py),
[`app/db/health.py`](../../backend/app/db/health.py)):

```python
def is_available(self) -> bool:                       # EngineDatabaseProbe
    try:
        with self.engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError as error:
        logger.warning("[HEALTH] База данных недоступна: %s", reason)
        return False
    return True

def snapshot(self) -> dict[str, object]:              # HealthService
    state = "UP" if self.database.is_available() else "DOWN"
    return {"status": state, "db": state, "app_name": ..., "version": ...,
            "uptime_seconds": ..., "timestamp": datetime.now(UTC)}
# эндпоинт: if report.status != "UP": response.status_code = 503
```

Журнал запросов ([`app/api/middleware.py`](../../backend/app/api/middleware.py)):

```python
class AccessLogMiddleware:
    async def __call__(self, scope, receive, send):
        started = time.perf_counter()
        status = 500                                   # если обработчик упал
        async def send_with_status(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)
        try:
            await self.app(scope, receive, send_with_status)
        finally:                                       # без заголовков, строки запроса и тела
            fields = {"method": scope["method"], "path": scope["path"], "status": status,
                      "latency_ms": round((time.perf_counter() - started) * 1000, 1),
                      "userId": scope.get("state", {}).get("user_id")}
            access_logger.info("%s %s %s", fields["method"], fields["path"], status,
                               extra={"fields": fields})
```

`userId` кладёт в контекст запроса проверка токена (ЛР 9), `requestId` — `RequestContextMiddleware`
(ЛР 8). Все записи, включая служебные сообщения uvicorn, выводятся форматтером
`JsonFormatter` одной строкой JSON; собственный журнал доступа uvicorn отключён.

Фрагмент журнала контейнера `app` после серии запросов:

```json
{"timestamp": "2026-12-09T12:49:03.815Z", "level": "INFO", "logger": "solarcalc.access", "requestId": "023ab7f4-42ed-456c-812c-cf375085cdf9", "message": "POST /api/v1/projects 201", "method": "POST", "path": "/api/v1/projects", "status": 201, "latency_ms": 24.1, "userId": "40093a99-2a2e-47ef-abb2-0ffda31618fe"}
{"timestamp": "2026-12-09T12:49:03.867Z", "level": "INFO", "logger": "solarcalc.access", "requestId": "72b9d264-9944-4c61-aa8f-6dd5676f0487", "message": "POST /api/v1/offers 201", "method": "POST", "path": "/api/v1/offers", "status": 201, "latency_ms": 17.0, "userId": "40093a99-2a2e-47ef-abb2-0ffda31618fe"}
{"timestamp": "2026-12-09T12:49:03.876Z", "level": "INFO", "logger": "solarcalc.access", "requestId": "8fa69165-aafb-4682-9764-407d9a2d9cd6", "message": "POST /api/v1/offers 409", "method": "POST", "path": "/api/v1/offers", "status": 409, "latency_ms": 7.8, "userId": "40093a99-2a2e-47ef-abb2-0ffda31618fe"}
{"timestamp": "2026-12-09T12:49:03.880Z", "level": "INFO", "logger": "solarcalc.access", "requestId": "04915ab2-6656-4d70-b50c-c3b7ea80c764", "message": "GET /api/v1/projects 401", "method": "GET", "path": "/api/v1/projects", "status": 401, "latency_ms": 1.9, "userId": null}
```

## Тестирование

| Уровень | Файлы | Что проверяется |
|---|---|---|
| Модульные | `test_offer_service.py`, `test_project_service.py`, `test_calculations.py`, `test_equipment_selector.py` | цена и срок предложения, одно действующее предложение, истечение и отмена, владение и права администратора; расчётное ядро и подбор |
| Веб-слой | `test_api_errors.py`, `test_api_security.py`, `test_api.py`, `test_health.py` | валидация, `MALFORMED_JSON`, 404/405/500, `X-Request-ID`; 401/403, роли, владение; health 200/503 |
| Интеграционные | `test_repositories.py`, `test_migrations.py`, `test_database.py` | SQL-запросы, ограничения и перевод ошибок БД, пары миграций up/down и их соответствие моделям |
| Сквозной | `test_e2e.py` | основной сценарий варианта целиком; в журнале запросов нет токена и пароля |
| Контракт | `test_openapi.py`, `test_architecture.py` | `openapi.yaml` валиден и совпадает с кодом; сервисы не зависят от HTTP и SQL |

```bash
cd backend && python -m pytest                    # SQLite в памяти
TEST_DATABASE_URL=postgresql+psycopg://solarcalc:<DB_PASSWORD>@localhost:5432/solarcalc_test python -m pytest
```

Результат: **152 passed** на SQLite и **152 passed** на PostgreSQL 16, код возврата 0.

## Приёмочные проверки

Чистый запуск выполнялся в отдельном проекте Compose (`docker compose -p solarcalc-clean`,
порты 8010/5440), чтобы не стирать рабочую базу; команды те же, что и для основного проекта.

| № | Проверка | Ожидается | Фактический результат |
|---|---|---|---|
| П1 | `docker compose down -v && docker compose up --build -d` | контейнеры запускаются, миграции применяются | `db` healthy → `migrate` Exited (0): `1/u init_schema`, `2/u create_offers` → `app` healthy; каталог наполнен при старте: 22 панели, 17 инверторов, 26 аккумуляторов |
| П2 | `GET /api/v1/health` при работающей БД | 200, `UP`/`UP` | `HTTP/1.1 200 OK`, `{"status":"UP","db":"UP",…}`, заголовок `X-Request-ID` |
| П3 | `GET /api/v1/health` после `docker compose stop db` | 503, `DOWN`/`DOWN` | `HTTP/1.1 503 Service Unavailable`, `{"status":"DOWN","db":"DOWN",…}`; после `docker compose start db` — снова 200 `UP` |
| П4 | Журнал `app` после серии запросов | `requestId`, метод, путь, статус, время; нет паролей и токенов | записи JSON с `requestId`, `method`, `path`, `status`, `latency_ms`, `userId` (фрагмент выше); поиск пароля, токена, `Bearer` и `authorization` в журнале — 0 совпадений |
| П5 | Все автотесты одной командой | exit code 0 | `python -m pytest`: 152 passed, код 0 (SQLite и PostgreSQL) |
| П6 | Валидация `openapi.yaml` | 0 ошибок | `openapi-spec-validator` — без ошибок; `redocly lint` — «Your API description is valid», 0 ошибок (7 предупреждений: нет поля `license`, у публичных справочников без параметров нет ответов 4xx); тест синхронности с кодом проходит |
| П7 | Чистота репозитория и документация | нет `.env` и артефактов; полный README | `git ls-files` не содержит `.env`, `__pycache__`, `node_modules`, `.next`, `*.db`; README: вариант, стек, архитектура, запуск с нуля, переменные, тесты, примеры curl (примеры выполнены на работающем API) |

## Выводы

За курс собран сквозной серверный продукт: от архитектурного описания и контракта OpenAPI до
многослойного приложения на FastAPI с PostgreSQL, миграциями и запуском одной командой
Docker Compose. Бизнес-правила живут в сервисах и проверяются модульными тестами без базы,
а входные данные, права доступа и ошибки обрабатываются единообразно на границе HTTP.
Безопасность построена на хешах bcrypt и подписанных JWT с ролями и проверкой владельца.
Наблюдаемость обеспечивают диагностический `/health`, который видит отказ базы, и JSON-журнал
с идентификатором запроса, связывающий ответ клиента с записью сервера. Сквозной тест и тест
синхронности контракта не дают незаметно сломать основной сценарий и документацию.
