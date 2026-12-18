import { expect, test } from '@playwright/test';

test('long-horizon example preserves the plan and shows twenty years of payments', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const url = new URL('../../docs/product/stage-0/prototype/index.html', import.meta.url);
  await page.goto(url.href);
  await expect(page.getByText('Проверка состояний', { exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Открыть пример плана' }).press('Enter');
  const goal = page.getByRole('heading', { name: 'Ваша цель', exact: true });
  await expect(goal).toBeFocused();
  await expect(page.locator('#goal').getByText('Январь 2052', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).press('Enter');
  const contribution = page.getByRole('heading', { name: 'Сколько сможете откладывать?' });
  await expect(contribution).toBeFocused();
  await expect(page.getByRole('radio', { name: '15 000 ₽', exact: true })).toBeChecked();
  await page.goBack();
  await expect(goal).toBeFocused();
  await page.goForward();
  await expect(contribution).toBeFocused();
  await page.getByRole('button', { name: 'Рассчитать план' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Ваш план', exact: true })).toBeFocused();
  await expect(page.locator('#result-income')).toHaveText('20 833,33 ₽');
  await expect(page.locator('#result-needed')).toHaveText('22 333,34 ₽');
  const trajectory = page.locator('#result-money-path');
  await expect(trajectory.getByRole('heading', { name: 'Что будет с накоплениями' })).toBeVisible();
  await expect(trajectory.locator('.money-flow-checkpoint')).toHaveCount(3);
  await expect(trajectory.locator('.money-flow-amount')).toHaveText([
    '500 000 ₽',
    '5 000 000 ₽',
    '0,80 ₽',
  ]);
  await expect(trajectory).toContainText('Добавлено взносами 4 500 000 ₽.');
  await expect(trajectory).toContainText('Всего выплачено 4 999 999,20 ₽.');
  const phaseSplit = await trajectory.locator('svg').evaluate((chart) => {
    const width = Number(chart.getAttribute('viewBox')?.split(' ')[2]);
    const saving =
      chart.querySelector('[data-phase="saving"]')?.getAttribute('points')?.split(' ') ?? [];
    const payout =
      chart.querySelector('[data-phase="payout"]')?.getAttribute('points')?.split(' ') ?? [];
    const split = saving.at(-1);
    return {
      share: Number(split?.split(',')[0]) / width,
      sameCapital: split === payout[0],
      rising: Number(saving[0]?.split(',')[1]) > Number(split?.split(',')[1]),
      falling: Number(payout.at(-1)?.split(',')[1]) > Number(split?.split(',')[1]),
    };
  });
  expect(phaseSplit.share).toBeCloseTo(300 / 540, 4);
  expect(phaseSplit).toMatchObject({ sameCapital: true, rising: true, falling: true });

  await page.getByRole('button', { name: 'Проверить другой взнос' }).press('Enter');
  await page.getByRole('radio', { name: '22 333,34 ₽', exact: true }).check();
  await page.getByRole('button', { name: 'Рассчитать план' }).press('Enter');
  await expect(page.locator('#result-income')).toHaveText('30 000 ₽');
  await expect(trajectory.locator('.money-flow-amount')).toHaveText([
    '500 000 ₽',
    '7 200 002 ₽',
    '2 ₽',
  ]);
  await page.getByRole('button', { name: 'Проверить календарь' }).press('Enter');
  await expect(page.locator('#coverage')).toHaveText('240 из 240 месяцев');
  await page.getByRole('radio', { name: 'Один купон в 2052 году не поступил' }).check();
  await expect(page.locator('#coverage')).toHaveText('238 из 240 месяцев');
  await expect(page.locator('#first-deficit')).toHaveText('апрель 2052');
  await page.getByLabel('Выбрать год').selectOption('2071');
  await page.getByText('Помесячный календарь', { exact: true }).click();
  await expect(page.locator('#month-rows tr')).toHaveCount(12);
  await page.getByRole('button', { name: 'Вернуться к плану' }).press('Enter');
  await page.getByRole('button', { name: 'Сохранить пример' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Мой пенсионный план' })).toBeFocused();
  await page.getByRole('button', { name: 'На главную' }).press('Enter');
  await page.getByRole('button', { name: 'Мой план' }).press('Enter');
  await expect(page.locator('#account-income')).toHaveText('30 000 ₽');
  await expect(page.locator('#account-money-path .money-flow-amount')).toHaveText([
    '500 000 ₽',
    '7 200 002 ₽',
    '2 ₽',
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('prototype unavailable data returns to the selected contribution', async ({ page }) => {
  const url = new URL('../../docs/product/stage-0/prototype/index.html?qa=1', import.meta.url);
  await page.goto(url.href);
  await page.getByRole('button', { name: 'Открыть пример плана' }).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  const amount = page.getByRole('radio', { name: '18 500 ₽', exact: true });
  await amount.check();
  await page.getByText('Проверка состояний', { exact: true }).click();
  await page.getByRole('button', { name: 'Недоступные данные' }).press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Пока не хватает данных для расчёта' }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Назад', exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Сколько сможете откладывать?' })).toBeFocused();
  await expect(amount).toBeChecked();
});
