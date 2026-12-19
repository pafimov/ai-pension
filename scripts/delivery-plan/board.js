'use strict';
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const el = (tag, text, cls = '') => {
  const n = document.createElement(tag);
  n.textContent = text;
  n.className = cls;
  return n;
};
const states = {
  plan: 'В плане',
  ready: 'К работе',
  active: 'В работе',
  review: 'На проверке',
  blocked: 'Заблокировано',
  done: 'Готово',
};
const stages = [
  'Расчёт',
  'Кабинет',
  'Версии плана',
  'События',
  'Портфель',
  'Песочница',
  'Пилот',
  'Доступ',
  'Подключение',
  'Сопровождение',
  'Выплаты',
];
const stageName = (id) => (id === 'AI' ? 'Диалог с ИИ' : stages[id] || 'Этап ' + id);
const records = $$('.record');
const live = !!document.body.dataset.key;
const actions = {
  ready: 'Открыть для работы',
  start: 'Взять в работу',
  review: 'Передать на проверку',
  block: 'Заблокировать',
  finish: 'Принять задачу',
};
const moves = JSON.parse('@@MOVES@@');
let stage = '',
  compact = false,
  task,
  origin,
  openedFrom = '';
const narrow = matchMedia('(max-width:740px)');
const columns = [
  ['plan', 'В плане', ['plan']],
  ['ready', 'К работе', ['ready']],
  ['active', 'В работе', ['active', 'review', 'blocked']],
  ['done', 'Готово', ['done']],
];
for (const [id, title] of Object.entries(states)) $('#state').add(new Option(title, id));
for (const n of records) {
  const { stage: id, state, owner } = n.dataset;
  n.querySelector('.label').textContent = stageName(id);
  n.querySelector('.tag').textContent = ['active', 'review', 'blocked'].includes(state)
    ? states[state] + ' · ' + owner
    : '';
  n.search = [n.textContent, n.querySelector('template').content.textContent, id, owner]
    .join(' ')
    .toLowerCase();
}
for (const id of [
  '',
  ...[...new Set(records.map((n) => n.dataset.stage))].sort((a, b) =>
    a.localeCompare(b, 'ru', { numeric: true }),
  ),
]) {
  const part = records.filter((n) => !id || n.dataset.stage === id);
  const done = part.filter((n) => n.dataset.state === 'done').length;
  const button = el(
    'button',
    id === '' ? 'Все этапы' : (id === 'AI' ? '' : id + '. ') + stageName(id),
  );
  $('#mobile-stage').add(new Option(button.textContent + ' · ' + done + '/' + part.length, id));
  button.append(el('small', done + '/' + part.length));
  button.dataset.id = id;
  button.onclick = () => {
    stage = id;
    refresh();
  };
  $('#stages').append(button);
}
function filter() {
  records.forEach((n) => (n.hidden = false));
  const q = $('#query').value.trim().toLowerCase(),
    state = $('#state').value;
  const part = records.filter((n) => !stage || n.dataset.stage === stage);
  const done = part.filter((n) => n.dataset.state === 'done').length;
  const exact = records.find((n) => n.dataset.id.toLowerCase() === q);
  const shown = part.filter(
    (n) => (!state || n.dataset.state === state) && (exact ? n === exact : n.search.includes(q)),
  );
  $('#found').textContent = 'Найдено задач: ' + shown.length;
  $('#counts').textContent = 'Готово ' + done + ' из ' + part.length;
  $('#percent').textContent = Math.round((100 * done) / part.length) + '%';
  $('#progress').max = part.length;
  $('#progress').value = done;
  const ready = part.find((n) => n.dataset.state === 'ready');
  $('#subtitle').textContent = ready
    ? 'Можно начать с ' + ready.dataset.id + ' · ' + ready.querySelector('.label').textContent
    : stage
      ? 'Задачи этапа · ' + stageName(stage)
      : 'Статусы по карточкам плана';
  $$('#stages button').forEach((n) =>
    n.setAttribute('aria-pressed', String(n.dataset.id === stage)),
  );
  $('#mobile-stage').value = stage;
  $('#lanes').classList.toggle('list', compact);
  $('#kanban').setAttribute('aria-pressed', String(!compact));
  $('#list').setAttribute('aria-pressed', String(compact));
  $('#reset').hidden = !(state || q || stage);
  $('#empty').hidden = shown.length > 0;
  $('#records').append(...records);
  $('#lanes').replaceChildren();
  if (!shown.length) return;
  const ordered = narrow.matches ? [columns[1], columns[2], columns[0], columns[3]] : columns;
  for (const [key, title, values] of ordered) {
    const cards = shown.filter((n) => values.includes(n.dataset.state));
    if (!cards.length && compact) continue;
    const col = el('section', '', 'lane ' + key);
    const h = el('h2', title);
    h.append(el('span', String(cards.length)));
    col.append(h, ...cards);
    if (!cards.length)
      col.append(el('p', key === 'active' ? 'Нет активных задач' : 'Пока пусто', 'none'));
    if (cards.length > 6 && !compact && !q && !state) {
      const more = el('button', 'Ещё ' + (cards.length - 6) + ' задач', 'more');
      cards.slice(6).forEach((n) => (n.hidden = true));
      more.onclick = () => {
        cards.forEach((n) => (n.hidden = false));
        more.remove();
        cards[6].querySelector('a').focus();
      };
      col.append(more);
    }
    $('#lanes').append(col);
  }
}
const refresh = filter;
narrow.addEventListener('change', refresh);
$('#mobile-stage').onchange = (e) => {
  stage = e.target.value;
  refresh();
};
$('#query').oninput = refresh;
$('#state').onchange = refresh;
$('#reset').onclick = $('#showall').onclick = () => {
  stage = '';
  $('#state').value = '';
  $('#query').value = '';
  refresh();
  $('#query').focus();
};
$('#kanban').onclick = () => {
  compact = false;
  refresh();
};
$('#list').onclick = () => {
  compact = true;
  refresh();
};
filter();
const topics = [
  [
    'Приложение',
    ['capabilities', 'Что работает сейчас'],
    ['now', 'Устройство приложения'],
    ['now--механизмы-приложения', 'Механизмы'],
    ['now--база-данных-postgresql', 'База данных'],
    ['eng', 'Схемы взаимодействия'],
    ['api', 'API и Swagger'],
    ['ops', 'Запуск и восстановление'],
  ],
  [
    'Решения и расчёты',
    ['adr1', 'Стек'],
    ['adr2', 'Деньги и доступ'],
    ['adr4', 'Прогноз выплат'],
    ['adr6', 'Хранение плана'],
    ['adr3', 'Тестовый снимок'],
    ['core', 'Учебный расчёт'],
  ],
  [
    'Проект развития',
    ['atlas', 'Целевая архитектура'],
    ['adr5', 'Версии и источники'],
    ['sandbox', 'Виртуальные заявки'],
  ],
];
const titles = new Map();
for (const [group, ...entries] of topics) {
  $('#topics').append(el('strong', group));
  const opt = el('optgroup', '');
  opt.label = group;
  for (const [id, label] of entries) {
    titles.set(id, label);
    const a = el('a', label);
    a.href = '#' + id;
    $('#topics').append(a);
    opt.append(new Option(label, id));
  }
  $('#topic').append(opt);
}
const total = $$('.diagram').length;
const noun = { one: 'схема', few: 'схемы', many: 'схем' }[new Intl.PluralRules('ru').select(total)];
$('#schema-count').textContent = total + ' ' + noun + ' · 4 контракта OpenAPI';
$('#topic').onchange = (e) => (location.hash = e.target.value);
function server() {
  let address;
  try {
    const u = new URL($('#server').value);
    if (
      ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) &&
      u.protocol === 'http:' &&
      !u.username &&
      !u.password
    )
      address = u.origin;
  } catch {}
  $('#address-error').textContent = address ? '' : 'Введите адрес локального стенда из make url';
  for (const [id, path] of [
    ['live', 'docs'],
    ['json', 'openapi.json'],
  ]) {
    if (address) $('#' + id).href = address + '/api/v1/' + path;
    else $('#' + id).removeAttribute('href');
  }
}
$('#server').oninput = server;
server();

