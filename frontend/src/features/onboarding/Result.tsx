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
  onGuide,
}: {
  answers: Answers;
  result: OnboardingPreview;
  actions: ReactNode;
  onTryRequiredContribution: (() => void) | null;
  onGuide: () => void;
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
      <section className="result-investments" aria-labelledby="result-investments-title">
        <h2 id="result-investments-title">Как устроены накопления и выплаты</h2>
        <div className="result-investment-steps">
          <div>
            <h3>ОФЗ на ИИС-3</h3>
            <p>
              В этом варианте вы пополняете индивидуальный инвестиционный счёт (ИИС-3) и покупаете
              ОФЗ, облигации государства. Проценты по облигациям поступают на счёт. В конце срока
              государство возвращает сумму по условиям выпуска. Пока копите, эти деньги можно снова
              вкладывать в ОФЗ.
            </p>
          </div>
          <div>
            <h3>Инфляция + 0%</h3>
            <p>
              У ОФЗ-ИН сумму, которую вернут в конце срока, пересчитывают по официальной инфляции. В
              расчёте мы предполагаем, что вложения после налогов и комиссий ровно покрывают рост
              цен. Поэтому мы показываем взносы, накопления и пенсию в сегодняшних рублях.
            </p>
          </div>
          <div>
            <h3>Выплаты из накоплений</h3>
            <p>
              Для вывода денег с ИИС-3 обычно нужно закрыть счёт. Чтобы сохранить вычеты, проверьте
              минимальный срок по вашему счёту. Когда деньги доступны, их можно постепенно тратить
              по плану выплат.
            </p>
          </div>
        </div>
        <p className="result-investment-note">
          В этом сценарии фактические взносы и выплаты растут вместе с ценами. Так на них можно
          купить столько же, сколько сегодня. Доход по конкретным облигациям зависит от цены
          покупки, сроков, налогов и комиссий.
        </p>
        <button type="button" className="text-button guide-link" onClick={onGuide}>
          Налоги и ИИС-3
        </button>
      </section>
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
      </details>
    </div>
  );
}
