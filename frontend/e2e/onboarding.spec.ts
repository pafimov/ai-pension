import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const previewPath = '/api/v1/onboarding/preview';
const budgetPath = '/api/v1/onboarding/budget';
const goalsPath = '/api/v1/goals';
const sessionPath = '/api/auth/session';
const confirmationPattern = /\/api\/v1\/goals\/[^/]+\/confirm$/;

function monthAfterYears(years: number) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear() + years, now.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 7);
}

async function fillPayoutStart(page: Page, date: string) {
  await page.getByLabel('Год начала выплат', { exact: true }).fill(date.slice(0, 4));
  await page
    .getByRole('combobox', { name: 'Месяц начала выплат', exact: true })
    .selectOption(date.slice(5, 7));
}

async function expectNoOverflow(page: Page, width: number) {
  const layout = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
  }));
  expect(layout.viewport).toBe(width);
  expect(layout.document).toBeLessThanOrEqual(layout.viewport);
}

async function calculatePlan(page: Page, buttonName = 'Рассчитать план') {
  const [preview] = await Promise.all([
    page.waitForResponse(
      (response) => response.url().endsWith(previewPath) && response.request().method() === 'POST',
    ),
    page.getByRole('button', { name: buttonName, exact: true }).click(),
  ]);
  return preview;
}

async function checkBudget(page: Page) {
  const [response] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith(budgetPath)),
    page.getByRole('button', { name: 'Рассчитать остаток', exact: true }).click(),
  ]);
  return response;
}

function unexpectedErrors(page: Page, allowed: (url: string, message: string) => boolean) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !allowed(message.location().url, message.text())) {
      errors.push(message.text());
    }
  });
  return errors;
}

