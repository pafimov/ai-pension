import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const read = (file) => readFileSync(posix.join(root, file), 'utf8');
export const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trimEnd();
export const digest = (s) => createHash('sha256').update(s).digest('hex');
export const inputs = ['docs/product/plan/first-release.md', 'docs/product/plan/expansion.md'];
export const statusFile = 'docs/product/plan/status.json';
export const htmlFile = 'artifacts/delivery-plan/index.html';
export const parser = createRequire(new URL('../../frontend/package.json', import.meta.url))(
  'prettier/plugins/markdown',
).parsers.markdown;
export const raw = (node) => node.value ?? (node.children ?? []).map(raw).join('');
export const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
export function atomic(file, text) {
  const name = posix.join(root, file);
  if (existsSync(name) && read(file) === text) return;
  const temp = name + '.' + process.pid + '.tmp';
  writeFileSync(temp, text, { flag: 'wx' });
  renameSync(temp, name);
}

export function markdown(text) {
  const tree = parser.parse(text.replace(/^---\n[\s\S]*?\n---\n+/, ''), {});
  const anchors = new Set();
  let title = '';
  for (const n of tree.children) {
    if (n.type === 'heading') {
      title = raw(n);
      const key = slug(title);
      n.anchor = key;
      for (let i = 1; anchors.has(n.anchor); i++) n.anchor = key + '-' + i;
      anchors.add(n.anchor);
    }
    if (n.type === 'code' && n.lang === 'mermaid') n.title = title;
  }
  return { nodes: tree.children, anchors };
}

export function checkLinks() {
  const files = new Set(
    git('ls-files', '--cached', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean),
  );
  const docs = new Map(
    [...files]
      .filter((f) => f.endsWith('.md') && existsSync(posix.join(root, f)))
      .map((f) => [f, markdown(read(f))]),
  );
  let count = 0;
  for (const [file, { nodes }] of docs) {
    function visit(n) {
      if (n.url && ['link', 'image', 'definition'].includes(n.type) && !/^[a-z]+:/i.test(n.url)) {
        const [target, anchor] = decodeURI(n.url).split('#');
        const path = target ? posix.join(posix.dirname(file), target) : file;
        if (
          !existsSync(posix.join(root, path)) ||
          (!files.has(path) &&
            ![...files].some((f) => f.startsWith(path.replace(/\/$/, '') + '/'))) ||
          (anchor && docs.has(path) && !docs.get(path).anchors.has(anchor))
        )
          throw new Error(file + ' → ' + n.url + ' · нет файла или заголовка');
        count++;
      }
      n.children?.forEach(visit);
    }
    nodes.forEach(visit);
  }
  console.log('Проверено внутренних ссылок:', count);
}

export function hasEvidence(journal, anchor, id) {
  return (
    anchor !== 'новая-запись' &&
    journal
      .get(anchor)
      ?.split(/[^\p{L}\d.]+/u)
      .some((word) => word.replace(/\.$/, '') === id)
  );
}

export function cards(sources, statuses, journal) {
  const result = new Map();
  for (const [file, text] of Object.entries(sources)) {
    const { nodes } = markdown(text);
    let count = 0;
    for (let i = 0; i < nodes.length; i++) {
      const heading = nodes[i];
      if (heading.type !== 'heading' || heading.depth !== 3) continue;
      const id = raw(heading);
      const list = nodes[i + 1];
      if (!/^(?:\d+\.\d+[a-z]|AI\.\d+)$/.test(id) || result.has(id))
        throw new Error('Проверьте уникальность и формат ID ' + id);
      if (list?.type !== 'list' || list.children.length !== 1 || list.children[0].checked == null)
        throw new Error(id + ' · нужен один флажок на ID');
      const task = list.children[0],
        para = task.children[0],
        title = para.children[0];
      if (title?.type !== 'strong') throw new Error(id + ' · отсутствует название');
      const state = task.checked ? 'done' : (statuses[id]?.state ?? 'plan');
      if (task.checked) {
        const evidence = para.children.some(
          (c) =>
            c.type === 'link' &&
            c.url.startsWith('../../worklog.md#') &&
            hasEvidence(journal, decodeURIComponent(c.url.split('#')[1]), id),
        );
        if (!evidence)
          throw new Error(id + ' · у принятой задачи нужна ссылка на запись в журнале');
      }
      const body = [{ ...para, children: para.children.slice(1) }, ...task.children.slice(1)];
      for (
        let j = i + 2;
        j < nodes.length && nodes[j].type !== 'heading' && !raw(nodes[j]).startsWith('Выход ');
        j++
      )
        body.push(nodes[j]);
      result.set(id, {
        id,
        file,
        title: raw(title).replace(/\.$/, ''),
        body,
        state,
        line: task.position.start.line - 1,
        meta: statuses[id] ?? {},
      });
      count++;
    }
    if ((text.match(/^\s*[-+*] \[[ xX]\]/gm) ?? []).length !== count)
      throw new Error('Лишний пункт в ' + file);
  }
  for (const [id, meta] of Object.entries(statuses)) {
    const task = result.get(id);
    if (
      !task ||
      task.state === 'done' ||
      !['active', 'blocked', 'review', 'ready'].includes(meta?.state)
    )
      throw new Error('Недопустимый статус ' + id);
    if (
      meta.state !== 'ready' &&
      !['owner', 'branch', 'base', 'scope', 'next'].every(
        (key) => typeof meta[key] === 'string' && meta[key].trim(),
      )
    )
      throw new Error('Укажите исполнителя, ветку, базу, область и следующий шаг для ' + id);
  }
  return result;
}

export function journalEntries(text) {
  const entries = new Map();
  let section;
  for (const n of markdown(text).nodes) {
    if (n.type === 'heading' && n.depth <= 2) section = n.depth === 2 ? n.anchor : null;
    if (section) entries.set(section, (entries.get(section) ?? '') + raw(n) + '\n');
  }
  return entries;
}

export function load() {
  const sources = Object.fromEntries(inputs.map((f) => [f, read(f)]));
  const statuses = JSON.parse(read(statusFile));
  const journal = journalEntries(read('docs/worklog.md'));
  return { sources, statuses, journal, items: cards(sources, statuses, journal) };
}
