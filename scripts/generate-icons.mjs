import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'public', 'icons');
await mkdir(outDir, { recursive: true });

async function findChromium() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), '.cache', 'ms-playwright');
  try {
    const dirs = await readdir(cache);
    const candidates = [
      ...dirs
        .filter((d) => d.startsWith('chromium-'))
        .sort()
        .reverse()
        .map((d) => path.join(cache, d, 'chrome-linux64', 'chrome')),
      ...dirs
        .filter((d) => d.startsWith('chromium_headless_shell-'))
        .sort()
        .reverse()
        .map((d) => path.join(cache, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell')),
    ];
    return candidates.find((p) => existsSync(p));
  } catch {
    return undefined;
  }
}

const MARK = `
  <path d="M14 20h6.5l4 17 4.8-17h5.4l4.8 17 4-17H50L42.5 46h-6.2L32 33.2 27.7 46h-6.2L14 20Z" fill="#06242C"/>
`;

function svg({ size, radius = 28, pad = 0 }) {
  const inner = 100 - pad * 2;
  const r = radius * (inner / 100);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#7EE3FA"/>
        <stop offset="100%" stop-color="#2BB8DC"/>
      </linearGradient>
    </defs>
    <rect width="100" height="100" fill="#0C0D0B"/>
    <rect x="${pad + 3}" y="${pad + 3}" width="${inner - 6}" height="${inner - 6}" rx="${r}" fill="url(#g)"/>
    <g transform="translate(${pad},${pad}) scale(${inner / 100})">
      <g transform="translate(18,18) scale(1)">${MARK}</g>
    </g>
  </svg>`;
}

const icons = [
  { name: 'icon-192.png', size: 192, radius: 28, pad: 0 },
  { name: 'icon-512.png', size: 512, radius: 28, pad: 0 },
  { name: 'icon-maskable-512.png', size: 512, radius: 28, pad: 12 },
  { name: 'apple-touch-icon.png', size: 180, radius: 28, pad: 0 },
];

const executablePath = await findChromium();
if (!executablePath) throw new Error('Chromium do Playwright não encontrado para gerar ícones.');
const browser = await chromium.launch({ executablePath });
const page = await browser.newPage();

for (const icon of icons) {
  const html = svg(icon);
  await page.setViewportSize({ width: icon.size, height: icon.size });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8">
    <style>html,body{margin:0;padding:0;width:${icon.size}px;height:${icon.size}px;background:#0C0D0B;overflow:hidden} svg{display:block;width:${icon.size}px;height:${icon.size}px}</style>
  </head><body>${html}</body></html>`);
  const target = icon.name === 'apple-touch-icon.png' ? path.join(root, 'public', icon.name) : path.join(outDir, icon.name);
  await page.screenshot({ path: target, omitBackground: false });
  console.log(`gerado ${path.relative(root, target)}`);
}

await browser.close();
