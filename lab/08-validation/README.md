# Лабораторная работа №8 — SolarCalc Pro

Тема: валидация входных данных и централизованная обработка ошибок.

Правила проверки описаны декларативно в DTO (Pydantic), все ошибки превращаются в ответ
единого формата в одном модуле, у каждого ответа есть заголовок `X-Request-ID`, а его
значение попадает в тело ошибки и в каждую строку журнала.

## Выполнение задания

| № | Требование | Реализация |
|---|---|---|
| В1 | Декларативные правила для всех DTO POST и PUT, не слабее ограничений БД | `Field(...)`, `Annotated`-типы и `EmailStr` в [`app/schemas/`](../../backend/app/schemas/); длины строк и диапазоны совпадают с `migrations/` или строже |
| В2 | Проверка связи двух полей | `peak_power_w ≥ power_w` у инвертора, «регион или обе координаты» у расчёта |
| В3 | `limit` 1–100, `offset ≥ 0`, формат `id` | `Query(ge=1, le=100)`, `Query(ge=0)`, параметр пути типа `UUID` |
| В4 | Неизвестные поля и неверный JSON → 400 | базовый класс [`RequestModel`](../../backend/app/schemas/base.py) с `extra="forbid"`; `MALFORMED_JSON` |
| В5 | Один компонент обработки ошибок | [`app/api/errors.py`](../../backend/app/api/errors.py); в эндпоинтах и сервисах ответов об ошибках нет |
| В6 | Формат таблицы 2, коды таблицы 3 | [`app/schemas/error.py`](../../backend/app/schemas/error.py), схема `Error` в [`openapi.yaml`](../../openapi.yaml) |
| В7 | 500 без подробностей, `X-Request-ID` | [`RequestContextMiddleware`](../../backend/app/api/middleware.py); стек — только в журнал |
| В8 | Не меньше четырёх HTTP-тестов | [`tests/test_api_errors.py`](../../backend/tests/test_api_errors.py) — 10 тестов |

## Правила валидации

| DTO | Поле | Правило | Ограничение БД |
|---|---|---|---|
| `UserCreate` | `email` | формат e-mail, до 320 символов | `VARCHAR(320)`, `CHECK` на `@` |
| | `password` | 8–128 символов | — |
| | `full_name` | до 200 символов | `VARCHAR(200)` |
| `UserLogin` | `email`, `password` | формат e-mail; пароль 1–128 | — |
| `ProjectCreate`, `ProjectReplace` | `title` | 1–200 символов, не из одних пробелов; в `PUT` обязательно | `VARCHAR(200)`, `CHECK (title <> '')` |
| | `input_data` | JSON-объект; в `PUT` обязательно | `jsonb`, `CHECK` на объект |
| `ProjectUpdate` (PATCH) | `title`, `input_data` | можно не передавать, но нельзя `null` | `NOT NULL` |
| `OfferCreate` | `project_id` | UUID | `UUID` |
| | `configuration_key` | 1–40 символов, `^[a-z_]+$` | `VARCHAR(40)` |
| | `valid_days` | 1–30 | `CHECK (valid_until > created_at)` |
| `CalculationRequest` | `monthly_consumption_kwh` | ровно 12 значений, 0–30 000, сумма > 0 | — |
| | `devices[].power_w`, `hours_per_day`, `quantity` | (0; 30 000], (0; 24], 1–100 | — |
| | `latitude`, `longitude` | −85…85, −180…180 | — |
| | `region_slug` | 1–80 символов, `^[a-z0-9_-]+$` | — |
| | `battery_count` | 1–4 | — |
| | `backup_hours`, `essential_load_w`, `tariff_rub_kwh` | 1–72 ч, 50–20 000 Вт, (0; 100] ₽ | — |
| `SolarPanelCreate` | `name`, `manufacturer`, `slug` | 1–200, 1–120, 1–160, не пустые | `VARCHAR(200/120/160) NOT NULL` |
| | `power_w`, `width_mm`, `height_mm` | (0; 1500], (0; 3000] | `CHECK (> 0)` |
| | `cell_type`, `product_url`, `image_url` | до 60, 500, 500 символов | `VARCHAR(60/500)` |
| | `price` | 0 … 9 999 999 999,99 | `NUMERIC(12,2) CHECK (price >= 0)` |
| `InverterCreate` | `type` | `hybrid`, `off_grid`, `on_grid` | `CHECK (type IN …)` |
| | `power_w`, `peak_power_w` | (0; 100 000], `peak_power_w ≥ power_w` | `CHECK (> 0)`, `CHECK (>= 0)` |
| | `battery_voltage`, `efficiency` | (0; 1000], 0–100 | `CHECK (> 0)`, `CHECK (0..100)` |
| `BatteryCreate` | `type`, `capacity_ah`, `voltage`, `dod` | `AGM/GEL/LiFePO4`, (0; 5000], (0; 1000], (0; 1] | `CHECK` на те же значения |
| `*Update` каталога | все поля | те же правила; обязательные поля нельзя обнулить | `NOT NULL` |
| `ConfigurationsRequest` | `roof_capacity_panels` | 1–2000 | — |

