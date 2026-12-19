import { useCallback, useEffect, useRef, useState } from 'react';
import { Login } from '../features/auth/Login';
import { Account } from '../features/goals/Account';
import { Landing } from '../features/onboarding/Landing';
import { Onboarding } from '../features/onboarding/Onboarding';
import type { JourneySeed } from '../features/onboarding/answers';
import { SavingsGuide } from '../features/onboarding/SavingsGuide';
import { api } from '../shared/api/client';
import type { Session } from '../shared/api/client';

type Screen = 'home' | 'onboarding' | 'guide' | 'account';

const paths: Record<Screen, string> = {
  home: '/',
  onboarding: '/plan',
  guide: '/guide',
  account: '/profile',
};
const accountPaths = [paths.account, '/profile/', '/goals', '/goals/'];
const titles: Record<Screen, string> = {
  home: 'Личная пенсия',
  onboarding: 'Расчёт личных выплат · Личная пенсия',
  guide: 'Справка о накоплениях · Личная пенсия',
  account: 'Моя пенсия · Личная пенсия',
};

function currentScreen(): Screen {
  if (window.location.pathname === paths.onboarding) return 'onboarding';
  if (window.location.pathname === paths.guide) return 'guide';
  return accountPaths.includes(window.location.pathname) ? 'account' : 'home';
}

function fromSwagger(): boolean {
  return (
    currentScreen() === 'account' &&
    new URLSearchParams(window.location.search).get('from') === 'swagger'
  );
}

export function App() {
  const [screen, setScreen] = useState(currentScreen);
  const [hasStarted, setHasStarted] = useState(() => screen === 'onboarding');
  const [session, setSession] = useState<Session | null>(null);
  const [sessionError, setSessionError] = useState(false);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [journey, setJourney] = useState<{ seed: JourneySeed | null; owner: string } | null>(null);
  const [journeyKey, setJourneyKey] = useState(0);
  const [planRevision, setPlanRevision] = useState(0);
  const previousScreen = useRef(screen);
  const username = session?.user?.username;

  useEffect(() => {
    function restoreScreen() {
      const current = currentScreen();
      const { pathname, search, hash } = window.location;
      if (current === 'account' && pathname !== paths.account) {
        window.history.replaceState(window.history.state, '', paths.account + search + hash);
      }
      if (current === 'onboarding') setHasStarted(true);
      setScreen(current);
    }
    restoreScreen();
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
        if (active) setSessionError(true);
      });
    return () => {
      active = false;
    };
  }, [sessionAttempt]);

  useEffect(() => {
    document.title = titles[screen];
    if (previousScreen.current !== screen && screen !== 'onboarding') {
      document.getElementById('main')?.focus({ preventScroll: true });
    }
    previousScreen.current = screen;
  }, [screen]);

  const expireSession = useCallback(() => {
    setSession({ user: null });
    if (journey) {
      setJourney(null);
      setHasStarted(false);
    }
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [journey]);

  const refreshPlan = useCallback(() => {
    setPlanRevision((previous) => previous + 1);
  }, []);

  function navigate(next: Screen) {
    if (paths[next] !== window.location.pathname) window.history.pushState(null, '', paths[next]);
    setScreen(next);
    if (next !== 'onboarding') window.scrollTo(0, 0);
  }

  function start() {
    setHasStarted(true);
    navigate('onboarding');
  }

  function logout(value: Session) {
    setSession(value);
    setJourney(null);
    setHasStarted(false);
    document.getElementById('main')?.focus({ preventScroll: true });
  }

  function loginToAccount(value: Session) {
    if (value.user && fromSwagger()) {
      window.location.replace('/api/v1/docs');
      return;
    }
    setSession(value);
    document.getElementById('main')?.focus({ preventScroll: true });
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
            {screen === 'account' ? 'На главную' : 'Моя пенсия'}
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
              key={journeyKey}
              active={screen === 'onboarding'}
              session={session}
              seed={journey?.seed ?? null}
              seedOwner={journey?.owner ?? null}
              onLogin={setSession}
              onSaved={refreshPlan}
              onExit={() => {
                navigate(journey ? 'account' : 'home');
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
          (username ? (
            <Account
              key={username}
              user={username}
              planRevision={planRevision}
              onLogout={logout}
              onSessionExpired={expireSession}
              onPlan={(seed) => {
                setJourney({ seed, owner: username });
                setJourneyKey((previous) => previous + 1);
                start();
              }}
            />
          ) : session ? (
            <section className="account-sign-in">
              <h1>{fromSwagger() ? 'Вход в Swagger' : 'Моя пенсия'}</h1>
              {fromSwagger() && <p>Войдите под учётной записью сотрудника.</p>}
              <Login onLogin={loginToAccount} />
            </section>
          ) : sessionError ? (
            <section
              className="card account-unavailable"
              aria-labelledby="account-unavailable-title"
            >
              <h1 id="account-unavailable-title">Моя пенсия</h1>
              <p role="alert">Не удалось проверить вход в личный кабинет.</p>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setSessionError(false);
                  setSessionAttempt((previous) => previous + 1);
                }}
              >
                Повторить проверку
              </button>
            </section>
          ) : (
            <p role="status">Проверяем вход</p>
          ))}
      </main>
      <footer>Личная пенсия</footer>
    </>
  );
}
