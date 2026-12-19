# Архитектура

```mermaid
flowchart LR
  Browser[React / TypeScript] -->|same origin + CSRF| Web[Nginx]
  Web --> API[Django / Ninja]
  API --> Session[Сессии]
  API --> Goal[Пенсионная цель и сохранённый план]
  API --> Preview[Базовый расчёт]
  Session --> DB[(PostgreSQL)]
  Goal --> DB
  Goal --> Preview
  Preview --> Capital[Накопление на Decimal]
  Demo[Демонстрационный сценарий] --> Capital
  Demo --> Snapshot[Фиксированный тестовый снимок]
```

Один репозиторий и модульный монолит: проще согласовать изменения API/типов/миграций. Фронт компилируется в статические файлы; Nginx проксирует API в той же origin. Секреты существуют только на сервере. Django sessions хранятся в PostgreSQL; HttpOnly cookie содержит идентификатор сессии, CSRF-cookie доступна клиенту для заголовка.

Главная страница открывается без входа. Гость проходит два тематических шага, вводит цель и сроки, затем накопления и посильный взнос. Подсказка про страховую пенсию доступна рядом с полем личной доплаты. Проверка бюджета по доходу и расходам открывается по желанию. После явного подтверждения параметров сервер возвращает предварительный расчёт, показатели покрытия цели и точки траектории денег от текущего месяца до окончания выплат. Фронтенд отображает готовые десятичные суммы и нормализованные координаты, без расчёта денег. До сохранения ответы и результат живут в открытой вкладке, в том числе при переходе в справку и обратно. Оба гостевых `POST` требуют CSRF. Сервер обрабатывает их в памяти. [Контракт гостевого расчёта](api.md#гостевой-онбординг)

Справка `/guide` объясняет доход на руки, чистый купон, вычеты по ИИС-3 и срок доступа к деньгам. Она содержит примеры с заданными суммами и ссылки на ФНС и Банк России. Гостевой расчёт использует внесённые пользователем суммы и сроки и выбранный сценарий. Веб запрашивает сценарий с фиксированным ежемесячным взносом и инфляцией 4% в год. Чистый доход в модели покрывает рост цен. Капитал и выплаты выражены в сегодняшних рублях.

В кабинете «Моя пенсия» кнопка «Рассчитать пенсию» открывает ту же двухшаговую форму, что и лендинг. При действующей сессии расчёт сохраняется автоматически. Гость нажимает «Сохранить план» и входит, после чего вкладка сохраняет уже проверенные параметры.

`GET /api/v1/goal` читает состояние цели текущего владельца. `PUT /api/v1/goal` сверяет месяц и версию оценки, повторяет расчёт на сервере и записывает параметры и результат, включая точки графика. PostgreSQL допускает одну цель на владельца. Новое сохранение создаёт версию под той же целью и делает её активной в одной транзакции. Кабинет показывает сохранённую оценку, состояние и следующее действие. Прежние записи параметров доступны для явного выбора и пересчёта до первого сохранённого плана. [Контракт цели](api.md#пенсионная-цель) · [Решение о хранении](adr/006-single-retirement-goal.md)

Базовый расчёт `onboarding.py` переводит будущие фиксированные взносы в сегодняшние рубли по ставке из сценария. Хранимая оценка включает этот сценарий и версию метода. Кабинет показывает прежний результат `baseline-v1` с рекомендацией пересчитать план. Параметры фиксированной корзины обрабатывает сценарий `domain/scenario.py`. Он проверяет снимок и строит календарь выплат с резервом, в том числе при пропуске купона. Объект результата в памяти содержит входы и версии. Команда `demo_accumulation` показывает итоги накопления и причины отказа. [Гостевой расчёт](adr/004-onboarding-preview.md), [Фиксированный снимок](adr/003-fixed-basket-fixture.md)

Схемы Pydantic определяют контракт `contracts/openapi.json` и типы TypeScript. `make contract-check` сверяет эти файлы с кодом. Сотрудники после входа могут открыть `/api/v1/docs` и `/api/v1/openapi.json`. Django Ninja строит схему из зарегистрированных операций при запросе. Маршруты сессии реализованы в Django и описаны отдельно. [Контракт API](api.md)

## База данных PostgreSQL

Текущая схема `public` в PostgreSQL 17 содержит 15 таблиц. Две принадлежат модулю пенсионных планов, остальные обслуживают вход, права и миграции. Схемы и ограничения сверены с каталогом базы после применения миграций. История пополнений, данные брокера и портфельный календарь относятся к будущей модели. [Целевая архитектура](product/delivery-architecture.md#данные-и-воспроизводимость)

### Владельцы и версии планов

```mermaid
erDiagram
  auth_user ||--o| pension_goal : "owner_id"
  pension_goal ||--o{ pension_goalrevision : "goal_id"
  pension_goalrevision o|--o{ pension_goal : "active_revision_id"

  auth_user {
    integer id PK
    varchar username UK
  }
  pension_goal {
    uuid id PK
    integer owner_id FK, UK
    uuid active_revision_id FK "NULL допустим"
  }
  pension_goalrevision {
    uuid id PK
    uuid goal_id FK
    uuid idempotency_key "NULL допустим"
    numeric monthly_income "16,2"
    numeric initial_capital "16,2"
    numeric monthly_contribution "16,2"
    date payout_start
    integer payout_months
    varchar money_basis
    varchar risk_notes
    timestamptz created_at
    timestamptz confirmed_at "NULL допустим"
    jsonb estimate "NULL допустим"
  }
```

| Таблица | Что хранится | Ограничения |
| --- | --- | --- |
| `pension_goal` | UUID цели, её владелец и указатель на активную версию. | `owner_id` ссылается на `auth_user.id` и уникален. У пользователя может быть одна цель. `active_revision_id` ссылается на `pension_goalrevision.id` и допускает `NULL` до первого расчёта. |
| `pension_goalrevision` | Входы расчёта, даты создания и подтверждения, ключ запроса. `estimate` содержит месяц оценки, версию метода, сценарий, суммы и точки графика. У старых записей параметров сохранённой оценки нет. | `goal_id` обязателен и ссылается на `pension_goal.id`. `goal_request_key` запрещает повтор заданного `idempotency_key` внутри одной цели. Целевая выплата и срок выплат больше нуля. Стартовый капитал и взнос неотрицательны. |

Кардинальности показывают ограничения базы. Отдельный FK `active_revision_id` проверяет существование версии. Принадлежность версии той же цели проверяет приложение. Сервер берёт владельца из сессии, блокирует его строку при сохранении, добавляет новую версию и обновляет активный указатель в одной транзакции. Неизменность сохранённых версий обеспечивает этот код приложения.

Для внешних ключей PostgreSQL использует `ON DELETE NO ACTION`. При удалении через Django связанные записи владельца или цели удаляет ORM. Для ссылки на активную версию Django использует `SET_NULL`. [Модели](../backend/pension/models.py) · [Миграции](../backend/pension/migrations/) · [Транзакция сохранения](../backend/pension/goals.py)

### Учётные записи и права

```mermaid
erDiagram
  auth_user ||--o{ auth_user_groups : "user_id"
  auth_group ||--o{ auth_user_groups : "group_id"
  auth_user ||--o{ auth_user_user_permissions : "user_id"
  auth_permission ||--o{ auth_user_user_permissions : "permission_id"
  auth_group ||--o{ auth_group_permissions : "group_id"
  auth_permission ||--o{ auth_group_permissions : "permission_id"
  django_content_type ||--o{ auth_permission : "content_type_id"
```

| Таблица | Ключевые поля и назначение |
| --- | --- |
| `auth_user` | PK `id`, уникальный `username`, хеш пароля и флаги `is_active`, `is_staff`, `is_superuser`. Swagger проверяет `is_staff` у активного пользователя. |
| `auth_group` | PK `id`, уникальное имя группы `name`. |
| `auth_permission` | PK `id`. Пара `(content_type_id, codename)` уникальна и связывает право с типом модели. |
| `django_content_type` | PK `id`. Пара `(app_label, model)` уникальна. Справочник моделей для прав Django. |
| `auth_user_groups` | Связывает пользователей и группы. Пара `(user_id, group_id)` уникальна. |
| `auth_user_user_permissions` | Связывает пользователей с выданными напрямую правами. Пара `(user_id, permission_id)` уникальна. |
| `auth_group_permissions` | Связывает группы с правами. Пара `(group_id, permission_id)` уникальна. |

### Сессии, защита входа и миграции

```mermaid
flowchart TB
  User["auth_user"]
  Session["django_session"] -.->|ID в содержимом сессии| User
  subgraph Axes["django-axes"]
    Attempt["axes_accessattempt"]
    Expiration["axes_accessattemptexpiration"] -->|FK access_attempt_id| Attempt
    Failure["axes_accessfailurelog"]
    Access["axes_accesslog"]
  end
  Attempt -.->|Имя при попытке входа| User
  Failure -.->|Имя при отказе| User
  Access -.->|Имя при входе| User
  Migrations["django_migrations"]
```

Штриховые связи логические. Django извлекает идентификатор пользователя из `session_data`. Axes хранит значение имени из события входа. У гостевой сессии может не быть пользователя, а попытка входа может содержать незарегистрированное имя. PostgreSQL не связывает эти поля с `auth_user` внешними ключами.

| Таблица | Ключевые поля и назначение |
| --- | --- |
| `django_session` | PK `session_key` имеет тип `varchar(40)`. Сессия содержит `session_data` и время истечения `expire_date`. |
| `axes_accessattempt` | PK `id`, счётчик `failures_since_start`. Уникальна тройка `(username, ip_address, user_agent)`. Политика блокировки приложения использует сочетание имени и IP. |
| `axes_accessattemptexpiration` | `access_attempt_id` одновременно PK и FK на `axes_accessattempt.id`. `expires_at` хранит время истечения записи. |
| `axes_accessfailurelog` | PK `id`, `attempt_time` и `locked_out` для события отказа. |
| `axes_accesslog` | PK `id`, `attempt_time`, `logout_time` и `session_hash` для событий доступа. FK на сессию отсутствует. |
| `django_migrations` | PK `id`, `app`, `name`, `applied`. Django ведёт журнал применённых миграций. |

## Эксплуатация и развитие

Наблюдаемость: `/health/live` проверяет процесс, `/health/ready` проверяет доступность таблицы приложения. Логи не должны содержать bodies, пароли или финансовые параметры. Production telemetry, request IDs и error tracking добавляются отдельно после выбора провайдера. Ошибки готовности не раскрывают DSN/исключения.

Расширение: сначала domain и приёмочные fixtures, затем use-case, persistence, API и UI; AI — внешний адаптер после рабочего ручного сценария. Брокерской интеграции нет даже как фиктивной успешной ручки.
