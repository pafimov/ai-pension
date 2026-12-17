import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import type { OnboardingPreview, Session } from '../../shared/api/client';
import { useGoalRequestKey } from '../goals/useGoalRequestKey';
import {
  decimalAmount,
  emptyAnswers,
  exceedsAmount,
  formatMoney,
  monthBounds,
  questionOrder,
  questions,
} from './answers';
import type { Answers, Question } from './answers';
import { IncomeSources } from './IncomeSources';
import { QuestionFields } from './QuestionFields';
import { Review } from './Review';
import { Result } from './Result';
import { SaveGoalPanel } from './SaveGoalPanel';

type Step = Question | 'intro' | 'review' | 'result';
const flow: Step[] = ['intro', ...questionOrder, 'review', 'result'];

function budgetError(value: string, budget: string) {
  const contribution = decimalAmount(value);
  return contribution && exceedsAmount(contribution, budget)
    ? `Укажите взнос не больше ${formatMoney(budget)}.`
    : '';
}

function validate(step: Question, answers: Answers, budget: string) {
  if (step === 'start') {
    const { current, last } = monthBounds();
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(answers.start) &&
      answers.start >= current &&
      answers.start <= last
      ? ''
      : 'Укажите текущий месяц или дату в пределах ближайших 100 лет.';
  }
  if (step === 'duration') {
    const duration = Number(answers.duration);
    return /^\d{1,4}$/.test(answers.duration) && duration >= 1 && duration <= 1200
      ? ''
      : 'Укажите срок от 1 до 1200 месяцев.';
  }
  if (step === 'savings' && answers.hasSavings !== 'yes') {
    return answers.hasSavings === 'no' ? '' : 'Укажите, есть ли у вас накопления.';
  }
  const amount = decimalAmount(answers[step]);
  if (amount === null) return 'Укажите сумму от 0 ₽ с точностью до копейки.';
  if ((step === 'target' || step === 'savings') && amount === '0.00')
    return 'Укажите сумму больше нуля.';
  return step === 'contribution' ? budgetError(amount, budget) : '';
}

function heading(step: Step) {
  if (step === 'intro') return 'Из чего складывается доход';
  if (step === 'review') return 'Проверьте ответы';
  if (step === 'result') return 'Ваш план личных выплат';
  return questions[step].title;
}

