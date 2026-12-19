import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const version = '5.36.0';
const root = new URL('../', import.meta.url);
const outputDirectory = new URL('artifacts/delivery-plan/', root);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const contracts = [
  'contracts/openapi.json',
  'docs/product/plan/openapi-service.yaml',
  'docs/product/plan/openapi-planner.yaml',
  'docs/product/plan/openapi-sandbox.yaml',
];

const temporaryDirectory = mkdtempSync(join(tmpdir(), 'pension-swagger-'));
try {
  // npm pack downloads the published assets without installing packages or running scripts.
  const archive = execFileSync(
    'npm',
    [
      'pack',
      `swagger-ui-dist@${version}`,
      '--ignore-scripts',
      '--prefer-offline',
      '--registry=https://registry.npmjs.org/',
      '--silent',
      '--pack-destination',
      temporaryDirectory,
    ],
    { encoding: 'utf8' },
  ).trim();
  const bytes = readFileSync(join(temporaryDirectory, archive));
  if (
    createHash('sha512').update(bytes).digest('base64') !==
    'Lt6/Kb0gXmLdiabLhvso4VdJP9V7qJWB0zh0gzeXUV3+CMOTzMmvpJRSXN7EAjfwixwmoi9ezDbLHiexC7lA9A=='
  )
    throw new Error('Проверьте пакет Swagger UI');
  const asset = (name) =>
    execFileSync('tar', ['-xOf', join(temporaryDirectory, archive), `package/${name}`], {
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    });

  const licenses = ['LICENSE', 'NOTICE', 'swagger-ui-bundle.js.LICENSE.txt']
    .map((name) => `${name}\n\n${asset(name)}`)
    .join('\n\n')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;');
  const parts = {
    PLAN_LINK: 'index.html#api',
    CSS: asset('swagger-ui.css').replace(/\/\*# sourceMappingURL=.*?\*\//g, ''),
    BUNDLE: asset('swagger-ui-bundle.js').replace(/^\/\/# sourceMappingURL=.*$/gm, ''),
    LICENSES: licenses,
    CONTRACTS: JSON.stringify(contracts.map(read)).replaceAll('<', '\\u003c'),
  };
  const html = read('scripts/swagger.html').replace(/@@([A-Z_]+)@@/g, (_, key) => parts[key]);
  if (process.argv.includes('--check')) {
    if (html !== read('artifacts/delivery-plan/swagger.html'))
      throw new Error('Выполните make swagger');
  } else {
    mkdirSync(outputDirectory, { recursive: true });
    const output = new URL(`swagger.html.${process.pid}.tmp`, outputDirectory);
    writeFileSync(output, html);
    renameSync(output, new URL('swagger.html', outputDirectory));
    console.log('artifacts/delivery-plan/swagger.html');
  }
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
