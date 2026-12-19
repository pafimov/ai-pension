import { useEffect, useRef } from 'react';
import { Login } from '../auth/Login';
import type { Session } from '../../shared/api/client';
import { Feedback } from '../../shared/ui/Feedback';
import type { SaveState } from './usePlanSave';

export function SaveGoalPanel({
  state,
  onLogin,
  onAccount,
  onClose,
  onRetry,
  onReview,
}: {
  state: SaveState;
  onLogin: (session: Session) => void;
  onAccount: () => void;
  onClose: () => void;
  onRetry: () => void;
  onReview: () => void;
}) {
  const loginTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (state.kind === 'login') loginTitle.current?.focus();
  }, [state.kind]);

  const message =
    state.kind === 'saving' ? 'Сохраняем план' : state.kind === 'saved' ? 'План сохранён' : '';

  return (
    <>
      <div className={message ? 'save-panel save-confirmation' : 'visually-hidden'}>
        <p role="status">{message}</p>
        {state.kind === 'saved' && (
          <button type="button" className="secondary" onClick={onAccount}>
            Открыть мою пенсию
          </button>
        )}
      </div>
      {(state.kind === 'login' || state.kind === 'failed' || state.kind === 'review') && (
        <section className="save-panel" aria-label="Сохранение плана">
          {state.kind === 'login' && (
            <>
              <h2 tabIndex={-1} ref={loginTitle}>
                Войдите, чтобы сохранить план
              </h2>
              <p>Оценка и параметры будут доступны в личном кабинете.</p>
              <Feedback error={state.error ?? ''} />
              <Login onLogin={onLogin} embedded />
              <button type="button" className="secondary" onClick={onClose}>
                К расчёту
              </button>
            </>
          )}
          {(state.kind === 'failed' || state.kind === 'review') && (
            <>
              <Feedback error={state.error} />
              <p>Расчёт остался в этой вкладке.</p>
              <button
                type="button"
                className="secondary"
                onClick={state.kind === 'review' ? onReview : onRetry}
              >
                {state.kind === 'review' ? 'Сверить и пересчитать' : 'Повторить сохранение'}
              </button>
            </>
          )}
        </section>
      )}
    </>
  );
}
