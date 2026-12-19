import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function signIn(page: Page) {
  const username = process.env['E2E_USERNAME'];
  const password = process.env['E2E_PASSWORD'];
  if (!username || !password)
    throw new Error('Set E2E_USERNAME and E2E_PASSWORD for an isolated test account');
  await page.getByLabel('Имя пользователя').fill(username);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
}

test('login, persist goal, confirm and reload on desktop and mobile', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Моя пенсия', exact: true }).click();
  await expect(page).toHaveURL(/\/goals\/?$/);
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Новая пенсионная цель' })).toBeVisible();
  await page.getByRole('button', { name: 'Добавить цель' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Новая пенсионная цель' })).toBeFocused();
  const marker = `E2E-${String(Date.now())}`;
  await page.getByLabel('Доплата из накоплений в месяц, ₽').fill('30 000,50');
  await page.getByLabel('Начало выплат').fill('2090-01');
  await page.getByLabel('Срок выплат, месяцев').fill('120');
  await page.getByLabel('Уже накоплено на цель, ₽').fill('0');
  await page.getByLabel('Посильный взнос в месяц, ₽').fill('8 000');
  await page.getByLabel('Пожелания к плану (необязательно)').fill(marker);
  await page.getByRole('button', { name: 'Сохранить черновик' }).click();
  const goal = page.getByRole('listitem').filter({ hasText: marker });
  await expect(goal).toBeVisible();
  await expect(goal).toContainText('10 лет');
  await expect(goal.getByRole('heading', { name: '30 000,50 ₽ в месяц' })).toBeFocused();
  await goal.getByRole('button', { name: 'Подтвердить параметры' }).click();
  await expect(goal.getByText('Подтверждено', { exact: true })).toBeVisible();
  await expect(goal.getByRole('heading', { name: '30 000,50 ₽ в месяц' })).toBeFocused();
  await page.reload();
  await expect(page.getByRole('listitem').filter({ hasText: marker })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('heading', { name: 'Новая пенсионная цель' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: 'test-results/mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: 'test-results/desktop.png', fullPage: true });
  await page.getByRole('button', { name: 'Выйти', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('recovers verification and goal list without pretending the list is empty', async ({
  page,
}) => {
  await page.route('**/api/auth/session', (route) => route.fulfill({ status: 503 }), { times: 1 });
  const goalListUrl = '**/api/v1/goals?**';
  await page.route(goalListUrl, (route) => route.fulfill({ status: 503 }), { times: 1 });
  await page.goto('/goals');
  await expect(page.getByRole('alert')).toHaveText('Не удалось проверить вход в личный кабинет.');
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Повторить проверку' }).click();
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Цели пока недоступны' })).toBeVisible();
  await expect(page.getByText('У вас пока нет сохранённых целей.', { exact: false })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Повторить загрузку' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Сохранённые цели' })).toBeFocused();
});
