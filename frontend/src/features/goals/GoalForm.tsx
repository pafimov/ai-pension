import { formValue } from '../../shared/ui/formValue';
import { useState } from 'react';
import { api } from '../../shared/api/client';
import type { Goal, GoalInput } from '../../shared/api/client';
import { Feedback } from '../../shared/ui/Feedback';
export function GoalForm({ onSaved }: { onSaved: (goal: Goal) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const now = new Date();
  const currentMonth = `${String(now.getUTCFullYear())}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const basis = data.get('money_basis');
    if (basis !== 'today' && basis !== 'future') return;
    const payload: GoalInput = {
      monthly_income: formValue(data, 'monthly_income'),
      money_basis: basis,
      payout_start: `${formValue(data, 'payout_start')}-01`,
      payout_months: Number(data.get('payout_months')),
      initial_capital: formValue(data, 'initial_capital'),
      monthly_contribution: formValue(data, 'monthly_contribution'),
      risk_notes: formValue(data, 'risk_notes'),
    };
    setBusy(true);
    setError('');
    try {
      onSaved(await api.saveGoal(payload));
      form.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card" aria-labelledby="goal-title">
      <p className="eyebrow">Шаг 1 · Ваши параметры</p>
      <h2 id="goal-title">Новая пенсионная цель</h2>
      <p className="muted">Сначала сохраните черновик, затем проверьте и подтвердите параметры.</p>
      <form
        onSubmit={(event) => {
          void submit(event);
        }}
      >
        <div className="form-grid">
          <label>
            Доход в месяц, ₽
            <input name="monthly_income" type="number" min="0.01" step="0.01" required />
          </label>
          <label>
            Вид рублей
            <select name="money_basis">
              <option value="today">Сегодняшние</option>
              <option value="future">Будущие</option>
            </select>
          </label>
          <label>
            Начало выплат
            <input name="payout_start" type="month" min={currentMonth} required />
          </label>
          <label>
            Срок выплат, месяцев
            <input name="payout_months" type="number" min="1" max="1200" step="1" required />
          </label>
          <label>
            Стартовый капитал, ₽
            <input name="initial_capital" type="number" min="0" step="0.01" required />
          </label>
          <label>
            Доступный взнос в месяц, ₽
            <input name="monthly_contribution" type="number" min="0" step="0.01" required />
          </label>
        </div>
        <label>
          Ограничения риска
          <textarea
            name="risk_notes"
            maxLength={1000}
            required
            placeholder="Опишите допустимый риск и ограничения. Если они не определены — укажите это явно."
          />
        </label>
        <Feedback error={error} />
        <button disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить черновик'}</button>
      </form>
    </section>
  );
}
