import { expect, test } from '@playwright/test';
import type { Page, Response } from '@playwright/test';
import type { components } from '../src/shared/api/schema';

type GoalState = components['schemas']['GoalState'];
type SavedPlan = components['schemas']['SavedPlan'];
const goalPath = '/api/v1/goal';
const goalUrl = `**${goalPath}`;

async function signIn(page: Page) {
  const username = process.env['E2E_USERNAME'];
  const password = process.env['E2E_PASSWORD'];
  if (!username || !password)
    throw new Error('Set E2E_USERNAME and E2E_PASSWORD for an isolated test account');
  await page.getByLabel('Имя пользователя').fill(username);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
}

function isGoalResponse(response: Response, method: 'GET' | 'PUT') {
  return response.url().endsWith(goalPath) && response.request().method() === method;
}

async function holdNextRequest(page: Page, url: string) {
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requested = page.waitForRequest(url);
  await page.route(
    url,
    async (route) => {
      await held;
      await route.continue();
    },
    { times: 1 },
  );
  return {
    requested,
    release: () => {
      release?.();
    },
  };
}

async function calculateAndSave(page: Page, name: string) {
  const [response] = await Promise.all([
    page.waitForResponse((response) => isGoalResponse(response, 'PUT')),
    page.getByRole('button', { name, exact: true }).click(),
  ]);
  expect(response.status()).toBe(200);
  await expect(page.getByText('План сохранён', { exact: true })).toBeVisible();
  expect(response.request().headers()['idempotency-key']).toBeTruthy();
  return (await response.json()) as SavedPlan;
}

async function fillPlan(page: Page, contribution: string) {
  const today = new Date();
  const firstPayout = new Date(Date.UTC(today.getUTCFullYear() + 1, today.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 7);
  await page.getByLabel('Желаемая пенсия в месяц, ₽').fill('10000');
  await page.getByLabel('Год начала выплат').fill(firstPayout.slice(0, 4));
  await page
    .getByRole('combobox', { name: 'Месяц начала выплат' })
    .selectOption(firstPayout.slice(5));
  await page.getByLabel('Срок выплат, лет', { exact: true }).fill('1');
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByLabel('Уже накоплено на пенсию, ₽').fill('0');
  await page.getByLabel('Посильный взнос в месяц, ₽').fill(contribution);

  return firstPayout;
}

test('opens the same calculation from an empty cabinet', async ({ page }) => {
  await page.route(goalUrl, (route) =>
    route.fulfill({ json: { plan: null, legacy_inputs: [] } satisfies GoalState }),
  );
  await page.goto('/profile');
  await signIn(page);
  const start = page.getByRole('button', { name: 'Рассчитать пенсию', exact: true });
  await expect(start).toBeVisible();
  await expect(page.getByRole('button', { name: 'Открыть расчёт', exact: true })).toHaveCount(0);
  await start.press('Enter');
  await expect(page).toHaveURL(/\/plan\/?$/);
  await expect(
    page.getByRole('heading', { name: 'Какую пенсию хотите получать?', level: 1 }),
  ).toBeFocused();
  await expect(page.getByLabel('Желаемая пенсия в месяц, ₽')).toBeEmpty();
});

test('recovers legacy inputs and asks for a fresh target in present-day rubles', async ({
  page,
}) => {
  const legacy: GoalState = {
    plan: null,
    legacy_inputs: [
      {
        id: '85770506-25b5-4323-8a77-e96bf9303721',
        created_at: '2026-04-04T10:00:00Z',
        confirmed_at: '2026-04-04T10:05:00Z',
        inputs: {
          monthly_income: '50000.00',
          money_basis: 'future',
          payout_start: '2052-04-01',
          payout_months: 240,
          initial_capital: '500000.00',
          monthly_contribution: '15000.00',
          risk_notes: '',
        },
      },
    ],
  };
  await page.route(goalUrl, (route) => route.fulfill({ json: legacy }));
  await page.goto('/profile');
  await signIn(page);
  const archived = page.getByRole('region', { name: 'Прежние параметры' });
  await expect(archived.getByText('В будущих рублях', { exact: false })).toBeVisible();
  await archived.getByRole('button', { name: 'Использовать параметры' }).click();
  const target = page.getByLabel('Желаемая пенсия в месяц, ₽');
  await expect(target).toBeEmpty();
  await expect(page.getByText(/Укажите подходящую сумму в сегодняшних рублях/)).toBeVisible();
  await expect(page.getByLabel('Год начала выплат')).toHaveValue('2052');
  await expect(page.getByRole('combobox', { name: 'Месяц начала выплат' })).toHaveValue('04');
  await expect(page.getByLabel('Срок выплат, месяцев')).toHaveValue('240');
  await target.fill('30000');
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByLabel('Уже накоплено на пенсию, ₽')).toHaveValue('500000.00');
  await expect(page.getByLabel('Посильный взнос в месяц, ₽')).toHaveValue('15000.00');
});

