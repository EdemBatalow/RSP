# Лабораторная работа №9 — SolarCalc Pro

Тема: аутентификация и авторизация пользователей (JWT и ролевая модель доступа).

Пароли хранятся только в виде хеша bcrypt, вход выдаёт подписанный JWT с `userId` и `role`,
защищённые эндпоинты проверяют токен, администрирование каталога доступно только роли
`admin`, а с проектом и его предложениями работает только владелец (или администратор).

## Выполнение задания

| № | Требование | Реализация |
|---|---|---|
| А1 | `JWT_SECRET`, `JWT_TTL` из окружения | [`app/core/config.py`](../../backend/app/core/config.py): у секрета нет значения по умолчанию; шаблоны в `.env.example`, передача в `docker-compose.yml`, случайный ключ создаёт `scripts/init_env.py` |
| А2 | `POST /auth/register` | e-mail, пароль 8–128 символов, 409 при дубликате, bcrypt; 201 с данными пользователя без пароля и хеша (и сразу токен, чтобы фронтенд не делал второй запрос) |
| А3 | `POST /auth/login` | 200 и JWT с `sub`/`userId`, `role`, `iat`, `exp`; неверная почта и неверный пароль дают одинаковый 401 |
| А4 | Проверка Bearer-токена | зависимость `get_current_user` в [`app/api/deps.py`](../../backend/app/api/deps.py) на `HTTPBearer`: подпись, срок, наличие и активность аккаунта; `userId` и `role` кладутся в `request.state` |
| А5 | Публичны только разрешённые эндпоинты | см. матрицу доступа ниже |
| А6 | RBAC | `AdminUser` → `AuthService.require_admin`: роль `user` получает 403 |
| А7 | Владение ресурсом | `Actor.can_access(owner_id)` в `ProjectService` и `OfferService`: чужая запись — 403, администратору доступна любая |
| А8 | HTTP-тесты безопасности | [`tests/test_api_security.py`](../../backend/tests/test_api_security.py) — 6 тестов |

## Роли

| Роль | Кто | Что может |
|---|---|---|
| Гость | без токена | калькулятор, справочники и каталог только на чтение, регистрация и вход |
| `user` | зарегистрированный пользователь | всё, что гость, плюс свои проекты и коммерческие предложения |
| `admin` | первый аккаунт в пустой базе или назначенный в БД | всё, что `user`, плюс управление каталогом и доступ к проектам и предложениям любых пользователей |

Калькулятор — основная функция варианта: гость считает станцию до регистрации, ничего не
сохраняя на сервере. Поэтому расчёт, подбор комплектации, справочники и чтение каталога
оставлены публичными; всё, что сохраняет данные пользователя или меняет каталог, требует токен.

## Матрица доступа

| Эндпоинт | Аутентификация | Роли | Владение |
|---|---|---|---|
| `GET /health`, `GET /api/v1/health` | нет | все | — |
| `POST /auth/register`, `POST /auth/login` | нет | все | — |
| `POST /calculate`, `POST /calculate/tilt` | нет | все | — |
| `GET /reference/*` | нет | все | — |
| `GET /equipment/panels\|inverters\|batteries` | нет | все | — |
| `POST /equipment/select`, `POST /equipment/configurations` | нет | все | — |
| `GET /auth/me` | Bearer | user, admin | только себя |
| `GET /projects?limit&offset` | Bearer | user, admin | свои проекты |
| `POST /projects` | Bearer | user, admin | владелец — автор |
| `GET\|PUT\|PATCH\|DELETE /projects/{id}` | Bearer | user, admin | владелец или admin, иначе 403 |
| `POST /projects/{id}/duplicate` | Bearer | user, admin | владелец или admin; копия принадлежит автору копии |
| `POST /offers` | Bearer | user, admin | проект владельца или admin, иначе 403 |
| `GET /offers/{id}`, `POST /offers/{id}/cancel` | Bearer | user, admin | владелец проекта или admin, иначе 403 |
| `POST\|PATCH\|DELETE /admin/panels\|inverters\|batteries`, `GET /admin/stats` | Bearer | только admin | — |

## Коды ошибок

Ответы в едином формате из ЛР 8: `{"error": {"code", "message", "details", "requestId", "timestamp"}}`.

| Код | Статус | Когда |
|---|---|---|
| `UNAUTHORIZED` | 401 | неверная почта или пароль; нет заголовка `Authorization`; токен повреждён, подписан другим ключом или просрочен; аккаунт удалён или отключён. Ответ содержит `WWW-Authenticate: Bearer` |
| `FORBIDDEN` | 403 | роль `user` вызывает операцию администратора; пользователь обращается к чужому проекту или предложению |
| `CONFLICT` | 409 | регистрация с уже занятым e-mail |

## Ключевые фрагменты

Хеширование и выпуск токена ([`app/core/security.py`](../../backend/app/core/security.py)):

```python
def hash_password(password: str) -> str:
    return bcrypt.hashpw(_normalize(password), bcrypt.gensalt(rounds=12)).decode("utf-8")

def create_access_token(user_id: uuid.UUID, role: str, ttl_seconds: int | None = None) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": str(user_id), "userId": str(user_id), "role": role, "iat": now,
               "exp": now + timedelta(seconds=ttl_seconds or access_token_ttl()), "type": "access"}
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)

def decode_access_token(token: str) -> dict | None:
    try:   # подпись, срок exp и обязательные поля проверяет PyJWT
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm],
                             options={"require": ["sub", "exp", "iat"]})
    except jwt.PyJWTError:
        return None
    return payload if payload.get("type") == "access" else None
```

