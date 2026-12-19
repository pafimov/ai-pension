import assert from 'node:assert/strict';
import test from 'node:test';
import { matrix, visionFile, visionSet } from './requirements.mjs';
import { checkReview } from './review.mjs';

const sample = {
  vision: '# Продукт\n\n## Кабинет',
  prd: `[Цель](../vision.md)

| Цель | Результат | Проверка |
| --- | --- | --- |
| BG-1 | План | M-1 |

| Сценарий | Шаг | Цель |
| --- | --- | --- |
| UC-1 | Проверить | BG-1 |`,
  stories: `[Цель](../vision.md)

## US-1. План

UC-1 · BG-1 · [FR-1](SRS.md#fr-1-план)`,
  srs: `[Цель](../vision.md)

### FR-1. План

UC-1, BG-1, US-1

| Критерий | Действие | Результат |
| --- | --- | --- |
| AC-FR-1.1 | Вернуться | План виден |
| AC-FR-1.2 | Выйти | Нужен вход |`,
  trace: `[Цель](vision.md)

| Требование | Статус | Карточки |
| --- | --- | --- |
| FR-1 | В плане | [1.1a](plan/tasks.md#11a) |`,
};
const items = new Map([['1.1a', { file: 'docs/product/plan/tasks.md' }]]);

test('the matrix connects stories, requirements, checks and tasks and becomes stale with any source', () => {
  const built = matrix(sample, items);
  assert.match(built, /TC-FR-1.2 \| \[AC-FR-1.2\].*Нужен вход/);
  assert.match(built, /UserStories.md#us-1-план.*tasks.md#11a/);
  for (const [file, text] of Object.entries(sample)) {
    assert.notEqual(matrix({ ...sample, [file]: text + '\n\nИзменение.' }, items), built);
  }
});

test('rejects broken goal, story, criterion and task links', () => {
  for (const [file, from, to, pattern] of [
    ['prd', 'UC-1', 'UC-2', /PRD/],
    ['prd', '../vision.md', '../old.md', /vision/],
    ['stories', 'US-1', 'US-2', /US-1/],
    ['stories', 'fr-1-план', 'fr-2-план', /US-1/],
    ['srs', 'AC-FR-1.2', 'AC-FR-1.1', /AC-FR-1.2/],
    ['srs', 'Нужен вход', '', /AC-FR-1.2/],
    ['trace', '#11a', '#11b', /1.1a/],
    ['trace', 'FR-1', 'FR-3', /FR-3/],
    ['srs', 'UC-1, BG-1', 'UC-1, BG-2', /PRD/],
  ])
    assert.throws(
      () => matrix({ ...sample, [file]: sample[file].replace(from, to) }, items),
      pattern,
    );
  assert.throws(() => matrix(sample, new Map([...items, ['2.2a', {}]])), /2.2a/);
  assert.throws(
    () => matrix({ ...sample, stories: sample.stories + '\n\n## US-1. Повтор' }, items),
    /Повторяется US-1/,
  );
});

test('changing the vision requires each dependent document and a new explicit review', () => {
  const message = 'Документация: docs/product/vision.md, docs/product/traceability.md';
  checkReview(visionSet, message);
  for (const file of visionSet.filter((f) => f !== visionFile))
    assert.throws(
      () =>
        checkReview(
          visionSet.filter((f) => f !== file),
          message,
        ),
      (e) => e.message.includes(file),
    );
  checkReview(['docs/product/traceability.md'], '');
});

test('only the exact vision path in a commit or an accepted card counts as a vision review', () => {
  const paths = [...visionSet, 'docs/vision.md', 'docs/product/plan/tasks.md'];
  const accepted = new Map([['1.4b', 'docs/product/vision.md']]);
  checkReview(paths, '', accepted);
  assert.throws(() => checkReview(paths, ''), /vision\.md/);
  for (const decision of [
    'docs/product/traceability.md',
    'docs/vision.md',
    'Без изменений. Сверили docs/product/vision.md.',
  ]) {
    accepted.set('1.4b', decision);
    assert.throws(() => checkReview(paths, '', accepted), /vision\.md/);
    assert.throws(() => checkReview(paths, 'Документация: ' + decision), /vision\.md/);
    checkReview(paths, 'Документация: docs/product/vision.md', accepted);
  }
});

test('subheadings cannot hide acceptance criteria or detach them from their requirement', () => {
  const split = (heading) =>
    sample.srs.replace(
      '| AC-FR-1.2',
      '\n' +
        heading +
        ' Дополнительно\n\n| Критерий | Действие | Результат |\n| --- | --- | --- |\n| AC-FR-1.2',
    );
  assert.match(matrix({ ...sample, srs: split('####') }, items), /TC-FR-1.2/);
  assert.throws(() => matrix({ ...sample, srs: split('##') }, items), /вне разделов/);
});

test('rejects a story that also links to an unrelated requirement', () => {
  const stories = sample.stories + ' · [FR-2](SRS.md#fr-2-лишнее)';
  assert.throws(() => matrix({ ...sample, stories }, items), /US-1 · лишняя связь с FR-2/);
});
