import { useEffect, useState } from 'react';
import { api } from '../shared/api/client';
import type { Goal, Session } from '../shared/api/client';
import { Feedback } from '../shared/ui/Feedback';
import { Login } from '../features/auth/Login';
import { GoalForm } from '../features/goals/GoalForm';
import { GoalList } from '../features/goals/GoalList';
export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const isActive = () => active;
    void api
      .session()
      .then(async (value) => {
        if (!isActive()) return;
        setSession(value);
        if (value.user) {
          const page = await api.goals();
          if (isActive()) {
            setGoals(page.items);
            setHasMore(page.has_more);
          }
        }
      })
      .catch(() => {
        if (isActive()) setError('Не удалось подключиться. Проверьте сервис и обновите страницу.');
      })
      .finally(() => {
        if (isActive()) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function loggedIn(value: Session) {
    setSession(value);
    setError('');
    try {
      const page = await api.goals();
      setGoals(page.items);
      setHasMore(page.has_more);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось загрузить цели');
    }
  }
  async function logout() {
    setBusy(true);
    setError('');
    try {
      setSession(await api.logout());
      setGoals([]);
      setHasMore(false);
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
      <a className="skip" href="#main">
        К содержимому
      </a>
      <header className="site-header">
        <a className="brand" href="/">
          Личная пенсия<span>Старт проекта</span>
        </a>
        {session?.user && (
          <div className="account">
            <span>{session.user.username}</span>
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
        )}
      </header>
      <main id="main">
        <div className="intro">
          <p className="eyebrow">От идеи — к понятному плану</p>
          <h1>
            Будущее начинается
            <br />с вашей цели.
          </h1>
          <p>Задайте желаемый доход и параметры накоплений.</p>
        </div>
        <aside className="notice">
          Это стартовый шаблон. Доступны вход и сохранение целей. Портфели, календарь и ИИ ещё
          предстоит реализовать; финансовый прогноз здесь не формируется.
        </aside>
        <Feedback error={error} />
        {loading ? (
          <p role="status">Загружаем рабочее пространство…</p>
        ) : session?.user ? (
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
                disabled={busy}
                onClick={() => {
                  void loadMore();
                }}
              >
                Показать ещё
              </button>
            )}
          </>
        ) : session ? (
          <Login
            onLogin={(value) => {
              void loggedIn(value);
            }}
          />
        ) : null}
      </main>
      <footer>Личная пенсия · Пространство для вашей цели</footer>
    </>
  );
}
