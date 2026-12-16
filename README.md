# SolarCalc Pro

Веб-платформа для расчёта и проектирования солнечных электростанций: пользователь вводит
потребление и параметры крыши, получает мощность массива, ёмкость аккумуляторов, мощность
инвертора, помесячную выработку, смету и подбор реального оборудования со ссылками на
карточки товаров.

Оборудование берётся из каталога магазина «Комфортный дом» (комфортныйдом82.рф, Симферополь):
22 модели панелей, 17 инверторов, 26 аккумуляторов с актуальными ценами.

---

## Содержание

- [О продукте](#о-продукте)
- [Стек](#стек)
- [Архитектура](#архитектура)
- [Запуск с нуля через Docker Compose](#запуск-с-нуля-через-docker-compose)
- [Структура репозитория](#структура-репозитория)
- [Быстрый старт](#быстрый-старт)
- [Backend](#backend)
- [Frontend](#frontend)
- [Методика расчёта](#методика-расчёта)
- [Проверка точности](#проверка-точности)
- [API](#api)
- [Тесты](#тесты)
- [Известные ограничения](#известные-ограничения)

---

## О продукте

**Вариант:** сервис расчёта солнечной электростанции для частного дома с сохранением
проектов и выдачей коммерческих предложений.

| Сущность | Что хранит | Таблица |
|---|---|---|
| Пользователь | e-mail, хеш пароля bcrypt, роль `user`/`admin` | `users` |
| Проект | исходные данные, результат расчёта, подобранный комплект, раскладка на крыше | `projects` |
| Коммерческое предложение | цена комплекта, срок действия, статус `active`/`cancelled`/`expired` | `offers` |
| Каталог | панели, инверторы, аккумуляторы с ценами и ссылками | `solar_panels`, `inverters`, `batteries` |
| Кэш инсоляции | помесячная радиация по координатам из NASA POWER | `insolation_cache` |

Роли: **гость** считает станцию и смотрит каталог; **user** сохраняет свои проекты и получает
по ним коммерческие предложения; **admin** ведёт каталог и видит проекты всех пользователей.

Бизнес-правила предложений: выдаётся только по своему проекту с готовой сметой; у проекта не
больше одного действующего предложения; отменить можно только действующее и не истёкшее;
проект с выданными предложениями удалить нельзя.

## Стек

| Часть | Технологии |
|---|---|
| Backend | Python 3.14, FastAPI, Pydantic 2, SQLAlchemy 2 (Core), psycopg 3, PyJWT, bcrypt, uvicorn |
| База данных | PostgreSQL 16, миграции golang-migrate (`migrations/*.sql`); SQLite для локального запуска |
| Frontend | Next.js 15, React 19, TypeScript, Tailwind 4, Zustand |
| Инфраструктура | Docker (многоэтапный образ), Docker Compose: `db` → `migrate` → `app` |
| Тесты | pytest, FastAPI TestClient, openapi-spec-validator |

## Архитектура

Многослойный монолит, зависимости направлены внутрь:

```
HTTP ─► middleware: CORS → X-Request-ID и перехват 500 → журнал запросов (JSON)
     ─► api/v1 (маршруты, DTO Pydantic, проверка JWT и ролей)
     ─► services (бизнес-правила, владение ресурсом; без HTTP и SQL)
     ─► domain (модели, ошибки, интерфейсы репозиториев)
     ◄─ repositories (SQLAlchemy Core, перевод ошибок БД в ошибки домена) ─► PostgreSQL
```

Ошибки всех слоёв превращаются в ответ единого формата в `backend/app/api/errors.py`.
Подробно — [ARCHITECTURE.md](ARCHITECTURE.md): контейнеры, компоненты, схема БД
([бд.png](бд.png)), диаграмма C4 ([C4.png](C4.png)). Контракт API — [openapi.yaml](openapi.yaml).

## Запуск с нуля через Docker Compose

```bash
git clone https://github.com/EdemBatalow/RSP.git && cd RSP
python scripts/init_env.py        # .env со случайными DB_PASSWORD и JWT_SECRET
#   или: cp .env.example .env и задать DB_PASSWORD и JWT_SECRET вручную
docker compose up --build -d      # db → migrate (SQL-миграции) → app (наполняет пустой каталог)
curl -s http://localhost:8000/api/v1/health
# {"status":"UP","db":"UP",...}
```

API — <http://localhost:8000/api/v1>, Swagger UI — <http://localhost:8000/docs>. Ничего
вручную делать не нужно: миграции применяет сервис `migrate`, пустой каталог оборудования
наполняет контейнер `app` при старте. У `db` и `app` настроен healthcheck: `app`
становится `unhealthy`, если `/api/v1/health` отвечает 503 (база недоступна).
Первый зарегистрированный аккаунт получает роль `admin`.

Полный сброс данных: `docker compose down -v && docker compose up --build -d`.

### Переменные Docker Compose (`.env`)

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `DB_USER`, `DB_NAME` | `solarcalc` | Пользователь и база PostgreSQL |
| `DB_PASSWORD` | обязательна | Пароль базы: только латинские буквы и цифры |
| `DB_MAX_CONNS` | `10` | Пул соединений приложения |
| `DB_HOST_PORT` | `5432` | Порт PostgreSQL на хосте (только 127.0.0.1) |
| `HTTP_PORT` | `8000` | Порт API на хосте (только 127.0.0.1) |
| `JWT_SECRET` | обязательна | Ключ подписи JWT, не короче 32 символов |
| `JWT_TTL` | `1209600` | Время жизни токена, секунды |

Переменные приложения при запуске без Docker — в разделе [Настройки](#настройки).

### Примеры запросов

```bash
API=http://localhost:8000/api/v1

# регистрация и вход
curl -s -X POST $API/auth/register -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"solar-test-password"}'
TOKEN=$(curl -s -X POST $API/auth/login -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"solar-test-password"}' \
  | python -c "import sys, json; print(json.load(sys.stdin)['access_token'])")

# расчёт станции (без токена)
curl -s -X POST $API/calculate -H "Content-Type: application/json" \
  -d '{"monthly_consumption_kwh":[300,280,260,220,200,190,210,220,230,260,290,320],"region_slug":"simferopol","system_type":"hybrid","roof":{"azimuth":0}}' > calc.json

# сохранить проект с расчётом и выдать по нему коммерческое предложение
PROJECT=$(python -c "import json; print(json.dumps({'title':'Мой дом','input_data':{},'calculation_result':json.load(open('calc.json'))}))" \
  | curl -s -X POST $API/projects -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d @- \
  | python -c "import sys, json; print(json.load(sys.stdin)['id'])")
curl -s -X POST $API/offers -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d "{\"project_id\":\"$PROJECT\"}"
curl -s "$API/projects?limit=10&offset=0" -H "Authorization: Bearer $TOKEN"

# ошибка в едином формате: 409 CONFLICT при повторной выдаче
curl -s -X POST $API/offers -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d "{\"project_id\":\"$PROJECT\"}"
```

### Журнал и наблюдаемость

Приложение пишет журнал в stdout в формате JSON, по одной записи на запрос:

```json
{"timestamp": "2026-12-09T12:49:03.815Z", "level": "INFO", "logger": "solarcalc.access",
 "requestId": "023ab7f4-…", "message": "POST /api/v1/projects 201", "method": "POST",
 "path": "/api/v1/projects", "status": 201, "latency_ms": 24.1, "userId": "40093a99-…"}
```

Заголовки (в том числе `Authorization`), строка запроса и тело не пишутся. Тот же `requestId`
возвращается в заголовке `X-Request-ID` и в теле ошибки, поэтому по ответу клиента ошибка
находится в журнале: `docker compose logs app | grep <requestId>`.

### Лабораторные работы

Ветка `main` содержит полностью выполненную работу. Состояние проекта после каждой
лабораторной сохранено в отдельной ветке (столбец «Ветка»).

| № | Тема | Отчёт | Ветка |
|---|---|---|---|
| 1 | Архитектура информационной системы | [lab/01-architecture](lab/01-architecture/) | `lab-01-architecture` |
| 2 | REST API и спецификация OpenAPI 3.0 | [lab/02-openapi](lab/02-openapi/README.md) | `lab-02-openapi` |
| 3 | Многослойная архитектура | [lab/03-layered](lab/03-layered/README.md) | `lab-03-layered` |
| 4 | Docker | [lab/04-docker](lab/04-docker/README.md) | `lab-04-docker` |
| 5 | PostgreSQL, миграции, Docker Compose | [lab/05-postgres-compose](lab/05-postgres-compose/README.md) | `lab-05-postgres-compose` |
| 6 | Слой доступа к данным (Repository) | [lab/06-repository](lab/06-repository/README.md) | `lab-06-repository` |
| 7 | Сервисный слой и CRUD | [lab/07-service-layer](lab/07-service-layer/README.md) | `lab-07-service-layer` |
| 8 | Валидация и обработка ошибок | [lab/08-validation](lab/08-validation/README.md) | `lab-08-validation` |
| 9 | Аутентификация и авторизация JWT | [lab/09-auth](lab/09-auth/README.md) | `lab-09-auth` |
| 10 | Тестирование, наблюдаемость и сборка | [lab/10-final](lab/10-final/README.md) | `lab-10-final` |

---

## Структура репозитория

```
SolarCalc Pro/
├── DESIGN.md              дизайн-система: цвет, типографика, движение, компоненты
├── COPY.md                весь текст интерфейса на русском
├── Dockerfile             образ бэкенда: двухэтапная сборка на python:3.14-slim
├── .dockerignore          что не отправлять в Docker при сборке образа
├── docker-compose.yml     PostgreSQL, миграции и бэкенд одной командой
├── .env.example           шаблон настроек Docker Compose; рабочий .env не в Git
├── migrations/            SQL-миграции схемы PostgreSQL (golang-migrate)
├── lab/                   отчёты по лабораторным работам
├── backend/               FastAPI + SQLAlchemy: расчёты, каталог, проекты, авторизация
│   ├── app/
│   │   ├── api/           middleware, обработчик ошибок, описание ошибок в OpenAPI
│   │   ├── api/v1/        эндпоинты: calculate, equipment, reference, projects, offers, auth, admin
│   │   ├── core/          конфигурация, JWT и пароли, идентификатор запроса и журнал
│   │   ├── domain/        доменные модели, ошибки и интерфейсы репозиториев
│   │   ├── data/          каталог оборудования, регионы, типовые приборы
│   │   ├── db/            сессии, создание схемы, наполнение справочника
│   │   ├── models/        таблицы SQLAlchemy
│   │   ├── schemas/       схемы Pydantic
│   │   ├── services/      бизнес-сценарии, расчётное ядро, интерфейсы хранения
│   │   ├── repositories/  SQL-запросы и сохранение данных
│   │   └── integrations/  адаптер внешнего API NASA POWER
│   └── tests/             модульные, HTTP, интеграционные и сквозной (E2E) тесты
└── frontend/              Next.js 15 + TypeScript + Tailwind 4
    └── src/
        ├── app/           маршруты: /, /calculator, /calculator/roof, /projects, /admin, /login
        ├── components/    лендинг, калькулятор, редактор крыши, UI-примитивы
        ├── lib/           API-клиент, форматирование, клиентские формулы
        └── store/         Zustand: состояние калькулятора и авторизации
```

---

## Быстрый старт

Нужны **Python 3.11+** и **Node.js 20+**. PostgreSQL не обязателен: без него бэкенд
работает на SQLite. Бэкенд вместе с PostgreSQL запускается через Docker Compose (шаг 4).

### 1. Backend

```bash
cd backend

python -m venv .venv
.venv\Scripts\activate            # Windows
# source .venv/bin/activate       # macOS / Linux

pip install -r requirements.txt
python ../scripts/init_env.py   # локальный .env со случайным JWT_SECRET
python -m app.db.seed             # создаёт таблицы и наполняет каталог

python -m app                     # адрес и порт из .env
```

Проверка: <http://localhost:8000/api/v1/health>, документация — <http://localhost:8000/docs>.
Лабораторная №3: [слои, запуск и проверка](lab/03-layered/README.md).

### 2. Frontend

В отдельном терминале:

```bash
cd frontend
npm install
npm run dev
```

Открыть <http://localhost:3000>.

### 3. Backend в Docker

Вместо шага 1 бэкенд можно запустить в контейнере, Python ставить не нужно:

```bash
docker build -t solarcalc-api:latest .
docker run -d --name solarcalc-api -p 8000:8000 -e JWT_SECRET=<строка от 32 символов> solarcalc-api:latest
```

Лабораторная №4: [Dockerfile, запуск и проверка](lab/04-docker/README.md).

### 4. Backend и PostgreSQL в Docker Compose

```bash
python scripts/init_env.py     # .env со случайными паролем базы и ключом JWT
docker compose up --build -d   # db → migrate → app; пустой каталог наполняется при старте app
```

Бэкенд доступен на <http://localhost:8000>, PostgreSQL — на `localhost:5432`; оба порта
открыты только для этой машины. Лабораторная №5:
[миграции, Docker Compose и проверка](lab/05-postgres-compose/README.md).

> **Если pip или npm не могут скачать пакеты.** При системном SOCKS-прокси в Windows pip
> сообщает `Missing dependencies for SOCKS support`. Обходится без изменения настроек
> системы: `set NO_PROXY=pypi.org,files.pythonhosted.org,pypi.python.org` перед `pip install`.


### ЛР 6 — слой доступа к данным

Доменные модели и ошибки — `backend/app/domain/`, репозитории на SQLAlchemy Core —
`backend/app/repositories/`. Тесты репозиториев на PostgreSQL:

```bash
docker compose up -d db
cd backend
TEST_DATABASE_URL=postgresql+psycopg://solarcalc:<DB_PASSWORD>@localhost:5432/solarcalc_test python -m pytest tests/test_repositories.py
```

Отчёт: [lab/06-repository](lab/06-repository/README.md).


### ЛР 7 — сервисный слой и CRUD

Проекты — полный CRUD (`GET /projects?limit&offset`, `PUT`), коммерческие предложения —
`POST /offers`, `GET /offers/{id}`, `POST /offers/{id}/cancel` с бизнес-правилами в
`backend/app/services/offers.py`.

```bash
docker compose up --build -d
cd backend && python -m pytest
```

Отчёт: [lab/07-service-layer](lab/07-service-layer/README.md).


### ЛР 8 — валидация и обработка ошибок

Правила проверки — в DTO (`backend/app/schemas/`, лишние поля запрещены), все ошибки —
в `backend/app/api/errors.py`. Ответ об ошибке:
`{"error": {"code", "message", "details", "requestId", "timestamp"}}`, у каждого ответа есть
заголовок `X-Request-ID`, его значение пишется в каждую строку журнала.

```bash
curl -s -X POST http://localhost:8000/api/v1/auth/register \
  -H "Content-Type: application/json" -d '{"email":"a@b.ru","password":"12345678","role":"admin"}'
# 400 {"error":{"code":"MALFORMED_JSON",...,"details":[{"field":"role","issue":"неизвестное поле"}],...}}
```

Отчёт: [lab/08-validation](lab/08-validation/README.md).


### ЛР 9 — аутентификация и авторизация JWT

Пароли хранятся как хеш bcrypt, `POST /auth/login` выдаёт JWT (`userId`, `role`, срок
`JWT_TTL`), подписанный `JWT_SECRET` из окружения. Роли:

| Роль | Доступ |
|---|---|
| гость | калькулятор, справочники и каталог на чтение, регистрация и вход |
| `user` | плюс свои проекты и коммерческие предложения; к чужим — 403 |
| `admin` | плюс управление каталогом (`/admin/*`) и проекты любых пользователей |

Защищены `/auth/me`, `/projects/*`, `/offers/*`, `/admin/*`: без действительного токена —
401 `UNAUTHORIZED`, без прав — 403 `FORBIDDEN`. Первый аккаунт в пустой базе становится
администратором; в работающей базе роль назначается так:
`docker compose exec db psql -U solarcalc -d solarcalc -c "UPDATE users SET is_admin = true WHERE email = '…'"`.

```bash
TOKEN=$(curl -s -X POST http://localhost:8000/api/v1/auth/login -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"solar-test-password"}' | python -c "import sys, json; print(json.load(sys.stdin)['access_token'])")
curl -s http://localhost:8000/api/v1/projects -H "Authorization: Bearer $TOKEN"
```

Отчёт: [lab/09-auth](lab/09-auth/README.md).


### ЛР 10 — тестирование, наблюдаемость и сборка

`GET /api/v1/health` выполняет `SELECT 1`: 200 `{"status":"UP","db":"UP"}` или 503
`{"status":"DOWN","db":"DOWN"}`. Журнал запросов — JSON с `requestId`, методом, путём,
статусом, `latency_ms` и `userId`. Запуск с нуля — `docker compose down -v && docker compose up --build -d`,
сквозной тест — `backend/tests/test_e2e.py`.

Отчёт: [lab/10-final](lab/10-final/README.md).

---

## Backend

### Настройки

Все параметры читаются из переменных окружения или файла `backend/.env`
(шаблон — `.env.example`). Значения по умолчанию рассчитаны на локальный запуск.

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `DB_HOST` | — | Хост PostgreSQL; если задан, приложение работает с PostgreSQL |
| `DB_PORT` | `5432` | Порт PostgreSQL |
| `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Обязательны при `DB_HOST` | Пользователь, пароль и имя базы |
| `DB_MAX_CONNS` | `10` | Предельный размер пула соединений |
| `DATABASE_URL` | `sqlite:///backend/solarcalc.db` | Строка подключения, если `DB_HOST` не задан |
| `APP_NAME` | `SolarCalc Pro API` | Название сервиса |
| `APP_VERSION` | `1.0.0` | Версия API |
| `APP_ENV` | `development` | Окружение: development, testing, production |
| `HTTP_HOST` | `127.0.0.1` | Адрес при запуске `python -m app` |
| `HTTP_PORT` | `8000` | Порт при запуске `python -m app` |
| `JWT_SECRET` | Обязателен | Ключ подписи JWT от 32 символов; создаётся `scripts/init_env.py` (прежнее имя `SECRET_KEY` тоже принимается) |
| `JWT_TTL` | `1209600` | Время жизни токена, секунды (две недели) |
| `CORS_ORIGINS` | `http://localhost:3000` | Разрешённые источники, через запятую |
| `NASA_POWER_ENABLED` | `true` | Уточнять инсоляцию через NASA POWER |
| `NASA_POWER_TIMEOUT` | `12` | Таймаут запроса, секунды |

Файл `backend/.env` исключён из Git. В репозитории хранится шаблон `.env.example`
без секретов. Переменные процесса имеют приоритет над `.env`. После смены `JWT_SECRET`
необходимо войти в аккаунт снова.

### PostgreSQL

Схему PostgreSQL создают только SQL-миграции из каталога `migrations/`. Их применяет
сервис `migrate` (golang-migrate) при каждом `docker compose up`: новые миграции
накатываются, уже применённые пропускаются. На SQLite схема создаётся автоматически
при старте.

С PostgreSQL приложение работает через пул соединений размером `DB_MAX_CONNS`. При старте
оно до 10 раз пытается подключиться к базе с растущей паузой, а `/health` отвечает 503,
пока база недоступна.

Чтобы запустить бэкенд с этой машины (`python -m app`) на базе из Docker Compose, задайте
в `backend/.env` `DB_HOST=localhost` и значения `DB_*` из корневого `.env`.

### Наполнение каталога

```bash
python -m app.db.seed           # добавить или обновить позиции по slug
python -m app.db.seed --reset   # очистить каталог и залить заново
docker compose exec app python -m app.db.seed   # то же для PostgreSQL в Docker Compose
```

Дальше каталог правится через админку `/admin` — она доступна первому
зарегистрированному пользователю, он автоматически получает права администратора.

---

## Frontend

| Страница | Назначение |
|---|---|
| `/` | Лендинг |
| `/calculator` | Четырёхшаговый калькулятор |
| `/calculator/roof` | Редактор раскладки панелей на фото крыши |
| `/projects` | Сохранённые проекты |
| `/admin` | Справочник оборудования |
| `/login` | Вход и регистрация |

Адрес API задаётся через `NEXT_PUBLIC_API_URL` в `frontend/.env.local`
(шаблон — `.env.local.example`), по умолчанию `http://localhost:8000`.

Состояние калькулятора хранится в Zustand и сохраняется в `localStorage`, поэтому расчёт
переживает перезагрузку страницы и работает без регистрации.

Экспорт в PDF реализован через печать браузера (`window.print()`) с отдельной светлой
печатной темой — так документ получается векторным и без дополнительных зависимостей.

---

## Методика расчёта

Все формулы выполняются на сервере, в `backend/app/services/`. Фронтенд содержит только
лёгкие зеркала для мгновенных подсказок во время ввода; итоговые числа всегда приходят с
бэкенда.

### Потребление

```
E_сут = Σ (P_i · t_i · n_i) / 1000
```

Пиковая мощность считается с коэффициентом одновременности (1.0 при двух приборах,
0.6 при более чем десяти) и не может быть ниже мощности самого крупного потребителя.
Пусковая мощность — самый тяжёлый пуск поверх остальной нагрузки: одновременный запуск
всех двигателей в быту не встречается.

### Аккумуляторы

Накопитель считается по-разному в зависимости от того, есть ли на объекте сеть.

**Гибридная система и резервное питание** — сеть есть, аккумуляторы нужны на время
отключений. Они держат не весь дом, а важные приборы (холодильник, свет, связь, насос
отопления) заданное число часов:

```
C_полезн = P_важн · t_отключения
C_номин  = C_полезн / (DoD · η_акб · η_инв)
```

`P_важн` — средняя мощность важных приборов (по умолчанию 500 Вт или по приборам,
отмеченным в списке), `t_отключения` — 3, 6, 12 или 24 часа. Блок собирается так, как
его покупают: не больше четырёх аккумуляторов — 1 на 12 В, 2 на 24 В или 4 на 48 В (при
12 и 24 В допускаются параллельные цепочки в тех же пределах). Из аккумуляторов каталога
выбирается самый дешёвый блок, которого хватает; если четырёх не хватает, ставится самый
ёмкий допустимый блок, и расчёт показывает, на сколько часов его хватит.

**Автономная система** — сети нет, ночью и в пасмурные дни работают только аккумуляторы,
поэтому запас считается в сутках расхода самого тяжёлого месяца:

```
C_полезн = E_сут · D
```

`DoD`: AGM — 0.50, GEL — 0.55, LiFePO4 — 0.85. КПД цикла заряд-разряд — 0.85 для
свинцово-кислотных и 0.95 для литиевых, КПД инвертора — 0.93.

### Резервное питание без панелей

Для квартиры или дома без места под панели: инвертор-ИБП заряжает аккумуляторы от сети и
при отключении переводит на них важные приборы. Шаги «Солнце» и «Крыша» пропускаются,
инвертор подбирается по мощности важных приборов (не меньше 1 кВт), экономии и
окупаемости нет — результат измеряется часами резерва.

### Мощность массива

```
P_массива = E_сут / (H_поа · PR)
```

`PR` (Performance Ratio) учитывает нагрев, загрязнение, рассогласование модулей и потери
преобразования: 0.78 для сетевой системы, 0.72 для гибридной, 0.62 для автономной.

**Расчётная инсоляция зависит от типа системы.** Автономная станция считается по худшему
месяцу — иначе зимой она встанет. Гибридная и сетевая — по среднегодовому приходу, так как
дефицит закрывает сеть. Из-за этого автономная система при том же потреблении получается
в полтора-два раза мощнее.

### Солнечная геометрия

Модель по Duffie & Beckman:

1. Склонение Солнца — формула Купера.
2. Внеатмосферный суточный приход `H₀` — интегрирование по часовому углу.
3. Разделение суммарной радиации на прямую и рассеянную — **суточная** корреляция Эрбса
   по индексу ясности `Kt = H / H₀`.
4. Разложение суток на часы — Collares-Pereira & Rabl.
5. Перенос каждого часа на наклонную плоскость — анизотропная модель **HDKR**
   (Hay — Davies — Klucher — Reindl).

Почасовое разложение принципиально: суточное усреднение коэффициента `R_b` неявно считает,
что прямая радиация распределена пропорционально косинусу зенитного угла, из-за чего вклад
полудня недооценивается, а оптимальный уклон получается на 8–12° меньше реального.

Оптимальный угол ищется численно — перебором с шагом 1°, затем уточнением 0.25°, отдельно
для года, зимы (ноябрь–февраль) и лета (май–август).

Потери от ориентации определяются честно: отношение годового прихода на реальную плоскость
к приходу на оптимально ориентированную. Уклон и азимут учитываются одновременно, отдельная
эмпирическая поправка не нужна.

### Источники инсоляции

Порядок получения помесячных данных для точки:

1. Кэш в таблице `insolation_cache` (сетка 0.25°).
2. NASA POWER, климатология `ALLSKY_SFC_SW_DWN`, если включена и доступна сеть.
3. Собственная модель `Kt · H₀` по климатическому профилю ближайшего региона.

Результат любого пути записывается в кэш, поэтому медленная попытка обращения к внешнему
API происходит для точки один раз.

Индексы ясности для девяти климатических зон России **не оценочные**: они получены обратным
пересчётом из помесячных сумм PVGIS v5.2 для опорного города каждой зоны — Симферополь,
Краснодар, Сочи, Махачкала, Москва, Санкт-Петербург, Самара, Новосибирск, Владивосток.

---

## Проверка точности

Расчётное ядро сверено с эталоном PVGIS v5.2 (JRC) для Симферополя, 44.95 / 34.10:

| Показатель | PVGIS | SolarCalc Pro | Расхождение |
|---|---|---|---|
| Годовая сумма на горизонталь | 1429 кВт·ч/м² | 1429 кВт·ч/м² | 0 % |
| Приход на оптимальную плоскость | 1654 кВт·ч/м² | 1586 кВт·ч/м² | −4.1 % |
| Оптимальный уклон | 36° | 32.2° | 3.8° |

Расхождение по наклонной плоскости — систематическое и **в консервативную сторону**: модель
на суточной статистике даёт меньше, чем почасовые спутниковые ряды PVGIS. Кривая прихода
около оптимума пологая, поэтому разница в 4° по углу стоит менее 1 % выработки.

Эти значения зафиксированы тестами: при регрессии физической модели сборка упадёт.

---

## API

Полная документация с примерами — <http://localhost:8000/docs>, контракт — [`openapi.yaml`](openapi.yaml).
Ошибки возвращаются в едином формате `{"error": {"code", "message", "details", "requestId", "timestamp"}}`
с кодами `VALIDATION_ERROR`, `MALFORMED_JSON`, `INVALID_INPUT` (400), `UNAUTHORIZED` (401),
`FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `INTERNAL_ERROR` (500).

| Метод | URL | Назначение |
|---|---|---|
| GET | `/api/v1/health` | Состояние сервиса и базы: 200 или 503, если база недоступна |
| POST | `/api/v1/calculate` | Основной расчёт системы |
| POST | `/api/v1/calculate/tilt` | Оптимальный угол и потери от ориентации |
| GET | `/api/v1/equipment/panels` | Список панелей |
| GET | `/api/v1/equipment/inverters` | Список инверторов |
| GET | `/api/v1/equipment/batteries` | Список аккумуляторов |
| POST | `/api/v1/equipment/select` | Подбор комплекта под расчёт |
| GET | `/api/v1/reference/regions` | Населённые пункты |
| GET | `/api/v1/reference/appliances` | Типовые приборы |
| GET | `/api/v1/reference/insolation` | Инсоляция для координат |
| GET/POST | `/api/v1/projects?limit&offset` | Список и сохранение проектов |
| GET/PUT/PATCH/DELETE | `/api/v1/projects/{id}` | Работа с проектом |
| POST | `/api/v1/offers` | Коммерческое предложение по проекту |
| GET | `/api/v1/offers/{id}` | Предложение |
| POST | `/api/v1/offers/{id}/cancel` | Отмена предложения |
| POST | `/api/v1/auth/register` | Регистрация |
| POST | `/api/v1/auth/login` | Вход |
| POST/PATCH/DELETE | `/api/v1/admin/{panels\|inverters\|batteries}` | Управление каталогом |

Пример расчёта:

```bash
curl -X POST http://localhost:8000/api/v1/calculate \
  -H "Content-Type: application/json" \
  -d '{
    "devices": [
      {"name": "Холодильник", "power_w": 150, "hours_per_day": 8, "surge_factor": 3},
      {"name": "Скважинный насос", "power_w": 1000, "hours_per_day": 2, "surge_factor": 4}
    ],
    "autonomy_days": 2,
    "system_type": "hybrid",
    "battery_chemistry": "AGM",
    "region_slug": "simferopol",
    "roof": {"azimuth": -45, "tilt": 30}
  }'
```

---

## Тесты

Все тесты — одной командой (база не нужна: интеграционные тесты берут SQLite в памяти):

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest
```

Те же интеграционные и сквозной тесты на настоящем PostgreSQL из Docker Compose — схема
создаётся SQL-миграциями в отдельной базе `solarcalc_test`:

```bash
docker compose up -d db
TEST_DATABASE_URL=postgresql+psycopg://solarcalc:<DB_PASSWORD>@localhost:5432/solarcalc_test python -m pytest
```

| Уровень | Файлы | Что проверяется |
|---|---|---|
| Модульные | `test_offer_service.py`, `test_project_service.py`, `test_calculations.py`, `test_equipment_selector.py` | бизнес-правила на заглушках репозиториев, расчётное ядро, подбор |
| Веб-слой | `test_api_errors.py`, `test_api_security.py`, `test_api.py`, `test_health.py` | валидация и единый формат ошибок, `X-Request-ID`, 401/403, роли и владение, health 200/503 |
| Интеграционные | `test_repositories.py`, `test_migrations.py`, `test_database.py` | SQL-запросы и ограничения БД, миграции, переподключение к базе |
| Сквозной (E2E) | `test_e2e.py` | регистрация → вход → расчёт → проект → список/карточка → предложение → конфликт и бизнес-ошибка → удаление; журнал без токенов |
| Контракт | `test_openapi.py`, `test_architecture.py` | `openapi.yaml` валиден и совпадает с кодом; границы слоёв |

После изменения API контракт пересобирается командой `python scripts/generate_openapi.py`.

Проверка типов фронтенда:

```bash
cd frontend
npm run typecheck
npm run build
```

---

## Известные ограничения

- **Затенение не моделируется.** Деревья, дымоходы и соседние здания расчёт не учитывает —
  на реальном объекте это может дать минус 5–20 % к выработке.
- **Габариты панелей в каталоге типовые** для формата ячейки. Перед рабочим проектом их
  следует сверить с паспортом конкретной партии.
- **Стоимость монтажа оценочная** — доля от стоимости оборудования. Уточняется на объекте.
- **Масштаб на фото крыши даёт погрешность** при съёмке под большим углом: перспективные
  искажения не компенсируются. Чем ближе ракурс к виду сверху, тем точнее площадь.
- **Развёртывание настроено частично.** Бэкенд собирается в Docker-образ, фронтенд
  запускается локально. CI/CD, production-конфигов, домена и SSL нет. Фронтенд работает
  на 3000, бэкенд на 8000.

---

## Контакты магазина

«Комфортный дом», г. Симферополь, ул. Маяковского, 6А
+7 (978) 24-700-70 · solarsystems.info@gmail.com · ежедневно 09:00–17:30
