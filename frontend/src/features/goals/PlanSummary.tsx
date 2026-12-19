import type { SavedPlan } from '../../shared/api/client';
import { decimalAmount, formatDuration, formatMoney, formatMonth } from '../../shared/ui/amounts';
import type { JourneySeed } from '../onboarding/answers';
import { PlanChat } from './PlanChat';

const statusText: Record<SavedPlan['status'], string> = {
  covered: 'По оценке цель покрывается',
  shortfall: 'До цели не хватает',
  update_needed: 'Обновите оценку',
};

export function PlanSummary({
  plan,
  onPlan,
}: {
  plan: SavedPlan;
  onPlan: (seed: JourneySeed) => void;
}) {
  const { inputs, estimate } = plan;
  const payoutMonth = formatMonth(inputs.payout_start.slice(0, 7));
  const payoutPeriod = formatDuration(inputs.payout_months);
  const contribution = formatMoney(inputs.monthly_contribution);
  const payout = formatMoney(estimate.projected_monthly_income);
  const required = estimate.required_monthly_contribution;
  const projectedIncome = decimalAmount(estimate.projected_monthly_income);
  const canAcceptIncome =
    plan.status === 'shortfall' && projectedIncome !== null && projectedIncome !== '0.00';
  const canTryContribution =
    plan.next_step === 'check_required_contribution' &&
    required !== null &&
    decimalAmount(required) !== null;
  const changePlan = (contribution?: string) => {
    onPlan(
      contribution === undefined
        ? { kind: 'review', inputs }
        : { kind: 'review', inputs, contribution },
    );
  };

  let nextStep = 'Сверьте накопления, взнос и дату выплат. План обновится после расчёта.';
  if (canTryContribution) {
    nextStep = `При этих сроках для цели нужен взнос ${formatMoney(required)} в месяц.`;
  } else if (plan.next_step === 'follow_plan') {
    nextStep = plan.next_contribution_month
      ? 'Сохраните плановый взнос, чтобы выйти на выбранную выплату.'
      : 'По сохранённой оценке стартовых накоплений хватает на выбранный срок.';
  } else if (plan.status === 'shortfall') {
    nextStep =
      estimate.months_to_payout === 0
        ? `К началу выплат нужно добавить ${formatMoney(estimate.capital_shortfall)} к накоплениям.`
        : 'Проверьте, как на выплату повлияет другая дата или сумма цели.';
  }

  const contributionAnswer =
    plan.status === 'update_needed'
      ? 'Сверьте исходные данные, чтобы узнать, хватает ли взноса сейчас.'
      : plan.status === 'covered'
        ? `При взносе ${contribution} по оценке накоплений хватит на выбранную выплату.`
        : nextStep;

  return (
    <div className="cabinet-plan">
      <section className="card cabinet-forecast" aria-labelledby="cabinet-forecast-title">
        <p className={`cabinet-status cabinet-status-${plan.status}`}>{statusText[plan.status]}</p>
        <h2 id="cabinet-forecast-title">Прогноз личной пенсии</h2>
        <p className="cabinet-amount">
          <strong>{payout}</strong> <span>в месяц</span>
        </p>
        <dl>
          <div>
            <dt>Первая выплата</dt>
            <dd>{payoutMonth}</dd>
          </div>
          <div>
            <dt>Срок выплат</dt>
            <dd>{payoutPeriod}</dd>
          </div>
          <div>
            <dt>Ваша цель</dt>
            <dd>{formatMoney(inputs.monthly_income)} в месяц</dd>
          </div>
          {estimate.monthly_income_shortfall !== '0.00' && (
            <div>
              <dt>Не хватает по оценке</dt>
              <dd>{formatMoney(estimate.monthly_income_shortfall)} в месяц</dd>
            </div>
          )}
        </dl>
        <div className="cabinet-progress">
          <p>
            Капитал к началу выплат <strong>{estimate.capital_progress_percent}% от цели</strong>
          </p>
          <progress
            aria-label="Доля прогнозного капитала от необходимого"
            value={estimate.capital_progress_percent}
            max={100}
          />
        </div>
        <p className="muted">
          Оценка на {formatMonth(estimate.as_of.slice(0, 7))} по вашим параметрам, в сегодняшних
          рублях. Предполагаем, что доход после налогов и комиссий покрывает рост цен.{' '}
          {estimate.inflation_scenario === 'cbr-2026-12-18'
            ? 'В расчёте инфляция 4% в год, взнос фиксирован.'
            : 'По сохранённой оценке взнос растёт вместе с ценами.'}
        </p>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            onPlan({ kind: 'saved', plan });
          }}
        >
          Открыть расчёт
        </button>
      </section>

      <section className="card cabinet-next" aria-labelledby="cabinet-next-title">
        <h2 id="cabinet-next-title">Ближайший шаг</h2>
        <p className="cabinet-contribution">
          <span>
            {plan.next_contribution_month
              ? 'Ближайший плановый взнос'
              : 'Взнос в сохранённом плане'}
          </span>
          <strong>{contribution}</strong>
          {plan.next_contribution_month && (
            <span>{formatMonth(plan.next_contribution_month.slice(0, 7))}</span>
          )}
        </p>
        <p className="muted">Нет данных о пополнениях.</p>
        <p className="cabinet-reason">{nextStep}</p>
        <div className="cabinet-actions">
          <button
            type="button"
            className="action"
            onClick={() => {
              changePlan(canTryContribution ? required : undefined);
            }}
          >
            {canTryContribution ? `Проверить взнос ${formatMoney(required)}` : 'Обновить план'}
          </button>
          {canAcceptIncome && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                onPlan({
                  kind: 'review',
                  inputs: { ...inputs, monthly_income: projectedIncome },
                  contribution: inputs.monthly_contribution,
                });
              }}
            >
              Выбрать пенсию {payout}
            </button>
          )}
        </div>
      </section>

      <PlanChat
        key={`${plan.id}:${plan.saved_at}:${plan.status}`}
        answers={{
          payout: `Первая выплата запланирована на ${payoutMonth}. Прогноз личной пенсии составляет ${payout} в месяц.`,
          contribution: contributionAnswer,
        }}
      />
    </div>
  );
}
