import { useId, useState } from 'react';
import type { OnboardingPreview } from '../../shared/api/client';
import type { Answers } from './answers';
import { formatDuration, formatMoney, formatMonth } from './answers';
import './money-path.css';

export function MoneyPath({ result, answers }: { result: OnboardingPreview; answers: Answers }) {
  const headingId = useId();
  const dateId = `${headingId}-date`;
  const dateHintId = `${headingId}-date-hint`;
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const path = result.money_path;
  const points = path.points;
  const initial = points[0];
  const final = points.at(-1);
  const start = points.find((point) => point.months_elapsed === result.months_to_payout);

  if (!initial || !start || !final || final.months_elapsed === 0) {
    return (
      <section className="money-path" aria-labelledby={headingId}>
        <h2 id={headingId}>Что будет с накоплениями</h2>
        <p>Данные по периодам пока недоступны.</p>
      </section>
    );
  }

  const selected = points.find((point) => point.months_elapsed === selectedMonth) ?? start;
  const accumulation = result.months_to_payout;
  const payoutMonths = final.months_elapsed - accumulation;
  const x = (month: number) => 2 + (month / final.months_elapsed) * 96;
  const y = (height: number) => 94 - (height / 10000) * 88;
  const position = (point: (typeof points)[number]) => ({
    left: `${x(point.months_elapsed).toString()}%`,
    top: `${y(point.capital_height_bps).toString()}%`,
  });
  const coordinates = (phase: typeof points) =>
    phase
      .map((point) => [x(point.months_elapsed), y(point.capital_height_bps)].join(','))
      .join(' ');
  const savingsLine = coordinates(points.filter((point) => point.months_elapsed <= accumulation));
  const payoutsLine = coordinates(points.filter((point) => point.months_elapsed >= accumulation));
  const startX = x(accumulation);
  const startOnBaseline = `${startX.toString()},94`;
  const landmarks = accumulation > 0 ? [initial, start, final] : [initial, final];
  const remainderExplanation =
    result.projected_monthly_income === '0.00'
      ? 'Суммы не хватает для выплаты в 1 копейку каждый месяц.'
      : 'Остаток из-за округления выплат.';

  let dateExplanation = 'Период накоплений ещё продолжается.';
  if (selected.months_elapsed === accumulation) {
    dateExplanation = 'Начало выплат. Первая выплата ещё впереди.';
  } else if (selected.months_elapsed === final.months_elapsed) {
    dateExplanation = 'Учтены все выплаты.';
  } else if (selected.months_elapsed > accumulation) {
    dateExplanation = 'Идёт период выплат из накоплений.';
  } else if (selected.months_elapsed === 0) {
    dateExplanation = 'Стартовые накопления до новых взносов.';
  }

  return (
    <section className="money-path" aria-labelledby={headingId}>
      <div className="money-path-heading">
        <h2 id={headingId}>Что будет с накоплениями</h2>
        <p>
          Деньги копятся без инвестиций (доходность 0%). После начала выплат накопления расходуются.
        </p>
      </div>

      <figure className="money-path-chart">
        <figcaption className="money-path-phases">
          {accumulation > 0 && (
            <div className="money-path-phase">
              <span className="money-path-key" aria-hidden="true" />
              <div>
                <strong>Накопление, {formatDuration(accumulation)}</strong>
                <p>Взнос {formatMoney(answers.contribution)} в месяц</p>
              </div>
            </div>
          )}
          <div className="money-path-phase">
            <span className="money-path-key money-path-key-payout" aria-hidden="true" />
            <div>
              <strong>Выплаты, {formatDuration(payoutMonths)}</strong>
              <p>{formatMoney(result.projected_monthly_income)} в месяц из капитала</p>
            </div>
          </div>
        </figcaption>
        <div className="money-path-axis-title">
          {start.capital === '0.00'
            ? 'Остаток накоплений 0 ₽ на всём графике'
            : `Остаток накоплений от 0 ₽ до ${formatMoney(start.capital)}`}
        </div>
        <div className="money-path-plot" aria-hidden="true">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
            <line className="money-path-gridline" x1="2" y1="6" x2="98" y2="6" />
            <line className="money-path-gridline" x1="2" y1="50" x2="98" y2="50" />
            {accumulation > 0 && (
              <polygon
                className="money-path-fill"
                points={`2,94 ${savingsLine} ${startOnBaseline}`}
              />
            )}
            <polygon
              className="money-path-fill-payout"
              points={`${startOnBaseline} ${payoutsLine} 98,94`}
            />
            <line className="money-path-baseline" x1="2" y1="94" x2="98" y2="94" />
            {accumulation > 0 && (
              <>
                <line className="money-path-boundary" x1={startX} y1="6" x2={startX} y2="94" />
                <polyline className="money-path-line" points={savingsLine} />
              </>
            )}
            <polyline className="money-path-line-payout" points={payoutsLine} />
            <line
              className="money-path-selected-line"
              x1={x(selected.months_elapsed)}
              y1="6"
              x2={x(selected.months_elapsed)}
              y2="94"
            />
          </svg>
          {landmarks.map((point) => (
            <span className="money-path-point" key={point.months_elapsed} style={position(point)} />
          ))}
          <span className="money-path-point money-path-point-selected" style={position(selected)} />
        </div>
        <div className="money-path-dates" aria-hidden="true">
          <span>{formatMonth(initial.at.slice(0, 7))}</span>
          <span>{formatMonth(final.at.slice(0, 7))}</span>
        </div>
        {accumulation > 0 && (
          <div className="money-path-boundary-caption" aria-hidden="true">
            <span style={{ left: `clamp(4rem, ${startX.toString()}%, calc(100% - 4rem))` }}>
              Начало выплат
            </span>
          </div>
        )}
      </figure>

      <dl className="money-path-moments">
        <div>
          <dt>
            Сейчас <span>{formatMonth(initial.at.slice(0, 7))}</span>
          </dt>
          <dd>
            <strong>{formatMoney(initial.capital)}</strong>
            <p>Стартовые накопления</p>
          </dd>
        </div>
        <div>
          <dt>
            К началу выплат <span>{formatMonth(start.at.slice(0, 7))}</span>
          </dt>
          <dd>
            <strong>{formatMoney(start.capital)}</strong>
            <p>
              {accumulation > 0
                ? `Взносы за весь период ${formatMoney(path.total_contributions)}`
                : 'Выплаты начинаются сейчас.'}
            </p>
          </dd>
        </div>
        <div>
          <dt>
            После всех выплат <span>{formatMonth(final.at.slice(0, 7))}</span>
          </dt>
          <dd>
            <strong>{formatMoney(path.remaining_capital)}</strong>
            <p>Всего выплачено {formatMoney(path.total_payouts)}</p>
            {path.remaining_capital !== '0.00' && <p>{remainderExplanation}</p>}
          </dd>
        </div>
      </dl>

      <div className="money-path-explorer">
        <div>
          <label htmlFor={dateId}>Контрольная дата</label>
          <select
            id={dateId}
            value={selected.months_elapsed}
            aria-describedby={dateHintId}
            onChange={(event) => {
              setSelectedMonth(Number(event.target.value));
            }}
          >
            {points.map((point) => (
              <option key={point.months_elapsed} value={point.months_elapsed}>
                {formatMonth(point.at.slice(0, 7))}
              </option>
            ))}
          </select>
          <p id={dateHintId} className="money-path-hint">
            Суммы на начало выбранного месяца.
          </p>
        </div>
        <div className="money-path-inspection" aria-live="polite" aria-atomic="true">
          <dl>
            <div>
              <dt>Остаток</dt>
              <dd>{formatMoney(selected.capital)}</dd>
            </div>
            <div>
              <dt>Всего внесено</dt>
              <dd>{formatMoney(selected.contributed)}</dd>
            </div>
            <div>
              <dt>Всего получено</dt>
              <dd>{formatMoney(selected.paid)}</dd>
            </div>
          </dl>
          <p>{dateExplanation}</p>
        </div>
      </div>
    </section>
  );
}