test('opens a saved baseline estimate with its original figures and assumptions', async ({
  page,
}) => {
  const historical: GoalState = {
    plan: {
      id: '85770506-25b5-4323-8a77-e96bf9303721',
      saved_at: '2026-04-04T10:05:00Z',
      status: 'update_needed',
      next_step: 'review_inputs',
      next_contribution_month: null,
      inputs: {
        monthly_income: '10000.00',
        money_basis: 'today',
        payout_start: '2027-04-01',
        payout_months: 12,
        initial_capital: '0.00',
        monthly_contribution: '8000.00',
      },
      estimate: {
        as_of: '2026-04-01',
        estimate_version: 'baseline-v1',
        inflation_scenario: null,
        annual_inflation_percent: null,
        monthly_budget: null,
        months_to_payout: 12,
        projected_capital: '96000.00',
        projected_monthly_income: '8000.00',
        required_capital: '120000.00',
        required_monthly_contribution: '10000.00',
        capital_shortfall: '24000.00',
        monthly_income_shortfall: '2000.00',
        capital_progress_percent: 80,
        money_path: {
          total_contributions: '96000.00',
          total_payouts: '96000.00',
          remaining_capital: '0.00',
          points: [
            {
              months_elapsed: 0,
              at: '2026-04-01',
              capital: '0.00',
              paid: '0.00',
              contributed: '0.00',
              capital_height_bps: 0,
            },
            {
              months_elapsed: 12,
              at: '2027-04-01',
              capital: '96000.00',
              paid: '0.00',
              contributed: '96000.00',
              capital_height_bps: 10000,
            },
            {
              months_elapsed: 24,
              at: '2028-04-01',
              capital: '0.00',
              paid: '96000.00',
              contributed: '96000.00',
              capital_height_bps: 0,
            },
          ],
        },
      },
    },
    legacy_inputs: [],
  };
  await page.route(goalUrl, (route) => route.fulfill({ json: historical }));
  await page.goto('/profile');
  await signIn(page);
  const forecast = page.getByRole('region', { name: 'Прогноз личной пенсии' });
  await expect(forecast.getByText('Обновите оценку', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Выбрать пенсию/ })).toHaveCount(0);
  const chat = page.getByRole('region', { name: 'Чат о вашем плане' });
  await chat.getByRole('button', { name: 'Хватает ли моего взноса?', exact: true }).press('Enter');
  await expect(chat.getByRole('log', { name: 'История разговора' })).toContainText(
    /Сверьте исходные данные/i,
  );
  await forecast.getByRole('button', { name: 'Открыть расчёт', exact: true }).click();
  const summary = page.locator('.result-hero');
  await expect(summary.getByText(/^8\s000\s₽$/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Принять .* в месяц/ })).toHaveCount(0);
  await expect(
    summary.getByText(
      'В этой оценке взносы указаны в сегодняшних рублях и растут вместе с ценами.',
    ),
  ).toBeVisible();
  await expect(summary.getByText(/фиксированным|инфляции 4%/i)).toHaveCount(0);
  await page.getByText('Как это рассчитано', { exact: true }).click();
  await expect(page.getByText(/Складываем 12 взносов по 8\s000\s₽/)).toBeVisible();
});

