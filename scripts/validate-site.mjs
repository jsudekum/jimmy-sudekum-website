import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HtmlValidate } from 'html-validate';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { createPortfolio } from '../server.mjs';

const dataDir = mkdtempSync(join(tmpdir(), 'portfolio-validate-'));
const server = createPortfolio({ dataDir, local: true, lookup: async () => null });
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address();
const base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
const failures = [];

try {
  const health = await fetch(base + '/healthz');
  if (!health.ok) failures.push(`healthz returned ${health.status}`);

  const sitemap = await (await fetch(base + '/sitemap.txt')).text();
  const paths = sitemap
    .trim()
    .split('\n')
    .map((url) => new URL(url).pathname);
  const validator = new HtmlValidate({
    extends: ['html-validate:recommended', 'html-validate:document', 'html-validate:a11y'],
    rules: { 'require-sri': 'off' },
  });
  const internal = new Set();

  for (const path of paths) {
    const response = await fetch(base + path);
    const html = await response.text();
    if (!response.ok) failures.push(`${path} returned ${response.status}`);
    const report = await validator.validateString(html, path);
    for (const result of report.results)
      for (const message of result.messages)
        if (message.severity === 2) failures.push(`${path}: ${message.message} (${message.ruleId})`);
    for (const match of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const href = match[1].replaceAll('&#38;', '&');
      if (href.startsWith('/') && !href.startsWith('//')) internal.add(href.split('#')[0]);
    }
  }

  for (const path of internal) {
    if (!path) continue;
    const response = await fetch(base + path, { method: 'HEAD' });
    if (!response.ok) failures.push(`internal link ${path} returned ${response.status}`);
  }

  const browser = await chromium.launch();
  try {
    // Same selected pages at desktop and phone sizes. Reduced motion keeps
    // panel transitions from making axe results timing-dependent.
    /** @type {{ name: string, options: import('playwright').BrowserContextOptions }[]} */
    const viewports = [
      { name: 'desktop', options: { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' } },
      {
        name: 'mobile',
        options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' },
      },
    ];
    const axePaths = ['/', '/more-work', paths.find((p) => p.startsWith('/work/'))].filter(Boolean);
    for (const { name, options } of viewports) {
      const context = await browser.newContext(options);
      try {
        const page = await context.newPage();
        for (const path of axePaths) {
          await page.goto(base + path, { waitUntil: 'domcontentloaded' });
          await page.waitForTimeout(300);
          const results = await new AxeBuilder({ page }).exclude('iframe').analyze();
          for (const violation of results.violations)
            if (['serious', 'critical'].includes(violation.impact))
              failures.push(
                `${path} [${name}]: axe ${violation.id} (${violation.impact}) ${violation.nodes.map((node) => node.html).join(' ')}`,
              );
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }

  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(
      `Validated ${paths.length} pages, ${internal.size} internal links, health endpoint, and desktop/mobile axe checks.`,
    );
  }
} finally {
  await new Promise((resolve) => server.close(resolve));
  rmSync(dataDir, { recursive: true, force: true });
}
