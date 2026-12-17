export const questions = {
  income: {
    title: 'Сколько ты получаешь на руки?',
    text: 'Укажи зарплату после удержания НДФЛ и другие регулярные поступления. Эта сумма нужна, чтобы оценить твой бюджет.',
    label: 'Доход на руки в месяц, ₽',
  },
  expenses: {
    title: 'Сколько ты тратишь в месяц?',
    text: 'Включи жильё, покупки, транспорт и другие регулярные расходы.',
    label: 'Расходы в месяц, ₽',
  },
  target: {
    title: 'Сколько нужно из накоплений?',
    text: 'Оцени траты по сегодняшним ценам. Вычти пенсию и другие поступления, если они уже будут к началу выплат.',
    label: 'Желаемая доплата в месяц, ₽',
  },
  contribution: {
    title: 'Сколько готов откладывать?',
    text: 'Выбери посильный взнос. Оставь часть свободных денег на нерегулярные расходы.',
    label: 'Взнос в месяц, ₽',
  },
  savings: {
    title: 'У тебя уже есть накопления?',
    text: 'Укажи только деньги для этой цели. Подушку на непредвиденные расходы можно оставить отдельно.',
    label: 'Сумма накоплений, ₽',
  },
  start: {
    title: 'Когда начать выплаты?',
    text: 'Выбери, когда хочешь начать брать деньги из накоплений. Этот месяц задаёт срок, в течение которого ты будешь копить.',
    label: 'Месяц начала выплат',
  },
  duration: {
    title: 'На сколько времени должно хватить денег?',
    text: 'Выбери срок в годах или введи число месяцев. Чем дольше срок, тем меньше ежемесячная выплата при том же капитале.',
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

export function decimalAmount(value: string) {
  const match = /^(\d{1,14})(?:[,.](\d{1,2}))?$/.exec(value.trim().replace(/\s/g, ''));
  if (!match?.[1]) return null;
  const whole = match[1].replace(/^0+(?=\d)/, '');
  return `${whole}.${(match[2] ?? '').padEnd(2, '0')}`;
}

export function formatMoney(value: string) {
  const [whole = '', cents] = value.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${grouped}${cents && cents !== '00' ? `,${cents}` : ''}\u00a0₽`;
}

export function exceedsAmount(amount: string, limit: string) {
  const width = Math.max(amount.length, limit.length);
  return amount.padStart(width, '0') > limit.padStart(width, '0');
}

export function monthBounds(now = new Date()) {
  const current = now.toISOString().slice(0, 7);
  const last = `${String(now.getUTCFullYear() + 100)}-${current.slice(5)}`;
  return { current, last };
}

export function formatMonth(value: string) {
  const monthAndYear = new Intl.DateTimeFormat('ru-RU', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}-01T00:00:00Z`));
  return monthAndYear.replace(/\sг\.$/, '');
}
