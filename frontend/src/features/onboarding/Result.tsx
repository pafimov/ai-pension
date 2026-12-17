import { formatMoney, formatMonth, exceedsAmount } from './answers';
import type { Answers } from './answers';
import type { OnboardingPreview } from '../../shared/api/client';

export function Result({ answers, result }: { answers: Answers; result: OnboardingPreview }) {
  const required = result.required_monthly_contribution;
  const beyondBudget = required !== null && exceedsAmount(required, result.monthly_budget);
  const hasShortfall = result.capital_shortfall !== '0.00';
  const payoutStartsNow = result.months_to_payout === 0;
  let adjustment = 'Если начать выплаты позже, появится время накопить.';
  if (!payoutStartsNow && result.monthly_budget === '0.00' && result.projected_capital === '0.00') {
    adjustment = 'Сейчас после расходов нет денег на взнос. Проверьте доход и расходы в плане.';
  } else if (beyondBudget) {
    adjustment = `Нужный взнос выше остатка после расходов (${formatMoney(result.monthly_budget)} в месяц). Попробуйте начать выплаты позже или снизить цель.`;
  } else if (required !== null) {
    adjustment = `Попробуйте увеличить взнос до ${formatMoney(required)} в месяц или начать выплаты позже.`;
  }
  return (
    <>
      <p className="step-description">
        Начало выплат {formatMonth(answers.start)}. Срок {answers.duration} мес.
      </p>
      <div className="result-hero">
        <p>Ориентир выплаты из накоплений в месяц</p>
        <strong>{formatMoney(result.projected_monthly_income)}</strong>
        <span>
          Ваша цель {formatMoney(answers.target)} в месяц. С каждой выплатой капитал уменьшается.
        </span>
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
        {!payoutStartsNow && required !== null && (
          <>
            <div>
              <dt>Ваш взнос в месяц</dt>
              <dd>{formatMoney(answers.contribution)}</dd>
            </div>
            <div>
              <dt>Взнос в месяц для цели</dt>
              <dd>{formatMoney(required)}</dd>
            </div>
          </>
        )}
      </dl>
      {!hasShortfall ? (
        <p className="result-note result-note-covered">
          {payoutStartsNow
            ? 'Стартовых накоплений хватает для цели.'
            : 'Накоплений и выбранного взноса хватает для цели.'}
        </p>
      ) : (
        <p className="result-note">
          <strong>
            {payoutStartsNow ? 'Нужно добавить сейчас' : 'К началу выплат не хватает'}{' '}
            <span className="result-amount">{formatMoney(result.capital_shortfall)}</span>.
          </strong>{' '}
          {adjustment}
        </p>
      )}
      {payoutStartsNow && (
        <p className="step-description">
          Выплаты начинаются в этом месяце. В расчёт входят только стартовые накопления.
        </p>
      )}
      <details className="calculation-note">
        <summary>Как это рассчитано</summary>
        <dl className="result-formulas">
          <div>
            <dt>Что накопится</dt>
            <dd>
              {payoutStartsNow ? (
                formatMoney(result.projected_capital)
              ) : (
                <>
                  {formatMoney(answers.savings)} + {formatMoney(answers.contribution)} ×{' '}
                  {result.months_to_payout} мес. = {formatMoney(result.projected_capital)}
                </>
              )}
            </dd>
          </div>
          <div>
            <dt>Сколько нужно для цели</dt>
            <dd>
              {formatMoney(answers.target)} × {answers.duration} мес. ={' '}
              {formatMoney(result.required_capital)}
            </dd>
          </div>
        </dl>
        <p>Делим накопленный капитал на число выплат. Сумму выплаты округляем вниз до копейки.</p>
      </details>
      <p className="plan-assumptions">
        Ориентир при доходности 0%, без учёта инфляции, налогов на инвестиции, вычетов и выплат СФР.
      </p>
    </>
  );
}
