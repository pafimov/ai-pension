import { pathToFileURL } from 'node:url';
import { cards, git, inputs, journalEntries, load, read } from './plan.mjs';
import { visionFile, visionSet } from './requirements.mjs';

const worklog = 'docs/worklog.md';
const scope = [
  /^(backend|frontend|infra|scripts|contracts|\.github\/workflows|\.githooks)\//,
  /^(Makefile|compose[^/]*\.yaml|\.env\.example|\.dockerignore)$/,
  /^docs\/product\/plan\/openapi-/,
];

function counts(entries) {
  const seen = new Map();
  for (const entry of entries.values()) {
    for (const review of entry.reviews) {
      const key = JSON.stringify(review);
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  }
  return seen;
}

export function checkReview(paths, before, after, accepted = new Map()) {
  const changed = new Set(paths);
  const vision = changed.has(visionFile);
  if (vision) {
    const missing = visionSet.filter((path) => !changed.has(path));
    if (missing.length)
      throw Error(
        'Изменился vision.md. Обновите ' + missing.join(', ') + '. См. docs/code-review.md',
      );
  }
  if (
    !vision &&
    !accepted.size &&
    !paths.some((file) => scope.some((pattern) => pattern.test(file)))
  )
    return;
  const previous = counts(journalEntries(before));
  const entries = journalEntries(after);
  const added = counts(entries);
  const reviewed = new Set();
  let visionReviewed = false;
  for (const [section, entry] of entries) {
    for (const review of entry.reviews) {
      const key = JSON.stringify(review);
      if (added.get(key) <= (previous.get(key) ?? 0)) continue;
      if (!review.unchanged && review.links.includes(visionFile)) visionReviewed = true;
      if (review.unchanged || review.links.some((path) => changed.has(path))) reviewed.add(section);
    }
  }
  for (const [id, section] of accepted) {
    if (!reviewed.has(section))
      throw new Error(id + ' · добавьте решение о документации в запись о приёмке задачи');
  }
  if (vision && !visionReviewed)
    throw Error(
      'В docs/worklog.md нужна новая запись о документации со ссылкой на product/vision.md',
    );
  if (reviewed.size) return;
  throw new Error(
    'В docs/worklog.md добавьте **Документация.** со ссылкой на изменённый документ или «Без изменений.» с причиной. См. docs/code-review.md',
  );
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const base = process.argv[2];
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(base)) throw new Error('Укажите полный SHA базы');
  const files = [
    ...git('diff', '--no-renames', '--name-only', '-z', base, '--').split('\0'),
    ...git('ls-files', '--others', '--exclude-standard', '-z').split('\0'),
  ];
  const before = git('show', base + ':' + worklog);
  const accepted = new Map();
  if (inputs.some((file) => files.includes(file))) {
    const oldSources = Object.fromEntries(
      inputs.map((file) => [file, git('show', base + ':' + file)]),
    );
    const previous = cards(oldSources, {}, journalEntries(before));
    for (const [id, card] of load().items) {
      if (card.state === 'done' && previous.get(id)?.state !== 'done')
        accepted.set(id, card.evidence);
    }
  }
  checkReview(files, before, read(worklog), accepted);
}
