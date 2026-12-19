import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const root = new URL('../../', import.meta.url);
const plan = new URL('artifacts/delivery-plan/index.html', root);
const swagger = new URL('/api/v1/docs', process.env['DEMO_APP_URL'] ?? 'http://localhost:8080');

test.beforeAll(() => {
  execFileSync('make', ['demo'], { cwd: fileURLToPath(root) });
});

test('технические разделы показывают схемы офлайн и ведут к серверному Swagger', async ({
  page,
}) => {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  await page.context().setOffline(true);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${plan.href}#atlas`);

  const architecture = page.locator('#atlas');
  await expect(architecture.locator('.diagram')).toHaveCount(7);
  await expect(
    architecture.getByRole('link', { name: /Swagger действующего API/ }),
  ).toHaveAttribute('href', swagger.href);
  const diagram = architecture.getByRole('button', { name: /Увеличить схему/ }).first();
  await expect
    .poll(() =>
      diagram
        .locator('img')
        .evaluate((image) => (image instanceof HTMLImageElement ? image.naturalWidth : 0)),
    )
    .toBeGreaterThan(0);
  await diagram.focus();
  await page.keyboard.press('Enter');
  const viewer = page.getByRole('dialog', { name: 'Участники и источники' });
  await expect(viewer).toBeVisible();
  const actualSize = viewer.getByRole('button', { name: '100%' });
  await expect(actualSize).toHaveAttribute('aria-pressed', 'true');
  const fit = viewer.getByRole('button', { name: 'По ширине' });
  await fit.click();
  await expect(fit).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(diagram).toBeFocused();

  await page.getByLabel('Перейти к разделу').selectOption('eng');
  const engineering = page.locator('#eng');
  await expect(engineering.locator('.diagram')).toHaveCount(5);
  await expect(engineering.getByRole('link', { name: /Swagger действующего API/ })).toHaveAttribute(
    'href',
    swagger.href,
  );
  await expect(
    engineering.getByRole('link', { name: 'Проектный Swagger', exact: true }),
  ).toHaveAttribute('href', 'swagger.html#2');
  await page.getByLabel('Перейти к разделу').selectOption('now');
  const current = page.locator('#now');
  const database = current.getByRole('link', { name: 'База данных PostgreSQL', exact: true });
  const databaseAnchor = '#now--база-данных-postgresql';
  await expect(database).toHaveAttribute('href', databaseAnchor);
  await database.click();
  await expect(page).toHaveURL(new URL(databaseAnchor, plan).href);
  await expect(current.getByRole('heading', { name: 'База данных PostgreSQL' })).toBeVisible();
  await expect(current.locator('.diagram')).toHaveCount(4);
  for (const title of [
    'Владельцы и версии планов',
    'Учётные записи и права',
    'Сессии, защита входа и миграции',
  ]) {
    const image = current.getByRole('img', { name: title, exact: true });
    await expect
      .poll(() =>
        image.evaluate((element) =>
          element instanceof HTMLImageElement ? element.naturalWidth : 0,
        ),
      )
      .toBeGreaterThan(0);
  }
  await expect(
    current.getByRole('cell', { name: 'pension_goalrevision', exact: true }),
  ).toBeVisible();
  await expect(current.getByRole('cell', { name: 'django_migrations', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
  expect(requests).toEqual([]);
});
