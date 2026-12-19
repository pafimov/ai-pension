import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { posix } from 'node:path';
import { renderDiagrams } from './diagrams.mjs';

const root = new URL('../../', import.meta.url);
const requireFrontend = createRequire(new URL('frontend/package.json', root));
const parser = requireFrontend('prettier/plugins/markdown').parsers.markdown;
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const outputDirectory = new URL('artifacts/delivery-plan/', root);
const app = new URL(process.env.DEMO_APP_URL ?? 'http://localhost:8080');
if (!['http:', 'https:'].includes(app.protocol) || app.username || app.password) {
  throw new Error('DEMO_APP_URL должен указывать на HTTP(S)-адрес приложения без учётных данных.');
}
const swaggerUrl = new URL('/api/v1/docs', app).href;
const schemaUrl = new URL('/api/v1/openapi.json', app).href;

const paths = {
  start: 'docs/product/delivery-plan.md',
  briefs: 'docs/product/plan/demos.md',
  early: 'docs/product/plan/first-release.md',
  later: 'docs/product/plan/expansion.md',
  screens: 'docs/product/plan/screens.md',
  eng: 'docs/product/plan/engineering.md',
  atlas: 'docs/product/delivery-architecture.md',
  work: 'docs/agent-workflow.md',
  skill: '.agents/skills/pension-ux/SKILL.md',
  journey: 'docs/product/customer-experience.md',
  now: 'docs/architecture.md',
  snap: 'docs/adr/005-scenario-snapshots-and-versions.md',
  data: 'docs/product/stage-0/long-horizon-example.md',
  rest: 'docs/product/backlog.md',
};
const demoIds = Array.from({ length: 8 }, (_, index) => `d${index}`);
const sectionIds = [
  'start',
  ...demoIds,
  'briefs',
  'early',
  'later',
  'screens',
  'eng',
  'atlas',
  'work',
  'skill',
  'journey',
  'now',
  'snap',
  'data',
  'rest',
];
const contractViewers = {
  'contracts/openapi.json': swaggerUrl,
  'docs/product/plan/openapi-service.yaml': 'swagger.html#1',
  'docs/product/plan/openapi-planner.yaml': 'swagger.html#2',
  'docs/product/plan/openapi-sandbox.yaml': 'swagger.html#3',
};
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char],
  );
const raw = (node) => node.value ?? (node.children ?? []).map(raw).join('');
const slug = (heading) =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');

const diagramSources = [];
const docs = Object.fromEntries(
  Object.entries(paths).map(([id, filename]) => {
    const { children } = parser.parse(read(filename).replace(/^---\n[\s\S]*?\n---\n+/, ''), {});
    const anchors = new Set();
    let title = filename;
    for (const node of children) {
      if (node.type === 'heading') {
        title = raw(node);
        const base = slug(title);
        let suffix = 0;
        let anchor = base;
        while (anchors.has(anchor)) anchor = `${base}-${++suffix}`;
        anchors.add(anchor);
        node.anchor = anchor;
      }
      if (node.type === 'code' && node.lang === 'mermaid') {
        node.title = title;
        diagramSources.push({ source: node.value, file: filename, title });
      }
    }
    return [id, { children, anchors }];
  }),
);
const diagrams = await renderDiagrams(diagramSources);

const demos = {};
const briefs = [];
let current = briefs;
for (const node of docs.briefs.children) {
  if (node.type === 'heading' && node.depth === 2) {
    const id = raw(node).toLowerCase();
    current = demoIds.includes(id) ? (demos[id] = []) : briefs;
    if (current !== briefs) continue;
  }
  current.push(node);
}
const scenes = Object.fromEntries(
  [
    ...read('scripts/delivery-plan/scenes.html').matchAll(
      /<template data-scene-id="([^"]+)">([\s\S]*?)<\/template>/g,
    ),
  ].map(([, id, scene]) => [id, scene.trim()]),
);
const idsByPath = Object.fromEntries(Object.entries(paths).map(([id, file]) => [file, id]));
const unresolved = new Set();

function link(url, section) {
  if (/^https?:/i.test(url)) return url;
  if (/^[a-z][a-z0-9+.-]*:/i.test(url))
    throw new Error(`Неподдерживаемая ссылка в ${paths[section]}: ${url}`);
  const [file, fragment = ''] = url.split('#');
  const resolved = file
    ? posix.normalize(posix.join(posix.dirname(paths[section]), file))
    : paths[section];
  const target = idsByPath[resolved];
  const anchor = decodeURIComponent(fragment);
  if (section === 'eng' && contractViewers[resolved]) return contractViewers[resolved];
  if (target === 'briefs' && demoIds.includes(anchor)) return `#${anchor}`;
  if (target && !anchor) return `#${target}`;
  if (target && docs[target].anchors.has(anchor)) return `#${target}--${anchor}`;
  if (!existsSync(new URL(resolved, root))) unresolved.add(`${paths[section]} → ${url}`);
  return `../../${resolved}${fragment ? `#${fragment}` : ''}`;
}

