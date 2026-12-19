import { useRef, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import type { GoalSaveInput } from '../../shared/api/client';

export type SaveState =
  | { kind: 'idle' | 'saving' | 'saved' }
  | { kind: 'login'; user?: string; error?: string }
  | { kind: 'failed' | 'review'; error: string };

export function usePlanSave(alreadySaved: boolean, onSaved: () => void) {
  const [state, setState] = useState<SaveState>(
    alreadySaved ? { kind: 'saved' } : { kind: 'idle' },
  );
  const pending = useRef(new Map<string, string>());
  const saving = useRef(false);

  async function save(payload: GoalSaveInput, user: string) {
    if (saving.current) return;
    saving.current = true;
    setState({ kind: 'saving' });
    const input = JSON.stringify([user, payload]);
    try {
      const key = pending.current.get(input) ?? crypto.randomUUID();
      pending.current.set(input, key);
      await api.saveGoal(payload, key, user);
      pending.current.delete(input);
      setState({ kind: 'saved' });
      onSaved();
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : 'Не удалось сохранить план.';
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) {
        setState({
          kind: 'login',
          user,
          error: 'Сессия завершилась. Войдите снова, чтобы сохранить расчёт из этой вкладки.',
        });
      } else if (cause instanceof ApiError && cause.status === 409) {
        pending.current.delete(input);
        setState({ kind: 'review', error });
      } else {
        setState({ kind: 'failed', error });
      }
    } finally {
      saving.current = false;
    }
  }

  return { state, setState, save };
}
