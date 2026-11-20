import { useState } from 'react';
import { api } from '../../shared/api/client';
import type { Goal } from '../../shared/api/client';
import { Feedback } from '../../shared/ui/Feedback';
export function GoalList({
  goals,
  onConfirmed,
}: {
  goals: Goal[];
  onConfirmed: (goal: Goal) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  async function confirm(id: string) {
    setBusy(id);
    setError('');
    try {
      onConfirmed(await api.confirm(id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось подтвердить');
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="card" aria-labelledby="saved-title">
      <p className="eyebrow">Шаг 2 · Проверка</p>
      <h2 id="saved-title">Сохранённые цели</h2>
      <Feedback error={error} />
      {goals.length === 0 ? (
        <p className="empty">Здесь появится ваша первая цель. Данные сохраняются на сервере.</p>
      ) : (
        <ul className="goals">
          {goals.map((goal) => (
            <li key={goal.id}>
              <div className="goal-heading">
                <h3>{goal.monthly_income} ₽ / месяц</h3>
                <span className="badge">{goal.confirmed_at ? 'Подтверждено' : 'Черновик'}</span>
              </div>
              <dl>
                <div>
                  <dt>Основа</dt>
                  <dd>{goal.money_basis === 'today' ? 'Сегодняшние рубли' : 'Будущие рубли'}</dd>
                </div>
                <div>
                  <dt>Старт / срок</dt>
                  <dd>
                    {goal.payout_start.slice(0, 7)} / {goal.payout_months} мес.
                  </dd>
                </div>
                <div>
                  <dt>Стартовый капитал</dt>
                  <dd>{goal.initial_capital} ₽</dd>
                </div>
                <div>
                  <dt>Доступный взнос</dt>
                  <dd>{goal.monthly_contribution} ₽ / мес.</dd>
                </div>
              </dl>
              <p className="risk">
                <strong>Ограничения риска:</strong> {goal.risk_notes}
              </p>
              {!goal.confirmed_at && (
                <button
                  className="secondary"
                  disabled={busy !== null}
                  onClick={() => {
                    void confirm(goal.id);
                  }}
                >
                  {busy === goal.id ? 'Подтверждаем…' : 'Параметры верны — подтвердить'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
