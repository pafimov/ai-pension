import { afterEach, expect, it, vi } from 'vitest';
import { api, request } from './client';
afterEach(() => vi.unstubAllGlobals());
it('uses same-origin cookies and CSRF without browser token storage', async () => {
  document.cookie = 'csrftoken=example-token';
  const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  await request('/api/test', { value: '1.00' });
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/test',
    expect.objectContaining({
      credentials: 'same-origin',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': 'example-token' },
    }),
  );
});
it('does not expose raw server error or retry writes', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('private debug trace', { status: 500 }));
  vi.stubGlobal('fetch', fetchMock);
  await expect(request('/api/test', {})).rejects.toThrow('Сервис временно недоступен');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('sends one plan update with decimal strings and accounts for a session change', async () => {
  document.cookie = 'csrftoken=example-token';
  const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  const input = {
    monthly_income: '30000.50',
    money_basis: 'today' as const,
    payout_start: '2052-01-01',
    payout_months: 240,
    initial_capital: '500000.00',
    monthly_contribution: '15000.00',
    as_of: '2027-01-01',
    estimate_version: 'baseline-v1' as const,
  };
  await api.saveGoal(input, 'c9bf14ba-324d-4043-9c73-ffdef324def4', 'пользователь');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/v1/goal',
    expect.objectContaining({
      method: 'PUT',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': 'example-token',
        'Idempotency-Key': 'c9bf14ba-324d-4043-9c73-ffdef324def4',
        'X-Expected-Account': encodeURIComponent('пользователь'),
      },
      body: JSON.stringify(input),
    }),
  );
});