function renderDiagram(node) {
  const { svg, width } = diagrams.get(node.value);
  const title = escape(node.title);
  const encoded = Buffer.from(svg).toString('base64');
  return `<figure class="diagram-card">
    <button type="button" class="diagram" data-width="${width}" data-title="${title}" aria-label="Увеличить схему «${title}»">
      <img alt="${title}" src="data:image/svg+xml;base64,${encoded}">
      <span class="diagram-action" aria-hidden="true">Увеличить</span>
    </button>
    <details class="diagram-source"><summary>Код Mermaid</summary><pre><code>${escape(node.value)}</code></pre></details>
  </figure>`;
}

function render(node, section, options = {}) {
  const inner = () =>
    (node.children ?? []).map((child) => render(child, section, options)).join('');
  switch (node.type) {
    case 'heading': {
      const depth = options.depth ?? node.depth;
      return `<h${depth} id="${section}--${escape(node.anchor)}">${inner()}</h${depth}>\n`;
    }
    case 'text':
      return escape(node.value).replace(/\n/g, ' ');
    case 'paragraph':
      return `<p>${inner()}</p>\n`;
    case 'strong':
      return `<strong>${inner()}</strong>`;
    case 'link': {
      const href = link(node.url, section);
      const newTab = href === swaggerUrl ? ' target="_blank" rel="noopener"' : '';
      return `<a href="${escape(href)}"${newTab}>${inner()}</a>`;
    }
    case 'blockquote':
      return `<blockquote>${inner()}</blockquote>\n`;
    case 'inlineCode':
      return `<code>${escape(node.value)}</code>`;
    case 'code':
      return node.lang === 'mermaid'
        ? renderDiagram(node)
        : `<pre><code>${escape(node.value)}</code></pre>\n`;
    case 'table': {
      const [header, ...rows] = node.children;
      return `<div class="tabular" tabindex="0"><table><thead>${render(header, section, { header: true })}</thead><tbody>${rows.map((row) => render(row, section)).join('')}</tbody></table></div>\n`;
    }
    case 'tableRow':
      return `<tr>${inner()}</tr>\n`;
    case 'tableCell': {
      const tag = options.header ? 'th' : 'td';
      return `<${tag}>${inner()}</${tag}>\n`;
    }
    case 'list': {
      const tag = node.ordered ? 'ol' : 'ul';
      const start = node.ordered && node.start !== 1 ? ` start="${node.start}"` : '';
      return `<${tag}${start}>${inner()}</${tag}>\n`;
    }
    case 'listItem':
      return `<li>${node.checked == null ? '' : `<input type="checkbox" disabled aria-label="Готово"${node.checked ? ' checked' : ''}> `}${inner()}</li>\n`;
    default:
      throw new Error(`${paths[section]}: unsupported Markdown node ${node.type}`);
  }
}

function renderCards(section) {
  const nodes = docs[section].children;
  let html = '';
  for (let index = 0; index < nodes.length; index++) {
    const heading = nodes[index];
    const label = raw(heading);
    if (
      heading.type !== 'heading' ||
      heading.depth !== 3 ||
      !/^(?:\d\.\d[a-z]|AI\.\d)$/.test(label)
    ) {
      html += render(heading, section);
      continue;
    }
    const task = nodes[index + 1]?.children?.[0];
    const paragraph = task?.children?.[0];
    const name = paragraph?.children?.[0];
    if (task?.checked == null || name?.type !== 'strong')
      throw new Error(`Нет задачи после ${label}`);
    const description = paragraph.children
      .slice(1)
      .map((child) => render(child, section))
      .join('');
    const prompt = `Начни с README и AGENTS.md. Выполни карточку ${label} из ${paths[section]}. Проверь входы и готовые изменения. Следуй docs/agent-workflow.md. Укажи проверки, ограничения, локальный коммит и следующую доступную задачу.`;
    html += `<div class="task" id="${section}--${heading.anchor}"><h3 class="cardHead"><b>${label}</b>${escape(raw(name).replace(/\.$/, ''))}</h3><p>${task.checked ? '<strong>Выполнено.</strong>' : ''}${description}</p>\n`;
    index++;
    while (
      nodes[index + 1] &&
      nodes[index + 1].type !== 'heading' &&
      !raw(nodes[index + 1]).startsWith('Выход ')
    ) {
      html += render(nodes[++index], section);
    }
    html += `<button class="clip" data-prompt="${escape(prompt)}">Скопировать поручение</button></div>\n`;
  }
  return html;
}

const firstCards = [
  'early--01a',
  'early--14a',
  'early--20a',
  'early--31a',
  'later--40a',
  'later--51a',
  'later--61a',
  'later--71a',
];
const demoSpecs = [null, null, '2', '2', '2', '3', '1', '1'];
const liveSwagger = (className = '') =>
  `<a${className ? ` class="${className}"` : ''} href="${escape(swaggerUrl)}" target="_blank" rel="noopener">Swagger действующего API ↗</a>`;

