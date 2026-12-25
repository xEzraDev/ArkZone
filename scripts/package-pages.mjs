// Run after Vite. Only game files are copied; Markdown in docs is never changed.
import { copyFile, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const build = path.join(root, 'dist');
const site = path.join(root, 'docs');
const art = [
  'art/abode/city.jpg',
  'art/abode/far-match.webp',
  'art/abode/cave-match.webp',
  'art/abode/fore-match.webp',
  'art/abode/plaque.webp',
  'art/hud/bar.webp',
  'art/interior/cave.webp',
  'art/interior/cave-portrait.webp',
  'art/interior/meditator.webp',
  'art/interior/panel.webp',
  'art/interior/back.webp',
  'art/interior/cultivate-button.webp',
  'art/interior/breakthrough-button.webp'
];
const manifest = 'pages-build.json';
const safeAsset = /^assets\/[a-zA-Z0-9_.-]+-[A-Za-z0-9_-]{8}\.(?:js|css)$/;
const assets = (await readdir(path.join(build, 'assets'), { withFileTypes: true }))
  .map(entry => {
    const name = 'assets/' + entry.name;
    if (!entry.isFile() || !safeAsset.test(name)) throw new Error('Unrecognized bundle entry: ' + name);
    return name;
  }).sort();
const notice = 'third-party/three-LICENSE.txt';
const source = name => name === notice
  ? path.join(root, 'node_modules', 'three', 'LICENSE')
  : path.join(build, name);
const current = ['index.html', ...assets, ...art, notice].sort();
// Validate all inputs before changing the previous release.
const files = {};
for (const name of current) {
  const bytes = await readFile(source(name));
  files[name] = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}
let previous = {};
try { previous = JSON.parse(await readFile(path.join(site, manifest), 'utf8')).files; }
catch (e) { if (e.code !== 'ENOENT') throw e; }
for (const name of current) {
  const dest = path.join(site, name);
  await mkdir(path.dirname(dest), { recursive: true });
  await copyFile(source(name), dest);
}
await writeFile(path.join(site, '.nojekyll'), '');
for (const name of Object.keys(previous)) {
  // Only remove obsolete previously recorded release assets, never Markdown or unrelated files.
  const safeRetiredArt = /^art\/(abode|hud|interior)\/[A-Za-z0-9_-]+\.(?:webp|jpg)$/;
  if ((safeAsset.test(name) || safeRetiredArt.test(name)) && !Object.hasOwn(files, name)) {
    try { await unlink(path.join(site, name)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
}
await writeFile(path.join(site, manifest), JSON.stringify({ format: 1, files }, null, 2) + '\n');
console.log('Prepared ' + current.length + ' game and license files in docs/ for GitHub Pages.');
