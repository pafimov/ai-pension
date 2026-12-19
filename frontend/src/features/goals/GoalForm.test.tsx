import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { api } from '../../shared/api/client';
import { GoalForm } from './GoalForm';

afterEach(() => vi.restoreAllMocks());
it('sends money as strings and keeps input on failed save', async () => {
  const save = vi.spyOn(api, 'saveGoal').mockRejectedValue(new Error('Нет соединения'));
  const onSaved = vi.fn();
  const user = userEvent.setup();
  render(<GoalForm user="owner" onSaved={onSaved} />);
  await user.type(screen.getByLabelText('Доплата из накоплений в месяц, ₽'), '30 000,50 ₽');
  await user.type(screen.getByLabelText('Начало выплат'), '2090-01');
  await user.type(screen.getByLabelText('Срок выплат, месяцев'), '120');
  await user.type(screen.getByLabelText('Уже накоплено на цель, ₽'), '0');
  await user.type(screen.getByLabelText('Посильный взнос в месяц, ₽'), '8 000');
  await user.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
  await waitFor(() => {
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        monthly_income: '30000.50',
        initial_capital: '0.00',
        monthly_contribution: '8000.00',
        payout_months: 120,
        risk_notes: 'Ограничения риска не заданы.',
      }),
      expect.any(String),
      'owner',
    );
  });
  expect(await screen.findByRole('alert')).toHaveTextContent('Нет соединения');
  expect(screen.getByLabelText('Доплата из накоплений в месяц, ₽')).toHaveValue('30 000,50 ₽');
  const firstKey = save.mock.calls[0]?.[1];
  await user.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
  expect(save.mock.calls[1]?.[1]).toBe(firstKey);
  const income = screen.getByLabelText('Доплата из накоплений в месяц, ₽');
  await user.clear(income);
  await user.type(income, '31000');
  await user.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
  expect(save.mock.calls[2]?.[1]).not.toBe(firstKey);
  await user.clear(income);
  await user.type(income, '30 000,50 ₽');
  await user.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
  expect(save.mock.calls[3]?.[1]).toBe(firstKey);
  expect(onSaved).not.toHaveBeenCalled();
});
