import { durationMonths, exceedsAmount, formatDuration, formatMoney, formatMonth } from './answers';
import type { Answers } from './answers';
import type { OnboardingPreview } from '../../shared/api/client';
import type { ReactNode } from 'react';
import { MoneyPath } from './MoneyPath';

export function Result({
  answers,
  result,
  editAction,
  accountAction,
  selectedMonth,
  onSelectMonth,
  onTryRequiredContribution,
  onAcceptProjectedIncome,
  onGuide,
}: {
  answers: Answers;
  result: OnboardingPreview;
  editAction: ReactNode;
  accountAction: ReactNode;
  selectedMonth: number | null;
  onSelectMonth: (month: number) => void;
  onTryRequiredContribution: (() => void) | null;
  onAcceptProjectedIncome: (() => void) | null;
  onGuide: () => void;
}) {
  const required = result.required_monthly_contribution;
  const beyondBudget =
    result.monthly_budget !== null &&
    required !== null &&
    exceedsAmount(required, result.monthly_budget);
  const hasShortfall = result.capital_shortfall !== '0.00';
  const payoutStartsNow = result.months_to_payout === 0;
  const hasFutureContributions = !payoutStartsNow && answers.contribution !== '0.00';
  const usesFixedContribution = result.inflation_scenario === 'cbr-2026-12-18';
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
        <div className="result-hero-heading">
          <div>
            <p className="result-payout-label">Личная пенсия из накоплений в месяц</p>
            <strong className="result-hero-value">
              {formatMoney(result.projected_monthly_income)}
            </strong>
            <p className="result-payout-unit">В сегодняшних рублях</p>
          </div>
          {editAction}
        </div>
        <dl className="result-facts">
          <div>
            <dt>Начало выплат</dt>
            <dd>{formatMonth(answers.start)}</dd>
          </div>
          <div>
            <dt>Период выплат</dt>
            <dd>{payoutPeriod}</dd>
          </div>
          <div>
            <dt>Период накоплений</dt>
            <dd>{payoutStartsNow ? 'Без накопления' : formatDuration(result.months_to_payout)}</dd>
          </div>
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
        <div className="result-payout-basis">
          <p>
            <strong>По плану выплаты растут вместе с ценами,</strong> чтобы сохранять покупательную
            способность.
          </p>
          {hasFutureContributions &&
            (usesFixedContribution ? (
              <p>
                <strong>Ежемесячный взнос остаётся фиксированным.</strong> Расчёт учитывает, что с
                ростом цен на тот же взнос можно купить меньше.
              </p>
            ) : (
              <p>В этой оценке взносы указаны в сегодняшних рублях и растут вместе с ценами.</p>
            ))}
          {usesFixedContribution && (
            <p className="result-payout-example">
              При инфляции 4% в год через 10 лет на <strong>{formatMoney('44400')}</strong> можно
              купить примерно столько же, сколько на <strong>{formatMoney('30000')}</strong>{' '}
              сегодня.
            </p>
          )}
        </div>
      </div>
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
          {(onTryRequiredContribution || onAcceptProjectedIncome) && (
            <div className="result-options">
              {onTryRequiredContribution && required !== null && (
                <button type="button" className="action" onClick={onTryRequiredContribution}>
                  <span>
                    Проверить со взносом{' '}
                    <span className="result-amount">{formatMoney(required)}</span>
                  </span>
                </button>
              )}
              {onAcceptProjectedIncome && (
                <button type="button" className="secondary" onClick={onAcceptProjectedIncome}>
                  Принять{' '}
                  <span className="result-amount">
                    {formatMoney(result.projected_monthly_income)}
                  </span>{' '}
                  в месяц
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {payoutStartsNow && (
        <p className="step-description">
          Выплаты начинаются в этом месяце. В расчёт входят только стартовые накопления.
        </p>
      )}
      <MoneyPath
        result={result}
        answers={answers}
        selectedMonth={selectedMonth}
        onSelectMonth={onSelectMonth}
      />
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
            <h3>Как ОФЗ-ИН защищают от роста цен</h3>
            <p>
              У ОФЗ-ИН сумму, которую вернут в конце срока, пересчитывают по официальной инфляции. В
              сценарии «инфляция + 0%» доход от вложений ровно покрывает рост цен и сохраняет
              покупательную способность накоплений.
            </p>
          </div>
          <div>
            <h3>ИИС-3 и вычет</h3>
            <p>
              За взносы на ИИС-3 можно вернуть часть уплаченного подоходного налога. Минимальный
              срок для льгот зависит от года открытия счёта. Если закрыть счёт раньше и забрать
              деньги, налоговые льготы теряются.
            </p>
          </div>
        </div>
        <button type="button" className="text-button guide-link" onClick={onGuide}>
          Налоги и ИИС-3
        </button>
      </section>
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
                  {formatMoney(answers.savings)} +{' '}
                  {formatMoney(result.money_path.total_contributions)}
                  {usesFixedContribution && ' после поправки на инфляцию'} ={' '}
                  {formatMoney(result.projected_capital)}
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
        {!payoutStartsNow &&
          (usesFixedContribution ? (
            <p>
              Вы вносите {formatMoney(answers.contribution)} в месяц. Сначала переводим каждый из{' '}
              {result.months_to_payout} взносов в сегодняшние рубли, затем складываем.
            </p>
          ) : (
            <p>
              Складываем {result.months_to_payout} взносов по {formatMoney(answers.contribution)} в
              сегодняшних рублях.
            </p>
          ))}
        <p>Делим накопленный капитал на число выплат.</p>
      </details>
      {accountAction}
    </div>
  );
}
