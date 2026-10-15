# Отчёт по лабораторным работам

Проект: **SolarCalc Pro** — веб-система расчёта и проектирования солнечных электростанций.

## Лабораторная работа №1. Архитектура серверного приложения

Выполнены требования:

- описаны предметная область и роли: гость, зарегистрированный пользователь, администратор каталога;
- сформированы сценарии использования для расчёта станции, подбора оборудования, сохранения проекта и управления каталогом;
- описаны контейнеры Web Client, Backend API, Database и внешние интеграции;
- приведена ER-модель с пользователями, проектами, расчётами, оборудованием, регионами и кэшем инсоляции;
- указаны первичные и внешние ключи, ограничения, индексы и соответствие 3NF.

Результат: [ARCHITECTURE.md](ARCHITECTURE.md), исходные диаграммы — в [lab/01-architecture](lab/01-architecture).

## Лабораторная работа №2. REST API и OpenAPI 3.0

Сформирован контракт API на основе фактических маршрутов FastAPI:

- аутентификация: регистрация, вход, текущий пользователь;
- расчёты и оптимизация уклона;
- справочники регионов, приборов и оборудования;
- подбор комплекта и варианты конфигураций;
- CRUD сохранённых проектов;
- административное управление каталогом.

Результат: [openapi.yaml](openapi.yaml). Спецификация автоматически обновляется командой:

```powershell
& .\backend\.venv\Scripts\python.exe .\scripts\generate_openapi.py
```

В `components/schemas` добавлена единая схема `ErrorResponse` для ошибок API и валидации.

## Лабораторная работа №3. Clean / Layered Architecture

В проекте выделены слои:

- API: `backend/app/api` — HTTP-маршруты и зависимости;
- Domain/Service: `backend/app/services` — расчёты, инсоляция и подбор оборудования;
- Data: `backend/app/models` и `backend/app/db` — модели SQLAlchemy и подключение к БД;
- Configuration: `backend/app/core/config.py` — настройки из `.env` и переменных окружения.

Health-check `GET /health` возвращает статус, имя сервиса, версию, uptime и тип базы данных.
Шаблоны окружения находятся в `backend/.env.example` и `frontend/.env.local.example`.

## Лабораторная работа №4. Docker

Добавлены:

- [.dockerignore](.dockerignore) для исключения зависимостей, локальной БД, окружения и артефактов сборки;
- [Dockerfile](Dockerfile) на базе `python:3.13-slim`;
- запуск под отдельным пользователем `solarcalc`;
- автоматическое создание и заполнение SQLite при старте контейнера;
- Docker `HEALTHCHECK`, проверяющий `GET /health`.

Команды сборки и проверки:

```powershell
docker build -t solarcalc-pro:lab4 .
docker run --rm --name solarcalc-lab4 -p 8001:8000 `
  -e NASA_POWER_ENABLED=false solarcalc-pro:lab4
Invoke-RestMethod http://localhost:8001/health
```

## Проверка проекта

```powershell
cd backend
& .\.venv\Scripts\python.exe -m pytest -q

cd ..\frontend
npm run typecheck
```

На момент подготовки отчёта тесты backend и проверка TypeScript проходят успешно. Для сборки Docker Engine должен быть запущен.
