import { moves } from './task.mjs';
import { existsSync, mkdirSync } from 'node:fs';
import { posix } from 'node:path';
import {
  atomic,
  checkLinks,
  stageGoals,
  taskGoal,
  read,
  root,
  digest,
  inputs,
  htmlFile,
  load,
  markdown,
  raw,
  slug,
} from './plan.mjs';
import { renderer, escape as esc } from './render.mjs';
import { renderDiagrams } from './diagrams.mjs';

const checking = process.argv.includes('--check');
const { items, statuses } = load();
const paths = {
  vision: 'docs/product/vision.md',
  now: 'docs/architecture.md',
  eng: 'docs/product/plan/engineering.md',
  api: 'docs/api.md',
  ops: 'docs/operations.md',
  atlas: 'docs/product/delivery-architecture.md',
  core: 'docs/product/accumulation-demo.md',
  sandbox: 'docs/product/sandbox-test-plan.md',
  ...[
    '001-stack',
    '002-money-and-auth',
    '003-fixed-basket-fixture',
    '004-onboarding-preview',
    '005-scenario-snapshots-and-versions',
    '006-single-retirement-goal',
  ].reduce((out, f, i) => ({ ...out, ['adr' + (i + 1)]: 'docs/adr/' + f + '.md' }), {}),
};
const plans = ['early', 'later'];
const pathsByKey = { ...paths, early: inputs[0], later: inputs[1] };
const docs = Object.fromEntries(
  Object.entries(paths).map(([k, file]) => [k, markdown(read(file))]),
);
const goals = stageGoals(read('docs/product/delivery-plan.md'), docs.vision);
const specs = [
  'contracts/openapi.json',
  ...['service', 'planner', 'sandbox'].map((n) => 'docs/product/plan/openapi-' + n + '.yaml'),
];
const anchors = new Map(
  [...items.values()].map((item) => [item.file + '#' + slug(item.id), item.id]),
);
function link(url, key) {
  if (/^https?:\/\//.test(url)) return url;
  if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(url)) throw Error('Недопустимая ссылка ' + url);
  const [file, fragment] = url.split('#');
  const target = file ? posix.join(posix.dirname(pathsByKey[key]), file) : pathsByKey[key];
  if (specs.includes(target)) return 'swagger.html#' + specs.indexOf(target);
  const task = anchors.get(target + '#' + fragment);
  if (task) return '#task-' + task;
  const destination = Object.keys(paths).find((k) => paths[k] === target);
  if (destination) return '#' + destination + (fragment ? '--' + fragment : '');
  return '../../' + target + (fragment ? '#' + fragment : '');
}

// Browser font metrics differ by OS. Reuse an image only for the same source,
// renderer and SVG bytes. A check never rewrites the committed snapshot.
const previous = existsSync(posix.join(root, htmlFile)) ? read(htmlFile) : '';
const pictures = new Map(
  [
    ...previous.matchAll(
      /data-source="([a-f0-9]{64})" data-image="([a-f0-9]{64})" src="data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)"/g,
    ),
  ]
    .filter((m) => digest(m[3]) === m[2])
    .map((m) => [m[1], m[3]]),
);
const version = digest(read('scripts/delivery-plan/diagrams.mjs'));
const hash = (source) => digest(version + source);
const all = Object.entries(docs).flatMap(([k, { nodes }]) =>
  nodes
    .filter((n) => n.lang === 'mermaid')
    .map((n) => ({ file: paths[k], title: n.title, source: n.value })),
);
const missing = all.filter((n) => !pictures.has(hash(n.source)));
if (missing.length) {
  if (checking) throw Error('Изменилась схема. Выполните make board');
  for (const [source, { svg }] of await renderDiagrams(missing))
    pictures.set(hash(source), Buffer.from(svg).toString('base64'));
}

