# API

Запросы отправляются с того же origin с `credentials: 'same-origin'`. Все ответы API содержат `Cache-Control: no-store, private`. Размер JSON-запроса ограничен 64 КиБ. [Машинный контракт](../contracts/openapi.json)

## Сессия (обычные Django views)

- `GET /api/auth/session` → `200 {"user":null}` либо `{"user":{"username":"..."}}`; устанавливает/обновляет CSRF cookie.
- `POST /api/auth/login` с `{ "username": "...", "password": "..." }` и `X-CSRFToken` из cookie → 200 с user, 400 некорректный JSON/поля, 401 общий отказ, 403 CSRF, 429 ограничение попыток. При успехе session id и CSRF token ротируются Django; читать актуальную cookie перед каждым изменением.
- `POST /api/auth/logout` с `{}` и CSRF → `200 {"user":null}`; серверная сессия уничтожается.

Не хранить password/CSRF/session в localStorage. Логин требует CSRF до аутентификации. Публичной регистрации, восстановления и провайдера OIDC пока нет.

## Гостевой онбординг

Для обоих `POST` достаточно получить CSRF-cookie через `GET /api/auth/session` и передать её значение в `X-CSRFToken`. Маршруты доступны гостям и пользователям с активной сессией. Запрос бюджета и предварительный расчёт обходятся без записи данных. Денежные суммы передаются десятичными строками в рублях с точностью до копейки.

- `POST /api/v1/onboarding/budget` принимает `take_home_income` и `monthly_expenses`. Суммы от нуля. В ответе `200` поле `monthly_budget` содержит разницу дохода и расходов или `"0.00"`, если расходы равны доходу или превышают его.
- `POST /api/v1/onboarding/preview` принимает `take_home_income`, `monthly_expenses`, `monthly_income`, `initial_capital`, `monthly_contribution`, `payout_start`, `payout_months` и `confirmed: true`. Желаемый доход `monthly_income` должен быть больше нуля. Взнос ограничен суммой `monthly_budget`. `payout_start` содержит первый день месяца в формате `YYYY-MM-01`. Можно выбрать текущий месяц по UTC или один из 1200 следующих. Срок выплат `payout_months` задаётся целым числом от 1 до 1200.

`preview` возвращает `200` с полями `as_of` (первый день текущего месяца по UTC), `months_to_payout`, `monthly_budget`, `projected_capital`, `projected_monthly_income`, `required_capital`, `required_monthly_contribution` и `capital_shortfall`. При начале выплат в текущем месяце и дефиците капитала поле `required_monthly_contribution` содержит `null`. [Формулы и допущения](adr/004-onboarding-preview.md)

При ошибке CSRF оба маршрута возвращают `403` с полем `message`. При ошибке в полях возвращают `422` с массивом `detail`. Схемы отклоняют лишние поля.

## Цели /api/v1

- `GET /goals?offset=0` → `{items:[...],has_more:false}`, не более 50. Нужна сессия.
- `POST /goals` → 201 новый черновик; `monthly_income`, `initial_capital`, `monthly_contribution` — decimal strings; basis `today|future`; payout_start — ISO первый день текущего/будущего месяца; payout_months целое 1..1200; risk_notes непустая строка <=1000. Лишние поля запрещены. Owner назначается сервером.
- `POST /goals/{uuid}/confirm` с `{"confirmed":true}` → 200, подтверждение idempotent; 404 чужая/отсутствующая цель, 409 устаревший месяц, 422 неподтверждённый/ошибочный ввод.

Подтверждённая цель неизменна. Новые параметры можно сохранить отдельным черновиком. Кнопка сохранения в онбординге создаёт черновик и подтверждает его обычными маршрутами целей. Она передаёт желаемый доход в сегодняшних рублях (`money_basis: "today"`). Бюджет и результат гостевого расчёта остаются в текущей странице. Каждый `POST /goals` создаёт черновик, поэтому автоматический повтор для него отключён.

Любые API-данные сессии принадлежат одному пользователю; доступ не определяется UUID или фронтендом. Перед расширением ответа обновить Schema, экспорт и frontend types.
