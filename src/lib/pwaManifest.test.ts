import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  assert.equal(
    buf.subarray(0, 8).toString('hex'),
    '89504e470d0a1a0a',
    `${path.basename(filePath)} must be a valid PNG file`
  );
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test('PWA: public PNG icons exist with valid signatures and required dimensions', () => {
  const pwa192 = readPngDimensions(path.join(ROOT, 'public/pwa-192x192.png'));
  assert.deepEqual(pwa192, { width: 192, height: 192 });

  const pwa512 = readPngDimensions(path.join(ROOT, 'public/pwa-512x512.png'));
  assert.deepEqual(pwa512, { width: 512, height: 512 });

  const maskable512 = readPngDimensions(
    path.join(ROOT, 'public/pwa-maskable-512x512.png')
  );
  assert.deepEqual(maskable512, { width: 512, height: 512 });

  const appleTouch = readPngDimensions(
    path.join(ROOT, 'public/apple-touch-icon.png')
  );
  assert.deepEqual(appleTouch, { width: 180, height: 180 });
});

test('PWA: index.html includes mobile viewport, iOS metadata, forest-green theme-color, and PNG icons', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(
    html,
    /<meta\s+name="viewport"\s+content="width=device-width,\s*initial-scale=1\.0,\s*viewport-fit=cover"\s*\/?>/i
  );
  assert.match(html, /<meta\s+name="theme-color"\s+content="#284B38"\s*\/?>/i);
  assert.match(html, /<meta\s+name="apple-mobile-web-app-capable"\s+content="yes"\s*\/?>/i);
  assert.match(html, /<meta\s+name="mobile-web-app-capable"\s+content="yes"\s*\/?>/i);
  assert.match(html, /<meta\s+name="apple-mobile-web-app-title"\s+content="Terra Daily"\s*\/?>/i);
  assert.match(
    html,
    /<link\s+rel="apple-touch-icon"\s+sizes="180x180"\s+href="\/apple-touch-icon\.png"\s*\/?>/i
  );
  assert.match(html, /href="\/pwa-192x192\.png"/i);
  assert.match(html, /href="\/pwa-512x512\.png"/i);
});

test('PWA: built manifest.webmanifest and sw.js meet Android/iOS installability and safe caching requirements', () => {
  const distManifestPath = path.join(ROOT, 'dist/manifest.webmanifest');
  const distSwPath = path.join(ROOT, 'dist/sw.js');
  const distHtmlPath = path.join(ROOT, 'dist/index.html');

  assert.ok(fs.existsSync(distManifestPath), 'dist/manifest.webmanifest must exist after build');
  assert.ok(fs.existsSync(distSwPath), 'dist/sw.js must exist after build');
  assert.ok(fs.existsSync(distHtmlPath), 'dist/index.html must exist after build');

  const manifest = JSON.parse(fs.readFileSync(distManifestPath, 'utf8')) as {
    id?: string;
    name?: string;
    short_name?: string;
    theme_color?: string;
    background_color?: string;
    display?: string;
    start_url?: string;
    scope?: string;
    icons?: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
  };

  assert.equal(manifest.id, '/');
  assert.equal(manifest.name, 'Terra Daily');
  assert.equal(manifest.short_name, 'Terra Daily');
  assert.ok((manifest.short_name ?? '').length <= 12);
  assert.equal(manifest.theme_color, '#284B38');
  assert.equal(manifest.background_color, '#FAF8F3');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');

  const icons = manifest.icons ?? [];
  assert.ok(icons.some((i) => i.src === '/pwa-192x192.png' && i.sizes === '192x192' && i.purpose === 'any'));
  assert.ok(icons.some((i) => i.src === '/pwa-512x512.png' && i.sizes === '512x512' && i.purpose === 'any'));
  assert.ok(icons.some((i) => i.src === '/pwa-maskable-512x512.png' && i.sizes === '512x512' && i.purpose === 'maskable'));
  assert.ok(!icons.some((i) => i.purpose === 'any maskable'));

  const swCode = fs.readFileSync(distSwPath, 'utf8');
  assert.match(swCode, /skipWaiting\(\)/);
  assert.match(swCode, /clientsClaim\(\)/);
  assert.match(swCode, /cleanupOutdatedCaches\(\)/);
  assert.match(swCode, /NetworkOnly/);
  assert.match(swCode, /firestore\|identitytoolkit\|securetoken\|firebaseinstallations/);
  assert.match(swCode, /static-images-cache/);
  assert.doesNotMatch(swCode, /"icon\.svg"/);

  const precacheMatch = swCode.match(/precacheAndRoute\(\[([\s\S]*?)\]/);
  assert.ok(precacheMatch, 'sw.js must contain precacheAndRoute entries');
  const precacheUrls = [...precacheMatch[1].matchAll(/(?:"url"|url)\s*:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.equal(
    new Set(precacheUrls).size,
    precacheUrls.length,
    'sw.js precacheAndRoute must not contain duplicate asset URLs'
  );
  assert.ok(
    !precacheUrls.includes('assets/aistudio/terra_daily_new_logo_50c47092.png'),
    'Large 1.79 MB source crest image should be cached on demand rather than eagerly precached'
  );

  const builtHtml = fs.readFileSync(distHtmlPath, 'utf8');
  assert.match(builtHtml, /<link\s+rel="manifest"\s+href="\/manifest\.webmanifest"/i);
});

test('PWA: service worker registration and mobile/desktop install trigger wiring exist', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.tsx'), 'utf8');
  assert.match(mainSrc, /registerSW\(/);
  assert.match(mainSrc, /import\.meta\.env\.PROD/);

  const toolbarSrc = fs.readFileSync(path.join(ROOT, 'src/components/WorkspaceToolbar.tsx'), 'utf8');
  const matches = toolbarSrc.match(/<PWAInstallButton\b/g) ?? [];
  assert.equal(matches.length, 2, 'PWAInstallButton should be mounted for both mobile and desktop toolbars');

  const vercelJson = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8');
  assert.match(vercelJson, /"\/sw\.js"/);
  assert.match(vercelJson, /"\/manifest\.webmanifest"/);
  assert.match(vercelJson, /application\/manifest\+json/);
});
