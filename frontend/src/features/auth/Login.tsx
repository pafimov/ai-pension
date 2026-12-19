import { formValue } from '../../shared/ui/formValue';
import { useRef, useState } from 'react';
import { api } from '../../shared/api/client';
import type { Session } from '../../shared/api/client';
import { Feedback } from '../../shared/ui/Feedback';
export function Login({
  onLogin,
  onCancel,
}: {
  onLogin: (session: Session) => void;
  onCancel?: () => void;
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
  const submitButton = <button disabled={busy}>{busy ? 'Входим' : 'Войти'}</button>;
  const form = (
    <form
      onSubmit={(event) => {
        void submit(event);
      }}
    >
      {!onCancel && (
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
      {onCancel ? (
        <div className="save-login-actions">
          {submitButton}
          <button type="button" className="secondary" disabled={busy} onClick={onCancel}>
            К расчёту
          </button>
        </div>
      ) : (
        submitButton
      )}
    </form>
  );
  return onCancel ? (
    form
  ) : (
    <section className="card login" aria-labelledby="login-title">
      <h2 id="login-title">Вход в аккаунт</h2>
      {form}
    </section>
  );
}
