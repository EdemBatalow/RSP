# Лабораторная работа №2 — SolarCalc Pro

Тема: проектирование REST API и спецификация OpenAPI 3.0.

Ниже — состояние на момент ЛР2 (ветка `lab-02-openapi`). Как контракт менялся
дальше, описано в конце отчёта.

## Выполнение задания

| Требование | Реализация |
|---|---|
| Таблица эндпоинтов | раздел «REST API Specs» в `ARCHITECTURE.md`: метод, URI, описание, доступ, код ответа |
| Спецификация | `openapi.yaml` в корне репозитория, формат YAML, OpenAPI 3.0.3 |
| Схемы запросов и ответов | `components/schemas`, ссылки через `$ref` |
| Схема ошибки | `ErrorResponse`: `detail` (обязательное), `errors` (детали полей) |
| Авторизация | схема `HTTPBearer` (JWT), указана у защищённых операций |
| Проверка | `openapi-spec-validator`: ошибок нет; просмотр в Swagger Editor |

## Принципы REST в проекте

- URI называют ресурсы, а не действия: `/projects`, `/projects/{project_id}`.
- Действие задаёт HTTP-метод: `GET` читает, `POST` создаёт, `PATCH` меняет часть
  полей, `DELETE` удаляет.
- Идентификатор ресурса передаётся в пути, фильтры — в query
  (`/equipment/panels?min_power_w=400`), данные — в теле JSON.
- Код ответа говорит о результате: `200`, `201 Created`, `204 No Content`,
  `422` при ошибке входных данных.
- Все бизнес-маршруты имеют версию в префиксе `/api/v1`.

## Эндпоинты

В спецификации 28 путей и 34 операции. Основные группы:

| Группа | Операции |
|---|---|
| Служебные | `GET /health` |
| Авторизация | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` |
| Справочники | регионы, приборы, категории приборов, типы систем и АКБ, азимуты, инсоляция |
| Расчёт | `POST /calculate`, `POST /calculate/tilt` |
| Оборудование | списки панелей, инверторов, АКБ; подбор комплекта; варианты комплектации |
| Проекты | список, создание, чтение, `PATCH`, удаление, дублирование |
| Администрирование | `POST`, `PATCH`, `DELETE` для каталога; `GET /admin/stats` |

Полная таблица с кодами ответов — в `ARCHITECTURE.md`.

## Схемы данных

Входные DTO: `UserCreate`, `UserLogin`, `CalculationRequest`, `TiltRequest`,
`EquipmentSelectRequest`, `ConfigurationsRequest`, `ProjectCreate`, `ProjectUpdate`,
`SolarPanelCreate`/`Update`, `InverterCreate`/`Update`, `BatteryCreate`/`Update`.

Выходные DTO: `Token`, `UserOut`, `CalculationResponse`, `TiltResponse`,
`EquipmentSelectResponse`, `ConfigurationOut`, `ProjectOut`, `ProjectSummary`,
`RegionOut`, `SolarPanelOut` и вложенные схемы результатов расчёта.

Фрагмент спецификации:

```yaml
/api/v1/projects:
  post:
    summary: Сохранить проект
    requestBody:
      required: true
      content:
        application/json:
          schema:
            $ref: '#/components/schemas/ProjectCreate'
    responses:
      '201':
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/ProjectOut'
      '422':
        description: Ошибка валидации входных данных
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/ErrorResponse'
    security:
    - HTTPBearer: []
```

Пример ошибки (`POST /api/v1/auth/register` с неверным email), сокращён:

```json
{
  "detail": "value is not a valid email address: An email address must have an @-sign.",
  "errors": [
    {"type": "value_error", "loc": ["body", "email"], "msg": "value is not a valid email address: ..."}
  ]
}
```

## Получение спецификации

Контракт строится из кода FastAPI, поэтому не расходится с реализацией:

```bash
python scripts/generate_openapi.py
```

Скрипт берёт схему приложения, приводит её к OpenAPI 3.0.3 (Pydantic выдаёт
`type: null` и `const` из JSON Schema 2020-12, в 3.0 это `nullable` и `enum`),
добавляет `ErrorResponse` и подставляет её в ответы `422`.

## Проверка

- `openapi-spec-validator openapi.yaml` — `OK`, структура соответствует OpenAPI 3.0.3.
- Просмотр в Swagger Editor: editor.swagger.io → File → Import file → `openapi.yaml`.
- Swagger UI работающего сервера: `http://127.0.0.1:8000/docs`.
- Тесты backend: **53 теста прошли**.

## Развитие контракта в следующих работах

Текущий `openapi.yaml` в `main` строится тем же скриптом и дополнен:

- ЛР7 — ресурс `offers` (коммерческие предложения) и `PUT /projects/{project_id}`;
- ЛР8 — единая схема `Error` (`code`, `message`, `details`, `requestId`,
  `timestamp`), код 400 вместо 422, заголовок `X-Request-ID`;
- ЛР9 — схема `bearerAuth`, ответы 401 и 403, `security: []` у публичных операций;
- ЛР10 — тест синхронизации `openapi.yaml` с приложением и проверка `redocly lint`.

Актуальная таблица эндпоинтов — раздел «REST API Specs» в `ARCHITECTURE.md`.
