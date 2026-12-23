#!/usr/bin/env node
/**
 * Regenerate og-image.png (1200x630) and docs/gameplay.gif for Shrew Train.
 *
 * Usage:
 *   node scripts/capture_media.mjs
 *
 * Requires playwright or playwright-core (resolved locally or via NODE_PATH),
 * Chromium (CHROMIUM_PATH or /usr/bin/chromium), and ffmpeg on PATH.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateLevel, solveLevel } from '../src/engine.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

function loadPlaywright() {
  for (const candidate of ['playwright-core', 'playwright', '/home/brad/Work/pages/node_modules/playwright-core']) {
    try {
      return require(candidate);
    } catch {
      // Try next candidate
    }
  }
  throw new Error('Could not find playwright-core or playwright. Install it or set NODE_PATH.');
}

const { chromium } = loadPlaywright();

const OG_MOVES = 22;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const filePath = path.join(root, urlPath === '/' ? 'index.html' : urlPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}/`;
const launchOpts = { headless: true };
const exe = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
if (fs.existsSync(exe)) launchOpts.executablePath = exe;

const browser = await chromium.launch(launchOpts);
const framesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shrew-gif-'));

try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const keyMap = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

  // Share card: stop mid-solution, while the whole troupe is stacked in a tower.
  const [seed, diff] = ['shrew-moon-3', 'moonhollow'];
  const level = generateLevel(seed, diff);
  await page.goto(`${baseUrl}?seed=${seed}&diff=${diff}`, { waitUntil: 'networkidle' });
  for (const dir of solveLevel(level).solution.slice(0, OG_MOVES)) {
    await page.keyboard.press(keyMap[dir]);
    await page.waitForTimeout(650);
  }
  await page.waitForTimeout(3200); // let the toast clear
  await page.screenshot({ path: path.join(root, 'og-image.png') });

  // Animated gameplay GIF (800x500 -> 720px wide) solving Sprout Trail 1 via Hint.
  await page.setViewportSize({ width: 800, height: 500 });
  await page.goto(`${baseUrl}?seed=shrew-sprout-1&diff=sprout`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);

  let frame = 0;
  const snap = async () => {
    await page.screenshot({ path: path.join(framesDir, `f_${String(frame++).padStart(3, '0')}.png`) });
  };
  await snap();
  await snap();

  for (let step = 0; step < 26; step++) {
    if (await page.locator('#scrim.show').count()) break;
    await page.locator('#btn-hint').click();
    await page.waitForTimeout(90);
    const toast = await page.locator('#stage-toast').innerText();
    const match = toast.match(/\b(up|down|left|right)\b/i);
    if (!match) break;
    await page.keyboard.press(keyMap[match[1].toLowerCase()]);
    await page.waitForTimeout(300);
    await snap();
    await page.waitForTimeout(250);
    if (await page.locator('#scrim.show').count()) break;
  }
  await page.waitForTimeout(450);
  await snap();
  await snap();
  await snap();

  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  execFileSync('ffmpeg', [
    '-y', '-framerate', '4', '-i', path.join(framesDir, 'f_%03d.png'),
    '-vf', 'fps=4,scale=720:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer',
    path.join(root, 'docs', 'gameplay.gif'),
  ], { stdio: 'pipe' });

  console.log(JSON.stringify({
    ok: errors.length === 0,
    errors,
    frames: frame,
    ogBytes: fs.statSync(path.join(root, 'og-image.png')).size,
    gifBytes: fs.statSync(path.join(root, 'docs', 'gameplay.gif')).size,
  }));
  if (errors.length > 0) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  fs.rmSync(framesDir, { recursive: true, force: true });
}
