import { useEffect, useRef, useState } from 'react';
import { Login } from '../auth/Login';
import { api, ApiError } from '../../shared/api/client';
import type { Goal, GoalInput, Session } from '../../shared/api/client';
import { Feedback } from '../../shared/ui/Feedback';

export function SaveGoalPanel({
  open,
  session,
  sessionCheckFailed,
  onLogin,
  target,
  onAccount,
  onClose,
  keyForGoal,
  finishSave,
}: {
  open: boolean;
  session: Session | null;
  sessionCheckFailed: boolean;
  onLogin: (session: Session) => void;
  target: Omit<GoalInput, 'risk_notes'>;
  onAccount: () => void;
  onClose: () => void;
  keyForGoal: (payload: GoalInput, user: string) => string;
  finishSave: (payload: GoalInput, user: string) => void;
}) {
  const [riskNotes, setRiskNotes] = useState('');
  const [draft, setDraft] = useState<Goal | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [reauthenticate, setReauthenticate] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);
  const saving = useRef(false);
  const isMounted = () => mounted.current;
  const signedIn = Boolean(session?.user) && !reauthenticate;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (open) heading.current?.focus();
  }, [open, saved, signedIn]);

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || !session?.user || reauthenticate) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const payload = {
        ...target,
        risk_notes: riskNotes.trim() || 'Ограничения риска не заданы.',
      };
      const user = session.user.username;
      const current = draft ?? (await api.saveGoal(payload, keyForGoal(payload, user), user));
      if (!isMounted()) return;
      setDraft(current);
      await api.confirm(current.id, user);
      if (isMounted()) {
        finishSave(payload, user);
        setSaved(true);
      }
    } catch (cause) {
      if (!isMounted()) return;
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) {
        setReauthenticate(true);
        setError('Сессия завершилась. Войдите снова, чтобы продолжить сохранение в этой вкладке.');
      } else {
        setError(
          cause instanceof Error ? cause.message : 'Не удалось сохранить цель. Попробуйте ещё раз.',
        );
      }
    } finally {
      saving.current = false;
      if (isMounted()) setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <section className="save-panel" aria-labelledby="save-title">
      <h2 id="save-title" tabIndex={-1} ref={heading}>
        {saved ? 'Цель сохранена' : 'Сохранение цели'}
      </h2>
      {saved ? (
        <button type="button" className="secondary" onClick={onAccount}>
          Открыть мои цели
        </button>
      ) : session === null && !sessionCheckFailed ? (
        <p role="status">Проверяем вход.</p>
      ) : signedIn ? (
        <form
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          <label>
            Пожелания к будущему плану (необязательно)
            <textarea
              maxLength={1000}
              placeholder="Например, хочу иметь доступ к части денег в любой момент"
              value={riskNotes}
              disabled={draft !== null || busy}
              onChange={(event) => {
                setRiskNotes(event.currentTarget.value);
              }}
            />
          </label>
          <p className="muted">
            В «Моих целях» будут сумма цели, стартовые накопления, взнос и сроки.
          </p>
          <Feedback error={error} />
          <button disabled={busy}>
            {busy ? 'Сохраняем' : draft ? 'Подтвердить черновик' : 'Сохранить в мои цели'}
          </button>
        </form>
      ) : (
        <>
          {error ? (
            <Feedback error={error} />
          ) : (
            <p className="muted">
              {sessionCheckFailed
                ? 'Не удалось проверить вход. Войдите, чтобы сохранить цель.'
                : 'Войдите, чтобы вернуться к цели позже.'}
            </p>
          )}
          <Login
            onLogin={(next) => {
              setReauthenticate(false);
              setError('');
              onLogin(next);
            }}
            embedded
          />
        </>
      )}
      <button type="button" className="secondary close-save" onClick={onClose} disabled={busy}>
        К расчёту
      </button>
    </section>
  );
}
