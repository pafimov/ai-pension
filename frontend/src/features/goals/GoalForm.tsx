import { formValue } from '../../shared/ui/formValue';
import { useRef, useState } from 'react';
import { api } from '../../shared/api/client';
import type { Goal, GoalInput } from '../../shared/api/client';
import { decimalAmount } from '../../shared/ui/amounts';
import { Feedback } from '../../shared/ui/Feedback';
import { useGoalRequestKey } from './useGoalRequestKey';

type AmountField = 'monthly_income' | 'initial_capital' | 'monthly_contribution';

export function GoalForm({ user, onSaved }: { user: string; onSaved: (goal: Goal) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState<{ field: AmountField; message: string } | null>(
    null,
  );
  const submitting = useRef(false);
  const { keyForGoal, finish } = useGoalRequestKey();
  const now = new Date();
  const currentMonth = `${String(now.getUTCFullYear())}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

  function invalidAmount(form: HTMLFormElement, field: AmountField, message: string) {
    setFieldError({ field, message });
    form.querySelector<HTMLInputElement>(`[name="${field}"]`)?.focus();
  }

  function amountField(field: AmountField) {
    const invalid = fieldError?.field === field;
    return {
      name: field,
      inputMode: 'decimal' as const,
      required: true,
      maxLength: 24,
      'aria-labelledby': `${field}-label`,
      'aria-invalid': invalid || undefined,
      'aria-describedby': invalid ? `${field}-error` : undefined,
      onChange: () => {
        if (invalid) setFieldError(null);
      },
    };
  }

  function amountError(field: AmountField) {
    return fieldError?.field === field ? (
      <span className="field-note" id={`${field}-error`} role="alert">
        {fieldError.message}
      </span>
    ) : null;
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const basis = data.get('money_basis');
    if (basis !== 'today' && basis !== 'future') return;
    setError('');
    setFieldError(null);
    const monthlyIncome = decimalAmount(formValue(data, 'monthly_income'));
    const initialCapital = decimalAmount(formValue(data, 'initial_capital'));
    const monthlyContribution = decimalAmount(formValue(data, 'monthly_contribution'));
    if (!monthlyIncome || monthlyIncome === '0.00') {
      invalidAmount(form, 'monthly_income', 'Введите сумму больше нуля с точностью до копейки.');
      return;
    }
    if (!initialCapital) {
      invalidAmount(form, 'initial_capital', 'Введите сумму от 0 ₽ с точностью до копейки.');
      return;
    }
    if (!monthlyContribution) {
      invalidAmount(form, 'monthly_contribution', 'Введите сумму от 0 ₽ с точностью до копейки.');
      return;
    }
    const payload: GoalInput = {
      monthly_income: monthlyIncome,
      money_basis: basis,
      payout_start: `${formValue(data, 'payout_start')}-01`,
      payout_months: Number(data.get('payout_months')),
      initial_capital: initialCapital,
      monthly_contribution: monthlyContribution,
      risk_notes: formValue(data, 'risk_notes').trim() || 'Ограничения риска не заданы.',
    };
    submitting.current = true;
    setBusy(true);
    try {
      onSaved(await api.saveGoal(payload, keyForGoal(payload, user), user));
      finish(payload, user);
      form.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить черновик.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="card" aria-labelledby="goal-title">
      <h2 id="goal-title" tabIndex={-1}>
        Новая пенсионная цель
      </h2>
      <p className="muted">После сохранения проверьте и подтвердите параметры в списке целей.</p>
      <form
        onSubmit={(event) => {
          void submit(event);
        }}
      >
        <div className="form-grid">
          <label>
            <span id="monthly_income-label">Доплата из накоплений в месяц, ₽</span>
            <input {...amountField('monthly_income')} />
            {amountError('monthly_income')}
          </label>
          <label>
            В каких рублях указана доплата
            <select name="money_basis">
              <option value="today">В сегодняшних рублях</option>
              <option value="future">В рублях на дату выплат</option>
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
            <span id="initial_capital-label">Уже накоплено на цель, ₽</span>
            <input {...amountField('initial_capital')} />
            {amountError('initial_capital')}
          </label>
          <label>
            <span id="monthly_contribution-label">Посильный взнос в месяц, ₽</span>
            <input {...amountField('monthly_contribution')} />
            {amountError('monthly_contribution')}
          </label>
        </div>
        <label>
          Пожелания к плану (необязательно)
          <textarea
            name="risk_notes"
            maxLength={1000}
            placeholder="Например, часть денег должна оставаться доступной"
          />
        </label>
        <Feedback error={error} />
        <button disabled={busy}>{busy ? 'Сохраняем черновик' : 'Сохранить черновик'}</button>
      </form>
    </section>
  );
}
