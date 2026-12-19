import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const root = new URL('../../', import.meta.url);
const plan = new URL('artifacts/delivery-plan/index.html', root);
const source = readFileSync(new URL('docs/product/plan/tasks.md', root), 'utf8');
const tasks = [...source.matchAll(/^### ([\w.]+)\s+- \[([ x])\] \*\*(.+?)\*\*/gm)].map(
  ([, id, mark, title]) => ({
    id,
    done: mark === 'x',
    title: title?.replace(/\.$/, ''),
  }),
);
const done = tasks.filter((task) => task.done).length;

test('доска показывает каждый пункт плана, открывает связанные карточки и фильтрует задачи', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text());
  });
  await page.context().setOffline(true);
  await page.goto(plan.href);
  await expect(page.locator('#counts')).toHaveText(
    `Готово ${String(done)} из ${String(tasks.length)}`,
  );
  await page.locator('#list').click();
  const actual = await page.locator('#lanes .record:visible').evaluateAll((nodes) =>
    nodes.map((node) => ({
      id: node.getAttribute('data-id'),
      done: node.getAttribute('data-state') === 'done',
      title: node.querySelector('strong')?.textContent,
    })),
  );
  expect(actual).toHaveLength(tasks.length);
  expect(actual).toEqual(expect.arrayContaining(tasks));
  const card = page.locator('.card[href="#task-1.4b"]');
  await card.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#status')).toHaveText('Готово');
  await page.locator('#description a[href="#task-1.4d"]').click();
  await expect(page.locator('#number')).toContainText('1.4d');
  await expect(page.locator('#detail .close')).toBeFocused();
  await expect(page.locator('#description')).toContainText('Что изменилось?');
  await page.goBack();
  await expect(page.locator('#number')).toContainText('1.4b');
  await page.keyboard.press('Escape');
  await expect(card).toBeFocused();
  await page.locator('#stages [data-id="1"]').click();
  await page.locator('#state').selectOption('done');
  await expect(page.locator('#lanes .record:visible')).toHaveCount(
    tasks.filter((t) => t.id?.startsWith('1.') && t.done).length,
  );
  await page.locator('#reset').click();
  await page.locator('#kanban').click();
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.locator('#query').fill('нет-такой-задачи');
    await expect(page.locator('#empty')).toBeVisible();
    await page.locator('#showall').click();
    await expect(page.locator('#query')).toBeFocused();
    if (width < 740) {
      await page.locator('#mobile-stage').selectOption('1');
      await expect(page.locator('#lanes .record:not([data-stage="1"])')).toHaveCount(0);
      await page.locator('#mobile-stage').selectOption('');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.locator('#query').fill('1.4c');
    await expect(page.locator('#lanes .record')).toHaveCount(1);
    await page.locator('.card[href="#task-1.4c"]').click();
    await expect(page.locator('#detail')).toBeVisible();
    await expect(page.locator('#description')).toContainText('20 770,83');
    expect(
      await page.locator('#detail').evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#detail')).toBeHidden();
    await page.locator('#reset').click();
  }
  expect(errors).toEqual([]);
});

