# Лабораторная работа №7 — SolarCalc Pro

Тема: реализация слоя бизнес-логики (Service Layer), CRUD и REST API.

Две связанные сущности: **проект** (расчёт дома пользователя) и **коммерческое
предложение** по проекту — цена комплекта, зафиксированная на срок действия.

## Выполнение задания

| № | Требование | Реализация |
|---|---|---|
| Т1 | Полный CRUD первой сущности | проекты: `POST /projects`, `GET /projects/{id}`, `GET /projects?limit&offset`, `PUT /projects/{id}`, `DELETE /projects/{id}` (+ `PATCH` и копирование) |
| Т2 | Вторая сущность: создание, чтение, смена состояния | предложения: `POST /offers`, `GET /offers/{id}`, `POST /offers/{id}/cancel` |
| Т3 | Не меньше трёх бизнес-правил | [`OfferService`](../../backend/app/services/offers.py): 4 правила, два зависят от других сущностей и состояния системы |
| Т4 | Зависимости извне, слои разделены | сервис получает репозитории и часы (`clock`) в конструкторе; сборка — [`app/api/deps.py`](../../backend/app/api/deps.py) |
| Т5 | Отдельные DTO | [`schemas/offer.py`](../../backend/app/schemas/offer.py), [`schemas/project.py`](../../backend/app/schemas/project.py); хеш пароля и внутренние поля в ответы не попадают |
| Т6 | Коды в одном месте, `Location` | обработчик `ApplicationError` в [`app/main.py`](../../backend/app/main.py); `Location` у `POST /projects` и `POST /offers` |
| Т7 | Модульные тесты сервиса | [`tests/test_offer_service.py`](../../backend/tests/test_offer_service.py) — 7 тестов на заглушках, без базы |

## Бизнес-правила

| Правило | Ошибка предметной области | Код |
|---|---|---|
| Предложение выдаётся только по существующему проекту владельца | `NotFoundError` | 404 |
| В проекте должен быть расчёт со сметой больше нуля | `InvalidInputError` | 400 |
| У проекта не больше одного действующего предложения | `ConflictError` | 409 |
| Отменить можно только действующее и ещё не истёкшее предложение | `ConflictError` | 409 |
| Проект, по которому выданы предложения, удалить нельзя | `ConflictError` | 409 |

Цена берётся из подобранного комплекта, а если его нет — из сметы расчёта. Срок действия
считается от текущего времени, которое сервис получает зависимостью: в тестах время
подставляется вручную. Истёкшее предложение при выдаче нового закрывается статусом
`expired`. Смена статуса атомарна (`UPDATE … WHERE status = 'active'`), а частичный
уникальный индекс в базе не даёт создать два действующих предложения даже при
одновременных запросах.

## Эндпоинты

| Метод | Путь | Успех | Ошибки |
|---|---|---|---|
| POST | `/api/v1/projects` | 201 + `Location` | 401, 422 |
| GET | `/api/v1/projects?limit=1..100&offset>=0` | 200 | 401, 422 |
| GET | `/api/v1/projects/{id}` | 200 | 401, 404 |
| PUT | `/api/v1/projects/{id}` | 200 | 401, 404, 422 |
| DELETE | `/api/v1/projects/{id}` | 204 без тела | 401, 404, 409 |
| POST | `/api/v1/offers` | 201 + `Location` | 400, 401, 404, 409 |
| GET | `/api/v1/offers/{id}` | 200 | 401, 404 |
| POST | `/api/v1/offers/{id}/cancel` | 200 | 401, 404, 409 |

## Ключевые фрагменты

Сервис второй сущности ([`app/services/offers.py`](../../backend/app/services/offers.py)):

```python
def create(self, user_id, project_id, configuration_key="recommended", valid_days=14) -> Offer:
    project = self._owned_project(user_id, project_id)   # правило 1 → 404
    price = offer_price(project)                           # правило 2 → 400
    now = self.clock()
    active = self.offers.find_active(project.id)           # правило 3 → 409
    if active is not None:
        if aware(active.valid_until) > now:
            raise ConflictError("У проекта уже есть действующее предложение …")
        self.offers.change_status(active.id, OFFER_ACTIVE, OFFER_EXPIRED)
    return self.offers.create(project_id=project.id, configuration_key=configuration_key,
                              total_price=price, valid_until=now + timedelta(days=valid_days))

def cancel(self, user_id, offer_id) -> Offer:
    offer = self.get(user_id, offer_id)
    if offer.status != OFFER_ACTIVE:                       # правило 4 → 409
        raise ConflictError(f"Предложение уже {STATUS_LABEL[offer.status]}")
    if aware(offer.valid_until) <= self.clock():
        raise ConflictError("Срок действия предложения истёк — отменять нечего")
    return self.offers.change_status(offer.id, OFFER_ACTIVE, OFFER_CANCELLED)
```

Ошибки переводятся в коды в одном месте ([`app/main.py`](../../backend/app/main.py)):

```python
codes = {AuthenticationError: 401, PermissionDeniedError: 403, NotFoundError: 404,
         ConflictError: 409, InvalidInputError: 400}
code = next((value for kind, value in codes.items() if isinstance(exc, kind)), 500)
```

## Запуск

```bash
docker compose up --build -d          # приложение и база
cd backend && python -m pytest        # тесты, база для них не нужна
```

## Результат проверки

Модульные тесты сервиса: 7 passed (выдача с ценой и сроком, без расчёта → `InvalidInputError`,
второе действующее → `ConflictError`, истёкшее закрывается и заменяется, отмена один раз,
истёкшее нельзя отменить, чужой проект → `NotFoundError`). Весь набор: **130 passed**.

Приёмочные проверки на Docker Compose (PostgreSQL):

| № | Проверка | Ожидается | Фактический результат |
|---|---|---|---|
| П1 | `POST /projects` | 201, `Location`, тело с id | 201, `Location: /api/v1/projects/7e3a509b-…` |
| П2 | `GET /projects?limit=2` | 200, не больше двух | 200, элементов: 2 |
| П3 | `PUT /projects/{id}` | 200, изменённые данные | 200, `title = "Дом, вариант 2"` |
| П4 | `GET /projects/{несуществующий}` | 404 | 404, «Проект не найден» |
| П5 | `POST /offers` | 201 | 201, `Location: /api/v1/offers/930ecdf1-…`, цена 443 542 ₽, срок до 23.12.2026 |
| П6 | Предложение по проекту без расчёта | 400 | 400, «В проекте нет расчёта со сметой — сначала рассчитайте систему» |
| П7 | Второе действующее предложение | 409 | 409, «У проекта уже есть действующее предложение …» |
| П8 | Отмена, затем повтор | 200, затем 409 | 200 (`cancelled`), затем 409 «Предложение уже отменено» |
| П9 | `DELETE /projects/{id}` без связей | 204, пустое тело | 204, тело пустое |
| — | `DELETE` проекта с предложением | 409 | 409, «По проекту выданы коммерческие предложения — удалить его нельзя» |

## Выводы

Бизнес-правила собраны в сервисе и не зависят от HTTP и базы: сервис проверяется
модульными тестами на заглушках за доли секунды. Ошибки предметной области переводятся в
коды в одном месте, а защита от гонки при выдаче предложения обеспечена дважды — проверкой в
сервисе и уникальным индексом в базе.
