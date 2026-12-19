import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import type { GoalSaveInput, OnboardingPreview, Session } from '../../shared/api/client';
import {
  answersFromPlan,
  decimalAmount,
  durationMonths,
  exceedsAmount,
  formatMoney,
  monthBounds,
} from './answers';
import type { Answers, Field, FormStep, JourneySeed } from './answers';
import { GoalFields, SavingsFields } from './QuestionFields';
import type { FieldError } from './QuestionFields';
import { Review } from './Review';
import { Result } from './Result';
import { SaveGoalPanel } from './SaveGoalPanel';
import { usePlanSave } from './usePlanSave';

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
  seed,
  seedOwner,
  onLogin,
  onSaved,
  onExit,
  onAccount,
  onGuide,
}: {
  active: boolean;
  session: Session | null;
  seed: JourneySeed | null;
  seedOwner: string | null;
  onLogin: (session: Session) => void;
  onSaved: () => void;
  onExit: () => void;
  onAccount: () => void;
  onGuide: () => void;
}) {
  const [step, setStep] = useState<Step>(() => {
    if (seed?.kind === 'saved') return 'result';
    return seed?.contribution === undefined ? 'goal' : 'savings';
  });
  const [answers, setAnswers] = useState(() => answersFromPlan(seed));
  const [editing, setEditing] = useState<EditSnapshot | null>(null);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [budget, setBudget] = useState<string | null>(null);
  const [result, setResult] = useState<OnboardingPreview | null>(() =>
    seed?.kind === 'saved' ? seed.plan.estimate : null,
  );
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [error, setError] = useState<ErrorNotice | null>(null);
  const [busy, setBusy] = useState<BudgetMode | null>(null);
  const running = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const fieldsRef = useRef<HTMLFieldSetElement>(null);
  const requestErrorRef = useRef<HTMLParagraphElement>(null);
  const continueButtonRef = useRef<HTMLButtonElement>(null);
  const restoreSaveFocus = useRef(false);
  const continueAfterSave = useRef(false);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const restoreEditFocus = useRef(false);
  const editFocus = useRef<Field | null>(null);
  const {
    state: saveState,
    setState: setSaveState,
    save,
  } = usePlanSave(seed?.kind === 'saved', onSaved);

  useEffect(() => {
    if (active) {
      window.scrollTo(0, 0);
      const field = editFocus.current;
      editFocus.current = null;
      const input = field
        ? fieldsRef.current?.querySelector<HTMLInputElement>(`[data-answer="${field}"]`)
        : null;
      if (step === 'result' && restoreEditFocus.current) {
        restoreEditFocus.current = false;
        editButtonRef.current?.focus({ preventScroll: true });
      } else if (input) input.focus();
      else titleRef.current?.focus({ preventScroll: true });
    }
  }, [active, result, step]);

  useEffect(() => {
    if (!active || !error) return;
    if (error.field === null) {
      requestErrorRef.current?.focus();
    } else {
      fieldsRef.current?.querySelector<HTMLInputElement>(`[data-answer="${error.field}"]`)?.focus();
    }
  }, [active, error]);

  useEffect(() => {
    if (saveState.kind === 'idle' && restoreSaveFocus.current) {
      restoreSaveFocus.current = false;
      continueButtonRef.current?.focus();
    }
  }, [saveState.kind]);

  useEffect(() => {
    if (!active) continueAfterSave.current = false;
    if (saveState.kind === 'saved' && continueAfterSave.current) {
      continueAfterSave.current = false;
      onAccount();
    }
  }, [active, onAccount, saveState.kind]);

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
      restoreEditFocus.current = true;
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

  function edit(field?: Field) {
    continueAfterSave.current = false;
    setEditing({ answers, budgetOpen, budget });
    editFocus.current = field ?? null;
    go('goal');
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

  async function calculate(candidate: Answers, acceptProjectedIncome = false) {
    if (running.current) return;
    continueAfterSave.current = false;
    const goalError = validateGoal(candidate);
    if (goalError) {
      setStep('goal');
      setError(goalError);
      return;
    }
    const savingsError = validateAmounts(candidate, ['savings', 'contribution']);
    if (savingsError) {
      setStep('savings');
      setError(savingsError);
      return;
    }
    const useBudget = budgetOpen && Boolean(candidate.income.trim() || candidate.expenses.trim());
    if (useBudget) {
      const budgetError = validateAmounts(candidate, ['income', 'expenses']);
      if (budgetError) {
        setStep('savings');
        setError(budgetError);
        return;
      }
    }

    const months = durationMonths(candidate);
    if (months === null) return;
    const normalized = normalizedAmounts(candidate);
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
        inflation_scenario: 'cbr-2026-12-18' as const,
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
      if (acceptProjectedIncome && preview.capital_shortfall !== '0.00') {
        setError({
          field: null,
          text: 'Оценка изменилась. Сверьте параметры плана и пересчитайте его.',
        });
        return;
      }
      const account = session ?? (await api.session().catch(() => null));
      setAnswers(normalized);
      setResult(preview);
      setEditing(null);
      go('result');
      if (account?.user && (!seedOwner || seedOwner === account.user.username)) {
        if (session === null) onLogin(account);
        await save(savePayload(normalized, months, preview), account.user.username);
      } else {
        setSaveState({ kind: 'idle' });
      }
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
    await calculate(answers);
  }

  function closeSave() {
    continueAfterSave.current = false;
    restoreSaveFocus.current = true;
    setSaveState({ kind: 'idle' });
  }

  const fieldError = error?.field ? error : null;
  const commonFields = { answers, error: fieldError, onChange: change };
  const payoutMonths = durationMonths(answers);
  const saveInput =
    result && payoutMonths !== null ? savePayload(answers, payoutMonths, result) : null;
  const saveBlocked = saveState.kind === 'login' || saveState.kind === 'saving' || busy !== null;
  const recalculating = busy === 'preview' && saveState.kind !== 'saving';
  const requestError =
    error?.field === null ? (
      <p className="feedback" role="alert" ref={requestErrorRef} tabIndex={-1}>
        {error.text}
      </p>
    ) : null;

  function requestSave() {
    if (!saveInput) return;
    const user = session?.user?.username;
    if (user && (!seedOwner || user === seedOwner)) {
      void save(saveInput, user);
    } else {
      setSaveState(seedOwner ? { kind: 'login', user: seedOwner } : { kind: 'login' });
    }
  }

  function signInForSave(next: Session) {
    if (!saveInput || !next.user) return;
    const owner = seedOwner ?? (saveState.kind === 'login' ? saveState.user : undefined);
    if (owner && next.user.username !== owner) {
      setSaveState({
        kind: 'login',
        user: owner,
        error: 'Для сохранения войдите под той же учётной записью.',
      });
      return;
    }
    onLogin(next);
    void save(saveInput, next.user.username);
  }

  const hasShortfall = result !== null && result.capital_shortfall !== '0.00';
  const outdatedSavedEstimate =
    seed?.kind === 'saved' && seed.plan.estimate === result && seed.plan.status === 'update_needed';
  const projectedIncome = decimalAmount(result?.projected_monthly_income ?? '');
  const canAcceptIncome =
    hasShortfall &&
    !outdatedSavedEstimate &&
    projectedIncome !== null &&
    projectedIncome !== '0.00';
  const startsNow = result !== null && result.months_to_payout === 0;
  const requiredContribution = result?.required_monthly_contribution ?? null;
  const canTryRequiredContribution =
    hasShortfall &&
    !startsNow &&
    requiredContribution !== null &&
    requiredContribution !== '0.00' &&
    decimalAmount(requiredContribution) !== null &&
    (result.monthly_budget === null || !exceedsAmount(requiredContribution, result.monthly_budget));
  const title = editing ? 'Изменить параметры' : titles[step];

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
              {!editing && (
                <>
                  <span>{`Шаг ${step === 'goal' ? '1' : '2'} из 2`}</span>
                  <progress aria-label="Шаги до расчёта" value={step === 'goal' ? 1 : 2} max={2} />
                </>
              )}
            </div>
          </>
        )}
        <h1 id="journey-title" tabIndex={-1} ref={titleRef}>
          {title}
        </h1>
        {step === 'goal' && !editing && (
          <p className="step-description">
            {seed?.kind === 'review' && seed.inputs.money_basis === 'future'
              ? 'Прежняя цель была в будущих рублях. Укажите подходящую сумму в сегодняшних рублях.'
              : 'Выберите размер личной пенсии и срок выплат из своих накоплений.'}
          </p>
        )}
        {step === 'savings' && !editing && (
          <p className="step-description">
            Достаточно указать накопленную сумму и посильный взнос.
          </p>
        )}
      </header>
      {step === 'result' && result && payoutMonths !== null ? (
        <>
          {requestError}
          {recalculating && <p role="status">Пересчитываем план</p>}
          <Result
            answers={answers}
            result={result}
            selectedMonth={selectedMonth}
            onSelectMonth={setSelectedMonth}
            onGuide={onGuide}
            editAction={
              <button
                type="button"
                className="secondary"
                ref={editButtonRef}
                disabled={saveBlocked}
                onClick={() => {
                  edit();
                }}
              >
                Изменить параметры
              </button>
            }
            onAcceptProjectedIncome={
              canAcceptIncome && !saveBlocked
                ? () => {
                    void calculate({ ...answers, target: projectedIncome }, true);
                  }
                : null
            }
            onTryRequiredContribution={
              canTryRequiredContribution && !saveBlocked
                ? () => {
                    edit('contribution');
                    change('contribution', requiredContribution);
                  }
                : null
            }
            accountAction={
              <SaveGoalPanel
                state={saveState}
                busy={busy !== null}
                continueButtonRef={continueButtonRef}
                onContinue={() => {
                  continueAfterSave.current = true;
                  requestSave();
                }}
                onLogin={signInForSave}
                onAccount={onAccount}
                onClose={closeSave}
                onRetry={requestSave}
                onReview={() => {
                  edit();
                }}
              />
            }
          />
        </>
      ) : (
        <form className="journey-form" noValidate onSubmit={(event) => void submit(event)}>
          <div className="journey-body">
            <fieldset
              className={editing ? 'plan-fields plan-fields-edit' : 'plan-fields'}
              ref={fieldsRef}
              disabled={busy !== null}
            >
              <legend className="visually-hidden">{title}</legend>
              {(step === 'goal' || editing) && (
                <div className="plan-step">
                  {editing && <h2>Шаг 1. {titles.goal}</h2>}
                  <GoalFields {...commonFields} onDuration={changeDuration} />
                </div>
              )}
              {(step === 'savings' || editing) && (
                <div className="plan-step">
                  {editing && <h2>Шаг 2. {titles.savings}</h2>}
                  <SavingsFields
                    {...commonFields}
                    budgetOpen={budgetOpen}
                    onBudgetOpen={changeBudgetOpen}
                    onCheckBudget={() => void checkBudget()}
                    budget={budget}
                    checking={busy === 'budget'}
                    locked={busy !== null}
                  />
                </div>
              )}
              {requestError}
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
            {!editing && <Review answers={answers} />}
          </div>
        </form>
      )}
    </section>
  );
}

function savePayload(answers: Answers, months: number, preview: OnboardingPreview): GoalSaveInput {
  return {
    monthly_income: answers.target,
    money_basis: 'today',
    payout_start: `${answers.start}-01`,
    payout_months: months,
    initial_capital: answers.savings,
    monthly_contribution: answers.contribution,
    as_of: preview.as_of,
    estimate_version: preview.estimate_version,
    inflation_scenario: preview.inflation_scenario ?? null,
  };
}
