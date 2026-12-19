import assert from 'node:assert/strict';
import test from 'node:test';
import { cards, raw, markdown, stageGoals, taskGoal } from './plan.mjs';
import { checkReview } from './review.mjs';
import { boardFiles, change } from './task.mjs';

const id = '1.4b';
const open = '### 1.4b\n\n- [ ] **Чат.** Проверить ответы.';
const checked = open.replace('[ ]', '[x]');
const result = 'Чат отвечает на два вопроса.';
const checks = 'Оба ответа проверены в браузере.';
const docs = 'docs/api.md, docs/architecture.md';
const unchanged = 'Без изменений. Исправлена опечатка в подписи.';
const paragraphs = [`**Итог.** ${result}`, `**Проверка.** ${checks}`, `**Документация.** ${docs}`];
const done = [checked, ...paragraphs].join('\n\n');
const assignment = {
  state: 'active',
  owner: 'eva',
  branch: 'feat/chat',
  base: 'a'.repeat(40),
  scope: 'frontend',
  next: 'Проверить ответы',
};
const { owner, branch, base, scope, next } = assignment;
const finish = ['finish', id, owner, result, checks, docs];

function snapshot(statuses = {}, text = open) {
  const sources = { 'plan.md': text };
  return { sources, statuses, items: cards(sources, statuses) };
}

test('the desk serves only tracked source files linked by the board', () => {
  const linked = 'backend/tests/test_api.py';
  const tracked = [
    linked,
    'docs/api.md',
    'frontend/src/private.ts',
    '.env',
    'frontend/package.json',
  ];
  const html = [linked + '#example', 'frontend/missing.ts', '.env', 'frontend/package.json']
    .map((path) => `<a href="../../${path}">link</a>`)
    .join('');
  assert.deepEqual([...boardFiles(html, tracked)], [linked, 'docs/api.md']);
});

test('cards keep the acceptance criteria separate from stage exits and adjacent tasks', () => {
  const text = `${open}\n\n**Приёмка.** Два ответа.\n\n**Выход 1.** Демо.\n\n### AI.2\n\n- [ ] **Поиск.**`;
  const { items } = snapshot({ 'AI.2': { state: 'ready' } }, text);
  assert.deepEqual([...items.keys()], [id, 'AI.2']);
  const card = items.get(id);
  assert.equal(card.title, 'Чат');
  assert.deepEqual(card.body.map(raw), [' Проверить ответы.', 'Приёмка. Два ответа.']);
  assert.equal(card.state, 'plan');
  assert.equal(items.get('AI.2').state, 'ready');
});

test('cards reject malformed IDs, duplicate IDs and missing titles', () => {
  assert.throws(() => snapshot({}, open.replace(id, '1.4')), /формат ID/);
  assert.throws(() => snapshot({}, `${open}\n\n${open}`), /уникальность/);
  assert.throws(() => cards({ first: open, second: open }, {}), /уникальность/);
  assert.throws(() => snapshot({}, open.replace('**Чат.**', 'Чат.')), /название/);
});

test('a second unchecked task under an accepted ID cannot disappear from the board', () => {
  const extra = done.replace(checked, `${checked}\n- [ ] **Второй вопрос.**`);
  assert.throws(() => snapshot({}, extra), /один флажок/);
  assert.throws(() => snapshot({}, `${done}\n\nТекст.\n\n- [ ] **Вопрос.**`), /Лишний пункт/);
  assert.throws(() => snapshot({}, '### 1.4b\n\n- **Чат.**'), /один флажок/);
});

test('accepted cards carry their own result, checks and documentation decision', () => {
  const card = snapshot({}, done).items.get(id);
  assert.equal(card.state, 'done');
  assert.deepEqual(card.evidence, { result, checks, docs });
  assert.equal(snapshot({}, done.replace(docs, unchanged)).items.get(id).evidence.docs, unchanged);
  assert.throws(() => snapshot({ [id]: { state: 'ready' } }, done), /статус/);
});

test('each acceptance paragraph must occur once, outside code and on the same card', () => {
  const sibling = done.replace(id, 'AI.2');
  assert.throws(() => snapshot({}, checked + '\n\n' + paragraphs.join('\n')), /1\.4b/);
  for (const paragraph of paragraphs) {
    const missing = done.replace(paragraph, '');
    for (const text of [
      missing,
      done.replace(paragraph, paragraph.split(' ')[0]),
      done + '\n\n' + paragraph,
      done.replace(paragraph, '```md\n' + paragraph + '\n```'),
      missing + '\n\n' + sibling,
      missing + '\n\n**Выход 1.** Демо.\n\n' + paragraph,
    ]) {
      assert.throws(() => snapshot({}, text), /1\.4b|Документация/);
    }
  }
  assert.throws(() => snapshot({}, done.replace(docs, 'Без изменений.')), /1\.4b|Документация/);
});

