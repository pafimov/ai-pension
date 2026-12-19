import { useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import type { Goal, Session } from '../../shared/api/client';
import { Feedback } from '../../shared/ui/Feedback';
import { GoalForm } from './GoalForm';
import { GoalList } from './GoalList';

export function Account({
  user,
  onLogout,
  onSessionExpired,
}: {
  user: string;
  onLogout: (session: Session) => void;
  onSessionExpired: () => void;
}) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState('');
  const [listStatus, setListStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<'logout' | 'more' | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api
      .goals(0, user)
      .then((page) => {
        if (active) {
          setGoals(page.items);
          setHasMore(page.has_more);
          setOffset(page.items.length);
          setListStatus('ready');
        }
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof ApiError && cause.status === 401) {
          onSessionExpired();
        } else {
          setListStatus('unavailable');
        }
      });
    return () => {
      active = false;
    };
  }, [attempt, onSessionExpired, user]);

  useEffect(() => {
    if (savedId) document.getElementById(`goal-${savedId}`)?.focus();
  }, [savedId]);

  useEffect(() => {
    if (attempt > 0 && listStatus === 'ready') document.getElementById('saved-title')?.focus();
  }, [attempt, listStatus]);

  function retry() {
    setListStatus('loading');
    setAttempt((previous) => previous + 1);
  }

  async function logout() {
    setBusy('logout');
    setError('');
    try {
      onLogout(await api.logout());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось выйти');
    } finally {
      setBusy(null);
    }
  }

  async function loadMore() {
    setBusy('more');
    setError('');
    try {
      const page = await api.goals(offset, user);
      setGoals((old) => {
        const loadedIds = new Set(old.map(({ id }) => id));
        return [...old, ...page.items.filter((item) => !loadedIds.has(item.id))];
      });
      setOffset((previous) => previous + page.items.length);
      setHasMore(page.has_more);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) onSessionExpired();
      else setError(cause instanceof Error ? cause.message : 'Не удалось загрузить цели.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="account-heading">
        <div>
          <h1>Мои цели</h1>
          <p className="muted account-description">
            Здесь можно проверить и подтвердить параметры своих планов.
          </p>
        </div>
        <div className="account">
          <span>{user}</span>
          <button
            className="secondary"
            disabled={busy !== null}
            onClick={() => {
              void logout();
            }}
          >
            {busy === 'logout' ? 'Выходим' : 'Выйти'}
          </button>
        </div>
      </div>
      <Feedback error={error} />
      {listStatus === 'loading' ? (
        <p role="status">Загружаем цели</p>
      ) : listStatus === 'unavailable' ? (
        <section className="card account-unavailable" aria-labelledby="saved-unavailable-title">
          <h2 id="saved-unavailable-title">Цели пока недоступны</h2>
          <p role="alert">Не удалось загрузить список целей.</p>
          <button type="button" className="secondary" onClick={retry}>
            Повторить загрузку
          </button>
        </section>
      ) : (
        <>
          <button
            type="button"
            className="secondary new-goal"
            onClick={() => document.getElementById('goal-title')?.focus()}
          >
            Добавить цель
          </button>
          <p className="visually-hidden" role="status">
            {savedId ? 'Черновик сохранён.' : ''}
          </p>
          <div className="workspace">
            <div className="saved-goals">
              <GoalList
                user={user}
                goals={goals}
                onConfirmed={(goal) => {
                  setGoals((old) => old.map((item) => (item.id === goal.id ? goal : item)));
                }}
              />
              {hasMore && (
                <button
                  type="button"
                  className="secondary more-goals"
                  disabled={busy !== null}
                  onClick={() => {
                    void loadMore();
                  }}
                >
                  {busy === 'more' ? 'Загружаем цели' : 'Показать ещё'}
                </button>
              )}
            </div>
            <GoalForm
              user={user}
              onSaved={(goal) => {
                if (!goals.some(({ id }) => id === goal.id)) setOffset((previous) => previous + 1);
                setGoals((old) => [goal, ...old.filter((item) => item.id !== goal.id)]);
                setSavedId(goal.id);
              }}
            />
          </div>
        </>
      )}
    </>
  );
}
