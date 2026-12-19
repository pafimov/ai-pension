import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, realpathSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  atomic,
  documentation,
  cards,
  digest,
  git,
  htmlFile,
  load,
  read,
  root,
  statusFile,
} from './plan.mjs';

export const moves = {
  plan: ['ready', 'block'],
  ready: ['start', 'block'],
  active: ['review', 'block', 'ready', 'start'],
  review: ['finish', 'start', 'block'],
  blocked: ['ready', 'block'],
  done: [],
};

function validField(text) {
  return (
    typeof text === 'string' &&
    text.trim() &&
    text.length <= 240 &&
    !/[\u0000-\u001f\u007f\u2028\u2029]/u.test(text)
  );
}

function literal(text) {
  return text.trim().replace(/[\\*\[\]_`<>~&:@]|(?<=\bwww)\./gi, '\\$&');
}

export function change(snapshot, args, branch, base) {
  const [action, id, owner, scope, next, docs] = args;
  const { items, sources, statuses } = snapshot;
  const item = items.get(id);
  if (!item || !moves[item.state].includes(action))
    throw new Error('Проверьте ID и текущий статус задачи');
  if (!branch || ['main', 'master', 'HEAD'].includes(branch))
    throw new Error('Сначала создайте рабочую ветку');
  if (!owner || !/^[\p{L}\d._-]{1,48}$/u.test(owner))
    throw new Error('Укажите короткое имя исполнителя');
  if (
    ['active', 'review'].includes(item.state) &&
    (item.meta.owner !== owner || item.meta.branch !== branch)
  )
    throw new Error('Задачу ведёт ' + item.meta.owner + ' в ' + item.meta.branch);
  if (action === 'finish') {
    if (args.length !== 6 || ![scope, next, docs].every(validField))
      throw new Error(
        id + ' · нужны итог, проверка и решение о документации до 240 символов каждое',
      );
    documentation(docs.trim());
    const lines = sources[item.file].split('\n');
    if (!lines[item.line].startsWith('- [ ] **')) throw new Error('Проверьте строку задачи');
    lines[item.line] = lines[item.line].replace('- [ ]', '- [x]');
    lines.splice(
      item.endLine,
      0,
      '',
      '**Итог.** ' + literal(scope),
      '',
      '**Проверка.** ' + literal(next),
      '',
      '**Документация.** ' + literal(docs),
    );
    const updated = lines.join('\n');
    const remaining = { ...statuses };
    delete remaining[id];
    const accepted = cards({ ...sources, [item.file]: updated }, remaining).get(id);
    sources[item.file] = updated;
    delete statuses[id];
    return accepted;
  } else if (action === 'ready') {
    statuses[id] = { state: 'ready' };
  } else {
    if (![scope, next].every(validField))
      throw new Error('Укажите область работы и следующий шаг или причину блокировки');
    statuses[id] = {
      state: { start: 'active', review: 'review', block: 'blocked' }[action],
      owner,
      scope,
      next,
      branch,
      base: item.meta.branch === branch ? item.meta.base : base,
    };
  }
  return cards(sources, statuses).get(id);
}

function build() {
  execFileSync(process.execPath, ['scripts/delivery-plan/build.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

const claimsDir = () => resolve(root, git('rev-parse', '--git-common-dir'), 'pension-tasks');
function claimFor(dir, id) {
  const path = join(dir, id);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}
function list() {
  const dir = claimsDir();
  const { items, statuses } = load();
  for (const id of new Set([...Object.keys(statuses), ...items.keys()])) {
    const item = items.get(id);
    const meta = claimFor(dir, item.id) ?? item.meta;
    console.log(
      [
        item.id,
        meta.state ?? item.state,
        item.title,
        meta.owner,
        meta.branch,
        meta.base?.slice(0, 8),
        meta.scope,
        meta.next,
      ]
        .filter(Boolean)
        .join(' · '),
    );
  }
}

export function update(args, expected) {
  const dir = claimsDir();
  mkdirSync(dir, { recursive: true });
  const lock = join(dir, 'writing');
  try {
    mkdirSync(lock);
  } catch {
    throw new Error('Доску обновляет другой процесс. Повторите после завершения записи.');
  }
  try {
    const snapshot = load(),
      [action, id] = args;
    if (!snapshot.items.has(id)) throw new Error('Нет задачи с таким ID');
    if (expected && expected !== digest(read(htmlFile)))
      throw new Error('Доска изменилась. Обновите страницу');
    const claim = join(dir, id);
    const branch = git('branch', '--show-current');
    const previous = claimFor(dir, id);
    if (
      previous &&
      !(
        previous.state === 'blocked' &&
        action === 'ready' &&
        snapshot.items.get(id).state === 'blocked'
      ) &&
      (previous.branch !== branch || previous.owner !== args[2])
    )
      throw new Error('Задачу ведёт ' + previous.owner + ' в ' + previous.branch);
    const item = change(snapshot, args, branch, git('rev-parse', 'HEAD'));
    const before = Object.fromEntries([item.file, statusFile, htmlFile].map((f) => [f, read(f)]));
    try {
      if (action === 'finish') atomic(item.file, snapshot.sources[item.file]);
      atomic(statusFile, JSON.stringify(snapshot.statuses, null, 2) + '\n');
      build();
      if (['active', 'review', 'blocked'].includes(item.state))
        writeFileSync(claim, JSON.stringify(item.meta));
      else rmSync(claim, { force: true });
    } catch (error) {
      for (const [file, s] of Object.entries(before)) atomic(file, s);
      throw error;
    }
    console.log(id, item.state, branch);
  } finally {
    rmSync(lock, { recursive: true });
  }
}

export function boardFiles(html, tracked) {
  const links = new Set(
    [...html.matchAll(/href="\.\.\/\.\.\/([^"#?]+)/g)].map((match) => match[1]),
  );
  return new Set(
    tracked.filter((file) => {
      const ext = extname(file);
      if (ext === '.md') return true;
      if (/^(docs|architecture|contracts)\//.test(file))
        return ['.yaml', '.json', '.png'].includes(ext);
      return (
        links.has(file) &&
        (file === 'compose.yaml' || ['.py', '.ts', '.tsx', '.conf'].includes(ext))
      );
    }),
  );
}

function serve() {
  const nonce = randomBytes(24).toString('hex');
  const publicDocs = boardFiles(read(htmlFile), git('ls-files', '-z').split('\0'));
  const server = createServer(async (req, res) => {
    const host = '127.0.0.1:' + server.address().port;

    const end = (code, text, type = 'text/plain; charset=utf-8') => {
      res.writeHead(code, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'no-referrer',
      });
      res.end(text);
    };
    if (req.headers.host !== host) return end(403, 'Недопустимый адрес');
    try {
      const url = new URL(req.url, 'http://' + host);
      if (req.method === 'POST' && url.pathname === '/task') {
        if (
          req.headers.origin !== 'http://' + host ||
          req.headers['x-board'] !== nonce ||
          req.headers['content-type'] !== 'application/json'
        )
          return end(403, 'Обновите страницу доски');
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 4096) return end(413, 'Слишком большой запрос');
        }
        const { args, version } = JSON.parse(body);
        if (
          !version ||
          !Array.isArray(args) ||
          (args[0] === 'finish' ? args.length !== 6 : args.length > 5) ||
          !args.every((a) => typeof a === 'string')
        )
          return end(400, 'Недопустимые поля');
        update(args, version);
        return end(200, 'Сохранено');
      }
      if (req.method !== 'GET') return end(405, 'Метод недоступен');
      if (url.pathname === '/') {
        res.writeHead(302, { Location: '/' + htmlFile });
        return res.end();
      }
      const file = decodeURIComponent(url.pathname.slice(1));
      if (file === htmlFile) {
        const html = read(file);
        return end(
          200,
          html.replace(
            '<body>',
            '<body data-key="' + nonce + '" data-version="' + digest(html) + '">',
          ),
          'text/html; charset=utf-8',
        );
      }
      if (file === 'artifacts/delivery-plan/swagger.html')
        return end(200, read(file), 'text/html; charset=utf-8');
      if (
        publicDocs.has(file) &&
        realpathSync(join(root, file)) === resolve(realpathSync(root), file)
      )
        return end(
          200,
          readFileSync(join(root, file)),
          file.endsWith('.png') ? 'image/png' : 'text/plain; charset=utf-8',
        );
      return end(404, 'Откройте исходник в репозитории');
    } catch (e) {
      return end(409, e.message);
    }
  });
  server.listen(0, '127.0.0.1', () =>
    console.log('Доска задач http://127.0.0.1:' + server.address().port + '/'),
  );
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const args = process.argv.slice(2);
    if (args[0] === 'serve') {
      build();
      serve();
    } else if (!args.length || args[0] === 'list') {
      list();
    } else update(args);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
