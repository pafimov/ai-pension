import type { LegacyGoalInput, SavedPlan } from '../../shared/api/client';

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

export type JourneySeed =
  | { kind: 'saved'; plan: SavedPlan }
  | {
      kind: 'review';
      inputs: SavedPlan['inputs'] | LegacyGoalInput['inputs'];
      contribution?: string;
    };

export function answersFromPlan(seed: JourneySeed | null): Answers {
  if (!seed) return emptyAnswers;
  const inputs = seed.kind === 'saved' ? seed.plan.inputs : seed.inputs;
  return {
    ...emptyAnswers,
    target: inputs.money_basis === 'future' ? '' : inputs.monthly_income,
    start: inputs.payout_start.slice(0, 7),
    duration: String(inputs.payout_months),
    durationUnit: 'months',
    savings: inputs.initial_capital,
    contribution:
      seed.kind === 'review'
        ? (seed.contribution ?? inputs.monthly_contribution)
        : inputs.monthly_contribution,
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