function openTask(record) {
  const { id, state, owner, scope, next, stage } = record.dataset;
  if (!$('#detail').open) origin = document.activeElement;
  task = record;
  $('#number').textContent = id + ' · ' + stageName(stage);
  $('#title').textContent = record.querySelector('strong').textContent;
  $('#status').textContent = states[state];
  $('#description').replaceChildren(record.querySelector('template').content.cloneNode(true));
  $('#feedback').textContent = '';
  $('#update').hidden = true;
  $('#update').reset();
  $('#edit').hidden = state === 'done';
  $('#owner').value = owner;
  $('#scope').value = scope;
  $('#next').value = next;
  $('#action').replaceChildren(...moves[state].map((k) => new Option(actions[k], k)));
  if (state === 'active')
    $('#action').querySelector('[value=start]').textContent = 'Обновить назначение';
  if (!$('#detail').open) $('#detail').showModal();
  else $('#detail .close').focus();
  $('#detail').scrollTop = 0;
}
$('#copy').onclick = async () => {
  const text =
    'Начни с README, AGENTS.md и docs/product/vision.md#' +
    task.dataset.goal +
    '. Проверь актуальность ветки и назначение задачи ' +
    task.dataset.id +
    ' «' +
    $('#title').textContent +
    '». Найди требования к задаче в docs/product/sources/RTM.md. Следуй docs/agent-workflow.md. Учитывай зависимости, передай проверенный результат и ограничения.';
  try {
    await navigator.clipboard.writeText(text);
    $('#feedback').textContent = 'Поручение скопировано';
  } catch {
    const box = el('textarea', text);
    box.readOnly = true;
    $('#feedback').replaceChildren(box);
    box.select();
  }
};
function formFields() {
  const action = $('#action').value;
  const assignment = $('#assignment-fields');
  const acceptance = $('#acceptance-fields');
  assignment.hidden = assignment.disabled = action === 'ready' || action === 'finish';
  acceptance.hidden = acceptance.disabled = action !== 'finish';
  $('#feedback').textContent = '';
}
$('#action').onchange = formFields;
$('#edit').onclick = () => {
  if (!live) {
    $('#feedback').textContent =
      'Для записи в репозиторий запустите make desk в рабочей ветке и откройте указанный адрес.';
    return;
  }
  $('#update').hidden = !$('#update').hidden;
  formFields();
  if (!$('#update').hidden) $('#action').focus();
};
$('#update').onsubmit = async (e) => {
  e.preventDefault();
  const { key, version } = document.body.dataset;
  const action = $('#action').value;
  const details =
    action === 'finish'
      ? ['#outcome', '#verification', '#documentation'].map((id) =>
          $(id)
            .value.trim()
            .replace(/[\r\n]+/g, ' '),
        )
      : [$('#scope').value, $('#next').value];
  const args = [action, task.dataset.id, $('#owner').value, ...details];
  const button = $('#update button');
  button.disabled = true;
  try {
    const r = await fetch('/task', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Board': key },
      body: JSON.stringify({ args, version }),
    });
    if (!r.ok) throw Error(await r.text());
    location.reload();
  } catch (e) {
    $('#feedback').textContent = e.message;
    button.disabled = false;
  }
};
function showVision(id) {
  const vision = $('#vision');
  if (!vision.open) vision.showModal();
  const chapter = vision.querySelectorAll('.chapter');
  const target = [...chapter].find((n) => n.id === id);
  if (target) {
    const heading = target.querySelector('h3');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  } else vision.scrollTop = 0;
}
document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href^="#vision"]');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  showVision(link.getAttribute('href').slice(1));
});
$('#vision').addEventListener('close', () => {
  if (location.hash.startsWith('#vision')) history.replaceState(null, '', '#board');
});
function route() {
  let id;
  try {
    id = decodeURIComponent(location.hash.slice(1));
  } catch {
    id = 'board';
  }
  if (id === 'vision' || id.startsWith('vision--')) {
    showVision(id);
    return;
  }
  if ($('#vision').open) $('#vision').close();
  const selected = records.find((n) => id === 'task-' + n.dataset.id);
  if (!selected && $('#detail').open) $('#detail').close();
  if (selected) {
    openTask(selected);
    return;
  }
  openedFrom = location.hash || '#board';
  const key = id.split('--')[0],
    tech = titles.has(key);
  $('#board').hidden = tech;
  $('#tech').hidden = !tech;
  $('#tab-board').classList.toggle('selected', !tech);
  $('#tab-tech').classList.toggle('selected', tech);
  $(tech ? '#tab-tech' : '#tab-board').setAttribute('aria-current', 'page');
  $(tech ? '#tab-board' : '#tab-tech').removeAttribute('aria-current');
  document.title = (tech ? titles.get(key) : 'Доска задач') + ' · Личная пенсия';
  if (!tech) {
    if (id === 'board') window.scrollTo(0, 0);
    return;
  }
  const page = document.getElementById(key);
  const node = document.getElementById(id) || page;
  const topic = titles.has(id) ? id : key;
  $('#topic').value = topic;
  $$('#topics a').forEach((n) => {
    const selected = n.getAttribute('href') === '#' + topic;
    n.classList.toggle('selected', selected);
    if (selected) n.setAttribute('aria-current', 'location');
    else n.removeAttribute('aria-current');
  });
  $$('#tech article').forEach((n) => (n.hidden = n !== page));
  $('#current').textContent = titles.get(key);
  $('#apis').hidden = key !== 'api';
  $('#toc').replaceChildren(
    ...[...page.querySelectorAll('h3')].slice(1).map((h) => {
      const a = el('a', h.textContent);
      a.href = '#' + (h.id || h.parentNode.id);
      return a;
    }),
  );
  if (node === page) window.scrollTo(0, 0);
  else node.scrollIntoView({ block: 'start' });
}
window.onhashchange = route;
$('#detail').addEventListener('close', () => {
  if (location.hash.startsWith('#task-')) history.replaceState(null, '', openedFrom || '#board');
  origin?.focus({ preventScroll: true });
});
for (const n of $$('.close')) n.onclick = () => n.closest('dialog').close();
$('#mode').onclick = () => {
  $('#mode-text').textContent = live
    ? 'Редактирование доступно. Команда сохранения обновляет файлы этой рабочей копии.'
    : 'Открыта сохранённая копия. Можно искать задачи, смотреть схемы и копировать поручения.';
  $('#help').showModal();
};
let actualWidth;
function zoom(width) {
  const img = $('.canvas img');
  img.style.width = width ? Math.max(100, Math.min(12000, Math.round(width))) + 'px' : '100%';
  $('#actual').setAttribute('aria-pressed', String(width === actualWidth));
  $('#fit').setAttribute('aria-pressed', String(!width));
}
$('#actual').onclick = () => zoom(actualWidth);
$('#fit').onclick = () => zoom();
$('#plus').onclick = () => zoom($('.canvas img').clientWidth * 1.25);
$('#minus').onclick = () => zoom($('.canvas img').clientWidth / 1.25);
for (const button of $$('.diagram'))
  button.onclick = () => {
    const img = button.querySelector('img');
    $('#caption').textContent = img.alt;
    $('.canvas img').src = img.src;
    $('.canvas img').alt = img.alt;
    $('#zoom').showModal();
    actualWidth = Number(button.dataset.width);
    zoom();
    $('.canvas').scrollTo(0, 0);
  };
route();
