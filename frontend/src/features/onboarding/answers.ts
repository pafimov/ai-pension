export { decimalAmount, formatMoney, formatMonth } from '../../shared/ui/amounts';

export const questions = {
  income: {
    title: 'Сколько вы получаете на руки?',
    text: 'Укажите зарплату после удержания НДФЛ и другие регулярные поступления. По этой сумме мы оценим бюджет для взносов.',
    label: 'Доход на руки в месяц, ₽',
  },
  expenses: {
    title: 'Сколько вы тратите в месяц?',
    text: 'Включите жильё, покупки, транспорт и другие регулярные расходы.',
    label: 'Расходы в месяц, ₽',
  },
  target: {
    title: 'Сколько нужно из накоплений?',
    text: 'Оцените траты по сегодняшним ценам. Вычтите пенсию и другие поступления, если они будут к началу выплат.',
    label: 'Желаемая доплата в месяц, ₽',
  },
  contribution: {
    title: 'Сколько вы готовы откладывать?',
    text: 'Выберите посильный взнос с учётом нерегулярных расходов.',
    label: 'Взнос в месяц, ₽',
  },
  savings: {
    title: 'У вас уже есть накопления?',
    text: 'Укажите только деньги для этой цели. Резерв на непредвиденные расходы можно оставить отдельно.',
    label: 'Сумма накоплений, ₽',
  },
  start: {
    title: 'Когда начать выплаты?',
    text: 'Выберите месяц первой выплаты из накоплений. От него зависит, сколько времени осталось на взносы.',
    label: 'Месяц начала выплат',
  },
  duration: {
    title: 'На сколько времени должно хватить денег?',
    text: 'Выберите срок в годах или укажите число месяцев. Чем дольше срок, тем меньше ежемесячная выплата при том же капитале.',
    label: 'Срок выплат, месяцев',
  },
};

export type Question = keyof typeof questions;
export type Answers = Record<Question, string> & { hasSavings: 'yes' | 'no' | '' };

export const questionOrder: Question[] = [
  'target',
  'income',
  'expenses',
  'contribution',
  'savings',
  'start',
  'duration',
];

export const emptyAnswers: Answers = {
  income: '',
  expenses: '',
  target: '',
  contribution: '',
  savings: '',
  hasSavings: '',
  start: '',
  duration: '',
};

export function exceedsAmount(amount: string, limit: string) {
  const width = Math.max(amount.length, limit.length);
  return amount.padStart(width, '0') > limit.padStart(width, '0');
}

export function monthBounds(now = new Date()) {
  const current = now.toISOString().slice(0, 7);
  const last = `${String(now.getUTCFullYear() + 100)}-${current.slice(5)}`;
  return { current, last };
}
