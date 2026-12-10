// Static checks keeping index.html, src/main.js, src/icons.js, and shipped assets in sync.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), 'utf8');

const html = read('index.html');
const main = read('src/main.js');
const icons = read('src/icons.js');
const headers = read('_headers');
const css = read('src/style.css');
const manifest = JSON.parse(read('site.webmanifest'));

test('every element id the controller looks up exists in index.html', () => {
  const htmlIds = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const wanted = new Set([...main.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]));
  assert.ok(wanted.size > 20, 'expected controller to reference many element ids');
  for (const id of wanted) {
    assert.ok(htmlIds.has(id), `index.html is missing #${id}`);
  }
});

test('every data-icon and icon() call names a defined icon', () => {
  const defined = new Set([...icons.matchAll(/^\s{2}(\w+): '/gm)].map((m) => m[1]));
  const used = new Set([
    ...[...html.matchAll(/data-icon="([^"]+)"/g)].map((m) => m[1]),
    ...[...main.matchAll(/icon\(([^)]+)\)/g)].flatMap((m) =>
      [...m[1].matchAll(/'(\w+)'/g)].map((n) => n[1])
    ),
  ]);
  assert.ok(used.size > 10);
  for (const name of used) {
    assert.ok(defined.has(name), `icons.js has no "${name}" icon`);
  }
});

test('touch controls leave the board clear and keep the three dock actions', () => {
  assert.doesNotMatch(html, /mobile-dpad|dpad-btn/);
  assert.doesNotMatch(main, /bindDpad/);
  const dock = html.match(/<footer[^>]+id="bottom-dock">([\s\S]*?)<\/footer>/)[1];
  assert.deepEqual([...dock.matchAll(/<button[^>]+id="([^"]+)"/g)].map((m) => m[1]),
    ['btn-undo', 'btn-reset', 'btn-new-level']);
});

test('preloaded HUD fonts are self-hosted, declared in CSS, and cached immutably', () => {
  const fonts = [...html.matchAll(/rel="preload" href="\.\/src\/fonts\/([^"]+)" as="font" type="font\/woff2" crossorigin/g)]
    .map((match) => match[1]);
  assert.ok(fonts.some((file) => file.startsWith('playfair-display-')));
  assert.ok(fonts.some((file) => file.startsWith('eb-garamond-')));
  for (const file of fonts) {
    assert.ok(css.includes(`url("./fonts/${file}")`), `preloaded font ${file} has no @font-face`);
  }
  for (const [, file] of css.matchAll(/url\("\.\/fonts\/([^"]+)"\)/g)) {
    assert.ok(existsSync(new URL(`src/fonts/${file}`, root)), `missing font ${file}`);
  }
  assert.match(headers, /\/src\/fonts\/\*\n\s+Cache-Control: public, max-age=31536000, immutable/);
});

test('all shipped PWA, icon, OG, and header assets exist', () => {
  const required = [
    'favicon.svg',
    'favicon.ico',
    'favicon-32x32.png',
    'apple-touch-icon.png',
    'icon-192.png',
    'icon-512.png',
    'og-image.png',
    'site.webmanifest',
    '_headers',
  ];
  for (const rel of required) {
    assert.ok(existsSync(new URL(rel, root)), `missing required asset ${rel}`);
  }
});

test('_headers enforces strict self-only CSP for shrewtrain.win', () => {
  assert.match(headers, /Content-Security-Policy: default-src 'self'/);
  assert.match(headers, /frame-ancestors 'none'/);
  assert.doesNotMatch(headers, /https?:\/\//);
});

test('CSP allows no inline script or style, and the page needs neither', () => {
  const csp = headers.match(/Content-Security-Policy: (.+)/)[1];
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
  for (const directive of ["script-src 'self'", "style-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'"]) {
    assert.ok(csp.includes(directive), `CSP is missing ${directive}`);
  }
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, 'no inline <script> blocks');
  assert.doesNotMatch(html, /<style[\s>]/, 'no inline <style> blocks');
  assert.doesNotMatch(html, /\sstyle="/, 'no style attributes');
  assert.doesNotMatch(html, /\son[a-z]+="/, 'no inline event handlers');
  for (const rel of ['src/main.js', 'src/renderer2d.js', 'src/icons.js']) {
    assert.doesNotMatch(read(rel), /style="/, `${rel} must not emit style attributes`);
  }
  assert.doesNotMatch(
    html,
    /\bsrc="https?:\/\//,
    'no third-party runtime src resources',
  );
  assert.doesNotMatch(
    html,
    /\bhref="https?:\/\/(?!shrewtrain\.win\/|bradflaugher\.com\/|github\.com\/bradflaugher(?:"|\/)|www\.youtube\.com\/watch\?v=(?:ALItxhn86Fk|sxvFppPO7zE)"|en\.wikipedia\.org\/wiki\/Lesser_white-toothed_shrew")/,
    'no unvetted third-party links',
  );
});

test('social, canonical, and PWA metadata are complete and consistent', () => {
  const meta = (attr, name) => {
    const m = html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`));
    assert.ok(m, `missing <meta ${attr}="${name}">`);
    return m[1];
  };
  const site = 'https://shrewtrain.win/';
  assert.match(html, /<link rel="canonical" href="https:\/\/shrewtrain\.win\/">/);
  assert.equal(meta('property', 'og:url'), site);
  assert.equal(meta('property', 'og:type'), 'website');
  assert.match(meta('property', 'og:image'), /^https:\/\/shrewtrain\.win\/og-image\.png(\?v=[a-z0-9_-]+)?$/i);
  assert.equal(meta('property', 'og:image:width'), '1200');
  assert.equal(meta('property', 'og:image:height'), '630');
  assert.ok(meta('property', 'og:image:alt').length > 10);
  assert.equal(meta('name', 'twitter:card'), 'summary_large_image');
  assert.equal(meta('name', 'twitter:image'), meta('property', 'og:image'));
  assert.ok(meta('name', 'twitter:image:alt').length > 10);
  const title = html.match(/<title>([^<]+)<\/title>/)[1];
  assert.equal(meta('property', 'og:title'), title);
  assert.equal(meta('name', 'twitter:title'), title);
  const desc = meta('name', 'description');
  assert.ok(desc.length >= 80 && desc.length <= 200, `description length ${desc.length}`);
  assert.ok(meta('property', 'og:description').length <= 200);
  assert.match(meta('name', 'viewport'), /viewport-fit=cover/);

  // og-image really is a 1200x630 PNG
  const png = readFileSync(new URL('og-image.png', root));
  assert.equal(png.toString('latin1', 1, 4), 'PNG');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);

  // Every icon / manifest link in the head points at a shipped file
  for (const m of html.matchAll(/<link rel="(?:icon|apple-touch-icon|manifest|stylesheet)"[^>]*href="\.\/([^"]+)"/g)) {
    assert.ok(existsSync(new URL(m[1], root)), `linked asset ${m[1]} is missing`);
  }

  assert.equal(manifest.name, 'Shrew Train');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.theme_color, meta('name', 'theme-color'));
  const sizes = manifest.icons.map((i) => i.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
  for (const ic of manifest.icons) {
    assert.ok(existsSync(new URL(ic.src, root)), `manifest icon ${ic.src} is missing`);
  }
});

test('scoreboard never scrolls or hides a stat, and dialogs are reachable without a pointer', () => {
  assert.doesNotMatch(css, /overflow-x:\s*(auto|scroll)/, 'no horizontally scrolling HUD');
  assert.doesNotMatch(css, /\.stat-forest\s*\{[^}]*display:\s*none/, 'Woods stat must stay visible');
  assert.match(css, /@media \(orientation: landscape\) and \(max-height: 520px\)/);
  assert.equal([...html.matchAll(/class="stat[ "]/g)].length, 6);
  for (const id of ['modal-daily', 'modal-help', 'modal-win', 'drawer-difficulty']) {
    assert.match(html, new RegExp(`id="${id}"[^>]*role="dialog"[^>]*aria-modal="true"`), `${id} needs dialog semantics`);
  }
  assert.equal([...html.matchAll(/data-primary/g)].length, 3, 'each modal marks its main action');
});
