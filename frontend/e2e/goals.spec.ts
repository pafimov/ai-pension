import { expect, test } from '@playwright/test';

test('login, persist goal, confirm and reload on desktop and mobile', async ({ page }) => {
  const username = process.env['E2E_USERNAME'];
  const password = process.env['E2E_PASSWORD'];
  if (!username || !password)
    throw new Error('Set E2E_USERNAME and E2E_PASSWORD for an isolated test account');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Мои цели', exact: true }).click();
  await page.getByLabel('Имя пользователя').fill(username);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Новая пенсионная цель' })).toBeVisible();
  const marker = `E2E-${String(Date.now())}`;
  await page.getByLabel('Доход в месяц, ₽').fill('30000.50');
  await page.getByLabel('Начало выплат').fill('2090-01');
  await page.getByLabel('Срок выплат, месяцев').fill('120');
  await page.getByLabel('Стартовый капитал, ₽').fill('0');
  await page.getByLabel('Доступный взнос в месяц, ₽').fill('8000');
  await page.getByLabel('Ограничения риска').fill(marker);
  await page.getByRole('button', { name: 'Сохранить черновик' }).click();
  const goal = page.getByRole('listitem').filter({ hasText: marker });
  await expect(goal).toBeVisible();
  await goal.getByRole('button', { name: 'Параметры верны — подтвердить' }).click();
  await expect(goal.getByText('Подтверждено', { exact: true })).toBeVisible();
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
