import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import type { OnboardingPreview, Session } from '../../shared/api/client';
import { useGoalRequestKey } from '../goals/useGoalRequestKey';
import {
  decimalAmount,
  durationMonths,
  emptyAnswers,
  exampleAnswers,
  exceedsAmount,
  formatMoney,
  monthBounds,
} from './answers';
import type { Answers, Field, FormStep } from './answers';
import { GoalFields, SavingsFields } from './QuestionFields';
import type { FieldError } from './QuestionFields';
import { Review } from './Review';
import { Result } from './Result';
import { SaveGoalPanel } from './SaveGoalPanel';

type Step = FormStep | 'result';
type ErrorNotice = FieldError | { field: null; text: string };
type BudgetMode = 'budget' | 'preview';
type EditSnapshot = { answers: Answers; budgetOpen: boolean; budget: string | null };

const titles: Record<Step, string> = {
  goal: 'Какую пенсию хотите получать?',
  savings: 'Ваши накопления и взнос',
  result: 'Ваш план',
};

function validateGoal(answers: Answers): FieldError | null {
  const amount = decimalAmount(answers.target);
  if (!amount || amount === '0.00')
    return { field: 'target', text: 'Укажите сумму больше нуля с точностью до копейки.' };
  const { current, last } = monthBounds();
  if (
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(answers.start) ||
    answers.start < current ||
    answers.start > last
  ) {
    return { field: 'start', text: 'Укажите текущий месяц или дату в пределах ближайших 100 лет.' };
  }
  if (durationMonths(answers) === null) {
    return {
      field: 'duration',
      text:
        answers.durationUnit === 'years'
          ? 'Укажите срок от 1 до 100 лет.'
          : 'Укажите срок от 1 до 1200 месяцев.',
    };
  }
  return null;
}

function validateAmounts(answers: Answers, fields: readonly Field[]): FieldError | null {
  for (const field of fields) {
    if (decimalAmount(answers[field]) === null) {
      return { field, text: 'Укажите сумму от 0 ₽ с точностью до копейки.' };
    }
  }
  return null;
}

