import { formatMoney, formatMonth, exceedsAmount } from './answers';
import type { Answers } from './answers';
import type { OnboardingPreview } from '../../shared/api/client';

export function Result({ answers, result }: { answers: Answers; result: OnboardingPreview }) {
  const required = result.required_monthly_contribution;
  const beyondBudget = required !== null && exceedsAmount(required, result.monthly_budget);
  return (
    <>
      <p className="step-description">
        Начало выплат {formatMonth(answers.start)}. Срок {answers.duration} мес.
      </p>
      <div className="result-hero">
        <p>Доход из твоих накоплений в месяц</p>
        <strong>{formatMoney(result.projected_monthly_income)}</strong>
        <span>Твоя цель {formatMoney(answers.target)} в месяц</span>
      </div>
      <dl className="result-metrics">
        <div>
          <dt>Капитал к началу выплат</dt>
          <dd>{formatMoney(result.projected_capital)}</dd>
        </div>
        <div>
          <dt>Капитал для цели</dt>
          <dd>{formatMoney(result.required_capital)}</dd>
        </div>
        <div>
          <dt>Твой взнос в месяц</dt>
          <dd>{formatMoney(answers.contribution)}</dd>
        </div>
        <div>
          <dt>Взнос в месяц для цели</dt>
          <dd>{required === null ? 'Нет времени на взносы' : formatMoney(required)}</dd>
        </div>
      </dl>
      {result.capital_shortfall === '0.00' ? (
        <p className="result-note">Накоплений и выбранного взноса хватает для цели.</p>
      ) : (
        <p className="result-note">
          До цели не хватает {formatMoney(result.capital_shortfall)} капитала.{' '}
          {beyondBudget
            ? `По твоему бюджету на взнос есть ${formatMoney(result.monthly_budget)} в месяц. Попробуй сдвинуть начало выплат или изменить цель.`
            : required === null
              ? 'Если сдвинуть начало выплат, появится время накопить.'
              : 'Можно изменить взнос, сумму цели или срок.'}
        </p>
      )}
      <details className="calculation-note">
        <summary>Как это рассчитано</summary>
        <p>
          К стартовым накоплениям прибавляем взнос за каждый месяц до начала выплат. Делим капитал
          на срок выплат и округляем ежемесячную сумму вниз до копейки. Расчёт ведётся в рублях без
          доходности, инфляции, налогов и страховой пенсии.
        </p>
      </details>
    </>
  );
}
