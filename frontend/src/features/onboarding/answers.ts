export { decimalAmount, formatDuration, formatMoney, formatMonth } from '../../shared/ui/amounts';

export type FormStep = 'goal' | 'savings';
export type Field =
  'target' | 'start' | 'duration' | 'savings' | 'contribution' | 'income' | 'expenses';

export type Answers = Record<Field, string> & { durationUnit: 'years' | 'months' };

export const emptyAnswers: Answers = {
  target: '',
  start: '',
  duration: '',
  durationUnit: 'years',
  savings: '',
  contribution: '',
  income: '',
  expenses: '',
};

export function exampleAnswers(now = new Date()): Answers {
  return {
    ...emptyAnswers,
    target: '30000',
    start: new Date(Date.UTC(now.getUTCFullYear() + 25, now.getUTCMonth(), 1))
      .toISOString()
      .slice(0, 7),
    duration: '20',
    savings: '500000',
    contribution: '15000',
  };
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

export function durationMonths(answers: Answers) {
  if (!/^\d{1,4}$/.test(answers.duration)) return null;
  const months = Number(answers.duration) * (answers.durationUnit === 'years' ? 12 : 1);
  return months >= 1 && months <= 1200 ? months : null;
}
