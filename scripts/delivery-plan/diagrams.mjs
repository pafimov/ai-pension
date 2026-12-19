import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const requireFrontend = createRequire(new URL('../../frontend/package.json', import.meta.url));
const { chromium } = requireFrontend('playwright');

function mermaidBundle() {
  const directory = mkdtempSync(join(tmpdir(), 'pension-mermaid-'));
  try {
    const archive = execFileSync(
      'npm',
      [
        'pack',
        'mermaid@11.12.2',
        '--ignore-scripts',
        '--prefer-offline',
        '--registry=https://registry.npmjs.org/',
        '--silent',
        '--pack-destination',
        directory,
      ],
      { encoding: 'utf8' },
    ).trim();
    const bytes = readFileSync(join(directory, archive));
    if (
      createHash('sha512').update(bytes).digest('base64') !==
      'n34QPDPEKmaeCG4WDMGy0OT6PSyxKCfy2pJgShP+Qow2KLrvWjclwbc3yXfSIf4BanqWEhQEpngWwNp/XhZt6w=='
    )
      throw new Error('Проверьте пакет Mermaid');
    return execFileSync('tar', ['-xOf', join(directory, archive), 'package/dist/mermaid.min.js'], {
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export async function renderDiagrams(sources) {
  const bundle = mermaidBundle();
  const executablePath = process.env.E2E_CHROMIUM_PATH;
  const browser = await chromium.launch(
    executablePath
      ? { executablePath }
      : existsSync(chromium.executablePath())
        ? {}
        : { channel: 'chrome' },
  );
  try {
    const page = await browser.newPage({ offline: true });
    await page.addScriptTag({ content: bundle });
    const diagrams = await page.evaluate(async (sources) => {
      const mermaid = window.mermaid.default ?? window.mermaid;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        htmlLabels: false,
        theme: 'base',
        deterministicIds: true,
        deterministicIDSeed: 'pension',
        themeVariables: {
          fontFamily: 'system-ui, sans-serif',
          primaryColor: '#e5f5f2',
          primaryBorderColor: '#529c90',
          primaryTextColor: '#17263a',
          secondaryColor: '#f1f8f6',
          lineColor: '#497a77',
        },
      });
      const diagrams = [];
      for (const [index, { source, file, title }] of sources.entries()) {
        try {
          const { svg } = await mermaid.render(`pension-diagram-${index + 1}`, source);
          const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
          const width = Number(root.getAttribute('viewBox')?.split(/\s+/)[2]);
          if (!Number.isFinite(width) || width <= 0) throw new Error('Invalid SVG viewBox');
          diagrams.push({ svg, width: Math.ceil(width) });
        } catch (error) {
          throw new Error(`${file}, «${title}»: ${error.message}`);
        }
      }
      return diagrams;
    }, sources);
    return new Map(sources.map(({ source }, index) => [source, diagrams[index]]));
  } finally {
    await browser.close();
  }
}
