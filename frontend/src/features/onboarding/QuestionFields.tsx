import { formatMoney, monthBounds, questions } from './answers';
import type { Answers, Question } from './answers';

export function QuestionFields({
  step,
  answers,
  budget,
  error,
  onChange,
}: {
  step: Question;
  answers: Answers;
  budget: string;
  error: string;
  onChange: (field: keyof Answers, value: string) => void;
}) {
  const accessibility = {
    'aria-invalid': Boolean(error),
    'aria-describedby': error ? 'step-hint step-error' : 'step-hint',
  };
  return (
    <>
      <p className="step-description" id="step-hint">
        {questions[step].text}
        {step === 'contribution' && (
          <strong className="budget-hint">Остаётся после расходов {formatMoney(budget)}</strong>
        )}
      </p>
      {step === 'savings' && (
        <fieldset className="savings-choice" aria-describedby="step-hint">
          <legend className="visually-hidden">Есть ли накопления?</legend>
          {(
            [
              ['yes', 'Да, есть'],
              ['no', 'Пока нет'],
            ] as const
          ).map(([choice, label]) => (
            <label key={choice} className="choice">
              <input
                type="radio"
                name="has-savings"
                checked={answers.hasSavings === choice}
                {...(answers.hasSavings !== 'yes' ? accessibility : {})}
                onChange={() => {
                  onChange('hasSavings', choice);
                }}
              />
              {label}
            </label>
          ))}
        </fieldset>
      )}
      {(step !== 'savings' || answers.hasSavings === 'yes') && (
        <label className="question-input">
          {questions[step].label}
          {step === 'start' ? (
            <input
              type="month"
              placeholder="ГГГГ-ММ"
              maxLength={7}
              min={monthBounds().current}
              max={monthBounds().last}
              required
              value={answers.start}
              onChange={(event) => {
                onChange(step, event.currentTarget.value);
              }}
              {...accessibility}
            />
          ) : (
            <input
              type="text"
              inputMode={step === 'duration' ? 'numeric' : 'decimal'}
              maxLength={step === 'duration' ? 4 : 24}
              autoComplete="off"
              required
              placeholder={step === 'duration' ? '240' : '0'}
              value={answers[step]}
              onChange={(event) => {
                onChange(step, event.currentTarget.value);
              }}
              {...accessibility}
            />
          )}
        </label>
      )}
      {step === 'contribution' && (
        <div className="quick-answers">
          <button
            type="button"
            className="secondary"
            onClick={() => {
              onChange(step, '0');
            }}
          >
            Пока 0 ₽
          </button>
          {budget !== '0.00' && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                onChange(step, budget);
              }}
            >
              Весь остаток
            </button>
          )}
        </div>
      )}
      {step === 'duration' && (
        <div className="quick-answers" role="group" aria-label="Выбрать срок выплат в годах">
          {(
            [
              ['10 лет', '120'],
              ['20 лет', '240'],
              ['30 лет', '360'],
            ] as const
          ).map(([label, months]) => (
            <button
              type="button"
              className="secondary"
              key={months}
              onClick={() => {
                onChange(step, months);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