Где какая проверка:

| Уровень | Что проверяется | Пример |
|---|---|---|
| DTO | формат, длины, диапазоны, связь полей | `valid_days` от 1 до 30; `peak_power_w ≥ power_w` |
| Сервис | правила, зависящие от состояния системы | нет сметы → `INVALID_INPUT`; второе действующее предложение → `CONFLICT` |
| База | последний рубеж | `CHECK (total_price > 0)`, частичный `UNIQUE` на действующее предложение |

## Формат ошибки и коды

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Запрос не прошёл проверку",
    "details": [{ "field": "valid_days", "issue": "Input should be greater than or equal to 1" }],
    "requestId": "9a4f1c7e-6b1d-4a43-9a52-0f6a7f0c8e11",
    "timestamp": "2026-12-09T12:35:37Z"
  }
}
```

| Код | Статус | Когда |
|---|---|---|
| `VALIDATION_ERROR` | 400 | нарушено правило DTO, параметра запроса или пути |
| `MALFORMED_JSON` | 400 | синтаксис JSON, неверный тип значения, неизвестное поле |
| `INVALID_INPUT` | 400 | бизнес-правило сервиса (`InvalidInputError`) |
| `UNAUTHORIZED` | 401 | нет или недействителен токен |
| `FORBIDDEN` | 403 | недостаточно прав |
| `NOT_FOUND` | 404 | ресурс не найден или неизвестный путь |
| `METHOD_NOT_ALLOWED` | 405 | метод не поддерживается для пути |
| `CONFLICT` | 409 | конфликт с состоянием (`ConflictError`) |
| `INTERNAL_ERROR` | 500 | любая непредвиденная ошибка; клиент видит только общее сообщение |

## Ключевые фрагменты

Запрет неизвестных полей и проверка связи полей:

```python
class RequestModel(BaseModel):
    model_config = ConfigDict(extra="forbid")

class InverterBase(RequestModel):
    power_w: int = Field(gt=0, le=100_000)
    peak_power_w: int | None = Field(default=None, ge=0, le=300_000)

    @model_validator(mode="after")
    def _peak_not_below_nominal(self):
        if self.peak_power_w is not None and self.peak_power_w < self.power_w:
            raise ValueError("peak_power_w должна быть не меньше power_w")
        return self
```

Идентификатор запроса и перехват непредвиденных ошибок
([`app/api/middleware.py`](../../backend/app/api/middleware.py)):

```python
request_id = str(uuid.uuid4())
token = request_id_var.set(request_id)          # → тело ошибки и каждая строка журнала
async def send_with_request_id(message):
    if message["type"] == "http.response.start":
        MutableHeaders(scope=message)["X-Request-ID"] = request_id
    await send(message)
try:
    await self.app(scope, receive, send_with_request_id)
except Exception as exc:
    await unexpected_error_response(exc)(scope, receive, send_with_request_id)
