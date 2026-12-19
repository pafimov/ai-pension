import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const root = new URL('../../', import.meta.url);
const swagger = new URL('artifacts/delivery-plan/swagger.html#1', root);

test.beforeAll(() => {
  execFileSync('make', ['swagger'], { cwd: fileURLToPath(root) });
});

test('локальный Swagger раскрывает ссылки OpenAPI и примеры после смены схемы', async ({
  page,
}) => {
  const errors: string[] = [];
  const networkRequests: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) networkRequests.push(request.url());
  });

  await page.context().setOffline(true);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(swagger.href);
  const selector = page.getByLabel('Схема для просмотра');
  await expect(selector).toHaveValue('1');
  const session = page.locator('#operations-default-getSession');
  await session.locator('.opblock-summary-control').click();
  await expect(session.locator('.response pre').first()).toContainText('"user"');

  await selector.selectOption('0');
  const goals = page.locator('#operations-default-listGoals');
  await goals.locator('.opblock-summary-control').click();
  await expect(goals.locator('.response pre')).toContainText('"has_more"');
  await goals.getByRole('tab', { name: 'Schema' }).click();
  await expect(goals.getByText('GoalPage', { exact: true })).toBeVisible();
  await expect(goals.getByRole('button', { name: 'Try it out' })).toHaveCount(0);
  await expect(page.locator('.errors-wrapper')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  expect(errors).toEqual([]);
  expect(networkRequests).toEqual([]);
});
