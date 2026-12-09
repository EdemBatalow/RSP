# Лабораторная работа №6 — SolarCalc Pro

Тема: реализация слоя доступа к данным (паттерн Repository).

## Выполнение задания

| Требование | Реализация |
|---|---|
| Доменные модели и ошибки в отдельном модуле | [`app/domain/models.py`](../../backend/app/domain/models.py) — `User`, `Project`, `Offer`; [`app/domain/errors.py`](../../backend/app/domain/errors.py) — `NotFoundError`, `AlreadyExistsError`, `ConflictError`, `InvalidInputError` |
| Интерфейсы отдельно от реализаций | [`app/domain/repositories.py`](../../backend/app/domain/repositories.py) — `UserRepository`, `ProjectRepository`, `OfferRepository` (`typing.Protocol`) |
| Реализации для PostgreSQL, не меньше трёх сущностей | [`app/repositories/users.py`](../../backend/app/repositories/users.py), [`projects.py`](../../backend/app/repositories/projects.py), [`offers.py`](../../backend/app/repositories/offers.py) |
| Методы | у всех — `create` (`INSERT … RETURNING`), `get_by_id`, `list(limit, offset)`, `delete`; `update` — у проектов, `change_status` — у предложений; `get_by_email` — у пользователей |
| Безопасные запросы | только параметры (SQLAlchemy Core), явный список столбцов, сортировка по уникальному набору столбцов и `LIMIT/OFFSET` в `list`, проверка числа затронутых строк в `update`/`delete` |
| Ошибки СУБД → доменные | [`app/repositories/sql.py`](../../backend/app/repositories/sql.py) — по SQLSTATE PostgreSQL (и тексту ошибки SQLite) |
| Репозитории создаются в точке сборки | [`app/api/deps.py`](../../backend/app/api/deps.py): сессия из пула ЛР №5 передаётся в репозитории, репозитории — в сервисы |
| Интеграционные тесты | [`tests/test_repositories.py`](../../backend/tests/test_repositories.py) — 12 сценариев, проходят на PostgreSQL |

Третья сущность — **коммерческое предложение** (`offers`, из ER-диаграммы ЛР №1). Таблицу
создаёт новая миграция [`000002_create_offers`](../../migrations/000002_create_offers.up.sql):
внешний ключ на проект с `ON DELETE RESTRICT`, `CHECK` на цену, статус и срок, частичный
уникальный индекс «одно действующее предложение на проект».

## Интерфейсы

```python
class UserRepository(Protocol):
    def create(self, *, email, hashed_password, full_name, is_admin) -> User: ...
    def get_by_id(self, user_id: uuid.UUID) -> User: ...          # NotFoundError
    def get_by_email(self, email: str) -> User: ...               # NotFoundError
    def list(self, limit: int, offset: int) -> list[User]: ...
    def delete(self, user_id: uuid.UUID) -> None: ...             # NotFoundError
    def count(self) -> int: ...

class ProjectRepository(Protocol):
    def create(self, user_id, data) -> Project: ...
    def get_by_id(self, project_id) -> Project: ...
    def list(self, *, user_id, limit, offset) -> list[Project]: ...
    def update(self, project_id, changes) -> Project: ...
    def delete(self, project_id) -> None: ...                     # ConflictError, если есть предложения

class OfferRepository(Protocol):
    def create(self, *, project_id, configuration_key, total_price, valid_until) -> Offer: ...
    def get_by_id(self, offer_id) -> Offer: ...
    def list(self, *, project_id, limit, offset) -> list[Offer]: ...
    def find_active(self, project_id) -> Offer | None: ...
    def change_status(self, offer_id, expected, status) -> Offer: ...  # атомарно: WHERE status = expected
    def delete(self, offer_id) -> None: ...
```

Методы чтения по идентификатору поднимают `NotFoundError`, а не возвращают `None`: сервису не
нужно помнить о проверке, и ошибка одинакова для любого хранилища.

## Реализация репозитория пользователей

```python
users = UserTable.__table__
COLUMNS = (users.c.id, users.c.email, users.c.hashed_password, users.c.full_name,
           users.c.is_active, users.c.is_admin, users.c.created_at)

def create(self, *, email, hashed_password, full_name, is_admin) -> User:
    statement = (insert(users)
                 .values(email=email, hashed_password=hashed_password,
                         full_name=full_name, is_admin=is_admin)
                 .returning(*COLUMNS))
    return User(**write(self.db, statement).rows[0])

def get_by_email(self, email: str) -> User:
    statement = select(*COLUMNS).where(func.lower(users.c.email) == email.lower())
    row = self.db.execute(statement).mappings().first()
    if row is None:
        raise NotFoundError("Пользователь не найден")
    return User(**row)

def list(self, limit: int, offset: int) -> list[User]:
    statement = select(*COLUMNS).order_by(users.c.created_at, users.c.id).limit(limit).offset(offset)
    return [User(**row) for row in self.db.execute(statement).mappings()]

def delete(self, user_id) -> None:
    if write(self.db, delete(users).where(users.c.id == user_id)).rowcount == 0:
        raise NotFoundError("Пользователь не найден")
```

SQLAlchemy Core — построитель запросов: значения всегда уходят в базу параметрами
(`WHERE lower(users.email) = %(param)s`), текст запроса из пользовательского ввода не
собирается.

## Ошибки СУБД, доменные ошибки и HTTP-статусы

| Ситуация | Признак в PostgreSQL | Доменная ошибка | HTTP |
|---|---|---|---|
| Запись не найдена | нет строк; 0 затронутых строк в `UPDATE`/`DELETE` | `NotFoundError` | 404 |
| Нарушение уникальности (почта, второе действующее предложение) | SQLSTATE `23505` | `AlreadyExistsError` | 409 |
| Нарушение внешнего ключа (проект без владельца, удаление проекта с предложениями) | `23503` | `ConflictError` | 409 |
| Нарушение `CHECK`, `NOT NULL`, неверный формат, переполнение | `23514`, `23502`, `22P02`, `22001`, `22003` | `InvalidInputError` | 400 |

Доменную ошибку в HTTP-статус переводит один обработчик в [`app/main.py`](../../backend/app/main.py).

## Запуск тестов

```bash
cd backend
python -m pytest                                    # все тесты, интеграционные — на SQLite в памяти

# интеграционные тесты репозиториев на PostgreSQL из docker compose
docker compose up -d db
TEST_DATABASE_URL=postgresql+psycopg://solarcalc:<DB_PASSWORD>@localhost:5432/solarcalc_test \
  python -m pytest tests/test_repositories.py -v
```

С `TEST_DATABASE_URL` тест создаёт базу `solarcalc_test`, пересоздаёт схему настоящими
SQL-миграциями и очищает таблицы перед каждым сценарием.

## Результат проверки

- PostgreSQL 16: `tests/test_repositories.py` — **12 passed**.
- Весь набор: **122 passed**.
- Сценарии: создание и чтение (идентификатор и дата заполняются при вставке и
  возвращаются через `RETURNING`); `NotFoundError` для несуществующих записей; повторная
  почта → `AlreadyExistsError`; постраничная выборка не больше `limit` и без пересечений;
  удаление и повторное чтение → `NotFoundError`; SQL-инъекция в `get_by_email` ничего не
  находит и не ломает таблицу; проект несуществующего пользователя → `ConflictError`;
  отрицательная цена → `InvalidInputError`; второе действующее предложение → `ConflictError`;
  повторная смена статуса → `ConflictError`; проект с предложениями не удаляется.
- В Docker Compose миграция `2/u create_offers` применилась, регистрация, вход и CRUD
  проектов работают через новые репозитории.
