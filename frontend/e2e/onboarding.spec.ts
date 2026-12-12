import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const previewPath = '/api/v1/onboarding/preview';

function monthNextYear() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear() + 1, now.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 7);
}

async function expectNoOverflow(page: Page, width: number) {
  const layout = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
  }));
  expect(layout.viewport).toBe(width);
  expect(layout.document).toBeLessThanOrEqual(layout.viewport);
}

async function calculatePlan(page: Page) {
  const [preview] = await Promise.all([
    page.waitForResponse(
      (response) => response.url().endsWith(previewPath) && response.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Подтвердить и рассчитать', exact: true }).click(),
  ]);
  return preview;
}

async function saveConfirmedGoal(page: Page, username: string, password: string) {
  await page.getByRole('button', { name: 'Сохранить цель', exact: true }).click();
  await page.getByLabel('Имя пользователя', { exact: true }).fill(username);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  const marker = `E2E-${randomUUID()}`;
  await page.getByLabel('Пожелания к будущему плану (необязательно)', { exact: true }).fill(marker);
  await page.getByRole('button', { name: 'Сохранить в мои цели', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Цель сохранена' })).toBeVisible();
  await page.getByRole('button', { name: 'Открыть мои цели', exact: true }).click();
  await expect(page).toHaveURL(/\/goals\/?$/);
  const goal = page.getByRole('listitem').filter({ hasText: marker });
  const confirmed = goal.getByText('Подтверждено', { exact: true });
  await expect(confirmed).toBeVisible();
  await expect(goal.getByText('4000.00 ₽ / мес.', { exact: true })).toBeVisible();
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

    test('a guest can review and calculate a pension plan', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        const simulatedFailure =
          isMobile &&
          message.location().url.endsWith(previewPath) &&
          message.text().includes('503');
        if (message.type() === 'error' && !simulatedFailure) errors.push(message.text());
      });

      const next = page.getByRole('button', { name: 'Дальше', exact: true });
      const back = page.getByRole('button', { name: 'Назад', exact: true });
      const signInField = page.getByLabel('Имя пользователя', { exact: true });
      const payoutMonth = monthNextYear();

      await page.goto('/');
      const landingHeading = page.getByRole('heading', { level: 1 });
      await expect(landingHeading).toContainText('Тебе 50.');
      await expect(landingHeading).toContainText('Утро теперь твоё.');
      await expect(signInField).toHaveCount(0);
      await expectNoOverflow(page, viewport.width);
      await page.getByRole('button', { name: 'Составить свой план', exact: true }).click();
      await expect(page).toHaveURL(/\/plan\/?$/);
      await expect(
        page.getByRole('heading', { name: 'Из чего складывается доход', level: 1 }),
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: /СФР|Соцфонд|Социальн\p{L}* фонд/iu }),
      ).toBeVisible();
      await expectNoOverflow(page, viewport.width);
      await page.getByRole('button', { name: 'Начать расчёт', exact: true }).click();

      await page.getByLabel('Желаемая доплата в месяц, ₽', { exact: true }).fill('10000');
      await next.click();
      await page.getByLabel('Доход на руки в месяц, ₽', { exact: true }).fill('100000');
      await next.click();
      await page.getByLabel('Расходы в месяц, ₽', { exact: true }).fill('40000');
      await next.click();

      const contribution = page.getByLabel('Взнос в месяц, ₽', { exact: true });
      await contribution.fill('60001');
      await expect(page.getByText(/Укажи взнос до 60\s000\s₽/)).toBeVisible();
      await next.click();
      await expect(contribution).toBeVisible();
      await expectNoOverflow(page, viewport.width);
      await contribution.fill('8000');
      await next.click();

      const savings = page.getByLabel('Сумма накоплений, ₽', { exact: true });
      await page.getByRole('radio', { name: 'Да, есть', exact: true }).check();
      await savings.fill('2000');
      await page.getByRole('radio', { name: 'Пока нет', exact: true }).check();
      await expect(savings).toHaveCount(0);
      await next.click();
      await page.getByLabel('Месяц начала выплат', { exact: true }).fill(payoutMonth);
      await next.click();
      const duration = page.getByLabel('Срок выплат, месяцев', { exact: true });
      await page.getByRole('button', { name: '20 лет', exact: true }).click();
      await expect(duration).toHaveValue('240');
      await duration.fill('12');
      await next.click();

      const review = page.getByRole('heading', { name: 'Проверь свой план', level: 1 });
      await expect(review).toBeVisible();
      await back.click();
      await expect(duration).toHaveValue('12');
      await next.click();
      await expect(review).toBeVisible();
      await expectNoOverflow(page, viewport.width);

      if (isMobile) {
        await page.route(
          `**${previewPath}`,
          (route) => route.fulfill({ status: 503, json: { message: 'Unavailable' } }),
          { times: 1 },
        );
        expect((await calculatePlan(page)).status()).toBe(503);
        await expect(page.getByRole('alert')).toContainText('Не удалось рассчитать план');
        await expect(review).toBeVisible();
        await expectNoOverflow(page, viewport.width);
      }

      const preview = await calculatePlan(page);
      expect(preview.ok()).toBe(true);
      const result: unknown = await preview.json();
      expect(result).toMatchObject({
        projected_capital: '96000.00',
        projected_monthly_income: '8000.00',
        required_capital: '120000.00',
        required_monthly_contribution: '10000.00',
        capital_shortfall: '24000.00',
      });
      const resultHeading = page.getByRole('heading', {
        name: 'Твой план личных выплат',
        level: 1,
      });
      const projectedCapital = page.getByText(/^96\s000(?:[,.]00)?\s₽$/).first();
      await expect(resultHeading).toBeVisible();
      await expect(projectedCapital).toBeVisible();
      await expect(page.getByText(/^8\s000(?:[,.]00)?\s₽$/).first()).toBeVisible();
      await expect(page.getByText(/^10\s000(?:[,.]00)?\s₽$/).first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Сохранить цель', exact: true })).toBeVisible();
      await page.getByText('Как это рассчитано', { exact: true }).click();
      await expect(page.getByText(/8\s000\s₽ × 12 мес\. = 96\s000\s₽/)).toBeVisible();
      await expect(signInField).toHaveCount(0);
      await expectNoOverflow(page, viewport.width);

      await page
        .getByRole('main')
        .getByRole('button', { name: 'Налоги и ИИС-3', exact: true })
        .click();
      await expect(page).toHaveURL(/\/guide\/?$/);
      await expect(page.getByRole('heading', { name: 'Налоги и ИИС-3', level: 1 })).toBeVisible();
      await expect(page.getByText(/досрочн\p{L}*\s+закрыт\p{L}*|5 лет/iu).first()).toBeVisible();
      await expectNoOverflow(page, viewport.width);
      await page.getByRole('button', { name: 'Вернуться к плану', exact: true }).click();
      await expect(page).toHaveURL(/\/plan\/?$/);
      await expect(resultHeading).toBeVisible();
      await expect(projectedCapital).toBeVisible();

      await page.getByRole('button', { name: 'Изменить параметры', exact: true }).click();
      await expect(review).toBeVisible();

      if (!isMobile) {
        await page.getByRole('button', { name: 'Изменить: Доход после налогов' }).click();
        const income = page.getByLabel('Доход на руки в месяц, ₽', { exact: true });
        await expect(income).toHaveValue('100000.00');
        await income.fill('44000');
        await next.click();
        await expect(contribution).toBeVisible();
        await expect(page.getByText(/Укажи взнос до 4\s000\s₽/)).toBeVisible();
        await contribution.fill('4000');
        await next.click();
        await expect(review).toBeVisible();
        const revised = await calculatePlan(page);
        expect(revised.ok()).toBe(true);
        expect(await revised.json()).toMatchObject({
          monthly_budget: '4000.00',
          projected_capital: '48000.00',
          projected_monthly_income: '4000.00',
        });

        const username = process.env['E2E_USERNAME'];
        const password = process.env['E2E_PASSWORD'];
        if (username && password) await saveConfirmedGoal(page, username, password);
      }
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
        page.getByRole('heading', { name: 'Из чего складывается доход', level: 1 }),
      ).toBeVisible();
    });
  });
}
