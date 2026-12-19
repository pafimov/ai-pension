import { decimalAmount, durationMonths, formatDuration, formatMoney, formatMonth } from './answers';
import type { Answers } from './answers';

function amount(value: string) {
  const parsed = decimalAmount(value);
  return parsed === null ? null : formatMoney(parsed);
}

export function Review({ answers }: { answers: Answers }) {
  const duration = durationMonths(answers);
  const start = /^\d{4}-(0[1-9]|1[0-2])$/.test(answers.start) ? formatMonth(answers.start) : null;
  const rows: [string, string | null][] = [
    ['Цель в месяц', amount(answers.target)],
    ['Начало выплат', start],
    ['Срок выплат', duration === null ? null : formatDuration(duration)],
    ['Уже накоплено', amount(answers.savings)],
    ['Взнос в месяц', amount(answers.contribution)],
  ];
  const filled = rows.filter(([, value]) => value !== null);
  return (
    <aside className="plan-summary" aria-labelledby="plan-summary-title">
      <h2 id="plan-summary-title">{filled.length ? 'Ваши параметры' : 'Как считаем'}</h2>
      {filled.length > 0 && (
        <dl className="plan-summary-list">
          {filled.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="plan-assumptions">
        Пенсию покажем в сегодняшних рублях. Взнос остаётся фиксированным. Предполагаем, что доход
        от вложений после налогов и комиссий покрывает инфляцию.
      </p>
    </aside>
  );
}
