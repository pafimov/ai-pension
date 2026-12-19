import { pathToFileURL } from 'node:url';
import { documentation, git, taskFile, load, markdown, raw } from './plan.mjs';
import { visionFile, visionSet } from './requirements.mjs';

const scope = [
  /^(backend|frontend|infra|scripts|contracts|\.github\/workflows|\.githooks)\//,
  /^(Makefile|compose[^/]*\.yaml|\.env\.example|\.dockerignore)$/,
  /^docs\/product\/plan\/openapi-/,
];

function previousAcceptances(sources) {
  const checked = new Set();
  for (const text of sources) {
    const { nodes } = markdown(text);
    nodes.forEach((heading, i) => {
      if (heading.type === 'heading' && heading.depth === 3 && nodes[i + 1]?.children?.[0]?.checked)
        checked.add(raw(heading));
    });
  }
  return checked;
}

export function checkReview(paths, messages, accepted = new Map()) {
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
  const decisions = [...accepted];
  const latest = messages.split('\0').find((body) => /^Документация:/m.test(body)) ?? '';
  for (const [, value] of latest.matchAll(/^Документация:[ \t]*(.*)$/gm))
    decisions.push(['коммит', value.trim()]);
  if (!decisions.length)
    throw new Error(
      vision
        ? 'В решении о документации укажите ' + visionFile
        : 'Добавьте в тело коммита строку «Документация: путь.md» или «Документация: Без изменений. Причина». См. docs/code-review.md',
    );
  let visionReviewed = false;
  for (const [source, value] of decisions) {
    let docs;
    try {
      docs = documentation(value);
    } catch (error) {
      throw new Error(source + ' · ' + error.message);
    }
    for (const path of docs) {
      if (!changed.has(path)) throw new Error(source + ' · Документация. В изменениях нет ' + path);
      if (path === visionFile) visionReviewed = true;
    }
  }
  if (vision && !visionReviewed) throw new Error('В решении о документации укажите ' + visionFile);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const base = process.argv[2];
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(base)) throw new Error('Укажите полный SHA базы');
  const files = [
    ...git('diff', '--no-renames', '--name-only', '-z', base, '--').split('\0'),
    ...git('ls-files', '--others', '--exclude-standard', '-z').split('\0'),
  ];
  const accepted = new Map();
  if (files.includes(taskFile)) {
    const plans = git('ls-tree', '-r', '-z', '--name-only', base, '--', 'docs/product/plan')
      .split('\0')
      .filter((file) => file.endsWith('.md'));
    const previous = previousAcceptances(plans.map((file) => git('show', base + ':' + file)));
    for (const [id, card] of load().items) {
      if (card.state === 'done' && !previous.has(id)) accepted.set(id, card.evidence.docs);
    }
  }
  const messages = git('log', '--no-merges', '-z', '--format=%b', base + '..HEAD', '--');
  checkReview(files, messages, accepted);
}