async function saveConfirmedGoal(page: Page, username: string, password: string) {
  const createKeys: (string | null)[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith(goalsPath) && request.method() === 'POST') {
      createKeys.push(request.headers()['idempotency-key'] ?? null);
    }
  });
  await page.route(
    `**${goalsPath}`,
    async (route) => {
      const created = await route.fetch();
      expect(created.status()).toBe(201);
      await route.fulfill({ status: 503, json: { message: 'Unavailable' } });
    },
    { times: 1 },
  );
  await page.route(
    confirmationPattern,
    (route) => route.fulfill({ status: 401, json: { message: 'Expired' } }),
    { times: 1 },
  );
  await page.getByRole('button', { name: 'Сохранить цель', exact: true }).click();
  await expect(
    page.getByText('Не удалось проверить вход. Войдите, чтобы сохранить цель.'),
  ).toBeVisible();

  async function signIn() {
    await page.getByLabel('Имя пользователя', { exact: true }).fill(username);
    await page.getByLabel('Пароль', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Войти', exact: true }).click();
  }

  await signIn();
  const marker = `E2E-${randomUUID()}`;
  await page.getByLabel('Пожелания к будущему плану (необязательно)', { exact: true }).fill(marker);
  const save = page.getByRole('button', { name: 'Сохранить в мои цели', exact: true });
  await save.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await save.click();
  await expect(page.getByRole('alert')).toContainText('Сессия завершилась.');
  await signIn();
  await page.getByRole('button', { name: 'Подтвердить черновик', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Цель сохранена' })).toBeVisible();
  expect(createKeys).toEqual([expect.any(String), createKeys[0]]);
  await page.getByRole('button', { name: 'Открыть мои цели', exact: true }).click();
  await expect(page).toHaveURL(/\/goals\/?$/);
  const goal = page.getByRole('listitem').filter({ hasText: marker });
  await expect(goal).toHaveCount(1);
  const confirmed = goal.getByText('Подтверждено', { exact: true });
  await expect(confirmed).toBeVisible();
  await expect(goal.getByText('4 000 ₽ в месяц', { exact: true })).toBeVisible();
  await page.reload();
  await expect(confirmed).toBeVisible();
}

const viewports = [
  { name: 'desktop', viewport: { width: 1280, height: 900 }, isMobile: false },
  { name: 'mobile', viewport: { width: 390, height: 844 }, isMobile: true },
];

for (const { name, viewport, isMobile } of viewports) {
  test.describe(name, () => {
    test.use({ viewport, isMobile, hasTouch: isMobile });

    test('a guest makes a 25-year contribution plan without a salary questionnaire', async ({
      page,
    }) => {
      const inflationMethod =
        /в расчёте доход от вложений после налогов и комиссий покрывает рост цен/i;
      const errors = unexpectedErrors(
        page,
        (url, message) => isMobile && url.endsWith(previewPath) && message.includes('503'),
      );
      await page.goto('/');
      const landingTitle = 'Личная пенсия в сегодняшних рублях';
      await expect(page.getByRole('heading', { name: landingTitle, level: 1 })).toBeVisible();
      await expect(
        page.getByRole('region', { name: landingTitle }).getByText(inflationMethod),
      ).toBeVisible();
      const example = page.getByRole('figure', { name: 'Пример расчёта', exact: true });
      await expect(example.getByText(/^105\s210,67\s₽(?: в месяц)?$/)).toBeVisible();
      await expect(example.getByText(/^126\s000\s₽(?: в месяц)?$/)).toBeVisible();
      await expect(example.getByText(/^144\s595,38\s₽(?: в месяц)?$/)).toBeVisible();
      const explanation = page.getByRole('region', { name: 'Как это работает', exact: true });
      await expect(
        explanation.getByRole('heading', { name: 'Как проверить расчёт', exact: true }),
      ).toBeVisible();
      await expect(explanation.getByText(/округляем|сверить формулы/i)).toHaveCount(0);
      await expect(
        explanation.getByRole('heading', { name: 'Что происходит с данными', exact: true }),
      ).toHaveCount(0);
      const investing = page.getByRole('region', { name: 'Куда можно вложить накопления' });
      await expect(
        investing.getByText('Открыть ИИС-3 в Т‑Инвестициях', { exact: true }),
      ).toHaveCount(0);
      await expect(investing.getByRole('button', { name: 'Подробнее про ИИС-3' })).toBeVisible();
      await expect(investing.getByText(/государству.*надёжных облигаций в рублях/)).toBeVisible();
      await expect(investing.getByText(/сохранить льготу.*5 лет.*2026.*6 лет/)).toBeVisible();
      await expectNoOverflow(page, viewport.width);

      await page.getByRole('button', { name: 'Составить свой план', exact: true }).click();
      await expect(page).toHaveURL(/\/plan\/?$/);
      const goalHeading = page.getByRole('heading', {
        name: 'Какую пенсию хотите получать?',
        level: 1,
      });
      await expect(goalHeading).toBeFocused();
      const progress = page.getByRole('progressbar', { name: 'Шаги до расчёта' });
      await expect(progress).toBeVisible();
      expect((await progress.boundingBox())?.width).toBe(
        (await page.locator('.journey-form').boundingBox())?.width,
      );
      const back = page.getByRole('button', { name: 'Назад', exact: true });
      expect(
        await back.evaluate((button) => {
          const row = button.parentElement?.getBoundingClientRect();
          const bounds = button.getBoundingClientRect();
          const rowMiddle = row ? row.left + row.width / 2 : bounds.right;
          const hit = document.elementFromPoint(rowMiddle, bounds.top + bounds.height / 2);
          return button.contains(hit);
        }),
      ).toBe(false);
      await expect(page.getByRole('complementary').getByText(inflationMethod)).toBeVisible();
      const next = page.getByRole('button', { name: 'Продолжить', exact: true });
      const target = page.getByLabel('Желаемая пенсия в месяц, ₽', { exact: true });
      await expect(target).toHaveAccessibleDescription(/для комфортной жизни сегодня/);
      const startHint = 'Когда бы вы хотели начать получать пенсию?';
      await expect(
        page.getByLabel('Год начала выплат', { exact: true }),
      ).toHaveAccessibleDescription(startHint);
      await expect(
        page.getByRole('combobox', { name: 'Месяц начала выплат', exact: true }),
      ).toHaveAccessibleDescription(startHint);
      await next.click();
      await expect(target).toBeFocused();
      await expect(target).toHaveAttribute('aria-invalid', 'true');
      await page.getByText('Как выбрать сумму личной пенсии?', { exact: true }).click();
      await expect(page.getByRole('link', { name: /СФР/ })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Заполнить пример', exact: true })).toHaveCount(
        0,
      );
      await target.fill('120000');
      await fillPayoutStart(page, monthAfterYears(25));
      await page.getByLabel('Срок выплат, лет', { exact: true }).fill('20');
      await expectNoOverflow(page, viewport.width);
      await next.click();

      const savingsHeading = page.getByRole('heading', {
        name: 'Ваши накопления и взнос',
        level: 1,
      });
      await expect(savingsHeading).toBeFocused();
      const savings = page.getByLabel('Уже накоплено на пенсию, ₽', { exact: true });
      const contribution = page.getByLabel('Посильный взнос в месяц, ₽', { exact: true });
      await savings.fill('1200000');
      await contribution.fill('126000');
      const optionalBudget = page.getByText('Проверить бюджет (необязательно)', { exact: true });
      const income = page.getByLabel('Доход на руки в месяц, ₽', { exact: true });
      await expect(income).not.toBeVisible();
      await optionalBudget.click();
      await income.fill('100000');
      await page.getByLabel('Расходы в месяц, ₽', { exact: true }).fill('40000');
      await optionalBudget.click();
      await back.click();
      await expect(goalHeading).toBeFocused();
      await expect(target).toHaveValue('120000');
      await next.click();
      await expect(income).not.toBeVisible();
      await expect(contribution).toHaveValue('126000');
      await expectNoOverflow(page, viewport.width);

      if (isMobile) {
        await page.route(
          `**${previewPath}`,
          (route) => route.fulfill({ status: 503, json: { message: 'Unavailable' } }),
          { times: 1 },
        );
        expect((await calculatePlan(page)).status()).toBe(503);
        const alert = page.getByRole('alert');
        await expect(alert).toContainText('Ответы остались в этой вкладке');
        await expect(alert).not.toContainText('месяц');
        await expect(alert).toBeFocused();
        await expect(contribution).toHaveValue('126000');
        await expect(savingsHeading).toBeVisible();
        await expectNoOverflow(page, viewport.width);
      }

      const response = await calculatePlan(page);
      expect(response.ok()).toBe(true);
      const request: unknown = response.request().postDataJSON();
      expect(request).toMatchObject({
        contribution_mode: 'direct',
        inflation_scenario: 'cbr-2026-12-18',
        monthly_income: '120000.00',
        initial_capital: '1200000.00',
        monthly_contribution: '126000.00',
        payout_months: 240,
        payout_start: `${monthAfterYears(25)}-01`,
        confirmed: true,
      });
      expect(request).not.toHaveProperty('take_home_income');
      expect(request).not.toHaveProperty('monthly_expenses');
      expect(await response.json()).toMatchObject({
        monthly_budget: null,
        inflation_scenario: 'cbr-2026-12-18',
        annual_inflation_percent: '4.00',
        projected_capital: '25250562.40',
        projected_monthly_income: '105210.67',
        required_capital: '28800000.00',
        required_monthly_contribution: '144595.38',
        capital_shortfall: '3549437.60',
        capital_progress_percent: 87,
        monthly_income_shortfall: '14789.33',
        money_path: {
          total_contributions: '24050562.40',
          total_payouts: '25250560.80',
          remaining_capital: '1.60',
        },
      });
      const resultHeading = page.getByRole('heading', { name: 'Ваш план', level: 1 });
      await expect(resultHeading).toBeFocused();
      const resultSummary = page.locator('.result-hero');
      await expect(resultSummary.getByText(/^105\s210,67\s₽$/)).toBeVisible();
      await expect(resultSummary.getByText('В сегодняшних рублях', { exact: true })).toBeVisible();
      const resultFacts = resultSummary.locator('.result-facts');
      await expect(resultFacts.locator('dt')).toHaveText([
        'Начало выплат',
        'Период выплат',
        'Период накоплений',
        'Ваша цель',
        'Не хватает в месяц',
      ]);
      await expect(resultFacts.getByText(/^120\s000\s₽$/)).toBeVisible();
      await expect(resultFacts.getByText(/^20 лет$/)).toBeVisible();
      await expect(resultFacts.getByText(/^25 лет$/)).toBeVisible();
      const payoutBasis = resultSummary.locator('.result-facts + .result-payout-basis');
      await expect(payoutBasis.getByText('По плану выплаты растут вместе с ценами')).toBeVisible();
      await expect(
        payoutBasis.getByText(/через 10 лет на 44\s400\s₽.*30\s000\s₽ сегодня/),
      ).toBeVisible();
      await expect(payoutBasis.getByText('Ежемесячный взнос остаётся фиксированным')).toBeVisible();
      await expect(
        payoutBasis.getByText(
          'Расчёт учитывает, что с ростом цен на тот же взнос можно купить меньше.',
        ),
      ).toBeVisible();
      await expect(page.getByText(/^В расчёте инфляция 4% в год на весь срок/)).toHaveCount(0);
      await expect(page.getByText(/^Фактический доход по облигациям зависит/)).toHaveCount(0);
      const investmentPlan = page.getByRole('region', {
        name: 'Как устроены накопления и выплаты',
        exact: true,
      });
      await expect(
        investmentPlan.getByRole('heading', { name: 'ОФЗ на ИИС-3', exact: true }),
      ).toBeVisible();
      await expect(
        investmentPlan.getByText(/Проценты по облигациям поступают на счёт/),
      ).toBeVisible();
      await expect(
        investmentPlan.getByRole('heading', {
          name: 'Как ОФЗ-ИН защищают от роста цен',
          exact: true,
        }),
      ).toBeVisible();
      await expect(investmentPlan.getByText(/официальной инфляции/)).toBeVisible();
      await expect(
        investmentPlan.getByRole('heading', { name: 'ИИС-3 и вычет', exact: true }),
      ).toBeVisible();
      await expect(investmentPlan.getByText(/держите счёт открытым минимум 5\s+лет/)).toContainText(
        '2024–2026',
      );
      await expect(investmentPlan.getByText(/закрыть счёт/)).toBeVisible();
      await expect(
        page.getByText(
          'Государственную пенсию и возможный возврат налогов можно оценить отдельно.',
          {
            exact: true,
          },
        ),
      ).toHaveCount(0);
      const moneyPath = page.getByRole('region', { name: 'Что будет с накоплениями' });
      await expect(moneyPath.and(page.locator('.result-hero ~ *'))).toBeVisible();
      await expect(investmentPlan.and(page.locator('.money-path ~ *'))).toBeVisible();
      const axis = moneyPath.locator('.money-path-y-axis');
      await expect(axis.getByText(/^25\s250\s562,40\s₽$/)).toBeVisible();
      await expect(axis.getByText(/^0\s₽$/)).toBeVisible();
      await expect(moneyPath.getByText(/^Пенсия из накоплений/)).toBeVisible();
      await expect(moneyPath.getByText(/^105\s210,67\s₽ в месяц$/)).toBeVisible();
      const dateSelect = moneyPath.getByLabel('Контрольная дата', { exact: true });
      const dateAmounts = moneyPath.locator('.money-path-inspection');
      await dateSelect.selectOption('540');
      await expect(dateAmounts.getByText(/^25\s250\s560,80\s₽$/)).toBeVisible();
      await expect(dateAmounts.getByText(/^1,60\s₽$/)).toBeVisible();
      await dateSelect.selectOption('301');
      await expect(dateAmounts.getByText(/^25\s145\s351,73\s₽$/)).toBeVisible();
      await expectNoOverflow(page, viewport.width);
      const useNeeded = page.getByRole('button', { name: /Проверить со взносом 144\s595,38\s₽/ });
      await expect(useNeeded).toHaveClass('action');
      await expect(page.getByRole('button', { name: 'Сохранить цель', exact: true })).toHaveClass(
        'secondary',
      );
      await expect(page.getByLabel('Имя пользователя', { exact: true })).toHaveCount(0);
      await page.getByText('Как это рассчитано', { exact: true }).click();
      await expect(page.locator('.calculation-note').getByText(/округляем/i)).toHaveCount(0);
      const formulas = page.locator('.result-formulas');
      await expect(
        page.locator('.calculation-note').getByText(/Вы вносите 126\s000\s₽ в месяц/),
      ).toBeVisible();
      await expect(
        formulas.getByText(/24\s050\s562,40\s₽ после поправки на инфляцию/),
      ).toBeVisible();
      await expectNoOverflow(page, viewport.width);

      await investmentPlan.getByRole('button', { name: 'Налоги и ИИС-3', exact: true }).click();
      await expect(page).toHaveURL(/\/guide\/?$/);
      await expect(page.getByRole('heading', { name: 'Налоги и ИИС-3', level: 1 })).toBeVisible();
      await page.getByRole('button', { name: 'Вернуться к плану', exact: true }).click();
      await expect(resultHeading).toBeVisible();

      await page.getByRole('button', { name: 'Изменить цель и срок', exact: true }).click();
      await target.fill('130000');
      await page.getByRole('button', { name: 'К расчёту', exact: true }).click();
      await expect(resultHeading).toBeVisible();
      await useNeeded.click();
      await expect(contribution).toBeFocused();
      await expect(contribution).toHaveValue('144595.38');
      await expect(savings).toHaveValue('1200000.00');
      await page.getByRole('button', { name: 'К расчёту', exact: true }).click();
      await expect(resultHeading).toBeVisible();
      await page.getByRole('button', { name: 'Изменить взнос', exact: true }).click();
      await expect(contribution).toBeFocused();
      await expect(contribution).toHaveValue('126000.00');
      await expect(savings).toHaveValue('1200000.00');
      await contribution.fill('131000.01');
      const revised = await calculatePlan(page, 'Пересчитать план');
      expect(revised.ok()).toBe(true);
      expect(revised.request().postDataJSON()).toMatchObject({
        monthly_income: '120000.00',
        payout_months: 240,
        monthly_contribution: '131000.01',
      });
      expect(await revised.json()).toMatchObject({
        projected_capital: '26204951.70',
        projected_monthly_income: '109187.29',
        money_path: { total_payouts: '26204949.60', remaining_capital: '2.10' },
      });
      await expect(resultHeading).toBeVisible();
      await expect(axis.getByText(/^26\s204\s951,70\s₽$/)).toBeVisible();
      await dateSelect.selectOption('540');
      await expect(dateAmounts.getByText(/^2,10\s₽$/)).toBeVisible();
      await expectNoOverflow(page, viewport.width);
      await useNeeded.click();
      const atGoal = await calculatePlan(page, 'Пересчитать план');
      expect(atGoal.ok()).toBe(true);
      expect(atGoal.request().postDataJSON()).toMatchObject({
        monthly_income: '120000.00',
        payout_months: 240,
        monthly_contribution: '144595.38',
      });
      expect(await atGoal.json()).toMatchObject({
        projected_capital: '28800001.66',
        projected_monthly_income: '120000.00',
      });
      await expect(resultHeading).toBeVisible();
      await expect(useNeeded).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Сохранить цель', exact: true })).toHaveClass(
        'action',
      );
      await expect(page.getByRole('button', { name: 'Изменить взнос', exact: true })).toHaveClass(
        'secondary',
      );
      expect(errors).toEqual([]);
    });

    test('a guest can start a plan after reading the tax guide directly', async ({ page }) => {
      await page.goto('/guide');
      await expect(page.getByRole('heading', { name: 'Налоги и ИИС-3', level: 1 })).toBeVisible();
      await expect(page.getByRole('link', { name: /ФНС/i })).toHaveAttribute(
        'href',
        /^https:\/\/www\.nalog\.gov\.ru\//,
      );
      await expectNoOverflow(page, viewport.width);
      await page.getByRole('button', { name: 'Составить свой план', exact: true }).click();
      await expect(page).toHaveURL(/\/plan\/?$/);
      await expect(
        page.getByRole('heading', { name: 'Какую пенсию хотите получать?', level: 1 }),
      ).toBeVisible();
    });

    if (isMobile) {
      test('a payout starting this month shows the amount to add now', async ({ page }) => {
        await page.goto('/plan');
        await page.getByLabel('Желаемая пенсия в месяц, ₽', { exact: true }).fill('10000');
        await fillPayoutStart(page, new Date().toISOString().slice(0, 7));
        await page.getByRole('button', { name: 'Указать в месяцах', exact: true }).click();
        await page.getByLabel('Срок выплат, месяцев', { exact: true }).fill('12');
        await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
        await page.getByLabel('Уже накоплено на пенсию, ₽', { exact: true }).fill('90000');
        await page.getByLabel('Посильный взнос в месяц, ₽', { exact: true }).fill('0');
        const preview = await calculatePlan(page);
        expect(preview.ok()).toBe(true);
        await expect(page.getByText(/Нужно добавить сейчас 30\s000\s₽/)).toBeVisible();
        await expect(page.getByText('Взнос в месяц для цели', { exact: true })).toHaveCount(0);
        await expect(page.getByRole('button', { name: /Проверить со взносом/ })).toHaveCount(0);
        await expect(page.getByText(/В расчёт входят только стартовые накопления/)).toBeVisible();
        await expect(
          page.locator('.result-facts').getByText('Без накопления', { exact: true }),
        ).toBeVisible();
        await expect(
          page.locator('.result-hero').getByText('Ежемесячный взнос остаётся фиксированным'),
        ).toHaveCount(0);
        const path = page.getByRole('region', { name: 'Что будет с накоплениями' });
        await path.getByLabel('Контрольная дата', { exact: true }).selectOption('1');
        await expect(path.getByText(/^82\s500\s₽$/)).toBeVisible();
        await expectNoOverflow(page, viewport.width);
        const changeSavings = page.getByRole('button', {
          name: 'Изменить накопления',
          exact: true,
        });
        await expect(changeSavings).toHaveClass('action');
        await changeSavings.click();
        await expect(page.getByLabel('Уже накоплено на пенсию, ₽', { exact: true })).toBeFocused();
      });
    } else {
      test('optional budget recalculates the safe contribution and saving recovers after service and session failures', async ({
        page,
      }) => {
        const errors = unexpectedErrors(
          page,
          (url, message) =>
            ((url.endsWith(goalsPath) || url.endsWith(sessionPath) || url.endsWith(budgetPath)) &&
              message.includes('503')) ||
            (confirmationPattern.test(url) && message.includes('401')),
        );
        await page.route(
          `**${sessionPath}`,
          (route) => route.fulfill({ status: 503, json: { message: 'Unavailable' } }),
          { times: 1 },
        );
        await page.goto('/plan');
        await page.getByLabel('Желаемая пенсия в месяц, ₽', { exact: true }).fill('10000');
        await fillPayoutStart(page, monthAfterYears(1));
        await page.getByLabel('Срок выплат, лет', { exact: true }).fill('1');
        await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
        const savings = page.getByLabel('Уже накоплено на пенсию, ₽', { exact: true });
        const contribution = page.getByLabel('Посильный взнос в месяц, ₽', { exact: true });
        await savings.fill('0');
        await contribution.fill('60001');
        await page.getByText('Проверить бюджет (необязательно)', { exact: true }).click();
        const income = page.getByLabel('Доход на руки в месяц, ₽', { exact: true });
        await income.fill('100000');
        await page.getByLabel('Расходы в месяц, ₽', { exact: true }).fill('40000');
        await page.route(
          `**${budgetPath}`,
          (route) => route.fulfill({ status: 503, json: { message: 'Unavailable' } }),
          { times: 1 },
        );
        expect((await checkBudget(page)).status()).toBe(503);
        await expect(page.getByRole('alert')).toContainText('Не удалось проверить бюджет.');
        await expect(income).toHaveValue('100000');
        expect((await checkBudget(page)).ok()).toBe(true);
        await expect(page.getByText(/Остаётся после расходов 60\s000\s₽/)).toBeVisible();
        await page.getByRole('button', { name: 'Рассчитать план', exact: true }).click();
        await expect(page.getByRole('alert')).toContainText(/Укажите взнос не больше 60\s000\s₽/);
        await expect(contribution).toBeFocused();
        await contribution.fill('8000');
        const initial = await calculatePlan(page);
        expect(initial.ok()).toBe(true);
        expect(await initial.json()).toMatchObject({
          projected_capital: '93988.01',
          projected_monthly_income: '7832.33',
          monthly_budget: '60000.00',
        });

        await page.getByRole('button', { name: 'Изменить взнос', exact: true }).click();
        await expect(income).toHaveValue('100000.00');
        await income.fill('44000');
        await page.getByRole('button', { name: 'Пересчитать план', exact: true }).click();
        await expect(page.getByRole('alert')).toContainText(/Укажите взнос не больше 4\s000\s₽/);
        await expect(contribution).toBeFocused();
        await contribution.fill('4000');
        const revised = await calculatePlan(page, 'Пересчитать план');
        expect(revised.ok()).toBe(true);
        expect(await revised.json()).toMatchObject({
          monthly_budget: '4000.00',
          projected_capital: '46994.00',
          projected_monthly_income: '3916.16',
        });
        await expect(page.getByRole('button', { name: /Проверить со взносом/ })).toHaveCount(0);

        const username = process.env['E2E_USERNAME'];
        const password = process.env['E2E_PASSWORD'];
        if (username && password) await saveConfirmedGoal(page, username, password);
        expect(errors).toEqual([]);
      });
    }
  });
}