function normalizedAmounts(answers: Answers): Answers {
  return {
    ...answers,
    target: decimalAmount(answers.target) ?? answers.target,
    savings: decimalAmount(answers.savings) ?? answers.savings,
    contribution: decimalAmount(answers.contribution) ?? answers.contribution,
    income: decimalAmount(answers.income) ?? answers.income,
    expenses: decimalAmount(answers.expenses) ?? answers.expenses,
  };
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
  const [step, setStep] = useState<Step>('goal');
  const [answers, setAnswers] = useState<Answers>(emptyAnswers);
  const [editing, setEditing] = useState<EditSnapshot | null>(null);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [budget, setBudget] = useState<string | null>(null);
  const [result, setResult] = useState<OnboardingPreview | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [error, setError] = useState<ErrorNotice | null>(null);
  const [busy, setBusy] = useState<BudgetMode | null>(null);
  const running = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const fieldsRef = useRef<HTMLFieldSetElement>(null);
  const requestErrorRef = useRef<HTMLParagraphElement>(null);
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  const restoreSaveFocus = useRef(false);
  const editFocus = useRef<Field | null>(null);
  const { keyForGoal, finish } = useGoalRequestKey();

  useEffect(() => {
    if (active) {
      window.scrollTo(0, 0);
      const field = editFocus.current;
      editFocus.current = null;
      const input = field
        ? fieldsRef.current?.querySelector<HTMLInputElement>(`[data-answer="${field}"]`)
        : null;
      if (input) input.focus();
      else titleRef.current?.focus({ preventScroll: true });
    }
  }, [active, step]);

  useEffect(() => {
    if (!active || !error) return;
    if (error.field === null) {
      requestErrorRef.current?.focus();
    } else {
      fieldsRef.current?.querySelector<HTMLInputElement>(`[data-answer="${error.field}"]`)?.focus();
    }
  }, [active, error]);

  useEffect(() => {
    if (!saveOpen && restoreSaveFocus.current) {
      restoreSaveFocus.current = false;
      saveButtonRef.current?.focus();
    }
  }, [saveOpen]);

  function go(next: Step) {
    setError(null);
    setStep(next);
  }

  function goBack() {
    if (editing) {
      setAnswers(editing.answers);
      setBudgetOpen(editing.budgetOpen);
      setBudget(editing.budget);
      setEditing(null);
      go('result');
    } else if (step === 'savings') {
      go('goal');
    } else {
      onExit();
    }
  }

  function change(field: Field, value: string) {
    setAnswers((current) => ({ ...current, [field]: value }));
    if (field === 'income' || field === 'expenses') setBudget(null);
    setError(null);
  }

  function changeDuration(value: string, unit: Answers['durationUnit']) {
    setAnswers((current) => ({ ...current, duration: value, durationUnit: unit }));
    setError(null);
  }

  function changeBudgetOpen(open: boolean) {
    if (open !== budgetOpen) {
      setBudgetOpen(open);
      setError(null);
    }
  }

  function edit(next: FormStep, field?: Field) {
    setEditing({ answers, budgetOpen, budget });
    setSaveOpen(false);
    editFocus.current = field ?? null;
    go(next);
  }

  async function reportFailure(cause: unknown, action: string) {
    const status = cause instanceof ApiError ? cause.status : null;
    if (status === 403) await api.session().catch(() => undefined);
    setError({
      field: null,
      text:
        status === 422
          ? 'Не удалось принять введённые данные. Проверьте ответы и попробуйте ещё раз.'
          : `Не удалось ${action}. Ответы остались в этой вкладке. Попробуйте ещё раз.`,
    });
  }

  async function checkBudget() {
    if (running.current) return;
    const invalid = validateAmounts(answers, ['income', 'expenses']);
    if (invalid) {
      setError(invalid);
      return;
    }
    const normalized = normalizedAmounts(answers);
    running.current = true;
    setBusy('budget');
    setError(null);
    try {
      const result = await api.budget({
        take_home_income: normalized.income,
        monthly_expenses: normalized.expenses,
      });
      setBudget(result.monthly_budget);
    } catch (cause) {
      await reportFailure(cause, 'проверить бюджет');
    } finally {
      running.current = false;
      setBusy(null);
    }
  }

  async function calculate() {
    if (running.current) return;
    const goalError = validateGoal(answers);
    if (goalError) {
      setStep('goal');
      setError(goalError);
      return;
    }
    const savingsError = validateAmounts(answers, ['savings', 'contribution']);
    if (savingsError) {
      setStep('savings');
      setError(savingsError);
      return;
    }
    const useBudget = budgetOpen && Boolean(answers.income.trim() || answers.expenses.trim());
    if (useBudget) {
      const budgetError = validateAmounts(answers, ['income', 'expenses']);
      if (budgetError) {
        setStep('savings');
        setError(budgetError);
        return;
      }
    }

    const months = durationMonths(answers);
    if (months === null) return;
    const normalized = normalizedAmounts(answers);
    running.current = true;
    setBusy('preview');
    setError(null);
    try {
      if (useBudget) {
        const balance =
          budget ??
          (
            await api.budget({
              take_home_income: normalized.income,
              monthly_expenses: normalized.expenses,
            })
          ).monthly_budget;
        setBudget(balance);
        if (exceedsAmount(normalized.contribution, balance)) {
          setStep('savings');
          setError({
            field: 'contribution',
            text: `Укажите взнос не больше ${formatMoney(balance)}.`,
          });
          return;
        }
      }
      const input = {
        confirmed: true as const,
        monthly_income: normalized.target,
        payout_start: `${normalized.start}-01`,
        payout_months: months,
        initial_capital: normalized.savings,
        monthly_contribution: normalized.contribution,
      };
      const preview = await api.preview(
        useBudget
          ? { ...input, take_home_income: normalized.income, monthly_expenses: normalized.expenses }
          : { ...input, contribution_mode: 'direct' },
      );
      setAnswers(normalized);
      setResult(preview);
      setEditing(null);
      setSaveOpen(false);
      go('result');
    } catch (cause) {
      await reportFailure(cause, 'рассчитать план');
    } finally {
      running.current = false;
      setBusy(null);
    }
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    if (step === 'goal' && !editing) {
      const invalid = validateGoal(answers);
      if (invalid) setError(invalid);
      else go('savings');
      return;
    }
    await calculate();
  }

  function closeSave() {
    restoreSaveFocus.current = true;
    setSaveOpen(false);
  }

  const fieldError = error?.field ? error : null;
  const commonFields = { answers, error: fieldError, onChange: change };
  const payoutMonths = durationMonths(answers);
  const hasShortfall = result !== null && result.capital_shortfall !== '0.00';
  const startsNow = result !== null && result.months_to_payout === 0;
  const requiredContribution = result?.required_monthly_contribution ?? null;
  const canTryRequiredContribution =
    hasShortfall &&
    !startsNow &&
    requiredContribution !== null &&
    requiredContribution !== '0.00' &&
    decimalAmount(requiredContribution) !== null &&
    (result.monthly_budget === null || !exceedsAmount(requiredContribution, result.monthly_budget));
  const saveAction = (
    <button
      type="button"
      className={hasShortfall ? 'secondary' : 'action'}
      ref={saveButtonRef}
      onClick={() => {
        setSaveOpen(true);
      }}
    >
      Сохранить цель
    </button>
  );
  const changeFundsAction = (
    <button
      type="button"
      className={hasShortfall && !canTryRequiredContribution ? 'action' : 'secondary'}
      onClick={() => {
        edit('savings', startsNow ? 'savings' : 'contribution');
      }}
    >
      {startsNow ? 'Изменить накопления' : 'Изменить взнос'}
    </button>
  );

  return (
    <section className="journey" aria-labelledby="journey-title">
      <header className="journey-header">
        {step !== 'result' && (
          <>
            <div className="journey-progress">
              <button
                type="button"
                className="text-button journey-back"
                onClick={goBack}
                disabled={busy !== null}
              >
                <span aria-hidden="true">←</span> {editing ? 'К расчёту' : 'Назад'}
              </button>
              <span>{editing ? 'Изменение плана' : `Шаг ${step === 'goal' ? '1' : '2'} из 2`}</span>
              {!editing && (
                <progress aria-label="Шаги до расчёта" value={step === 'goal' ? 1 : 2} max={2} />
              )}
            </div>
          </>
        )}
        <h1 id="journey-title" tabIndex={-1} ref={titleRef}>
          {titles[step]}
        </h1>
        {step === 'goal' && (
          <p className="step-description">
            Выберите размер личной пенсии и срок выплат из своих накоплений.
          </p>
        )}
        {step === 'savings' && (
          <p className="step-description">
            Достаточно указать накопленную сумму и посильный взнос.
          </p>
        )}
      </header>
      {step === 'result' && result && payoutMonths !== null ? (
        <>
          <Result
            answers={answers}
            result={result}
            onTryRequiredContribution={
              canTryRequiredContribution && !saveOpen
                ? () => {
                    edit('savings', 'contribution');
                    change('contribution', requiredContribution);
                  }
                : null
            }
            actions={
              !saveOpen && (
                <div className="result-actions">
                  {hasShortfall ? (
                    <>
                      {changeFundsAction}
                      {saveAction}
                    </>
                  ) : (
                    <>
                      {saveAction}
                      {changeFundsAction}
                    </>
                  )}
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      edit('goal');
                    }}
                  >
                    Изменить цель и срок
                  </button>
                  <button type="button" className="text-button" onClick={onGuide}>
                    Налоги и ИИС-3
                  </button>
                </div>
              )
            }
          />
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
              payout_months: payoutMonths,
              initial_capital: answers.savings,
              monthly_contribution: answers.contribution,
            }}
          />
        </>
      ) : (
        <form className="journey-form" noValidate onSubmit={(event) => void submit(event)}>
          <div className="journey-body">
            <fieldset className="plan-fields" ref={fieldsRef} disabled={busy !== null}>
              <legend className="visually-hidden">{titles[step]}</legend>
              {step === 'goal' && (
                <>
                  {!editing && (
                    <button
                      type="button"
                      className="text-button fill-example"
                      onClick={() => {
                        setAnswers(exampleAnswers());
                        setBudgetOpen(false);
                        setBudget(null);
                        setError(null);
                      }}
                    >
                      Заполнить пример
                    </button>
                  )}
                  <GoalFields {...commonFields} onDuration={changeDuration} />
                </>
              )}
              {step === 'savings' && (
                <SavingsFields
                  {...commonFields}
                  budgetOpen={budgetOpen}
                  onBudgetOpen={changeBudgetOpen}
                  onCheckBudget={() => void checkBudget()}
                  budget={budget}
                  checking={busy === 'budget'}
                  locked={busy !== null}
                />
              )}
              {error?.field === null && (
                <p className="feedback" role="alert" ref={requestErrorRef} tabIndex={-1}>
                  {error.text}
                </p>
              )}
              <div className="journey-actions">
                <button type="submit" className="action" disabled={busy !== null}>
                  {busy
                    ? 'Считаем'
                    : editing
                      ? 'Пересчитать план'
                      : step === 'goal'
                        ? 'Продолжить'
                        : 'Рассчитать план'}
                </button>
              </div>
            </fieldset>
            <Review answers={answers} />
          </div>
        </form>
      )}
    </section>
  );
}
