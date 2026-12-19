import { formValue } from '../../shared/ui/formValue';
import { useRef, useState } from 'react';
import { api } from '../../shared/api/client';
import type { Session } from '../../shared/api/client';
import { Feedback } from '../../shared/ui/Feedback';
export function Login({
  onLogin,
  embedded = false,
}: {
  onLogin: (session: Session) => void;
  embedded?: boolean;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const data = new FormData(event.currentTarget);
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      await api.session();
      onLogin(await api.login(formValue(data, 'username'), formValue(data, 'password')));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось войти');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const form = (
    <form
      onSubmit={(event) => {
        void submit(event);
      }}
    >
      {!embedded && (
        <p>Самостоятельная регистрация пока недоступна. Рассчитать пенсию можно без аккаунта.</p>
      )}
      <label>
        Имя пользователя
        <input name="username" autoComplete="username" required maxLength={150} />
      </label>
      <label>
        Пароль
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={1024}
        />
      </label>
      <Feedback error={error} />
      <button disabled={busy}>{busy ? 'Входим' : 'Войти'}</button>
    </form>
  );
  return embedded ? (
    form
  ) : (
    <section className="card login" aria-labelledby="login-title">
      <h2 id="login-title">Вход в аккаунт</h2>
      {form}
    </section>
  );
}
