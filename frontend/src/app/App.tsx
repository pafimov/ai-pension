import { useEffect, useState } from 'react';
import { Login } from '../features/auth/Login';
import { Account } from '../features/goals/Account';
import { Landing } from '../features/onboarding/Landing';
import { Onboarding } from '../features/onboarding/Onboarding';
import { SavingsGuide } from '../features/onboarding/SavingsGuide';
import { api } from '../shared/api/client';
import type { Session } from '../shared/api/client';

type Screen = 'home' | 'onboarding' | 'guide' | 'account';

const paths: Record<Screen, string> = {
  home: '/',
  onboarding: '/plan',
  guide: '/guide',
  account: '/goals',
};

function currentScreen(): Screen {
  if (window.location.pathname === paths.onboarding) return 'onboarding';
  if (window.location.pathname === paths.guide) return 'guide';
  return window.location.pathname === paths.account ? 'account' : 'home';
}

export function App() {
  const [screen, setScreen] = useState(currentScreen);
  const [hasStarted, setHasStarted] = useState(() => screen === 'onboarding');
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    function restoreScreen() {
      const current = currentScreen();
      if (current === 'onboarding') setHasStarted(true);
      setScreen(current);
    }
    window.addEventListener('popstate', restoreScreen);
    return () => {
      window.removeEventListener('popstate', restoreScreen);
    };
  }, []);

  useEffect(() => {
    let active = true;
    void api
      .session()
      .then((value) => {
        if (active) setSession((current) => current ?? value);
      })
      .catch(() => {
        if (active) setSession((current) => current ?? { user: null });
      });
    return () => {
      active = false;
    };
  }, []);

  function navigate(next: Screen) {
    if (paths[next] !== window.location.pathname) window.history.pushState(null, '', paths[next]);
    setScreen(next);
    if (next !== 'onboarding') {
      window.scrollTo(0, 0);
      window.requestAnimationFrame(() =>
        document.getElementById('main')?.focus({ preventScroll: true }),
      );
    }
  }

  function start() {
    setHasStarted(true);
    navigate('onboarding');
  }

  function logout(value: Session) {
    setSession(value);
    setHasStarted(false);
  }

  return (
    <>
      <a className="skip" href="#main">
        К содержимому
      </a>
      <header className="site-header">
        <a
          className="brand"
          href="/"
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            navigate('home');
          }}
        >
          <span className="brand-mark" aria-hidden="true" />
          Личная пенсия
        </a>
        <nav aria-label="Основная навигация">
          {screen === 'home' && (
            <a className="nav-link" href="#guide-title">
              Как это работает
            </a>
          )}
          <button
            type="button"
            className="secondary account-link"
            onClick={() => {
              navigate(screen === 'account' ? 'home' : 'account');
            }}
          >
            {screen === 'account' ? 'На главную' : 'Мои цели'}
          </button>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        {screen === 'home' && (
          <Landing
            onStart={start}
            hasStarted={hasStarted}
            onGuide={() => {
              navigate('guide');
            }}
          />
        )}
        {hasStarted && (
          <div hidden={screen !== 'onboarding'}>
            <Onboarding
              active={screen === 'onboarding'}
              session={session}
              onLogin={setSession}
              onExit={() => {
                navigate('home');
              }}
              onAccount={() => {
                navigate('account');
              }}
              onGuide={() => {
                navigate('guide');
              }}
            />
          </div>
        )}
        {screen === 'guide' && <SavingsGuide hasStarted={hasStarted} onPlan={start} />}
        {screen === 'account' &&
          (session?.user ? (
            <Account key={session.user.username} user={session.user.username} onLogout={logout} />
          ) : session ? (
            <section className="account-sign-in">
              <h1>Мои цели</h1>
              <Login onLogin={setSession} />
            </section>
          ) : (
            <p role="status">Проверяем вход</p>
          ))}
      </main>
      <footer>Личная пенсия</footer>
    </>
  );
}
