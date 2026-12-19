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
  await page.goto('/goals');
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
  await page.goto('/goals');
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
  await expect(page).toHaveURL(/\/goals\/?$/);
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
    estimate: { projected_monthly_income: '8000.00', monthly_income_shortfall: '2000.00' },
    status: 'shortfall',
  });
  await page.getByRole('button', { name: 'Открыть мою пенсию', exact: true }).click();
  await expect(page).toHaveURL(/\/goals\/?$/);
  await expect(page.getByText('До цели не хватает', { exact: true })).toBeVisible();
  const forecast = page.getByRole('region', { name: 'Прогноз личной пенсии' });
  await expect(forecast.getByText(/8\s000\s₽/)).toBeVisible();
  await expect(forecast.getByText('1 год', { exact: true })).toBeVisible();
  const next = page.getByRole('region', { name: 'Ближайший шаг' });
  await expect(next.getByText('Ближайший плановый взнос', { exact: true })).toBeVisible();
  await expect(next.getByRole('button', { name: /Проверить взнос 10\s000\s₽/ })).toBeVisible();
  const questions = page.getByRole('region', { name: 'Вопросы о вашем плане' });
  const firstQuestion = questions.getByText('Когда начнутся выплаты?', { exact: true });
  await firstQuestion.press('Enter');
  await expect(questions.getByText(/Прогноз личной пенсии составляет 8\s000\s₽/)).toBeVisible();
  await firstQuestion.press('Enter');
  await expect(questions.getByText(/Прогноз личной пенсии составляет 8\s000\s₽/)).not.toBeVisible();
  expect(calculations).toBe(1);

  await page.getByRole('button', { name: 'Открыть расчёт', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Что будет с накоплениями' })).toBeVisible();
  await expect(page.getByText(/^8\s000\s₽$/).first()).toBeVisible();
  expect(calculations).toBe(1);
  await page.getByRole('button', { name: 'Изменить взнос', exact: true }).click();
  const contribution = page.getByLabel('Посильный взнос в месяц, ₽');
  await expect(contribution).toBeFocused();
  await expect(contribution).toHaveValue('8000.00');
  await contribution.fill('12000');
  const latest = await calculateAndSave(page, 'Пересчитать план');
  expect(latest).toMatchObject({
    id: first.id,
    inputs: { monthly_contribution: '12000.00' },
    estimate: { projected_monthly_income: '12000.00', as_of: first.estimate.as_of },
    status: 'covered',
  });
  await page.getByRole('button', { name: 'Открыть мою пенсию', exact: true }).click();
  await expect(page.getByText('По оценке цель покрывается', { exact: true })).toBeVisible();
  const [reloaded] = await Promise.all([
    page.waitForResponse((response) => isGoalResponse(response, 'GET')),
    page.reload(),
  ]);
  expect((await reloaded.json()) as GoalState).toMatchObject({ plan: latest });
  await expect(page.getByText(/12\s000\s₽/).first()).toBeVisible();

  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({ path: `test-results/cabinet-${String(width)}.png`, fullPage: true });
  }
  await page.getByRole('button', { name: 'Выйти', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible();
  expect(calculations).toBe(2);
  expect(errors).toEqual([]);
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
        estimate_version: 'baseline-v1',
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
  const save = page.getByRole('button', { name: 'Сохранить план', exact: true });
  await expect(save).toBeVisible();
  expect(saveKeys).toEqual([]);
  await save.click();
  await signIn(page);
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
  await expect(page.getByText('План сохранён', { exact: true })).toBeVisible();
  expect(saveKeys).toEqual([expect.any(String), saveKeys[0], saveKeys[0]]);
  await page.getByRole('button', { name: 'Открыть мою пенсию', exact: true }).click();
  await expect(page).toHaveURL(/\/goals\/?$/);
  const forecast = page.getByRole('region', { name: 'Прогноз личной пенсии' });
  await expect(forecast.getByText(/4\s000\s₽/)).toBeVisible();
  await page.reload();
  await expect(forecast.getByText(/4\s000\s₽/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('recovers session verification and plan loading without showing a false empty state', async ({
  page,
}) => {
  const sessionUrl = '**/api/auth/session';
  await page.route(sessionUrl, (route) => route.fulfill({ status: 503 }));
  await page.route(goalUrl, (route) => route.fulfill({ status: 503 }));
  await page.goto('/goals');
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
