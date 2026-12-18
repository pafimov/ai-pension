export function decimalAmount(value: string) {
  const amount = value.trim().replace(/₽$/, '').replace(/\s/g, '');
  const match = /^(\d{1,14})(?:[,.](\d{1,2}))?$/.exec(amount);
  if (!match?.[1]) return null;
  const whole = match[1].replace(/^0+(?=\d)/, '');
  return `${whole}.${(match[2] ?? '').padEnd(2, '0')}`;
}

export function formatMoney(value: string) {
  const [whole = '', cents] = value.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${grouped}${cents && cents !== '00' ? `,${cents}` : ''}\u00a0₽`;
}

const russianMonth = new Intl.DateTimeFormat('ru-RU', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatMonth(value: string) {
  const monthAndYear = russianMonth.format(new Date(`${value}-01T00:00:00Z`));
  return monthAndYear.replace(/\sг\.$/, '');
}

function plural(value: number, words: readonly [string, string, string]) {
  const last = value % 10;
  const lastTwo = value % 100;
  const word =
    lastTwo >= 11 && lastTwo <= 14
      ? words[2]
      : last === 1
        ? words[0]
        : last >= 2 && last <= 4
          ? words[1]
          : words[2];
  return `${String(value)} ${word}`;
}

export function formatDuration(months: number) {
  const years = Math.floor(months / 12);
  const remainder = months % 12;
  const parts: string[] = [];
  if (years) parts.push(plural(years, ['год', 'года', 'лет']));
  if (remainder || !years) parts.push(plural(remainder, ['месяц', 'месяца', 'месяцев']));
  return parts.join(' ');
}
