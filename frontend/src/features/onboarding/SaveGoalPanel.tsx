import { useEffect, useRef } from 'react';
import type { Ref } from 'react';
import { Login } from '../auth/Login';
import type { Session } from '../../shared/api/client';
import { Feedback } from '../../shared/ui/Feedback';
import type { SaveState } from './usePlanSave';

export function SaveGoalPanel({
  state,
  busy,
  continueButtonRef,
  onContinue,
  onLogin,
  onAccount,
  onClose,
  onRetry,
  onReview,
}: {
  state: SaveState;
  busy: boolean;
  continueButtonRef: Ref<HTMLButtonElement>;
  onContinue: () => void;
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
    <div className="result-next-step">
      <p className={message ? undefined : 'visually-hidden'} role="status">
        {message}
      </p>
      {state.kind === 'idle' && (
        <button
          type="button"
          className="action"
          ref={continueButtonRef}
          disabled={busy}
          onClick={onContinue}
        >
          Продолжить в кабинете
        </button>
      )}
      {state.kind === 'saved' && (
        <button type="button" className="action" disabled={busy} onClick={onAccount}>
          Перейти в кабинет
        </button>
      )}
      {(state.kind === 'login' || state.kind === 'failed' || state.kind === 'review') && (
        <section className="save-panel" aria-label="Сохранение плана">
          {state.kind === 'login' && (
            <>
              <h2 tabIndex={-1} ref={loginTitle}>
                Войдите, чтобы сохранить план
              </h2>
              <p>
                Сохранённый план будет доступен в кабинете. Самостоятельная регистрация пока
                недоступна.
              </p>
              <Feedback error={state.error ?? ''} />
              <Login onLogin={onLogin} onCancel={onClose} />
            </>
          )}
          {(state.kind === 'failed' || state.kind === 'review') && (
            <>
              <Feedback error={state.error} />
              <p>Расчёт остался в этой вкладке.</p>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={state.kind === 'review' ? onReview : onRetry}
              >
                {state.kind === 'review' ? 'Сверить и пересчитать' : 'Повторить сохранение'}
              </button>
            </>
          )}
        </section>
      )}
    </div>
  );
}
