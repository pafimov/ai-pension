import { pathToFileURL } from 'node:url';
import { atomic, digest, load, markdown, raw, read, slug } from './plan.mjs';

export const visionFile = 'docs/product/vision.md';
const matrixFile = 'docs/product/sources/RTM.md';
const files = {
  vision: visionFile,
  prd: 'docs/product/sources/PRD.md',
  srs: 'docs/product/sources/SRS.md',
  stories: 'docs/product/sources/UserStories.md',
  trace: 'docs/product/traceability.md',
};
export const visionSet = [...Object.values(files), 'docs/product/delivery-plan.md', matrixFile];

function add(map, id, value) {
  if (map.has(id)) throw Error('Повторяется ' + id);
  map.set(id, value);
}

function check(condition, message) {
  if (!condition) throw Error(message);
}

function rows(nodes) {
  return nodes
    .filter((n) => n.type === 'table')
    .flatMap((t) => t.children.slice(1).map((r) => r.children));
}

function sections(nodes, prefix) {
  const result = new Map();
  let current;
  for (const n of nodes) {
    if (n.type === 'heading') {
      const match = raw(n).match(prefix);
      if (match) {
        current = { anchor: n.anchor, title: raw(n), depth: n.depth, body: [] };
        add(result, match[1], current);
      } else if (current && n.depth <= current.depth) current = null;
    } else current?.body.push(n);
  }
  return result;
}

export function sources() {
  return Object.fromEntries(Object.entries(files).map(([key, path]) => [key, read(path)]));
}

export function matrix(source, items) {
  const docs = Object.fromEntries(
    Object.entries(source).map(([key, text]) => [key, markdown(text).nodes]),
  );
  const goals = new Map(),
    cases = new Map(),
    coverage = new Map();
  for (const [first, description, last] of rows(docs.prd)) {
    const id = raw(first);
    if (/^BG-\d+$/.test(id)) add(goals, id, raw(description));
    if (/^UC-\d+$/.test(id)) add(cases, id, raw(last));
  }
  for (const [file, nodes] of Object.entries(docs)) {
    if (file === 'vision') continue;
    const target = file === 'trace' ? 'vision.md' : '../vision.md';
    check(
      nodes.some((n) => n.children?.some((c) => c.type === 'link' && c.url === target)),
      files[file] + ' · укажите ссылку на vision.md',
    );
  }
  const stories = sections(docs.stories, /^(US-\d+)\. /);
  const requirements = sections(docs.srs, /^(N?FR-\d+)\. /);
  check(requirements.size > 0, 'Нет требований в SRS');
  const used = new Set();
  for (const row of rows(docs.trace)) {
    const id = raw(row[0]);
    if (!/^N?FR-\d+$/.test(id)) continue;
    check(requirements.has(id), 'В SRS нет ' + id);
    const links = row.at(-1).children.filter((n) => n.type === 'link');
    check(links.length, id + ' · укажите карточки в traceability.md');
    const cards = links.map((n) => {
      const key = raw(n);
      const item = items.get(key);
      check(
        item && 'docs/product/' + n.url === item.file + '#' + slug(key),
        id + ' · проверьте карточку ' + key,
      );
      used.add(key);
      return '[' + key + '](../' + n.url + ')';
    });
    add(coverage, id, cards.join(' · '));
  }
  const bindings = [],
    tests = [];
  const storyLinks = new Set();
  for (const [id, req] of requirements) {
    check(coverage.has(id), id + ' · нет записи в traceability.md');
    const relation =
      req.body[0]?.type === 'paragraph' && raw(req.body[0]).match(/^(UC-\d+), (BG-\d+), (US-\d+)$/);
    check(relation, id + ' · укажите UC, BG и US после заголовка');
    const [, uc, bg, us] = relation;
    check(
      goals.has(bg) && cases.get(uc) === bg,
      id + ' · проверьте связь ' + uc + ' и ' + bg + ' в PRD',
    );
    const story = stories.get(us);
    const refs = story?.body.find(
      (n) => n.type === 'paragraph' && raw(n).startsWith(uc + ' · ' + bg + ' · '),
    );
    const ref = refs?.children.find(
      (n) => n.type === 'link' && raw(n) === id && n.url === 'SRS.md#' + req.anchor,
    );
    check(ref, id + ' · сверьте ' + us + ' и ссылку на SRS в UserStories.md');
    storyLinks.add(ref);
    used.add(bg).add(uc).add(us);
    const link = 'SRS.md#' + req.anchor;
    bindings.push(
      `| [${req.title}](${link}) | ${bg} | ${uc} | [${us}](UserStories.md#${story.anchor}) | ${coverage.get(id)} |`,
    );
    const criteria = rows(req.body);
    check(criteria.length, id + ' · нет критериев');
    for (const [index, row] of criteria.entries()) {
      const key = id + '.' + (index + 1);
      const ac = 'AC-' + key;
      check(
        raw(row[0]) === ac && row.length === 3 && raw(row[1]).trim() && raw(row[2]).trim(),
        id + ' · ожидался ' + ac + ' с условиями и результатом',
      );
      const expected = raw(row[2]).replaceAll('|', '\\|');
      tests.push(`| TC-${key} | [${ac}](${link}) | ${expected} |`);
    }
  }
  for (const [us, story] of stories) {
    function verify(node) {
      if (node.type === 'link' && /^N?FR-\d+$/.test(raw(node)))
        check(storyLinks.has(node), us + ' · лишняя связь с ' + raw(node));
      node.children?.forEach(verify);
    }
    story.body.forEach(verify);
  }
  const total = rows(docs.srs).filter(([first]) => raw(first).startsWith('AC-')).length;
  check(tests.length === total, 'В SRS есть критерии вне разделов требований');
  for (const catalog of [goals, cases, stories, items])
    for (const id of catalog.keys()) check(used.has(id), id + ' · нет связи с требованием');
  return [
    '# Личная пенсия. Матрица требований и проверок',
    '',
    '[Образ продукта](../vision.md) задаёт цель. [PRD](PRD.md) описывает цели и сценарии. [Истории](UserStories.md) объясняют решения человека. По ссылке на критерий в [SRS](SRS.md) откроются условия проверки. [Текущий статус](../traceability.md) ведёт к результатам и ограничениям.',
    '',
    'Матрицу собирает `make requirements`. Правьте исходные документы по [инструкции](../../code-review.md#как-обновить-образ-продукта).',
    '<!-- sources: ' + digest(JSON.stringify(source)) + ' -->',
    '',
    '## От требования к задачам',
    '',
    '| Требование | Цель | Сценарий | История | Карточки |',
    '| --- | --- | --- | --- | --- |',
    ...bindings,
    '',
    '## Проверки',
    '',
    'Номер TC обозначает проверку критерия AC. Наличие проверки в таблице не означает, что она уже проведена.',
    '',
    '| Проверка | Условия в SRS | Ожидаемый результат |',
    '| --- | --- | --- |',
    ...tests,
    '',
  ].join('\n');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { items } = load();
  const output = matrix(sources(), items);
  if (process.argv.includes('--check'))
    check(read(matrixFile) === output, 'Матрица устарела. Выполните make requirements');
  else atomic(matrixFile, output);
  console.log('Связи требований проверены. Карточек', items.size);
}