test('с доски доступны текущие возможности и связанные с ними задачи без сети', async ({
  page,
}) => {
  await page.context().setOffline(true);
  await page.goto(plan.href);
  await page.setViewportSize({ width: 390, height: 840 });
  await page.locator('#board a[href="#capabilities"]').click();
  const status = page.locator('#capabilities');
  await expect(status).toBeVisible();
  await expect(status.getByRole('heading', { name: 'Состояние требований' })).toBeVisible();
  expect(await status.locator('.tabular').evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(
    true,
  );
  await status.locator('a[href="#task-1.4b"]').first().click();
  await expect(page.locator('#status')).toHaveText('Готово');
  await expect(page.locator('#description')).toContainText('Проверка.');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(new URL('#capabilities', plan).href);
});

test('образ продукта открывается с доски и из карточки без потери места', async ({ page }) => {
  await page.context().setOffline(true);
  await page.goto(plan.href);
  const vision = page.locator('#vision');
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    await page.locator('#open-vision').focus();
    await page.keyboard.press('Enter');
    await expect(vision).toBeVisible();
    await expect(vision).toContainText('Автоматическое исполнение');
    expect(await vision.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#open-vision')).toBeFocused();
    await page.locator('#query').fill('10.2a');
    await page.locator('a.card[href="#task-10.2a"]').click();
    await expect(page.locator('#detail')).toBeVisible();
    const link = page.locator('#description a[href^="#vision--"]').first();
    await link.focus();
    await expect(link).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(vision.getByRole('heading', { name: 'Доступ к деньгам и выплаты' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(link).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#detail')).toBeHidden();
    await page.locator('#reset').click();
  }
});

test('технические разделы показывают схемы офлайн и ведут к серверному Swagger', async ({
  page,
}) => {
  const errors: string[] = [],
    requests: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text());
  });
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  await page.context().setOffline(true);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${plan.href}#atlas`);
  const target = page.locator('#atlas');
  await expect(target.locator('.diagram')).toHaveCount(8);
  const diagram = target.getByRole('button', { name: /Увеличить схему/ }).first();
  await diagram.focus();
  await page.keyboard.press('Enter');
  const viewer = page.getByRole('dialog', { name: 'Участники и источники' });
  await expect(viewer).toBeVisible();
  const imageWidth = () => viewer.locator('img').evaluate((img) => img.clientWidth);
  const initial = await imageWidth();
  await viewer.locator('#plus').click();
  expect(await imageWidth()).toBeGreaterThan(initial);
  const actual = viewer.getByRole('button', { name: '100%' });
  await actual.click();
  await expect(actual).toHaveAttribute('aria-pressed', 'true');
  const fit = viewer.getByRole('button', { name: 'По ширине' });
  await fit.click();
  await expect(fit).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(diagram).toBeFocused();

  const select = page.getByLabel('Перейти к разделу');
  await select.selectOption('eng');
  await expect(page.locator('#eng .diagram')).toHaveCount(5);
  await expect(page.locator('#eng a[href="swagger.html#2"]').first()).toBeVisible();
  await page.locator('#eng a[href^="#task-"]').first().click();
  await expect(page.locator('#detail')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(new URL('#eng', plan).href);
  await select.selectOption('api');
  for (let i = 0; i < 4; i++)
    await expect(page.locator(`#apis a[href="swagger.html#${String(i)}"]`)).toBeVisible();
  await page.locator('#apis summary').click();
  await page.locator('#server').fill('https://attacker.invalid/');
  await expect(page.locator('#live')).not.toHaveAttribute('href', /.+/);
  const address = process.env['DEMO_APP_URL'] ?? 'http://127.0.0.1:8080';
  await page.locator('#server').fill(address);
  await expect(page.locator('#live')).toHaveAttribute(
    'href',
    new URL('/api/v1/docs', address).href,
  );
  await expect(page.locator('#json')).toHaveAttribute(
    'href',
    new URL('/api/v1/openapi.json', address).href,
  );
  await select.selectOption('now');
  const anchor = '#now--база-данных-postgresql';
  const database = page
    .locator('#toc')
    .getByRole('link', { name: 'База данных PostgreSQL', exact: true });
  await expect(database).toHaveAttribute('href', anchor);
  await database.click();
  await expect(page).toHaveURL(new URL(anchor, plan).href);
  const current = page.locator('#now');
  await expect(current.getByRole('heading', { name: 'База данных PostgreSQL' })).toBeVisible();
  await expect(current.locator('.diagram')).toHaveCount(11);
  for (const title of [
    'Владельцы и версии планов',
    'Учётные записи и права',
    'Сессии, защита входа и миграции',
  ]) {
    const chapter = current
      .locator('.chapter')
      .filter({ has: page.getByRole('img', { name: title, exact: true }) });
    await chapter.locator('summary').click();
  }
  for (const name of ['pension_goalrevision', 'django_migrations'])
    await expect(current.getByRole('cell', { name, exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator('.diagram img')
        .evaluateAll((nodes) =>
          nodes.every((img) => img instanceof HTMLImageElement && img.naturalWidth > 0),
        ),
    )
    .toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
  expect(requests).toEqual([]);
});
