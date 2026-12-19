import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import type { GoalState, Session } from '../../shared/api/client';
import { formatDuration, formatMoney, formatMonth } from '../../shared/ui/amounts';
import { Feedback } from '../../shared/ui/Feedback';
import type { JourneySeed } from '../onboarding/answers';
import { PlanSummary } from './PlanSummary';
import './account.css';

export function Account({
  user,
  planRevision,
  onLogout,
  onSessionExpired,
  onPlan,
}: {
  user: string;
  planRevision: number;
  onLogout: (session: Session) => void;
  onSessionExpired: () => void;
  onPlan: (seed: JourneySeed | null) => void;
}) {
  const [goal, setGoal] = useState<GoalState | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [logoutError, setLogoutError] = useState('');
  const [leaving, setLeaving] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;
    void api
      .goal(user)
      .then((value) => {
        if (!active) return;
        setGoal(value);
        setLoadError(false);
        if (attempt > 0) title.current?.focus();
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setGoal(null);
        if (cause instanceof ApiError && cause.status === 401) onSessionExpired();
        else setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [attempt, onSessionExpired, planRevision, user]);

  async function logout() {
    setLeaving(true);
    setLogoutError('');
    try {
      onLogout(await api.logout());
    } catch (cause) {
      setLogoutError(cause instanceof Error ? cause.message : 'Не удалось выйти.');
    } finally {
      setLeaving(false);
    }
  }

  return (
    <>
      <div className="account-heading">
        <h1 ref={title} tabIndex={-1}>
          Моя пенсия
        </h1>
        <div className="account">
          <span>{user}</span>
          <button
            type="button"
            className="secondary"
            disabled={leaving}
            onClick={() => void logout()}
          >
            {leaving ? 'Выходим' : 'Выйти'}
          </button>
        </div>
      </div>
      <Feedback error={logoutError} />
      {loadError ? (
        <section className="card account-unavailable" aria-labelledby="saved-unavailable-title">
          <h2 id="saved-unavailable-title">План пока недоступен</h2>
          <p role="alert">Не удалось загрузить пенсионный план.</p>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setLoadError(false);
              setAttempt((previous) => previous + 1);
            }}
          >
            Повторить загрузку
          </button>
        </section>
      ) : !goal ? (
        <p role="status">Загружаем план</p>
      ) : goal.plan ? (
        <PlanSummary plan={goal.plan} onPlan={onPlan} />
      ) : (
        <>
          <button
            type="button"
            className="action"
            onClick={() => {
              onPlan(null);
            }}
          >
            Рассчитать пенсию
          </button>
          {goal.legacy_inputs.length > 0 && (
            <section className="card legacy-inputs" aria-labelledby="legacy-inputs-title">
              <h2 id="legacy-inputs-title">Прежние параметры</h2>
              <p>Можно взять их за основу для нового расчёта.</p>
              <ul>
                {goal.legacy_inputs.map(({ id, inputs, created_at, confirmed_at }) => (
                  <li key={id}>
                    <div>
                      <strong>{formatMoney(inputs.monthly_income)} в месяц</strong>
                      <p>
                        {formatMonth(inputs.payout_start.slice(0, 7))} ·{' '}
                        {formatDuration(inputs.payout_months)}
                      </p>
                      <p className="muted">
                        {confirmed_at ? 'Подтверждённые параметры' : 'Черновик'} от{' '}
                        {formatMonth(created_at.slice(0, 7))}
                        {inputs.money_basis === 'future' && ' · В будущих рублях'}
                      </p>
                      <p className="muted">
                        Накопления {formatMoney(inputs.initial_capital)} · Взнос{' '}
                        {formatMoney(inputs.monthly_contribution)} в месяц
                      </p>
                      {inputs.risk_notes && <p className="muted">{inputs.risk_notes}</p>}
                    </div>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        onPlan({ kind: 'review', inputs });
                      }}
                    >
                      Использовать параметры
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}