test('status data must describe an existing open task and a complete assignment', () => {
  assert.throws(() => snapshot({ 'AI.7': { state: 'ready' } }), /статус/);
  assert.throws(() => snapshot({ [id]: { state: 'done' } }), /статус/);
  for (const state of ['active', 'review', 'blocked']) {
    for (const field of ['owner', 'branch', 'base', 'scope', 'next']) {
      assert.throws(
        () => snapshot({ [id]: { ...assignment, state, [field]: ' ' } }),
        /исполнителя/,
      );
    }
  }
});

test('assignment requires a working branch, an owner, a scope and a next step', () => {
  const board = snapshot({ [id]: { state: 'ready' } });
  const start = ['start', id, owner, scope, next];
  for (const invalid of ['', 'HEAD', 'main', 'master']) {
    assert.throws(() => change(board, start, invalid, base), /ветку/);
  }
  assert.throws(() => change(board, start.with(2, 'two words'), branch, base), /исполнителя/);
  for (const invalid of [' ', 'a\nb', 'a'.repeat(241)]) {
    for (const index of [3, 4]) {
      assert.throws(() => change(board, start.with(index, invalid), branch, base), /область/);
    }
  }
  assert.deepEqual(board.statuses[id], { state: 'ready' });
});

test('active and review assignments protect both the owner and the branch', () => {
  for (const state of ['active', 'review']) {
    const board = snapshot({ [id]: { ...assignment, state } });
    const args = state === 'active' ? ['review', id, owner, scope, next] : finish;
    assert.throws(() => change(board, args.with(2, 'bob'), branch, base), /eva.*feat\/chat/);
    assert.throws(() => change(board, args, 'fix/chat', base), /eva.*feat\/chat/);
    assert.deepEqual(board.statuses[id], { ...assignment, state });
    assert.equal(board.sources['plan.md'], open);
  }
});

test('tasks cannot skip readiness or review, or restart after acceptance', () => {
  const start = ['start', id, owner, scope, next];
  const active = snapshot({ [id]: assignment });
  assert.throws(() => change(snapshot(), start, branch, base), /статус/);
  assert.throws(() => change(active, finish, branch, base), /статус/);
  assert.throws(() => change(snapshot({}, done), start, branch, base), /статус/);
  assert.throws(() => change(snapshot(), ['ready', 'AI.7', owner], branch, base), /ID/);
});

test('blocked tasks need release before reassignment and ready clears stale metadata', () => {
  const board = snapshot({ [id]: assignment });
  const blocked = change(board, ['block', id, owner, scope, 'Нет данных'], branch, base);
  assert.equal(blocked.state, 'blocked');
  assert.equal(blocked.meta.next, 'Нет данных');
  const paused = snapshot(board.statuses);
  assert.throws(() => change(paused, ['start', id, owner, scope, next], branch, base), /статус/);
  change(paused, ['ready', id, owner], branch, base);
  assert.deepEqual(paused.statuses[id], { state: 'ready' });
});

test('invalid completion fields leave the card and its assignment intact', () => {
  const board = snapshot({ [id]: { ...assignment, state: 'review' } });
  const before = structuredClone(board);
  const invalidFields = [
    '',
    ' ',
    'a\nb',
    'a\rb',
    'a\tb',
    'a\0b',
    'a\u007fb',
    'a\u2028b',
    'a\u2029b',
  ];
  for (const index of [3, 4, 5]) {
    const prefix = index === 5 ? 'Без изменений. ' : '';
    for (const invalid of [...invalidFields, 'a'.repeat(241 - prefix.length)]) {
      const value = invalid.trim() ? prefix + invalid : invalid;
      assert.throws(
        () => change(board, finish.with(index, value), branch, base),
        /1\.4b|Документация/,
      );
    }
    assert.throws(() => change(board, finish.slice(0, index), branch, base), /1\.4b|Документация/);
  }
  assert.throws(
    () => change(board, finish.with(5, 'Без изменений.'), branch, base),
    /Документация/,
  );
  assert.throws(() => change(board, finish.with(3, '…'), branch, base), /1\.4b/);
  assert.throws(() => change(board, [...finish, 'лишнее'], branch, base), /1\.4b/);
  assert.deepEqual(board, before);
});

test('finish treats Markdown as literal text and allows 240 characters', () => {
  const board = snapshot({ [id]: { ...assignment, state: 'review' } });
  const literal = '**Чат** [ответ](link.md) <b>текст</b> `код`';
  const limit = 'а'.repeat(240);
  change(board, ['finish', id, owner, literal, limit, unchanged], branch, base);
  const card = cards(board.sources, board.statuses).get(id);
  assert.deepEqual(card.evidence, { result: literal, checks: limit, docs: unchanged });
});

test('acceptance preserves URLs as literal text without auto-linking user input', () => {
  const board = snapshot({ [id]: { ...assignment, state: 'review' } });
  const result = 'https://attacker.invalid/a_b?x=1&z=2 www.attacker.invalid test@attacker.invalid';
  const card = change(board, finish.with(3, result), branch, base);
  assert.equal(card.evidence.result, result);
  assert(!card.body[1].children.some((node) => node.type === 'link'));
});