test('saves and replaces one plan, restores its exact estimate and fits the cabinet on mobile', async ({
  page,
}) => {
  const errors: string[] = [];
  let calculations = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('request', (request) => {
    if (request.url().endsWith('/api/v1/onboarding/preview')) calculations++;
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Моя пенсия', exact: true }).click();
  await expect(page).toHaveURL(/\/profile\/?$/);
  const [loaded] = await Promise.all([
    page.waitForResponse((response) => isGoalResponse(response, 'GET')),
    signIn(page),
  ]);
  expect(loaded.status()).toBe(200);
  const existing = (await loaded.json()) as GoalState;
  if (existing.plan === null && existing.legacy_inputs.length === 0) {
    await page.getByRole('button', { name: 'Рассчитать пенсию', exact: true }).press('Enter');
  } else {
    await page.goto('/plan');
  }

  const firstPayout = await fillPlan(page, '8000');

  const first = await calculateAndSave(page, 'Рассчитать план');
  if (existing.plan !== null) expect(first.id).toBe(existing.plan.id);
  expect(first).toMatchObject({
    inputs: { payout_start: `${firstPayout}-01`, monthly_contribution: '8000.00' },
    estimate: {
      estimate_version: 'fixed-nominal-v1',
      inflation_scenario: 'cbr-2026-12-18',
      annual_inflation_percent: '4.00',
      projected_capital: '93988.01',
      projected_monthly_income: '7832.33',
      monthly_income_shortfall: '2167.67',
      required_monthly_contribution: '10214.07',
    },
    status: 'shortfall',
  });
  await page.getByRole('button', { name: 'Перейти в кабинет', exact: true }).click();
  await expect(page).toHaveURL(/\/profile\/?$/);
  await expect(page.getByText('До цели не хватает', { exact: true })).toBeVisible();
  const forecast = page.getByRole('region', { name: 'Прогноз личной пенсии' });
  await expect(forecast.getByText(/^7\s832,33\s₽$/)).toBeVisible();
  await expect(forecast.getByText('1 год', { exact: true })).toBeVisible();
  const next = page.getByRole('region', { name: 'Ближайший шаг' });
  await expect(next.getByText('Ближайший плановый взнос', { exact: true })).toBeVisible();
  await expect(next.getByRole('button', { name: /Проверить взнос 10\s214,07\s₽/ })).toBeVisible();
  const chat = page.getByRole('region', { name: 'Чат о вашем плане' });
  const conversation = chat.getByRole('log', { name: 'История разговора' });
  await expect(chat.locator('details, summary')).toHaveCount(0);
  const firstQuestion = chat.getByRole('button', { name: 'Когда начнутся выплаты?', exact: true });
  await firstQuestion.press('Enter');
  await expect(firstQuestion).toBeFocused();
  await expect(conversation).toContainText(
    /Когда начнутся выплаты\?.*Прогноз личной пенсии составляет 7\s832,33\s₽/s,
  );
  const secondQuestion = chat.getByRole('button', {
    name: 'Хватает ли моего взноса?',
    exact: true,
  });
  await secondQuestion.click();
  await expect(secondQuestion).toBeFocused();
  await expect(conversation).toContainText(
    /Когда начнутся выплаты\?.*Прогноз личной пенсии составляет 7\s832,33\s₽.*Хватает ли моего взноса\?.*нужен взнос 10\s214,07\s₽/s,
  );
  expect(calculations).toBe(1);

  await page.getByRole('button', { name: 'Выбрать пенсию 7 832,33 ₽', exact: true }).click();
  await expect(page).toHaveURL(/\/plan\/?$/);
  await expect(
    page.getByRole('heading', { name: 'Ваши накопления и взнос', level: 1 }),
  ).toBeFocused();
  await expect(page.getByLabel('Посильный взнос в месяц, ₽')).toHaveValue('8000.00');
  const fitted = await calculateAndSave(page, 'Рассчитать план');
  expect(fitted).toMatchObject({
    id: first.id,
    inputs: { ...first.inputs, monthly_income: '7832.33' },
    estimate: {
      projected_monthly_income: '7832.33',
      projected_capital: first.estimate.projected_capital,
      capital_shortfall: '0.00',
    },
    status: 'covered',
  });
  await page.getByRole('button', { name: 'Перейти в кабинет', exact: true }).click();
  await expect(forecast.getByText('По оценке цель покрывается', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Открыть расчёт', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Что будет с накоплениями' })).toBeVisible();
  await expect(page.locator('.result-hero-value')).toHaveText(/^7\s832,33\s₽$/);
  expect(calculations).toBe(2);
  await page.getByRole('button', { name: 'Изменить параметры', exact: true }).click();
  const contribution = page.getByLabel('Посильный взнос в месяц, ₽');
  await expect(page.getByLabel('Желаемая пенсия в месяц, ₽')).toHaveValue('7832.33');
  await expect(contribution).toHaveValue('8000.00');
  await contribution.fill('12000');
  const latest = await calculateAndSave(page, 'Пересчитать план');
  expect(latest).toMatchObject({
    id: first.id,
    inputs: { monthly_contribution: '12000.00' },
    estimate: {
      estimate_version: 'fixed-nominal-v1',
      inflation_scenario: 'cbr-2026-12-18',
      projected_capital: '140982.02',
      projected_monthly_income: '11748.50',
      as_of: first.estimate.as_of,
    },
    status: 'covered',
  });
  await page.getByRole('button', { name: 'Перейти в кабинет', exact: true }).click();
  await expect(page.getByText('По оценке цель покрывается', { exact: true })).toBeVisible();
  const [reloaded] = await Promise.all([
    page.waitForResponse((response) => isGoalResponse(response, 'GET')),
    page.reload(),
  ]);
  expect((await reloaded.json()) as GoalState).toMatchObject({ plan: latest });
  await expect(forecast.getByText(/^11\s748,50\s₽$/)).toBeVisible();

  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({ path: `test-results/cabinet-${String(width)}.png`, fullPage: true });
  }
  await page.getByRole('button', { name: 'Выйти', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible();
  expect(calculations).toBe(3);
  expect(errors).toEqual([]);
});

test('accepting the available pension from the result saves only the changed target', async ({
  page,
}) => {
  await page.goto('/profile');
  await signIn(page);
  await expect(page.getByRole('button', { name: 'Выйти', exact: true })).toBeVisible();
  await page.goto('/plan');
  await fillPlan(page, '8000');
  await page.getByLabel('Уже накоплено на пенсию, ₽').fill('1200');

  const first = await calculateAndSave(page, 'Рассчитать план');
  expect(first).toMatchObject({
    inputs: { monthly_income: '10000.00', initial_capital: '1200.00' },
    estimate: { projected_monthly_income: '7932.33', projected_capital: '95188.01' },
    status: 'shortfall',
  });
  const fitted = await calculateAndSave(page, 'Принять 7 932,33 ₽ в месяц');
  expect(fitted).toMatchObject({
    id: first.id,
    inputs: { ...first.inputs, monthly_income: '7932.33' },
    estimate: {
      as_of: first.estimate.as_of,
      projected_monthly_income: '7932.33',
      projected_capital: '95188.01',
      monthly_income_shortfall: '0.00',
      capital_shortfall: '0.00',
    },
    status: 'covered',
  });
  await expect(page.getByText(/По расчёту накоплений хватит/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Принять .* в месяц/ })).toHaveCount(0);
  await page.goto('/profile');
  const forecast = page.getByRole('region', { name: 'Прогноз личной пенсии' });
  await expect(forecast.getByText('По оценке цель покрывается', { exact: true })).toBeVisible();
  await expect(
    forecast.getByRole('definition').filter({ hasText: /^7\s932,33\s₽ в месяц$/ }),
  ).toBeVisible();
});

test('a guest saves on sign-in and retries the same update after connection and session failures', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      !(message.location().url.endsWith(goalPath) && /\b(?:503|401)\b/.test(message.text()))
    ) {
      errors.push(message.text());
    }
  });
  const saveKeys: (string | null)[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith(goalPath) && request.method() === 'PUT') {
      saveKeys.push(request.headers()['idempotency-key'] ?? null);
    }
  });
  await page.route(
    goalUrl,
    async (route) => {
      const saved = await route.fetch();
      expect(saved.status()).toBe(200);
      const body: unknown = route.request().postDataJSON();
      expect(body).toMatchObject({
        monthly_income: '10000.00',
        monthly_contribution: '4000.00',
        estimate_version: 'fixed-nominal-v1',
        inflation_scenario: 'cbr-2026-12-18',
      });
      expect(body).not.toHaveProperty('take_home_income');
      expect(body).not.toHaveProperty('monthly_expenses');
      expect(body).not.toHaveProperty('monthly_budget');
      await route.fulfill({ status: 503, json: { message: 'Unavailable' } });
    },
    { times: 1 },
  );
  await page.goto('/plan');
  await fillPlan(page, '4000');
  await page.getByText('Проверить бюджет (необязательно)', { exact: true }).click();
  await page.getByLabel('Доход на руки в месяц, ₽').fill('100000');
  await page.getByLabel('Расходы в месяц, ₽').fill('40000');
  await page.getByRole('button', { name: 'Рассчитать план', exact: true }).click();
  const save = page.getByRole('button', { name: 'Продолжить в кабинете', exact: true });
  await expect(save).toBeVisible();
  expect(saveKeys).toEqual([]);
  await save.press('Enter');
  await expect(page.getByRole('heading', { name: 'Войдите, чтобы сохранить план' })).toBeFocused();
  await page.getByRole('button', { name: 'К расчёту', exact: true }).press('Enter');
  await expect(save).toBeFocused();
  await save.click();
  const login = await holdNextRequest(page, '**/api/auth/login');
  try {
    await signIn(page);
    await login.requested;
    await expect(page.getByRole('button', { name: 'К расчёту', exact: true })).toBeDisabled();
  } finally {
    login.release();
  }
  const retry = page.getByRole('button', { name: 'Повторить сохранение', exact: true });
  await expect(retry).toBeVisible();
  expect(saveKeys).toHaveLength(1);
  await page.route(
    goalUrl,
    (route) => route.fulfill({ status: 401, json: { message: 'Expired' } }),
    { times: 1 },
  );
  await retry.click();
  await expect(page.getByRole('alert')).toContainText('Сессия завершилась.');
  await signIn(page);
  await expect(page).toHaveURL(/\/profile\/?$/);
  expect(saveKeys).toEqual([expect.any(String), saveKeys[0], saveKeys[0]]);
  const forecast = page.getByRole('region', { name: 'Прогноз личной пенсии' });
  await expect(forecast.getByText(/^3\s916,16\s₽$/)).toBeVisible();
  await page.reload();
  await expect(forecast.getByText(/^3\s916,16\s₽$/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('a guest can recalculate after a failed save and review the new result', async ({ page }) => {
  await page.route(
    goalUrl,
    (route) => route.fulfill({ status: 503, json: { message: 'Unavailable' } }),
    { times: 1 },
  );
  await page.goto('/plan');
  await fillPlan(page, '8000');
  await page.getByRole('button', { name: 'Рассчитать план', exact: true }).click();
  await page.getByRole('button', { name: 'Продолжить в кабинете', exact: true }).click();
  await signIn(page);
  const retry = page.getByRole('button', { name: 'Повторить сохранение', exact: true });
  await expect(retry).toBeEnabled();

  const preview = await holdNextRequest(page, '**/api/v1/onboarding/preview');
  const savedResponse = page.waitForResponse((response) => isGoalResponse(response, 'PUT'));
  try {
    await page.getByRole('button', { name: /^Принять 7\s832,33\s₽ в месяц$/ }).click();
    await preview.requested;
    await expect(retry).toBeDisabled();
  } finally {
    preview.release();
  }
  const saved = await savedResponse;
  expect(saved.ok()).toBe(true);
  expect(saved.request().postDataJSON()).toMatchObject({ monthly_income: '7832.33' });
  await expect(page.getByText('План сохранён', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/plan$/);
  await page.getByRole('button', { name: 'Перейти в кабинет', exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
});

test('recovers session verification and plan loading without showing a false empty state', async ({
  page,
}) => {
  const sessionUrl = '**/api/auth/session';
  await page.route(sessionUrl, (route) => route.fulfill({ status: 503 }));
  await page.route(goalUrl, (route) => route.fulfill({ status: 503 }));
  await page.goto('/profile');
  await expect(page.getByRole('alert')).toHaveText('Не удалось проверить вход в личный кабинет.');
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toHaveCount(0);
  await page.unroute(sessionUrl);
  await page.getByRole('button', { name: 'Повторить проверку' }).click();
  await signIn(page);
  const retry = page.getByRole('button', { name: 'Повторить загрузку', exact: true });
  await expect(retry).toBeVisible();
  await expect(page.getByRole('button', { name: 'Рассчитать пенсию', exact: true })).toHaveCount(0);
  await page.unroute(goalUrl);
  const [reloaded] = await Promise.all([
    page.waitForResponse((response) => isGoalResponse(response, 'GET')),
    retry.press('Enter'),
  ]);
  expect(reloaded.status()).toBe(200);
  await expect(retry).toHaveCount(0);
});
