import { expect, test } from '@playwright/test';

test('prototype browser history and unavailable data preserve the entered contribution', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(new URL('../../docs/product/stage-0/prototype/index.html', import.meta.url).href);
  await page.getByRole('button', { name: 'Составить свой план' }).press('Enter');
  const goal = page.getByRole('heading', { name: 'Сколько хотите получать из накоплений?' });
  await expect(goal).toBeFocused();
  await page.getByRole('button', { name: 'Выбрать эту цель' }).press('Enter');
  const contribution = page.getByRole('heading', { name: 'Сколько вам удобно откладывать?' });
  await expect(contribution).toBeFocused();

  const amount = page.getByRole('textbox', { name: 'Взнос в месяц, ₽' });
  await amount.fill('8 000,00 ₽');
  await page.goBack();
  await expect(goal).toBeFocused();
  await page.goForward();
  await expect(contribution).toBeFocused();
  await expect(amount).toHaveValue('8 000,00 ₽');

  await page.getByText('Другие состояния прототипа', { exact: true }).click();
  await page.getByRole('button', { name: 'Недоступные данные' }).press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Пока не хватает данных для расчёта' }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Назад', exact: true }).press('Enter');
  await expect(contribution).toBeFocused();
  await expect(amount).toHaveValue('8 000,00 ₽');
  await amount.press('Enter');
  await expect(page.getByRole('heading', { name: 'Проверьте ответы' })).toBeFocused();
  await expect(page.locator('#review-contribution')).toHaveText('8 000 ₽');
});