test('completion preserves the initial base through review and updates only the accepted card', () => {
  const sibling = '### AI.2\n\n- [ ] **Поиск.**\n\n';
  const tail = '\n\n**Приёмка.** Два ответа.\n\n### AI.3\n\n- [ ] **Вопросы.**\n';
  const board = snapshot({ 'AI.2': { state: 'ready' } }, sibling + open + tail);
  function move(action, ...args) {
    board.items = cards(board.sources, board.statuses);
    const head = board.items.get(id).state === 'ready' ? base : 'b'.repeat(40);
    return change(board, [action, id, owner, ...args], branch, head);
  }
  assert.equal(move('ready').state, 'ready');
  assert.deepEqual(move('start', scope, next).meta, assignment);
  assert.equal(move('review', scope, next).state, 'review');
  assert.equal(move('start', scope, 'Исправить ответ').meta.base, base);
  assert.equal(move('review', scope, next).meta.base, base);
  const completed = move('finish', result, checks, docs);
  assert.equal(completed.state, 'done');
  assert.deepEqual(completed.evidence, { result, checks, docs });
  assert.equal(board.sources['plan.md'], sibling + done + tail);
  assert.deepEqual(board.statuses, { 'AI.2': { state: 'ready' } });
});

test('a change needs a separate documentation line listing changed files or explaining no impact', () => {
  const files = ['backend/pension/models.py', 'docs/architecture.md', 'README.md'];
  const decision = 'Документация: docs/architecture.md, README.md';
  checkReview(files, 'fix(models): validate fields\n\n' + decision + '\n');
  checkReview(['frontend/src/App.tsx'], 'Документация: ' + unchanged);
  checkReview(files, 'Документация: README.md');
  checkReview(files, 'Пояснение\0' + decision + '\0Документация: docs/typo.md');
  assert.throws(() => checkReview(files, 'Документация: docs/typo.md\0' + decision), /typo/);
  for (const message of [
    '',
    'См. ' + decision,
    'Документация: Без изменений.',
    'Документация: docs/architecture.md, docs/api.md',
    'Документация: docs/api.md, README.md',
    'Документация: https://attacker.invalid/README.md',
    decision + '\n\nДокументация: docs/api.md',
  ]) {
    assert.throws(() => checkReview(files, message), /Документация/);
  }
});

test('code, contracts, configuration and launch scripts require a review', () => {
  for (const path of [
    'backend/pension/models.py',
    'frontend/src/App.tsx',
    'frontend/vite.config.ts',
    'frontend/package.json',
    'backend/pyproject.toml',
    'infra/nginx.conf',
    'scripts/delivery-plan/plan.mjs',
    'contracts/openapi.json',
    'docs/product/plan/openapi-service.yaml',
    'Makefile',
    'compose.yaml',
    '.dockerignore',
    '.env.example',
    '.githooks/pre-commit',
    '.github/workflows/ci.yml',
  ]) {
    assert.throws(() => checkReview([path], ''), /Документация/, path);
  }
});

test('a commit or another card cannot substitute for a missing decision on an accepted card', () => {
  const paths = ['docs/product/plan/tasks.md', 'docs/api.md', 'docs/architecture.md'];
  const accepted = new Map([
    ['AI.2', unchanged],
    [id, docs],
  ]);
  checkReview(paths, '', accepted);
  for (const invalid of ['', 'Без изменений.', 'docs/api.md, README.md']) {
    accepted.set(id, invalid);
    assert.throws(
      () => checkReview(paths, 'Документация: docs/api.md', accepted),
      /1\.4b|Документация/,
    );
  }
});

test('each stage links to a real section of the vision', () => {
  const vision = markdown('# Образ\n\n## Деньги');
  const table = '| Этап | Результат |\n| --- | --- |\n| 10. Выплаты | [Доход](vision.md#деньги) |';
  assert.equal(stageGoals(table, vision).get('10'), 'деньги');
  assert.throws(
    () => stageGoals(table.replace(') |', ') [Ещё](vision.md#деньги) |'), vision),
    /vision/,
  );
  assert.throws(() => stageGoals(table.replace('деньги', 'цель'), vision), /vision/);
  assert.throws(
    () => stageGoals(table + '\n| 10. Повтор | [Доход](vision.md#деньги) |', vision),
    /vision/,
  );
});

test('a task can point to a more specific product goal within a mapped stage', () => {
  const vision = markdown('# Образ\n\n## Деньги\n\n## План');
  const stages = new Map([['1', 'деньги']]);
  const task = (extra) => cards({ plan: open + extra }, {}).get(id);
  const link = ' [Выбор](../vision.md#план)';
  assert.equal(taskGoal(task(''), stages, vision), 'деньги');
  assert.equal(taskGoal(task(link), stages, vision), 'план');
  assert.throws(() => taskGoal(task(link), new Map(), vision), /в плане нет/);
  assert.throws(() => taskGoal(task(link + link), stages, vision), /vision/);
  assert.throws(() => taskGoal(task(link.replace('план', 'нет')), stages, vision), /vision/);
});
