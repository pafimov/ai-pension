import { useEffect, useRef, useState } from 'react';
import { api } from '../../shared/api/client';
import type { Goal } from '../../shared/api/client';
import { formatDuration, formatMoney, formatMonth } from '../../shared/ui/amounts';
import { Feedback } from '../../shared/ui/Feedback';
export function GoalList({
  user,
  goals,
  onConfirmed,
}: {
  user: string;
  goals: Goal[];
  onConfirmed: (goal: Goal) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const confirming = useRef(false);

  useEffect(() => {
    if (confirmed) document.getElementById(`goal-${confirmed}`)?.focus();
  }, [confirmed]);

  async function confirm(id: string) {
    if (confirming.current) return;
    confirming.current = true;
    setBusy(id);
    setError(null);
    try {
      onConfirmed(await api.confirm(id, user));
      setConfirmed(id);
    } catch (cause) {
      setError({
        id,
        message: cause instanceof Error ? cause.message : 'Не удалось подтвердить цель.',
      });
    } finally {
      confirming.current = false;
      setBusy(null);
    }
  }
  return (
    <section className="card" aria-labelledby="saved-title">
      <h2 id="saved-title" tabIndex={-1}>
        Сохранённые цели
      </h2>
      {goals.length === 0 ? (
        <p className="empty">У вас пока нет сохранённых целей. Начните с кнопки «Добавить цель».</p>
      ) : (
        <ul className="goals">
          {goals.map((goal) => (
            <li key={goal.id}>
              <div className="goal-heading">
                <h3
                  id={`goal-${goal.id}`}
                  tabIndex={-1}
                  aria-describedby={`goal-status-${goal.id}`}
                >
                  {formatMoney(goal.monthly_income)} в месяц
                </h3>
                <span id={`goal-status-${goal.id}`} className="badge">
                  {goal.confirmed_at ? 'Подтверждено' : 'Черновик'}
                </span>
              </div>
              <dl>
                <div>
                  <dt>В каких рублях</dt>
                  <dd>
                    {goal.money_basis === 'today'
                      ? 'В сегодняшних рублях'
                      : 'В рублях на дату выплат'}
                  </dd>
                </div>
                <div>
                  <dt>Начало и срок выплат</dt>
                  <dd>
                    {formatMonth(goal.payout_start.slice(0, 7))} ·{' '}
                    {formatDuration(goal.payout_months)}
                  </dd>
                </div>
                <div>
                  <dt>Было накоплено</dt>
                  <dd>{formatMoney(goal.initial_capital)}</dd>
                </div>
                <div>
                  <dt>Посильный взнос</dt>
                  <dd>{formatMoney(goal.monthly_contribution)} в месяц</dd>
                </div>
              </dl>
              <p className="risk">
                <strong>Пожелания к плану</strong> {goal.risk_notes}
              </p>
              <Feedback error={error?.id === goal.id ? error.message : ''} />
              {!goal.confirmed_at && (
                <button
                  className="secondary"
                  disabled={busy !== null}
                  onClick={() => {
                    void confirm(goal.id);
                  }}
                >
                  {busy === goal.id ? 'Подтверждаем цель' : 'Подтвердить параметры'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
