# Архитектура

## Контекст и контейнеры C4

Гость рассчитывает пенсию без регистрации. После входа он может сохранить план и вернуться к нему в «Моей пенсии». Сайты СФР, ФНС и «Финкульт» Банка России человек открывает по справочным ссылкам. Для расчёта приложение использует введённые суммы и заданный сценарий без запросов к этим сайтам. [Целевая архитектура](product/delivery-architecture.md#участники-и-источники) описывает будущие подключения.

```mermaid
flowchart TD
  User["Пользователь"] -->|Вводит цель и открывает план| Browser
  User -.->|Читает справку| Sites["СФР · ФНС · Финкульт"]
  subgraph Product["Личная пенсия"]
    Browser["Браузер · React и TypeScript"] -->|Загружает интерфейс и вызывает API| Web["web · Nginx"]
    Web -->|HTTP · JSON и cookies| API["api · Django и Django Ninja"]
    API -->|SQL через Django ORM| DB[("db · PostgreSQL 17")]
  end
```

В [Docker Compose](../compose.yaml) сервис `web` отдаёт статическую сборку Vite. React выполняется в браузере. Страница и API доступны по одному адресу. [Nginx](../infra/nginx.conf) передаёт запросы `/api/` сервису `api`, где Gunicorn запускает Django. В [модульном монолите](adr/001-stack.md) работают расчётное ядро, сессии и управление целями.

Секреты остаются на сервере. В [PostgreSQL](#база-данных-postgresql) хранятся учётные записи, сессии, цели и версии планов. Браузер передаёт идентификатор сессии в HttpOnly cookie. Для изменения данных клиент читает отдельную CSRF-cookie и добавляет токен в заголовок запроса.

## Гостевой расчёт и сохранение плана

Главная страница открывается без входа. Гость проходит два тематических шага, вводит цель и сроки, затем накопления и посильный взнос. Подсказка про страховую пенсию доступна рядом с полем личной доплаты. Проверка бюджета по доходу и расходам открывается по желанию. После явного подтверждения параметров сервер возвращает предварительный расчёт, показатели покрытия цели и точки траектории денег от текущего месяца до окончания выплат. Фронтенд отображает готовые десятичные суммы и нормализованные координаты, без расчёта денег. До сохранения ответы и результат живут в открытой вкладке, в том числе при переходе в справку и обратно. Оба гостевых `POST` требуют CSRF. Сервер обрабатывает их в памяти. [Контракт гостевого расчёта](api.md#гостевой-онбординг)

Справка `/guide` объясняет на примерах доход на руки, чистый купон, вычеты по ИИС-3 и срок доступа к деньгам. Веб запрашивает сценарий с фиксированным ежемесячным взносом и инфляцией 4% в год. Чистый доход в модели покрывает рост цен. Капитал и выплаты выражены в сегодняшних рублях.

В кабинете «Моя пенсия» кнопка «Рассчитать пенсию» открывает ту же двухшаговую форму, что и лендинг. При действующей сессии расчёт сохраняется автоматически. Внизу результата гость нажимает «Продолжить в кабинете» и входит. Кабинет открывается после сохранения проверенных параметров. Вошедший пользователь открывает его кнопкой «Перейти в кабинет».

`GET /api/v1/goal` читает состояние цели текущего владельца. `PUT /api/v1/goal` сверяет месяц и версию оценки, повторяет расчёт на сервере и записывает параметры и результат, включая точки графика. PostgreSQL допускает одну цель на владельца. Новое сохранение создаёт версию под той же целью и делает её активной в одной транзакции. Кабинет показывает сохранённую оценку, состояние и следующее действие. Прежние записи параметров доступны для явного выбора и пересчёта до первого сохранённого плана. [Контракт цели](api.md#пенсионная-цель) · [Решение о хранении](adr/006-single-retirement-goal.md)

Базовый расчёт `onboarding.py` переводит будущие фиксированные взносы в сегодняшние рубли по ставке из сценария. Хранимая оценка включает этот сценарий и версию метода. Кабинет показывает прежний результат `baseline-v1` с рекомендацией пересчитать план. Параметры фиксированной корзины обрабатывает сценарий `domain/scenario.py`. Он проверяет снимок и строит календарь выплат с резервом, в том числе при пропуске купона. Объект результата в памяти содержит входы и версии. Команда `demo_accumulation` показывает итоги накопления и причины отказа. [Гостевой расчёт](adr/004-onboarding-preview.md), [Фиксированный снимок](adr/003-fixed-basket-fixture.md)

Схемы Pydantic определяют контракт `contracts/openapi.json` и типы TypeScript. `make contract-check` сверяет эти файлы с кодом. Сотрудники после входа могут открыть `/api/v1/docs` и `/api/v1/openapi.json`. Django Ninja строит схему из зарегистрированных операций при запросе. Маршруты сессии реализованы в Django и описаны отдельно. [Контракт API](api.md)

## Механизмы приложения

### Маршруты и состояние вкладки

```mermaid
flowchart LR
  Home["/ · Главная"] --> Form["/plan · Два шага"]
  Form --> Review["Сверка и расчёт"]
  Review --> Chart["График и даты"]
  Chart -->|Изменить параметры| Edit["Оба шага с текущими значениями"]
  Edit -->|Пересчитать план| Review
  Chart <-->|Вернуться к плану| Guide["/guide · Справка"]
  Chart -->|Вход или есть сессия| Save["Сохранение"]
  Save --> Cabinet["/profile · Моя пенсия"]
  Cabinet -->|Пересчёт| Form
  Cabinet --> Chat["Вопросы по сводке"]
```

[App.tsx](../frontend/src/app/App.tsx) связывает URL с экраном и возвращает фокус при переходе. Старый адрес `/goals` переходит на `/profile` с теми же параметрами URL. Форма и бюджет живут во вкладке. [Клиент](../frontend/src/shared/api/client.ts) берёт типы из двух схем. Кабинет получает состояние плана с сервера.

### Вход и границы доступа

```mermaid
sequenceDiagram
  actor B as Браузер
  participant A as Django
  participant S as Сессия
  B->>A: GET /api/auth/session
  A-->>B: Состояние входа и CSRF cookie
  B->>A: POST /api/auth/login и X-CSRFToken
  alt Доступ подтверждён
    A->>S: Обновить сессию
    A-->>B: HttpOnly cookie и новый CSRF
    B->>A: GET /api/v1/goal и X-Expected-Account
    A->>S: Определить владельца
    A-->>B: Только цель этого владельца
  else Отказ
    A-->>B: 401 · данные входа или 403 · CSRF
  end
```

[Обработчик входа](../backend/pension/auth.py) проверяет данные. После серии ошибок действует блокировка по имени и IP. Для Swagger сервер дополнительно проверяет права сотрудника. [Договор с клиентом](api.md)

### Из взноса в выплату

```mermaid
flowchart TD
  A["Доплата и срок выплат"] --> B["Нужный капитал"]
  C["Взнос и число месяцев"] --> D{"Сценарий"}
  D -->|4% в год| E["Привести взносы к сегодняшним ценам"]
  D -->|Неизменные цены| F["Сложить взносы"]
  E --> G["Добавить стартовые накопления"]
  F --> G
  G --> H["Разделить на число выплат"]
  H --> I["Округлить выплату вниз до копейки"]
  B --> J["Сверить с целью"]
  G --> J
  J --> K["Нехватка и нужный взнос"]
```

[Сервер](../backend/pension/onboarding.py) считает в Decimal. При нулевом горизонте накопления и нехватке капитала вместо взноса возвращается null. Сценарий, дата оценки и версия метода объясняют различие результатов. [Формулы](adr/004-onboarding-preview.md)

### Повтор записи и конфликт

```mermaid
flowchart TD
  A["PUT /api/v1/goal"] --> B["Блокировка строки владельца"]
  B --> C{"Ключ уже использован?"}
  C -->|Да| D{"Те же входы и оценка?"}
  D -->|Да| E["Вернуть прежнюю версию"]
  D -->|Нет| F["409 · конфликт ключа"]
  C -->|Нет| G{"Месяц и версия актуальны?"}
  G -->|Нет| H["409 · нужна новая сверка"]
  G -->|Да| I["Пересчитать на сервере"]
  I --> J["Цель → версия → активный указатель"]
  J --> K["Зафиксировать транзакцию"]
```

При обрыве связи [форма](../frontend/src/features/onboarding/usePlanSave.ts) запоминает ключ для повтора с теми же данными. [Сохранение](../backend/pension/goals.py) проверяет ключ внутри цели. Повтор прежней записи не переключает активную версию.

### Как кабинет выбирает рекомендацию

```mermaid
flowchart LR
 A["Открыть кабинет"] --> B{"Активный план?"}
 B -->|Нет| C["Прежние параметры или пустая форма"]
 B -->|Да| D{"Месяц и метод актуальны?"}
 D -->|Нет| E["Сверить входы"]
 D -->|Да| F{"Хватает капитала?"}
 F -->|Да| G["Следовать плану"]
 F -->|Нет| H["Проверить взнос или цель"]
 E --> I["Сводка и ответы"]
 G --> I
 H --> I
```

[Сводка](../frontend/src/features/goals/PlanSummary.tsx) показывает сохранённые значения и состояние. [Чат](../frontend/src/features/goals/PlanChat.tsx) использует два готовых ответа. Запросов к внешней модели нет.

### Проверка фиксированной корзины

```mermaid
flowchart TD
 A["Учебный снимок"] --> B{"Цены и события полны?"}
 B -->|Нет| C["Указать выпуск и причину"]
 B -->|Да| D["Цена, НКД и расходы"]
 D --> E["Проверить ограничения"]
 E --> F["Резерв под дефицит купонов"]
 F --> G["Капитал и взнос"]
 G --> H["Помесячный календарь"]
 H --> I["Выплаты из купонов и резерва"]
 H --> J["Погашения в капитал"]
 H --> K["Стресс с тем же резервом"]
```

[Учебная команда](product/accumulation-demo.md) проверяет заданный состав без подбора бумаг. [Домен](../backend/pension/domain/scenario.py) отличает пропуск события от месяца без купона. Этот расчёт отделён от предварительной оценки на сайте.

## База данных PostgreSQL

В схеме `public` PostgreSQL 17 хранятся цели и версии планов, данные для входа, права и журнал миграций. История пополнений, данные брокера и портфельный календарь относятся к [будущей модели](product/delivery-architecture.md#данные-и-воспроизводимость).

`make db-docs` строит три диаграммы и [справочник столбцов](#столбцы-и-ограничения) по моделям Django без подключения к базе. При изменении моделей проверьте пояснения к таблицам и смысл штриховых связей вручную.

### Владельцы и версии планов

```mermaid db-plans
erDiagram
  pension_goal
  auth_user ||--o| pension_goal : "owner_id"
  pension_goalrevision o|--o{ pension_goal : "active_revision_id"
  pension_goalrevision
  pension_goal ||--o{ pension_goalrevision : "goal_id"
  auth_user {
    integer id PK
    varchar username UK "150"
  }
  pension_goal {
    uuid id PK
    integer owner_id FK, UK
    uuid active_revision_id FK "NULL допустим"
  }
  pension_goalrevision {
    uuid id PK
    uuid goal_id FK
    numeric monthly_income "16,2"
    varchar money_basis "16"
    date payout_start
    integer payout_months
    numeric initial_capital "16,2"
    numeric monthly_contribution "16,2"
    varchar risk_notes "1000"
    timestamptz confirmed_at "NULL допустим"
    timestamptz created_at
    uuid idempotency_key "NULL допустим"
    jsonb estimate "NULL допустим"
  }
```

| Таблица | Что хранится | Ограничения |
| --- | --- | --- |
| `pension_goal` | UUID цели, её владелец и указатель на активную версию. | `owner_id` ссылается на `auth_user.id` и уникален. У пользователя может быть одна цель. `active_revision_id` ссылается на `pension_goalrevision.id` и допускает `NULL` до первого расчёта. |
| `pension_goalrevision` | Входы расчёта, даты создания и подтверждения, ключ запроса. `estimate` содержит месяц оценки, версию метода, сценарий, суммы и точки графика. У старых записей параметров сохранённой оценки нет. | `goal_id` обязателен и ссылается на `pension_goal.id`. `goal_request_key` запрещает повтор заданного `idempotency_key` внутри одной цели. Целевая выплата и срок выплат больше нуля. Стартовый капитал и взнос неотрицательны. |

Кардинальности показывают ограничения базы. Отдельный FK `active_revision_id` проверяет существование версии. Принадлежность версии той же цели проверяет приложение. Сервер берёт владельца из сессии, блокирует его строку при сохранении, добавляет новую версию и обновляет активный указатель в одной транзакции. Неизменность сохранённых версий обеспечивает этот код приложения.

Для внешних ключей PostgreSQL использует `ON DELETE NO ACTION`. При удалении через Django связанные записи владельца или цели удаляет ORM. Для ссылки на активную версию Django использует `SET_NULL`. [Модели](../backend/pension/models.py) · [Перенос версий в одну цель](../backend/pension/migrations/0003_group_retirement_goals.py) · [Транзакция сохранения](../backend/pension/goals.py)

### Учётные записи и права

```mermaid db-auth
erDiagram
  auth_group
  auth_group_permissions
  auth_group ||--o{ auth_group_permissions : "group_id"
  auth_permission ||--o{ auth_group_permissions : "permission_id"
  auth_permission
  django_content_type ||--o{ auth_permission : "content_type_id"
  auth_user
  auth_user_groups
  auth_user ||--o{ auth_user_groups : "user_id"
  auth_group ||--o{ auth_user_groups : "group_id"
  auth_user_user_permissions
  auth_user ||--o{ auth_user_user_permissions : "user_id"
  auth_permission ||--o{ auth_user_user_permissions : "permission_id"
  django_content_type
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

У трёх промежуточных таблиц `auth_user_groups`, `auth_user_user_permissions` и `auth_group_permissions` первичный ключ `id` имеет тип `bigint` в PostgreSQL. При выполнении миграций Django создаёт эти поля с типом `BigAutoField` из настроек проекта. Модели приложения `auth` во время работы используют `AutoField` (`integer`). Справочник показывает тип после миграций.

### Сессии, защита входа и миграции

```mermaid db-service
flowchart TB
  subgraph Axes["django-axes"]
    axes_accessattempt
    axes_accessattemptexpiration
    axes_accessfailurelog
    axes_accesslog
  end
  axes_accessattemptexpiration -->|FK access_attempt_id| axes_accessattempt
  django_migrations
  django_session
  django_session -.->|ID в содержимом сессии| auth_user
  axes_accessattempt -.->|Имя при попытке входа| auth_user
  axes_accessfailurelog -.->|Имя при отказе| auth_user
  axes_accesslog -.->|Имя при входе| auth_user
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

### Столбцы и ограничения

`PK` обозначает первичный ключ, `FK` указывает на связанную таблицу и столбец, `UK` означает уникальность значения в столбце. Только поля с пометкой `NULL` допускают отсутствие значения. Ограничения на несколько полей приведены после списка столбцов.

```text db-columns
Таблицы PostgreSQL (15)

auth_group
  id integer PK
  name varchar(150) UK

auth_group_permissions
  id bigint PK
  group_id integer FK → auth_group.id
  permission_id integer FK → auth_permission.id
  UNIQUE (group_id, permission_id)

auth_permission
  id integer PK
  name varchar(255)
  content_type_id integer FK → django_content_type.id
  codename varchar(100)
  UNIQUE (content_type_id, codename)

auth_user
  id integer PK
  password varchar(128)
  last_login timestamptz NULL
  is_superuser boolean
  username varchar(150) UK
  first_name varchar(150)
  last_name varchar(150)
  email varchar(254)
  is_staff boolean
  is_active boolean
  date_joined timestamptz

auth_user_groups
  id bigint PK
  user_id integer FK → auth_user.id
  group_id integer FK → auth_group.id
  UNIQUE (user_id, group_id)

auth_user_user_permissions
  id bigint PK
  user_id integer FK → auth_user.id
  permission_id integer FK → auth_permission.id
  UNIQUE (user_id, permission_id)

axes_accessattempt
  id integer PK
  user_agent varchar(255)
  ip_address inet NULL
  username varchar(255) NULL
  http_accept varchar(1025)
  path_info varchar(255)
  attempt_time timestamptz
  get_data text
  post_data text
  failures_since_start integer CHECK ("failures_since_start" >= 0)
  UNIQUE (username, ip_address, user_agent)

axes_accessattemptexpiration
  access_attempt_id integer PK FK → axes_accessattempt.id
  expires_at timestamptz

axes_accessfailurelog
  id integer PK
  user_agent varchar(255)
  ip_address inet NULL
  username varchar(255) NULL
  http_accept varchar(1025)
  path_info varchar(255)
  attempt_time timestamptz
  locked_out boolean

axes_accesslog
  id integer PK
  user_agent varchar(255)
  ip_address inet NULL
  username varchar(255) NULL
  http_accept varchar(1025)
  path_info varchar(255)
  attempt_time timestamptz
  logout_time timestamptz NULL
  session_hash varchar(64)

django_content_type
  id integer PK
  app_label varchar(100)
  model varchar(100)
  UNIQUE (app_label, model)

django_migrations
  id bigint PK
  app varchar(255)
  name varchar(255)
  applied timestamptz

django_session
  session_key varchar(40) PK
  session_data text
  expire_date timestamptz

pension_goal
  id uuid PK
  owner_id integer FK UK → auth_user.id
  active_revision_id uuid FK → pension_goalrevision.id NULL

pension_goalrevision
  id uuid PK
  goal_id uuid FK → pension_goal.id
  monthly_income numeric(16,2)
  money_basis varchar(16)
  payout_start date
  payout_months integer CHECK ("payout_months" >= 0)
  initial_capital numeric(16,2)
  monthly_contribution numeric(16,2)
  risk_notes varchar(1000)
  confirmed_at timestamptz NULL
  created_at timestamptz
  idempotency_key uuid NULL
  estimate jsonb NULL
  CONSTRAINT "goal_request_key" UNIQUE ("goal_id", "idempotency_key")
  CONSTRAINT "goal_income_positive" CHECK ("monthly_income" > 0)
  CONSTRAINT "goal_capital_nonnegative" CHECK ("initial_capital" >= 0)
  CONSTRAINT "goal_contribution_nonnegative" CHECK ("monthly_contribution" >= 0)
  CONSTRAINT "goal_horizon_positive" CHECK ("payout_months" > 0)
```

## Эксплуатация и развитие

### Запуск стенда и проверка версии

```mermaid
flowchart LR
 A["База PostgreSQL"] --> B["Миграции"]
 B --> C["API"]
 C --> D{"Схема готова?"}
 D -->|Нет| E["503 · остановить выпуск"]
 D -->|Да| F["Nginx и React"]
 F --> G["Проверка сохранённых планов"]
 G --> H["Браузерные сценарии"]
```

`/health/live` проверяет процесс. `/health/ready` сверяет миграции и проверяет чтение полей цели и версии. [Проверка выпуска](../backend/pension/management/commands/check_release.py) дополнительно читает активные планы. [Восстановление](operations.md) проверяется на отдельной БД. Логи не должны содержать bodies, пароли или финансовые параметры. Production telemetry, request IDs и error tracking добавляются отдельно после выбора провайдера. Ошибки готовности не раскрывают DSN/исключения.

Расширение: сначала domain и приёмочные fixtures, затем use-case, persistence, API и UI; AI — внешний адаптер после рабочего ручного сценария. Брокерской интеграции нет даже как фиктивной успешной ручки.
