import assert from 'node:assert/strict';
import test from 'node:test';
import { cards, journalEntries, raw, markdown, stageGoals, taskGoal } from './plan.mjs';
import { checkReview } from './review.mjs';
import { change } from './task.mjs';

const id = '1.4b';
const open = '### 1.4b\n\n- [ ] **Чат.** Проверить ответы.';
const anchor = '14b-чат';
const done = '### 1.4b\n\n- [x] **Чат.** Проверить ответы. [Результат](../../worklog.md#14b-чат)';
const journal = journalEntries(`# Журнал разработки

## Смежная задача

Проверена 11.4b.

## 1.4b. Чат

Оба ответа проверены.

**Документация.** Обновили [путь](product/customer-experience.md).

## Проверка

[Карточка 1.4b](plan.md#14b)

**Документация.** Без изменений. Исправлена опечатка в подписи.

## Новая запись

Пример для 1.4b.`);
const assignment = {
  state: 'active',
  owner: 'eva',
  branch: 'feat/chat',
  base: 'a'.repeat(40),
  scope: 'frontend',
  next: 'Проверить ответы',
};
const { owner, branch, base, scope, next } = assignment;

function snapshot(statuses = {}, text = open) {
  const sources = { 'plan.md': text };
  return { sources, statuses, journal, items: cards(sources, statuses, journal) };
}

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
  assert.throws(() => cards({ first: open, second: open }, {}, journal), /уникальность/);
  assert.throws(() => snapshot({}, open.replace('**Чат.**', 'Чат.')), /название/);
});

test('a second unchecked task under an accepted ID cannot disappear from the board', () => {
  assert.throws(() => snapshot({}, `${done}\n- [ ] **Второй вопрос.**`), /один флажок/);
  assert.throws(() => snapshot({}, `${done}\n\nТекст.\n\n- [ ] **Вопрос.**`), /Лишний пункт/);
  assert.throws(() => snapshot({}, '### 1.4b\n\n- **Чат.**'), /один флажок/);
});

