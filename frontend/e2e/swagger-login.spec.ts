import { expect, test } from '@playwright/test';

test('Swagger направляет на вход и возвращает к документации на том же адресе', async ({
  baseURL,
  page,
}) => {
  const username = process.env['E2E_STAFF_USERNAME'];
  const password = process.env['E2E_STAFF_PASSWORD'];
  if (!username || !password) {
    throw new Error('Для Swagger нужен тестовый сотрудник. Запустите make e2e.');
  }
  if (username === process.env['E2E_USERNAME']) {
    throw new Error('Сотруднику и владельцу плана нужны разные учётные записи.');
  }

  const docsUrl = new URL('/api/v1/docs', baseURL);
  await page.goto(docsUrl.href);
  await expect(page).toHaveURL(new URL('/profile?from=swagger', docsUrl).href);
  await page.goto('/goals?from=swagger');
  await expect(page).toHaveURL(new URL('/profile?from=swagger', docsUrl).href);
  await expect(page.getByRole('heading', { name: 'Вход в Swagger' })).toBeVisible();
  expect((await page.request.get('/api/v1/openapi.json')).status()).toBe(403);

  await page.getByLabel('Имя пользователя').fill(username);
  await page.getByLabel('Пароль').fill(password);
  const [docs] = await Promise.all([
    page.waitForResponse(
      (response) => response.request().isNavigationRequest() && response.url() === docsUrl.href,
    ),
    page.getByRole('button', { name: 'Войти', exact: true }).click(),
  ]);
  await expect(page).toHaveURL(docsUrl.href);
  expect(docs.status()).toBe(200);
  await expect(page.locator('#operations-default-getGoal')).toBeVisible();
  await expect(page.locator('#operations-default-saveGoal')).toBeVisible();
});