function renderDemo(id) {
  const number = Number(id[1]);
  const nodes = demos[id];
  if (nodes?.length !== 6 || !scenes[id]) throw new Error(`Неполный сценарий показа ${id}`);
  const [heading, start, person, engineer, schema, repeat] = nodes;
  const contract =
    demoSpecs[number] === null
      ? liveSwagger()
      : `<a href="swagger.html#${demoSpecs[number]}">${number > 5 ? 'Сессия и состояние сервиса' : 'Проектный Swagger'}</a>`;
  const stageStatus = ['Есть прототип', 'Работает сводка'][number] ?? 'Планируемый сценарий';
  return `<div class="eyebrow">Показ этапа ${number} · ${stageStatus}</div>${render(heading, 'briefs', { depth: 1 })}${render(start, 'briefs')}
    <div class="segments"><button data-part="0" aria-pressed="true">1. Пользователь</button><button data-part="1" aria-pressed="false">2. Техника и схема</button><button data-part="2" aria-pressed="false">Обе части</button></div>
    <div class="showcase"><div class="part">${scenes[id]}<details class="notes"><summary>Подсказки ведущему и ожидаемый результат</summary>${render(person, 'briefs')}</details></div><div class="part" hidden>${render(engineer, 'briefs')}${render(schema, 'briefs')}</div></div>
    <div class="cue">${render(repeat, 'briefs')}</div><div class="segue"><a href="#${firstCards[number]}">Открыть задачи этапа ${number}</a>${contract}<a href="#${demoIds[number + 1] ?? 'start'}">${number < 7 ? `К этапу ${number + 1} →` : 'К началу'}</a></div>`;
}

const technicalLinks = {
  eng: `<nav class="demo-api" aria-label="Документация API">${liveSwagger('demo-primary')}
    <a href="${escape(schemaUrl)}" target="_blank" rel="noopener">Живая схема OpenAPI ↗</a>
    <a href="swagger.html#2">Проектный Swagger</a>
    <p>Если вход ещё не выполнен, ссылка Swagger откроет форму входа для сотрудников.</p></nav>`,
  atlas: `<nav class="demo-api" aria-label="Технические материалы">${liveSwagger('demo-primary')}<a href="#now">Архитектура текущей версии</a></nav>
    <nav class="section-jumps" aria-label="Схемы архитектуры"><a href="#atlas--участники-и-источники">Участники</a><a href="#atlas--контейнеры-и-прикладные-модули">Контейнеры</a><a href="#atlas--данные-и-воспроизводимость">Модель данных</a><a href="#atlas--развёртывание-контроль-и-выпуск">Развёртывание</a></nav>`,
  now: `<nav class="demo-api" aria-label="Технические материалы">${liveSwagger('demo-primary')}<a href="#now--база-данных-postgresql">База данных PostgreSQL</a><a href="#eng">Схемы и API</a><a href="#atlas">Целевая архитектура</a></nav>`,
};

function renderSection(id) {
  const isDemo = demoIds.includes(id);
  let content;
  if (isDemo) content = renderDemo(id);
  else if (id === 'early' || id === 'later') content = renderCards(id);
  else {
    const nodes = id === 'briefs' ? briefs : docs[id].children;
    content = nodes
      .map(
        (node) =>
          render(node, id) +
          (node.type === 'heading' && node.depth === 1 ? (technicalLinks[id] ?? '') : ''),
      )
      .join('');
    if (id === 'start') content = `<div class="eyebrow">План разработки</div>${content}`;
  }
  return `<article id="${id}"${isDemo ? ' class="demo"' : ''} hidden>${content}</article>`;
}

const date = new Date();
const parts = {
  DATE_LONG: new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'long',
    timeZone: 'Europe/Moscow',
  }).format(date),
  DATE_SHORT: new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'short',
    timeZone: 'Europe/Moscow',
  }).format(date),
  SECTIONS: sectionIds.map(renderSection).join('\n'),
  SWAGGER_URL: escape(swaggerUrl),
};
if (unresolved.size)
  throw new Error(`В документах нет целей ссылок:\n${[...unresolved].join('\n')}`);
const html = read('scripts/delivery-plan/template.html').replace(/@@([A-Z_]+)@@/g, (_, key) => {
  if (!(key in parts)) throw new Error(`Неизвестный маркер ${key}`);
  return parts[key];
});
mkdirSync(outputDirectory, { recursive: true });
const temporary = new URL(`index.html.${process.pid}.tmp`, outputDirectory);
writeFileSync(temporary, html);
renameSync(temporary, new URL('index.html', outputDirectory));
console.log(
  `artifacts/delivery-plan/index.html · ${sectionIds.length} раздела, ${diagrams.size} схемы`,
);