Проверка токена перед обработчиком ([`app/api/deps.py`](../../backend/app/api/deps.py)) и вход:

```python
bearer_scheme = HTTPBearer(auto_error=False, scheme_name="bearerAuth", bearerFormat="JWT")

def get_current_user(request: Request, credentials: Credentials, service: AuthServiceDependency):
    user = service.authenticate(credentials.credentials if credentials else None)   # иначе 401
    request.state.user_id = str(user.id)
    request.state.role = user.role
    return user

def require_admin(actor: Annotated[Actor, Depends(get_current_actor)]) -> Actor:
    return AuthService.require_admin(actor)                                         # иначе 403

# AuthService.login: одно сообщение и для неизвестной почты, и для неверного пароля
if user is None or not verify_password(password, user.hashed_password):
    raise AuthenticationError("Неверная почта или пароль")
```

Владение ресурсом в сервисе ([`app/services/projects.py`](../../backend/app/services/projects.py)):

```python
@dataclass(frozen=True)
class Actor:
    user_id: uuid.UUID
    role: str
    def can_access(self, owner_id: uuid.UUID) -> bool:
        return self.role == "admin" or self.user_id == owner_id

def get_owned(self, actor: Actor, project_id: uuid.UUID) -> Project:
    project = self.projects.get_by_id(project_id)            # нет проекта → 404
    if not actor.can_access(project.user_id):
        raise PermissionDeniedError("Нет доступа к чужому проекту")   # → 403
    return project
```

Роль для проверок берётся из базы по `userId` из токена: если у администратора отнять права,
это действует сразу, не дожидаясь истечения токена.

## Запуск

```bash
python scripts/init_env.py            # .env со случайными DB_PASSWORD и JWT_SECRET
docker compose up --build -d
cd backend && python -m pytest        # весь набор, включая тесты безопасности
```

Пример авторизованного запроса:

```bash
TOKEN=$(curl -s -X POST http://localhost:8000/api/v1/auth/login -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"solar-test-password"}' | python -c "import sys, json; print(json.load(sys.stdin)['access_token'])")
curl -s http://localhost:8000/api/v1/projects -H "Authorization: Bearer $TOKEN"
```

Назначить администратора в работающей базе:

```bash
docker compose exec db psql -U solarcalc -d solarcalc -c "UPDATE users SET is_admin = true WHERE email = 'admin@example.com'"
```

## Результат проверки

Тесты безопасности [`tests/test_api_security.py`](../../backend/tests/test_api_security.py):
регистрация и вход (в токене `userId`, `role`, срок `JWT_TTL`, пароля нет); одинаковый 401 для
неверного пароля и неизвестной почты; 401 без токена, с мусорным токеном, с чужой подписью и с
истёкшим сроком; публичные эндпоинты без токена; 403 для роли `user` в админке и 201 для `admin`;
403 для чужого проекта и предложения, 200 для администратора. Весь набор: **149 passed**.

Приёмочные проверки на Docker Compose (PostgreSQL):

| № | Проверка | Ожидается | Фактический результат |
|---|---|---|---|
| П1 | `POST /auth/register` | 201, данные пользователя без пароля | 201, `user = {id, email, full_name, role: "user", …}`, полей `password`/`hashed_password` нет |
| П2 | Повторная регистрация | 409, `CONFLICT` | 409, `CONFLICT`, «Аккаунт с такой почтой уже существует» |
| П3 | Вход с неверным паролем | 401, `UNAUTHORIZED`, общее сообщение | 401, `UNAUTHORIZED`, «Неверная почта или пароль» |
| П4 | Вход с верными данными | 200, JWT | 200, `access_token = eyJhbGciOiJIUzI1…`, в токене `userId`, `role = user`, `exp − iat = 1209600` с |
| П5 | `GET /projects` без `Authorization` | 401, `UNAUTHORIZED` | 401, `UNAUTHORIZED`, «Требуется авторизация: передайте заголовок Authorization: Bearer <token>» |
| П6 | `Authorization: Bearer invalid.token` | 401, `UNAUTHORIZED` | 401, `UNAUTHORIZED`, «Недействительный или просроченный токен» |
| П7 | `POST /admin/panels` с токеном `user` | 403, `FORBIDDEN` | 403, `FORBIDDEN`, «Операция доступна только администратору» |
| П8 | То же с токеном `admin` | 201 | 201, панель создана (`id = 23`) |
| П9 | `user` открывает и удаляет чужой проект | 403, `FORBIDDEN` | `GET` и `DELETE`: 403, `FORBIDDEN`, «Нет доступа к чужому проекту»; администратор: `GET` 200 |

В журнале приложения после проверок нет ни одного пароля: пишутся только код ошибки, путь и
сообщение.

## Выводы

Пароли не хранятся и не возвращаются в открытом виде: в базе только соленый хеш bcrypt.
Сервер не хранит сессий — личность и роль клиента подтверждает подписанный токен с
ограниченным сроком, секрет которого задаётся только окружением. Аутентификация (401) и
авторизация (403) разделены: роль проверяется перед вызовом административных операций,
а владение записью — в сервисе, поэтому правило действует для любого способа вызова.
