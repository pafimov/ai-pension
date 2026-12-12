import { useEffect, useRef, useState } from 'react';
import { Login } from '../auth/Login';
import { api } from '../../shared/api/client';
import type { Goal, GoalInput, Session } from '../../shared/api/client';
import { Feedback } from '../../shared/ui/Feedback';

export function SaveGoalPanel({
  open,
  session,
  onLogin,
  target,
  onAccount,
  onClose,
}: {
  open: boolean;
  session: Session | null;
  onLogin: (session: Session) => void;
  target: Omit<GoalInput, 'risk_notes'>;
  onAccount: () => void;
  onClose: () => void;
}) {
  const [riskNotes, setRiskNotes] = useState('');
  const [draft, setDraft] = useState<Goal | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const signedIn = Boolean(session?.user);
  useEffect(() => {
    if (open) heading.current?.focus();
  }, [open, saved, signedIn]);

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const current =
        draft ??
        (await api.saveGoal({
          ...target,
          risk_notes: riskNotes.trim() || 'Ограничения риска не заданы.',
        }));
      setDraft(current);
      await api.confirm(current.id);
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить цель. Попробуй ещё.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <section className="save-panel" aria-labelledby="save-title">
      <h2 id="save-title" tabIndex={-1} ref={heading}>
        {saved ? 'Цель сохранена' : 'Сохрани цель'}
      </h2>
      {saved ? (
        <button type="button" className="secondary" onClick={onAccount}>
          Открыть мои цели
        </button>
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
          <p className="muted">Войди, чтобы вернуться к цели позже.</p>
          <Login onLogin={onLogin} embedded />
        </>
      )}
      <button type="button" className="secondary close-save" onClick={onClose} disabled={busy}>
        К расчёту
      </button>
    </section>
  );
}
