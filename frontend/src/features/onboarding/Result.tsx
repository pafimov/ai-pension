import { durationMonths, exceedsAmount, formatDuration, formatMoney, formatMonth } from './answers';
import type { Answers } from './answers';
import type { OnboardingPreview } from '../../shared/api/client';
import type { ReactNode } from 'react';
import { MoneyPath } from './MoneyPath';

export function Result({
  answers,
  result,
  actions,
  onTryRequiredContribution,
}: {
  answers: Answers;
  result: OnboardingPreview;
  actions: ReactNode;
  onTryRequiredContribution: (() => void) | null;
}) {
  const required = result.required_monthly_contribution;
  const beyondBudget =
    result.monthly_budget !== null &&
    required !== null &&
    exceedsAmount(required, result.monthly_budget);
  const hasShortfall = result.capital_shortfall !== '0.00';
  const payoutStartsNow = result.months_to_payout === 0;
  const months = durationMonths(answers);
  const payoutPeriod = months === null ? '' : formatDuration(months);

  let adjustment = 'Можно пересмотреть сумму или дату начала выплат.';
  if (!payoutStartsNow && beyondBudget && result.monthly_budget !== null) {
    adjustment = `Нужный взнос выше указанного свободного бюджета (${formatMoney(result.monthly_budget)} в месяц). Можно проверить более поздний срок или другую цель.`;
  } else if (!payoutStartsNow && required !== null) {
    adjustment = `Для достижения цели при этих условиях нужен взнос ${formatMoney(required)} в месяц.`;
  }

  return (
    <div className="result-overview">
      <div className="result-hero">
        <div>
          <p>Личная пенсия из накоплений в месяц</p>
          <strong className="result-hero-value">
            {formatMoney(result.projected_monthly_income)}
          </strong>
          <p className="estimate-basis">
            В сегодняшних рублях. Предполагаем, что доход от вложений после налогов и комиссий ровно
            покрывает рост цен.
          </p>
        </div>
        <dl className="result-comparison">
          <div>
            <dt>Ваша цель</dt>
            <dd>{formatMoney(answers.target)}</dd>
          </div>
          {result.monthly_income_shortfall !== '0.00' && (
            <div>
              <dt>Не хватает в месяц</dt>
              <dd>{formatMoney(result.monthly_income_shortfall)}</dd>
            </div>
          )}
        </dl>
      </div>
      <dl className="result-timeline">
        <div>
          <dt>Период накоплений</dt>
          <dd>
            {payoutStartsNow
              ? 'Выплаты начинаются сейчас'
              : formatDuration(result.months_to_payout)}
          </dd>
        </div>
        <div>
          <dt>Начало выплат</dt>
          <dd>{formatMonth(answers.start)}</dd>
        </div>
        <div>
          <dt>Период выплат</dt>
          <dd>{payoutPeriod}</dd>
        </div>
      </dl>
      {!hasShortfall ? (
        <p className="result-note result-note-covered">
          По расчёту накоплений хватит для выплат в указанном размере и на выбранный срок.
        </p>
      ) : (
        <div className="result-note">
          <p>
            <strong>
              {payoutStartsNow ? 'Нужно добавить сейчас' : 'К началу выплат не хватает'}{' '}
              <span className="result-amount">{formatMoney(result.capital_shortfall)}</span>.
            </strong>{' '}
            {adjustment}
          </p>
          {onTryRequiredContribution && required !== null && (
            <button type="button" className="action" onClick={onTryRequiredContribution}>
              Проверить со взносом {formatMoney(required)}
            </button>
          )}
        </div>
      )}
      {payoutStartsNow && (
        <p className="step-description">
          Выплаты начинаются в этом месяце. В расчёт входят только стартовые накопления.
        </p>
      )}
      <MoneyPath result={result} answers={answers} />
      {actions}
      <div className="result-progress">
        <div className="result-progress-label">
          <span>Капитал к началу выплат</span>
          <strong>{result.capital_progress_percent}% от цели</strong>
        </div>
        <progress
          aria-label="Доля прогнозного капитала от необходимого"
          value={result.capital_progress_percent}
          max={100}
        />
        <dl className="result-metrics">
          <div>
            <dt>Накопится</dt>
            <dd>{formatMoney(result.projected_capital)}</dd>
          </div>
          <div>
            <dt>Нужно для цели</dt>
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
      </div>
      <p className="plan-assumptions">
        Государственную пенсию и возможный возврат налогов можно оценить отдельно.
      </p>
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
              {formatMoney(answers.target)} × {months} мес. = {formatMoney(result.required_capital)}
            </dd>
          </div>
        </dl>
        <p>Делим накопленный капитал на число выплат. Сумму выплаты округляем вниз до копейки.</p>
        <p>
          Это сценарий «инфляция + 0%». Доход от вложений после налогов и комиссий каждый месяц
          ровно компенсирует рост цен. При подорожании фактические взносы и выплаты растут вместе с
          ценами, чтобы на них можно было купить столько же, сколько сегодня.
        </p>
      </details>
    </div>
  );
}
