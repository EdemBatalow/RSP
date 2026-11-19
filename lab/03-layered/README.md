# Лабораторная работа №3 — SolarCalc Pro

Тема: создание каркаса приложения, Clean / Layered Architecture и настройка окружения.

## Выполнение задания

Рабочий backend разделён на слои. Адреса и форматы существующих API сохранены.

| Требование | Реализация |
|---|---|
| Каркас приложения | FastAPI, сборка в `app/main.py`, запуск `python -m app` |
| Слой API | `app/api/v1`: параметры, вызов сервиса, сериализация ответа |
| Слой сервисов | `app/services`: расчёт, подбор, авторизация, проекты, справочники |
| Слой данных | `app/repositories`: SQLAlchemy-реализации хранения |
| Инверсия зависимостей | `Protocol`-интерфейсы и сборка реализаций через `Depends` |
| Внешний источник данных | `app/integrations/nasa_power.py` |
| Окружение | `app/core/config.py`, `backend/.env.example` |
| Исключения Git | `.env`, зависимости, кэши, локальные БД и сборки в `.gitignore` |
| Health check | `GET /api/v1/health`, код 200, JSON с метаданными и uptime |

## Структура и взаимодействие

```text
backend/app/
├── main.py                   # сборка приложения и обработка ошибок
├── __main__.py               # запуск с адресом и портом из окружения
├── api/                      # HTTP и сборка зависимостей
│   └── v1/                   # маршруты
├── services/                 # бизнес-сценарии и интерфейсы хранения
├── repositories/             # SQL-запросы и кэш
├── integrations/             # HTTP NASA POWER
├── schemas/                  # входные и выходные DTO
├── models/                   # ORM-модели
├── db/                       # соединение и наполнение БД
├── core/                     # конфигурация, безопасность, ошибки
└── data/                     # исходные справочники
```

Пример: `PATCH /api/v1/projects/{project_id}` передаёт изменения `ProjectService`.
Сервис проверяет владельца и вызывает репозиторий. SQLAlchemy-репозиторий сохраняет
данные. API возвращает результат или переводит ошибку сервиса в код HTTP.
Сервис можно вызвать из CLI или теста с хранилищем в памяти.

## Запуск

Из корня репозитория, если зависимости ещё не установлены:

```powershell
python -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt -r backend/requirements-dev.txt
backend/.venv/Scripts/python.exe scripts/init_env.py
cd backend
.venv/Scripts/python.exe -m app.db.seed
.venv/Scripts/python.exe -m app
```

Инициализатор не перезаписывает существующий `.env`. Он создаёт случайный локальный
`SECRET_KEY`, не выводя его на экран. Настройки `APP_NAME`, `APP_VERSION`, `APP_ENV`,
`HTTP_HOST`, `HTTP_PORT` читаются из окружения и `.env`. Переменные процесса имеют
приоритет. Реальный `.env` исключён из Git, шаблон не содержит секретов.

В другом терминале:

```powershell
curl.exe -i http://127.0.0.1:8000/api/v1/health
```

Пример ответа, uptime меняется:

```json
{
  "status": "pass",
  "app_name": "SolarCalc Pro API",
  "version": "1.0.0",
  "environment": "development",
  "uptime_seconds": 12.345
}
```

Эндпоинт проверяет доступность процесса без токена, запросов к БД и внешнему API.
Это не проверка готовности всех зависимостей. Старый `/health` также работает.
Swagger UI: `http://127.0.0.1:8000/docs`.

Проверка из папки `backend`:

```powershell
.venv/Scripts/python.exe -m pytest -p no:cacheprovider
```

HTTP-тесты используют SQLite в памяти. Проверяются расчёты, кэш, каталог, права
доступа, CRUD проектов, конфигурация, health и границы слоёв. Отдельный тест
вызывает `ProjectService` с хранилищем в памяти без HTTP и SQLAlchemy.

Результат проверки: **72 теста прошли**. Спецификация `openapi.yaml` прошла
валидацию OpenAPI 3.0.3. На отдельно запущенном сервере с временной БД проверены
`/api/v1/health`, `/health` и `/docs`: все вернули HTTP 200; настройки имени,
окружения и порта из переменных процесса применились.
