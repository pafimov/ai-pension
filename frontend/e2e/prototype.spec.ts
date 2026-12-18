import { expect, test } from '@playwright/test';

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
]) {
  test(`long-horizon example preserves the plan and shows twenty years of payments at ${String(viewport.width)} px`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.setViewportSize(viewport);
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
    const resultTitle = page.getByRole('heading', { name: 'Ваш план', exact: true });
    const resultIncome = page.locator('#result-income');
    const resultNeeded = page.locator('#result-needed');
    const resultCurrent = page.locator('#result-current');
    const resultStart = page.locator('#result-start');
    const resultTarget = page.locator('#result-target');
    await expect(resultTitle).toBeFocused();
    await expect(resultIncome).toHaveText('20 833,33 ₽');
    await expect(resultNeeded).toHaveText('22 333,34 ₽');
    await expect(resultCurrent).toHaveText('15 000 ₽');
    await expect(resultStart).toHaveText(/январь 2052/i);
    await expect(resultTarget).toContainText('30 000 ₽');
    const trajectory = page.locator('#result-money-path');
    const controlDate = trajectory.getByLabel('Контрольная дата', { exact: true });
    const inspection = trajectory.locator('.money-flow-inspection');
    const changeContribution = page.getByRole('button', { name: 'Проверить другой взнос' });
    const openCalendar = page.getByRole('link', { name: 'Проверить календарь' });
    await expect(
      trajectory.getByRole('heading', { name: 'Что будет с накоплениями' }),
    ).toBeVisible();
    await expect(trajectory.locator('.money-flow-checkpoint')).toHaveCount(3);
    await expect(trajectory.locator('.money-flow-amount')).toHaveText([
      '500 000 ₽',
      '5 000 000 ₽',
      /^20\s833,33\s₽$/,
    ]);
    await expect(controlDate).toHaveValue('300');
    for (let tab = 0; tab < 12; tab += 1) {
      await page.keyboard.press('Tab');
      if (await controlDate.evaluate((select) => select === document.activeElement)) break;
    }
    await expect(controlDate).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(controlDate).not.toBeFocused();
    await page.keyboard.press('Tab');
    await expect(controlDate).toBeFocused();
    await page.keyboard.press('Tab');
    const previousDate = trajectory.getByRole('button', { name: 'Предыдущая дата' });
    await expect(previousDate).toBeFocused();
    await page.keyboard.press('Tab');
    const nextDate = trajectory.getByRole('button', { name: 'Следующая дата' });
    await expect(nextDate).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(controlDate).toHaveValue('301');
    await expect(inspection.getByText('4 979 166,67 ₽', { exact: true })).toBeVisible();
    await expect(inspection.getByText('4 500 000 ₽', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    const graph = await trajectory.locator('svg').evaluate((chart) => {
      const width = Number(chart.getAttribute('viewBox')?.split(' ')[2]);
      const saving =
        chart.querySelector('[data-phase="saving"]')?.getAttribute('points')?.split(' ') ?? [];
      const payout =
        chart.querySelector('[data-phase="payout"]')?.getAttribute('points')?.split(' ') ?? [];
      const split = saving.at(-1);
      return {
        share: Number(split?.split(',')[0]) / width,
        selectedShare:
          Number(chart.querySelector('.flow-selected-point')?.getAttribute('cx')) / width,
        sameCapital: split === payout[0],
        rising: Number(saving[0]?.split(',')[1]) > Number(split?.split(',')[1]),
        falling: Number(payout.at(-1)?.split(',')[1]) > Number(split?.split(',')[1]),
      };
    });
    expect(graph.share).toBeCloseTo(300 / 540, 4);
    expect(graph.selectedShare).toBeCloseTo(301 / 540, 4);
    expect(graph).toMatchObject({ sameCapital: true, rising: true, falling: true });

    await changeContribution.press('Enter');
    await page.getByRole('radio', { name: '22 333,34 ₽', exact: true }).check();
    await page.getByRole('button', { name: 'Рассчитать план' }).press('Enter');
    await expect(resultIncome).toHaveText('30 000 ₽');
    await expect(resultCurrent).toHaveText('22 333,34 ₽');
    await expect(resultStart).toHaveText(/январь 2052/i);
    await expect(resultTarget).toContainText('30 000 ₽');
    await expect(controlDate).toHaveValue('301');
    await expect(inspection.getByText('7 170 002 ₽', { exact: true })).toBeVisible();
    await expect(trajectory.locator('.money-flow-amount')).toHaveText([
      '500 000 ₽',
      '7 200 002 ₽',
      /^30\s000\s₽$/,
    ]);
    await openCalendar.press('Enter');
    await expect(page).toHaveURL(/#calendar$/);
    await expect(page.locator('#coverage')).toHaveText('240 из 240 месяцев');
    await page.getByRole('radio', { name: 'Один купон в 2052 году не поступил' }).check();
    await expect(page.locator('#coverage')).toHaveText('238 из 240 месяцев');
    await expect(page.locator('#first-deficit')).toHaveText('апрель 2052');
    await page.getByLabel('Выбрать год').selectOption('2071');
    await page.getByText('Помесячный календарь', { exact: true }).click();
    await expect(page.locator('#month-rows tr')).toHaveCount(12);
    await page.getByRole('button', { name: 'Вернуться к плану' }).press('Enter');
    await expect(openCalendar).toBeFocused();
    await expect(controlDate).toHaveValue('301');

    await changeContribution.press('Enter');
    await page.getByRole('radio', { name: '15 000 ₽', exact: true }).check();
    await page.getByRole('button', { name: 'Рассчитать план' }).press('Enter');
    await expect(resultIncome).toHaveText('20 833,33 ₽');
    await expect(resultCurrent).toHaveText('15 000 ₽');
    await expect(resultStart).toHaveText(/январь 2052/i);
    await expect(resultTarget).toContainText('30 000 ₽');
    await expect(controlDate).toHaveValue('301');
    await expect(inspection.getByText('4 979 166,67 ₽', { exact: true })).toBeVisible();
    await controlDate.selectOption('540');
    await expect(inspection.getByText('0,80 ₽', { exact: true })).toBeVisible();
    await expect(inspection.getByText('4 999 999,20 ₽', { exact: true })).toBeVisible();
    await trajectory.getByText('Все контрольные даты', { exact: true }).press('Enter');
    const endOfPayments = trajectory
      .getByRole('table', { name: 'Накопления по контрольным датам' })
      .getByRole('row', { name: /январь 2072/i });
    await expect(endOfPayments.getByRole('cell', { name: '0,80 ₽' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );

    await page.getByRole('button', { name: 'Сохранить пример' }).press('Enter');
    await expect(page.getByRole('heading', { name: 'Мой пенсионный план' })).toBeFocused();
    await page.getByRole('button', { name: 'На главную' }).press('Enter');
    await page.getByRole('button', { name: 'Мой план' }).press('Enter');
    await expect(page.locator('#account-income')).toHaveText('20 833,33 ₽');
    await expect(page.locator('#account-money-path .money-flow-amount')).toHaveText([
      '500 000 ₽',
      '5 000 000 ₽',
      '0,80 ₽',
    ]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    expect(errors).toEqual([]);
  });
}

test('a direct calendar link lets the reader return to the initial plan', async ({ page }) => {
  const url = new URL('../../docs/product/stage-0/prototype/index.html#calendar', import.meta.url);
  await page.goto(url.href);
  await expect(page.getByRole('heading', { name: 'Как будут идти выплаты' })).toBeVisible();
  await expect(page.locator('#coverage')).toHaveText('240 из 240 месяцев');
  await page.getByRole('button', { name: 'Вернуться к плану' }).press('Enter');
  await expect(page.getByRole('link', { name: 'Проверить календарь' })).toBeFocused();
  await expect(page.locator('#result-current')).toHaveText('15 000 ₽');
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
