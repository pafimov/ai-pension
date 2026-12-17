import { formatMoney, formatMonth } from './answers';
import type { Answers, Question } from './answers';

export function Review({
  answers,
  onEdit,
}: {
  answers: Answers;
  onEdit: (question: Question) => void;
}) {
  const summary: [Question, string, string][] = [
    ['target', 'Желаемая доплата из накоплений', formatMoney(answers.target)],
    ['income', 'Доход после налогов', formatMoney(answers.income)],
    ['expenses', 'Расходы в месяц', formatMoney(answers.expenses)],
    ['contribution', 'Взнос в месяц', formatMoney(answers.contribution)],
    ['savings', 'Стартовые накопления', formatMoney(answers.savings)],
    ['start', 'Начало выплат', formatMonth(answers.start)],
    ['duration', 'Срок выплат', `${answers.duration} мес.`],
  ];
  return (
    <>
      <p className="step-description">
        Проверь ответы перед расчётом. Любой из них можно изменить.
      </p>
      <dl className="review-list">
        {summary.map(([key, label, value]) => (
          <div className="review-row" key={key}>
            <dt>{label}</dt>
            <dd>{value}</dd>
            <button
              type="button"
              className="text-button"
              aria-label={`Изменить: ${label}`}
              onClick={() => {
                onEdit(key);
              }}
            >
              Изменить
            </button>
          </div>
        ))}
      </dl>
      <p className="calculation-note">
        Мы распределим твои накопления на весь срок выплат. Расчёт ведётся с нулевой доходностью,
        без инфляции, выплат СФР и налоговых льгот.
      </p>
    </>
  );
}
