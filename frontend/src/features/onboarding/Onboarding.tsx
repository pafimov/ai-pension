import { useEffect, useRef, useState } from 'react';
import { api } from '../../shared/api/client';
import type { OnboardingPreview, Session } from '../../shared/api/client';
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
import { IntroStory } from './IntroStories';
import type { Story } from './IntroStories';
import { QuestionFields } from './QuestionFields';
import { Review } from './Review';
import { Result } from './Result';
import { SaveGoalPanel } from './SaveGoalPanel';

type Step = Story | Question | 'review' | 'result';
const storyTitles = {
  quiz: 'Сколько в среднем платит Соцфонд?',
  sources: 'У пенсии может быть два источника',
  morning: 'Понедельник, десять утра',
};

const stories: Story[] = ['quiz', 'sources', 'morning'];
const flow: Step[] = [...stories, ...questionOrder, 'review', 'result'];

function isStory(step: Step): step is Story {
  return step === 'quiz' || step === 'sources' || step === 'morning';
}

function budgetError(value: string, budget: string) {
  const contribution = decimalAmount(value);
  return contribution && exceedsAmount(contribution, budget)
    ? `Укажи взнос до ${formatMoney(budget)}.`
    : '';
}

function validate(step: Question, answers: Answers, budget: string) {
  if (step === 'start') {
    const { current, last } = monthBounds();
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(answers.start) &&
      answers.start >= current &&
      answers.start <= last
      ? ''
      : 'Укажи месяц в формате ГГГГ-ММ. Подойдёт текущий месяц или любой из следующих 1200.';
  }
  if (step === 'duration') {
    const duration = Number(answers.duration);
    return /^\d{1,4}$/.test(answers.duration) && duration >= 1 && duration <= 1200
      ? ''
      : 'Укажи срок от 1 до 1200 месяцев.';
  }
  if (step === 'savings' && answers.hasSavings !== 'yes') {
    return answers.hasSavings === 'no' ? '' : 'Выбери, есть ли накопления.';
  }
  const amount = decimalAmount(answers[step]);
  if (amount === null) return 'Укажи сумму от 0 ₽. После запятой можно ввести до двух цифр.';
  if ((step === 'target' || step === 'savings') && amount === '0.00')
    return 'Укажи сумму больше нуля.';
  return step === 'contribution' ? budgetError(amount, budget) : '';
}

function heading(step: Step) {
  if (step === 'review') return 'Проверь свой план';
  if (step === 'result') return 'Твой пенсионный план';
  return isStory(step) ? storyTitles[step] : questions[step].title;
}

export function Onboarding({
  active,
  session,
  onLogin,
  onExit,
  onAccount,
}: {
  active: boolean;
  session: Session | null;
  onLogin: (session: Session) => void;
  onExit: () => void;
  onAccount: () => void;
}) {
  const [step, setStep] = useState<Step>('quiz');
  const [answer, setAnswer] = useState('');
  const [answers, setAnswers] = useState(emptyAnswers);
  const [editing, setEditing] = useState<{ answers: Answers; budget: string } | null>(null);
  const [budget, setBudget] = useState('0.00');
  const [result, setResult] = useState<OnboardingPreview | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (active) {
      titleRef.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [active, step]);

  const story = isStory(step);
  const question = !story && step !== 'review' && step !== 'result';
  const position = flow.indexOf(step);
  const progress = story ? position + 1 : position - stories.length + 1;
  const total = story ? stories.length : questionOrder.length + 1;
  const fieldError =
    step === 'contribution' ? budgetError(answers.contribution, budget) || error : error;

  function go(next: Step) {
    setError('');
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
    setAnswers({ ...answers, [field]: value });
    setError('');
  }

  function edit(field: Question) {
    setEditing({ answers, budget });
    go(field);
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const following = flow[position + 1];
    if (story) {
      if (following && (step !== 'quiz' || answer)) go(following);
      return;
    }
    const errorMessage = question ? validate(step, answers, budget) : '';
    if (errorMessage) {
      setError(errorMessage);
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
      setError('');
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
      } catch {
        setError(
          step === 'review'
            ? 'Не удалось рассчитать план. Проверь месяц начала выплат и попробуй ещё раз.'
            : 'Не удалось проверить бюджет. Попробуй ещё раз.',
        );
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
    setSaveOpen(false);
    titleRef.current?.focus();
  }

  return (
    <section className="journey" aria-labelledby="journey-title">
      {step !== 'result' && (
        <div className="journey-progress">
          <span>{story ? 'Знакомство' : 'Твой план'}</span>
          <span>{`${String(progress)} из ${String(total)}`}</span>
          <progress aria-label={story ? 'Знакомство' : 'Твой план'} value={progress} max={total} />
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
              <div className="step-actions">
                <button type="button" className="secondary" onClick={goBack}>
                  Изменить параметры
                </button>
                <button type="button" onClick={openSave}>
                  Сохранить цель
                </button>
              </div>
            )}
            <SaveGoalPanel
              open={saveOpen}
              session={session}
              onLogin={onLogin}
              onAccount={onAccount}
              onClose={closeSave}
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
            <fieldset className="step-fields" disabled={busy}>
              <legend className="visually-hidden">{heading(step)}</legend>
              {story && <IntroStory step={step} choice={answer} onChoice={setAnswer} />}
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
            <div className="step-actions">
              <button type="button" className="secondary" onClick={goBack} disabled={busy}>
                <span aria-hidden="true">←</span> Назад
              </button>
              <button type="submit" disabled={busy || (step === 'quiz' && !answer)}>
                {busy
                  ? step === 'review'
                    ? 'Считаем'
                    : 'Проверяем'
                  : step === 'review'
                    ? 'Подтвердить и рассчитать'
                    : step === 'morning'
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
