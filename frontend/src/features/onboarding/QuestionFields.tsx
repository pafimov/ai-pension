import { durationMonths, formatMoney } from './answers';
import type { Answers, Field } from './answers';
import { IncomeSources } from './IncomeSources';

export type FieldError = { field: Field; text: string };

type FieldProps = {
  answers: Answers;
  error: FieldError | null;
  onChange: (field: Field, value: string) => void;
};

const monthNames = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

function accessibility(field: Field, error: FieldError | null, hint?: string) {
  const message = error?.field === field ? `${field}-error` : undefined;
  return {
    'aria-invalid': Boolean(message),
    'aria-describedby': [hint, message].filter(Boolean).join(' ') || undefined,
    'data-answer': field,
  };
}

function FieldMessage({ field, error }: { field: Field; error: FieldError | null }) {
  return error?.field === field ? (
    <p className="field-note" id={`${field}-error`} role="alert">
      {error.text}
    </p>
  ) : null;
}

function AmountField({
  answers,
  error,
  onChange,
  field,
  label,
  hint,
  placeholder,
}: FieldProps & {
  field: 'target' | 'savings' | 'contribution' | 'income' | 'expenses';
  label: string;
  hint?: string;
  placeholder?: string;
}) {
  const hintId = hint ? `${field}-hint` : undefined;
  return (
    <div className="plan-field">
      <label className="question-input">
        {label}
        <input
          type="text"
          inputMode="decimal"
          maxLength={24}
          autoComplete="off"
          placeholder={placeholder}
          value={answers[field]}
          onChange={(event) => {
            onChange(field, event.currentTarget.value);
          }}
          {...accessibility(field, error, hintId)}
        />
      </label>
      {hint && (
        <p className="field-hint" id={hintId}>
          {hint}
        </p>
      )}
      <FieldMessage field={field} error={error} />
    </div>
  );
}

export function GoalFields({
  answers,
  error,
  onChange,
  onDuration,
}: FieldProps & {
  onDuration: (value: string, unit: Answers['durationUnit']) => void;
}) {
  const inYears = answers.durationUnit === 'years';
  const months = durationMonths(answers);
  const [startYear = '', startMonth = ''] = answers.start.split('-');
  const startHintId = 'start-hint';
  return (
    <>
      <AmountField
        answers={answers}
        error={error}
        onChange={onChange}
        field="target"
        label="Желаемая пенсия в месяц, ₽"
        placeholder="30 000"
        hint="Представьте, сколько денег в месяц вам хватило бы для комфортной жизни сегодня. Укажите сумму, которую хотите получать из личных накоплений."
      />
      <IncomeSources />
      <div className="plan-field">
        <div className="date-fields">
          <label className="question-input">
            Год начала выплат
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              placeholder="2052"
              value={startYear}
              onChange={(event) => {
                onChange('start', `${event.currentTarget.value}-${startMonth}`);
              }}
              {...accessibility('start', error, startHintId)}
              data-answer={/^\d{4}$/.test(startYear) && !startMonth ? undefined : 'start'}
            />
          </label>
          <label className="question-input">
            Месяц начала выплат
            <select
              value={startMonth}
              onChange={(event) => {
                onChange('start', `${startYear}-${event.currentTarget.value}`);
              }}
              {...accessibility('start', error, startHintId)}
            >
              <option value="">Выберите месяц</option>
              {monthNames.map((name, index) => (
                <option key={name} value={String(index + 1).padStart(2, '0')}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="field-hint" id={startHintId}>
          Когда бы вы хотели начать получать пенсию?
        </p>
        <FieldMessage field="start" error={error} />
      </div>
      <div className="plan-field">
        <label className="question-input">
          Срок выплат, {inYears ? 'лет' : 'месяцев'}
          <input
            type="text"
            inputMode="numeric"
            maxLength={inYears ? 3 : 4}
            autoComplete="off"
            value={answers.duration}
            placeholder={inYears ? '20' : '240'}
            onChange={(event) => {
              onChange('duration', event.currentTarget.value);
            }}
            {...accessibility('duration', error)}
          />
        </label>
        <div className="quick-answers" role="group" aria-label="Выбрать срок выплат">
          {[10, 20, 30].map((years) => (
            <button
              type="button"
              className="secondary"
              key={years}
              aria-pressed={months === years * 12}
              onClick={() => {
                onDuration(String(years), 'years');
              }}
            >
              {years} лет
            </button>
          ))}
          {inYears && (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                onDuration(months === null ? '' : String(months), 'months');
              }}
            >
              Указать в месяцах
            </button>
          )}
          {!inYears && months !== null && months % 12 === 0 && (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                onDuration(String(months / 12), 'years');
              }}
            >
              Указать в годах
            </button>
          )}
        </div>
        <FieldMessage field="duration" error={error} />
      </div>
    </>
  );
}

export function SavingsFields({
  answers,
  error,
  onChange,
  budgetOpen,
  onBudgetOpen,
  onCheckBudget,
  budget,
  checking,
  locked,
}: FieldProps & {
  budgetOpen: boolean;
  onBudgetOpen: (open: boolean) => void;
  onCheckBudget: () => void;
  budget: string | null;
  checking: boolean;
  locked: boolean;
}) {
  return (
    <>
      <AmountField
        answers={answers}
        error={error}
        onChange={onChange}
        field="savings"
        label="Уже накоплено на пенсию, ₽"
        placeholder="0"
        hint="Деньги из текущих накоплений, которые готовы направить на эту цель."
      />
      <AmountField
        answers={answers}
        error={error}
        onChange={onChange}
        field="contribution"
        label="Посильный взнос в месяц, ₽"
        placeholder="15 000"
      />
      <details className="budget-disclosure" open={budgetOpen}>
        <summary
          onClick={(event) => {
            event.preventDefault();
            if (!locked) onBudgetOpen(!budgetOpen);
          }}
        >
          Проверить бюджет (необязательно)
        </summary>
        <p className="field-hint">
          Откройте расчёт свободных денег, если хотите проверить посильность взноса.
        </p>
        <AmountField
          answers={answers}
          error={error}
          onChange={onChange}
          field="income"
          label="Доход на руки в месяц, ₽"
        />
        <AmountField
          answers={answers}
          error={error}
          onChange={onChange}
          field="expenses"
          label="Расходы в месяц, ₽"
        />
        <button type="button" className="secondary" onClick={onCheckBudget}>
          {checking ? 'Проверяем' : 'Рассчитать остаток'}
        </button>
        {budget !== null && (
          <p className="budget-result" role="status">
            Остаётся после расходов <strong>{formatMoney(budget)}</strong> в месяц.
          </p>
        )}
      </details>
    </>
  );
}