function image(node) {
  const id = hash(node.value),
    data = pictures.get(id);
  const width = Number(
    Buffer.from(data, 'base64')
      .toString('utf8')
      .match(/viewBox="([^"]+)"/)?.[1]
      .split(/\s+/)[2],
  );
  if (!Number.isFinite(width) || width <= 0)
    throw new Error('Проверьте размер схемы ' + node.title);
  return `<button data-width="${Math.ceil(width)}" type="button" class="diagram" aria-label="Увеличить схему «${esc(node.title)}»"><img alt="${esc(node.title)}" data-source="${id}" data-image="${digest(data)}" src="data:image/svg+xml;base64,${data}"><span aria-hidden="true">⤢</span></button>`;
}
const render = renderer(link, image);
function chapter(key, nodes) {
  const head = nodes[0],
    title = raw(head);
  const diagrams = nodes
    .filter((n) => n.lang === 'mermaid')
    .map(image)
    .join('');
  const text = nodes
    .slice(1)
    .filter((n) => n.lang !== 'mermaid')
    .map((n) => render(n, key))
    .join('');
  const anchor = key + '--' + head.anchor;
  if (!text && !diagrams) return `<h3 id="${anchor}" class="divider">${esc(title)}</h3>`;
  const detail = text
    ? `<details ${diagrams ? '' : 'open'}><summary>${diagrams ? 'Как это работает' : 'Описание'}</summary>${text}</details>`
    : '';
  return `<section class="chapter" id="${anchor}"><h3>${esc(title)}</h3>${diagrams}${detail}</section>`;
}
const chapters = {};
for (const [key, { nodes }] of Object.entries(docs)) {
  const groups = [];
  for (const n of nodes) {
    if (n.type === 'heading') groups.push([]);
    groups.at(-1)?.push(n);
  }
  chapters[key] = groups.map((group) => chapter(key, group)).join('\n');
}
const order = Object.keys(statuses);
const cards = [...items.values()].sort(
  (a, b) => (order.indexOf(a.id) + 1 || 1000) - (order.indexOf(b.id) + 1 || 1000),
);
function task(item) {
  const k = plans[inputs.indexOf(item.file)],
    meta = item.meta;
  const title = esc(item.title),
    stage = item.id.split('.')[0];
  const goal = taskGoal(item, goals, docs.vision);
  const text = item.body.map((n) => render(n, k)).join('');
  const extra = meta.owner
    ? `<dl><dt>Исполнитель</dt><dd>${esc(meta.owner)}</dd><dt>Область</dt><dd>${esc(meta.scope)}</dd><dt>Ветка</dt><dd>${esc(meta.branch)} · ${esc(meta.base.slice(0, 8))}</dd><dt>${item.state === 'blocked' ? 'Блокировка' : 'Следующий шаг'}</dt><dd>${esc(meta.next)}</dd></dl>`
    : '';
  return `<div class="record" data-goal="${esc(goal)}" data-stage="${stage}" data-id="${item.id}" data-state="${item.state}" data-owner="${esc(meta.owner ?? '')}" data-scope="${esc(meta.scope ?? '')}" data-next="${esc(meta.next ?? '')}">
 <a href="#task-${item.id}" class="card"><span class="code">${item.id}</span><span class="tag"></span><strong>${title}</strong><span class="footer"><span class="label"></span><span class="arrow" aria-hidden="true">↗</span></span></a>
 <template><p><a href="#vision--${esc(goal)}">Цель в образе продукта</a></p>${extra}${text}<p><a href="../../${item.file}#${slug(item.id)}">Исходная карточка</a></p></template></div>`;
}
const parts = {
  CARDS: cards.map(task).join('\n'),
  VISION: chapters.vision,
  DOCS: Object.entries(chapters)
    .filter(([key]) => key !== 'vision')
    .map(([key, v]) => `<article hidden id="${key}">${v}</article>`)
    .join('\n'),
  CSS: read('scripts/delivery-plan/board.css'),
  JS: read('scripts/delivery-plan/board.js').replace('@@MOVES@@', JSON.stringify(moves)),
};
const html = read('scripts/delivery-plan/template.html').replace(
  /@@([A-Z]+)@@/g,
  (_, name) => parts[name],
);
if (checking) {
  checkLinks();
  if (html !== previous) throw Error('Доска устарела. Выполните make board');
} else {
  mkdirSync(posix.dirname(posix.join(root, htmlFile)), { recursive: true });
  atomic(htmlFile, html);
}
console.log('Задачи', cards.length, '· Схемы', all.length);