test('accepted cards require a worklog link to an existing section and no open status', () => {
  assert.equal(snapshot({}, done).items.get(id).state, 'done');
  assert.throws(() => snapshot({}, open.replace('[ ]', '[x]')), /журнал/);
  for (const other of ['missing', 'новая-запись', 'смежная-задача'])
    assert.throws(() => snapshot({}, done.replace(anchor, other)), /журнал/);
  assert.throws(() => snapshot({}, done.replace('worklog.md', 'other.md')), /журнал/);
  assert.throws(() => snapshot({ [id]: { state: 'ready' } }, done), /статус/);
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
    const args =
      state === 'active' ? ['review', id, owner, scope, next] : ['finish', id, owner, anchor];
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
  assert.throws(() => change(active, ['finish', id, owner, anchor], branch, base), /статус/);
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

test('finish refuses missing, unrelated and template worklog sections', () => {
  const board = snapshot({ [id]: { ...assignment, state: 'review' } });
  for (const invalid of ['', 'missing', 'журнал-разработки', 'новая-запись', 'смежная-задача']) {
    assert.throws(() => change(board, ['finish', id, owner, invalid], branch, base), /журнал/);
  }
  assert.equal(board.sources['plan.md'], open);
  assert.equal(board.statuses[id].state, 'review');
});

test('finish accepts the task ID in the body of the selected worklog entry', () => {
  const board = snapshot({ [id]: { ...assignment, state: 'review' } });
  change(board, ['finish', id, owner, 'проверка'], branch, base);
  assert.equal(board.sources['plan.md'], done.replace(anchor, 'проверка'));
});

test('completion preserves the initial base through review and updates only the accepted card', () => {
  const sibling = '### AI.2\n\n- [ ] **Поиск.**\n\n';
  const board = snapshot({ 'AI.2': { state: 'ready' } }, sibling + open);
  function move(action, ...args) {
    board.items = cards(board.sources, board.statuses, journal);
    const head = board.items.get(id).state === 'ready' ? base : 'b'.repeat(40);
    return change(board, [action, id, owner, ...args], branch, head);
  }
  assert.equal(move('ready').state, 'ready');
  assert.deepEqual(move('start', scope, next).meta, assignment);
  assert.equal(move('review', scope, next).state, 'review');
  assert.equal(move('start', scope, 'Исправить ответ').meta.base, base);
  assert.equal(move('review', scope, next).meta.base, base);
  assert.equal(move('finish', anchor).state, 'done');
  assert.equal(board.sources['plan.md'], sibling + done);
  assert.deepEqual(board.statuses, { 'AI.2': { state: 'ready' } });
});

test('closure rejects an entry with no documentation decision', () => {
  const board = snapshot({ [id]: { ...assignment, state: 'review' } });
  board.journal = journalEntries('## Проверка\n\n1.4b принята.');
  assert.throws(
    () => change(board, ['finish', id, owner, 'проверка'], branch, base),
    /Документация/,
  );
  assert.equal(board.sources['plan.md'], open);
});

test('a change needs a new review referencing an updated document or explaining no impact', () => {
  const base = '## Старая запись\n\n**Документация.** Без изменений. Уточнили текст на кнопке.\n';
  const after = base + '\n## Работа\n\n';
  const files = ['backend/pension/models.py', 'docs/architecture.md'];
  const note = '**Документация.** Исправили [описание](architecture.md#данные).';
  checkReview(files, base, after + note);
  checkReview(
    ['frontend/src/App.tsx'],
    base,
    after + '**Документация.** Без изменений. Исправили опечатку.',
  );
  checkReview(['docs/worklog.md'], base, base);
  for (const text of [
    after,
    after + '**Документация.** Без изменений.',
    after + note.replace('architecture', 'api'),
    after + '```md\n' + note + '\n```',
    base + '\n## Новая запись\n\n' + note,
    base + '\n## Новая запись\n\n## Новая запись\n\n' + note,
    base.replace('Старая запись', 'Архив'),
  ]) {
    assert.throws(() => checkReview(files, base, text), /Документация/);
  }
  assert.throws(
    () => checkReview(['infra/nginx.conf'], base, base.replace('кнопке.', 'кнопке.\n\nПрочее.')),
    /Документация/,
  );
});

test('configuration and launch scripts require a review too', () => {
  for (const path of [
    'frontend/vite.config.ts',
    'frontend/package.json',
    'backend/pyproject.toml',
    '.env.example',
    '.githooks/pre-commit',
    '.github/workflows/ci.yml',
  ]) {
    assert.throws(() => checkReview([path], '', ''), /Документация/);
  }
});

test('review accepts a repeated reason for another fix, punctuation and nested local links', () => {
  const base = '## Старая кнопка\n\n**Документация.** Без изменений. Исправлена опечатка.\n';
  const after = base + '\n## Другая кнопка\n\n';
  const paths = ['frontend/src/Buttons.tsx', 'docs/architecture.md'];
  for (const text of [
    'Без изменений. «Моя пенсия» работает по-прежнему.',
    'Без изменений. 1.4c меняет только отступ.',
    'Без изменений. Исправлена опечатка.',
    'Исправили **[пояснение](architecture.md)**.',
  ]) {
    checkReview(paths, base, after + '**Документация.** ' + text);
  }
  assert.equal(
    journalEntries('## Запись\n\n**Документация.** [Ссылка](https://attacker.invalid/page.md)').get(
      'запись',
    ).reviews.length,
    0,
  );
});

test('manual acceptance needs a review in the linked journal section', () => {
  const paths = ['docs/product/plan/first-release.md'];
  const accepted = new Map([['1.4b', 'чат']]);
  const decision = '**Документация.** Обновили [вопросы](product/plan/first-release.md).';
  const entry = '## Чат\n\n1.4b\n\n';
  assert.throws(() => checkReview(paths, '', entry + '## Другое\n\n' + decision, accepted), /1.4b/);
  checkReview(paths, '', entry + decision, accepted);
  assert.equal(snapshot({}, done).items.get(id).evidence, anchor);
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
  const task = (extra) => cards({ plan: open + extra }, {}, journal).get(id);
  const link = ' [Выбор](../vision.md#план)';
  assert.equal(taskGoal(task(''), stages, vision), 'деньги');
  assert.equal(taskGoal(task(link), stages, vision), 'план');
  assert.throws(() => taskGoal(task(link), new Map(), vision), /в плане нет/);
  assert.throws(() => taskGoal(task(link + link), stages, vision), /vision/);
  assert.throws(() => taskGoal(task(link.replace('план', 'нет')), stages, vision), /vision/);
});
