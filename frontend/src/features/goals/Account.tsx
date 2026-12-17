import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import type { Goal, Session } from '../../shared/api/client';
import { Feedback } from '../../shared/ui/Feedback';
import { GoalForm } from './GoalForm';
import { GoalList } from './GoalList';

export function Account({
  user,
  onLogout,
}: {
  user: string;
  onLogout: (session: Session) => void;
}) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void api
      .goals()
      .then((page) => {
        if (active) {
          setGoals(page.items);
          setHasMore(page.has_more);
        }
      })
      .catch(() => {
        if (active) setError('Не удалось загрузить цели. Попробуйте обновить страницу.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function logout() {
    setBusy(true);
    setError('');
    try {
      onLogout(await api.logout());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось выйти');
    } finally {
      setBusy(false);
    }
  }

  async function loadMore() {
    setBusy(true);
    setError('');
    try {
      const page = await api.goals(goals.length);
      setGoals((old) => [...old, ...page.items]);
      setHasMore(page.has_more);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось загрузить цели');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="account-heading">
        <h1>Мои цели</h1>
        <div className="account">
          <span>{user}</span>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => {
              void logout();
            }}
          >
            Выйти
          </button>
        </div>
      </div>
      <Feedback error={error} />
      {loading ? (
        <p role="status">Загружаем цели</p>
      ) : (
        <>
          <div className="workspace">
            <GoalForm
              onSaved={(goal) => {
                setGoals((old) => [goal, ...old]);
              }}
            />
            <GoalList
              goals={goals}
              onConfirmed={(goal) => {
                setGoals((old) => old.map((item) => (item.id === goal.id ? goal : item)));
              }}
            />
          </div>
          {hasMore && (
            <button
              className="more-goals"
              disabled={busy}
              onClick={() => {
                void loadMore();
              }}
            >
              Показать ещё
            </button>
          )}
        </>
      )}
    </>
  );
}