export function Onboarding({
  active,
  session,
  sessionCheckFailed,
  onLogin,
  onExit,
  onAccount,
  onGuide,
}: {
  active: boolean;
  session: Session | null;
  sessionCheckFailed: boolean;
  onLogin: (session: Session) => void;
  onExit: () => void;
  onAccount: () => void;
  onGuide: () => void;
}) {
  const [step, setStep] = useState<Step>('intro');
  const [answers, setAnswers] = useState(emptyAnswers);
  const [editing, setEditing] = useState<{ answers: Answers; budget: string } | null>(null);
  const [budget, setBudget] = useState('0.00');
  const [result, setResult] = useState<OnboardingPreview | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [error, setError] = useState<{ text: string; kind: 'field' | 'request' } | null>(null);
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const fieldsRef = useRef<HTMLFieldSetElement>(null);
  const requestErrorRef = useRef<HTMLParagraphElement>(null);
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  const restoreSaveFocus = useRef(false);
  const { keyForGoal, finish } = useGoalRequestKey();

  useEffect(() => {
    if (active) {
      titleRef.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [active, step]);

  useEffect(() => {
    if (!active || !error) return;
    if (error.kind === 'request') {
      requestErrorRef.current?.focus();
    } else {
      fieldsRef.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
    }
  }, [active, error]);

  useEffect(() => {
    if (!saveOpen && restoreSaveFocus.current) {
      restoreSaveFocus.current = false;
      saveButtonRef.current?.focus();
    }
  }, [saveOpen]);

  const question = step !== 'intro' && step !== 'review' && step !== 'result';
  const position = flow.indexOf(step);
  const total = questionOrder.length + 1;
  const fieldError =
    (step === 'contribution' ? budgetError(answers.contribution, budget) : '') ||
    (error?.kind === 'field' ? error.text : '');

  function go(next: Step) {
    setError(null);
    setStep(next);
  }

  function goBack() {
    if (editing) {
      setAnswers(editing.answers);
      setBudget(editing.budget);
      setEditing(null);
      go('review');
    } else {
      const previous = flow[position - 1];
      if (previous) go(previous);
      else onExit();
    }
  }

  function change(field: keyof Answers, value: string) {
    setAnswers((current) => ({ ...current, [field]: value }));
    setError(null);
  }

  function edit(field: Question) {
    setEditing({ answers, budget });
    go(field);
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const following = flow[position + 1];
    if (step === 'intro') {
      if (following) go(following);
      return;
    }
    const errorMessage = question ? validate(step, answers, budget) : '';
    if (errorMessage) {
      setError({ kind: 'field', text: errorMessage });
      return;
    }
    if (step === 'review' && validate('start', answers, budget)) {
      setEditing({ answers, budget });
      setStep('start');
      setError({
        kind: 'field',
        text: 'Месяц начала выплат уже прошёл. Выберите текущий или более поздний месяц.',
      });
      return;
    }

    const normalized = { ...answers };
    if (question && step !== 'start' && step !== 'duration') {
      normalized[step] = decimalAmount(answers[step]) ?? '0.00';
      if (step === 'savings' && answers.hasSavings === 'no') normalized.savings = '0.00';
      setAnswers(normalized);
    }

    const recalculateBudget = step === 'expenses' || (step === 'income' && editing !== null);
    if (recalculateBudget || step === 'review') {
      setBusy(true);
      setError(null);
      try {
        const input = {
          take_home_income: normalized.income,
          monthly_expenses: normalized.expenses,
        };
        if (recalculateBudget) {
          const balance = await api.budget(input);
          setBudget(balance.monthly_budget);
          if (editing && budgetError(normalized.contribution, balance.monthly_budget)) {
            go('contribution');
            return;
          }
        } else {
          setResult(
            await api.preview({
              ...input,
              confirmed: true,
              monthly_income: normalized.target,
              payout_start: `${normalized.start}-01`,
              payout_months: Number(normalized.duration),
              initial_capital: normalized.savings,
              monthly_contribution: normalized.contribution,
            }),
          );
          setSaveOpen(false);
        }
      } catch (cause) {
        const status = cause instanceof ApiError ? cause.status : null;
        if (status === 403) {
          await api.session().catch(() => undefined);
        }
        const action = step === 'review' ? 'рассчитать план' : 'проверить бюджет';
        setError({
          kind: 'request',
          text:
            status === 422
              ? 'Не удалось принять введённые данные. Проверьте ответы и попробуйте ещё раз.'
              : `Не удалось ${action}. Ответы остались в этой вкладке. Попробуйте ещё раз.`,
        });
        return;
      } finally {
        setBusy(false);
      }
    }

    if (editing) {
      setEditing(null);
      go('review');
    } else if (following) {
      go(following);
    }
  }

  function openSave() {
    setSaveOpen(true);
  }

  function closeSave() {
    restoreSaveFocus.current = true;
    setSaveOpen(false);
  }

  return (
    <section className="journey" aria-labelledby="journey-title">
      {step !== 'intro' && step !== 'result' && (
        <div className="journey-progress">
          {editing ? (
            <span>Изменение ответа</span>
          ) : (
            <>
              <span>Ваш план</span>
              <span>{`Шаг ${String(position)} из ${String(total)}`}</span>
              <progress aria-label="Шаги до расчёта" value={position} max={total} />
            </>
          )}
        </div>
      )}
      <div className="card journey-card">
        <h1 id="journey-title" tabIndex={-1} ref={titleRef}>
          {heading(step)}
        </h1>
        {step === 'result' && result ? (
          <>
            <Result answers={answers} result={result} />
            {!saveOpen && (
              <>
                <div className="step-actions">
                  <button
                    type="button"
                    className={result.capital_shortfall === '0.00' ? 'secondary' : undefined}
                    onClick={goBack}
                  >
                    Изменить параметры
                  </button>
                  <button
                    type="button"
                    className={result.capital_shortfall === '0.00' ? undefined : 'secondary'}
                    ref={saveButtonRef}
                    onClick={openSave}
                  >
                    Сохранить цель
                  </button>
                </div>
                <div className="result-next">
                  <div>
                    <h2>Где копить и когда можно забрать деньги</h2>
                    <p>Как налоги и условия ИИС-3 влияют на сумму и срок выплат.</p>
                  </div>
                  <button type="button" className="secondary" onClick={onGuide}>
                    Налоги и ИИС-3
                  </button>
                </div>
              </>
            )}
            <SaveGoalPanel
              key={session?.user?.username ?? ''}
              open={saveOpen}
              session={session}
              sessionCheckFailed={sessionCheckFailed}
              onLogin={onLogin}
              onAccount={onAccount}
              onClose={closeSave}
              keyForGoal={keyForGoal}
              finishSave={finish}
              target={{
                monthly_income: answers.target,
                money_basis: 'today',
                payout_start: `${answers.start}-01`,
                payout_months: Number(answers.duration),
                initial_capital: answers.savings,
                monthly_contribution: answers.contribution,
              }}
            />
          </>
        ) : (
          <form
            className="journey-form"
            noValidate
            onSubmit={(event) => {
              void submit(event);
            }}
          >
            <fieldset className="step-fields" ref={fieldsRef} disabled={busy}>
              <legend className="visually-hidden">{heading(step)}</legend>
              {step === 'intro' && <IncomeSources />}
              {question && (
                <QuestionFields
                  step={step}
                  answers={answers}
                  budget={budget}
                  error={fieldError}
                  onChange={change}
                />
              )}
              {step === 'review' && <Review answers={answers} onEdit={edit} />}
            </fieldset>
            {fieldError && (
              <p className="feedback" id="step-error" role="alert">
                {fieldError}
              </p>
            )}
            {error?.kind === 'request' && (
              <p className="feedback" role="alert" ref={requestErrorRef} tabIndex={-1}>
                {error.text}
              </p>
            )}
            <div className="step-actions">
              <button type="button" className="secondary" onClick={goBack} disabled={busy}>
                <span aria-hidden="true">←</span> Назад
              </button>
              <button type="submit" disabled={busy}>
                {busy
                  ? step === 'review'
                    ? 'Считаем'
                    : 'Проверяем'
                  : step === 'review'
                    ? 'Подтвердить и рассчитать'
                    : step === 'intro'
                      ? 'Начать расчёт'
                      : 'Дальше'}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
