// Рендеринг діаграм: docs/diagrams/*.mmd (Mermaid) та Use Case (власний SVG) → SVG + PNG.
// Запуск: npm run diagrams
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';
import { buildUseCaseSvg } from './usecase.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'docs', 'diagrams');
const MERMAID = fs.readFileSync(path.join(ROOT, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js'), 'utf8');

const browser = await launch();
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 1200, deviceScaleFactor: 2 });

async function shot(svg, out) {
  await page.setContent(`<!DOCTYPE html><html><body style="margin:0;background:#fff">
    <div id="c" style="display:inline-block;padding:16px;background:#fff">${svg}</div></body></html>`);
  const el = await page.$('#c');
  await el.screenshot({ path: out });
}

// Use Case
const uc = buildUseCaseSvg();
fs.writeFileSync(path.join(DIR, 'use-case.svg'), uc);
await shot(uc, path.join(DIR, 'use-case.png'));
console.log('✔ use-case');

// Mermaid
await page.setContent('<!DOCTYPE html><html><body></body></html>');
await page.addScriptTag({ content: MERMAID });
await page.evaluate(() => window.mermaid.initialize({
  startOnLoad: false,
  theme: 'default',
  fontFamily: 'Segoe UI, Arial, sans-serif',
  securityLevel: 'loose',
  flowchart: { htmlLabels: true, curve: 'basis' },
  er: { layoutDirection: 'LR' },
  sequence: { mirrorActors: false, wrap: true },
}));
for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.mmd'))) {
  const name = file.replace(/\.mmd$/, '');
  const code = fs.readFileSync(path.join(DIR, file), 'utf8');
  const svg = await page.evaluate(async (id, src) => (await window.mermaid.render(id, src)).svg, `d_${name.replace(/\W/g, '_')}`, code);
  fs.writeFileSync(path.join(DIR, `${name}.svg`), svg);
  const p2 = await browser.newPage();
  await p2.setViewport({ width: 1600, height: 1200, deviceScaleFactor: 2 });
  await p2.setContent(`<!DOCTYPE html><html><body style="margin:0;background:#fff"><div id="c" style="display:inline-block;padding:16px;background:#fff">${svg}</div></body></html>`);
  // Mermaid задає max-width у відсотках — фіксуємо натуральну ширину
  await p2.evaluate(() => {
    const s = document.querySelector('svg');
    const vb = s.viewBox.baseVal;
    s.style.maxWidth = 'none';
    s.setAttribute('width', vb.width);
    s.setAttribute('height', vb.height);
  });
  await (await p2.$('#c')).screenshot({ path: path.join(DIR, `${name}.png`) });
  await p2.close();
  console.log('✔', name);
}

await browser.close();