```

Централизованный обработчик ([`app/api/errors.py`](../../backend/app/api/errors.py)):

```python
DOMAIN_ERRORS = ((InvalidInputError, 400, "INVALID_INPUT"), (AuthenticationError, 401, "UNAUTHORIZED"),
                 (PermissionDeniedError, 403, "FORBIDDEN"), (NotFoundError, 404, "NOT_FOUND"),
                 (ConflictError, 409, "CONFLICT"))

def unexpected_error_response(exc):
    logger.error("Необработанная ошибка: %s", exc, exc_info=exc)   # полный стек — только в журнал
    return error_response(500, "INTERNAL_ERROR", INTERNAL_MESSAGE)
```

Обработчик ЛР 7 из `app/main.py` удалён; `main.py` только подключает промежуточное ПО,
обработчики и описание ошибок в OpenAPI ([`app/api/openapi.py`](../../backend/app/api/openapi.py)):
стандартный ответ 422 заменён на 400, все ответы 4xx/5xx ссылаются на общую схему `Error`,
у всех ответов описан заголовок `X-Request-ID`. Фронтенд читает `error.message` и
`error.details`.

## Запуск

```bash
docker compose up --build -d
cd backend && python -m pytest
```

## Результат проверки

HTTP-тесты [`tests/test_api_errors.py`](../../backend/tests/test_api_errors.py): у каждого
ответа свой `X-Request-ID`; все ошибочные поля в `details`; связь полей; неизвестное
поле, битый JSON и неверный тип → `MALFORMED_JSON`; `limit`, `offset`, `id` → `VALIDATION_ERROR`;
404 и 405; бизнес-правило → `INVALID_INPUT`; 500 без текста исключения, а в журнале — стек и
тот же `requestId`. Весь набор: **140 passed**.

Приёмочные проверки на Docker Compose (PostgreSQL):

| № | Проверка | Ожидается | Фактический результат |
|---|---|---|---|
| П1 | `POST /offers` с тремя ошибочными полями | 400, `VALIDATION_ERROR`, все поля | 400, `VALIDATION_ERROR`, details: `project_id`, `configuration_key`, `valid_days` |
| П2 | `POST /calculate`: широта без долготы и региона | 400, `VALIDATION_ERROR` | 400, `VALIDATION_ERROR`, «Укажите регион или координаты объекта» |
| П3 | `POST /auth/register` с `"role":"admin"` | 400, `MALFORMED_JSON` | 400, `MALFORMED_JSON`, `role: неизвестное поле` |
| П4 | `POST /projects` с телом `{"title":` | 400, `MALFORMED_JSON` | 400, `MALFORMED_JSON`, `body: некорректный JSON: Expecting value` |
| П5 | `GET /projects?limit=1000` | 400, `VALIDATION_ERROR`, поле `limit` | 400, `VALIDATION_ERROR`, `limit: Input should be less than or equal to 100` |
| П6 | `GET /projects/abc` | 400, `VALIDATION_ERROR` | 400, `VALIDATION_ERROR`, `project_id: Input should be a valid UUID` |
| П7 | Предложение по проекту без сметы | 400, `INVALID_INPUT` | 400, `INVALID_INPUT`, «В проекте нет расчёта со сметой — сначала рассчитайте систему» |
| П8 | `GET /projects/{несуществующий}` | 404, `NOT_FOUND` | 404, `NOT_FOUND`, «Проект не найден» |
| П9 | `POST /auth/login` при `docker compose stop db` | 500, `INTERNAL_ERROR`, общее сообщение; в журнале полный текст | 500, «Внутренняя ошибка сервера. Сообщите администратору идентификатор запроса.»; в журнале `ERROR [da20c058-…] solarcalc.errors: Необработанная ошибка: (psycopg.OperationalError) failed to resolve host 'db'` и стек вызовов |

Во всех ответах `error.requestId` совпадает с заголовком `X-Request-ID`.

## Выводы

Некорректный запрос отсекается до бизнес-логики, и клиент сразу видит все ошибочные поля.
Правила, зависящие от состояния системы, остались в сервисе, ограничения базы — последним
рубежом. Обработка ошибок собрана в одном модуле: забыть скрыть подробности 500 нельзя, а
по `requestId` из ответа администратор находит в журнале полный текст и стек ошибки.
