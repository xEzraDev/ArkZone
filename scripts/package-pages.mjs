// Run after Vite. Package the game in docs/ for GitHub Pages; project guides live in documentation/.
import { copyFile, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RELEASE_ART as art } from '../src/asset-loading.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const build = path.join(root, 'dist');
const site = path.join(root, 'docs');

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
// Only the supplied, licensed header webfont and its OFL notice are public.
// ComicNeueSansID is resolved locally by CSS and is not a release asset.
const fonts = ['fonts/ma-shan-zheng-latin.woff2','fonts/ma-shan-zheng-OFL.txt'];
const current = ['index.html', ...assets, ...art, ...fonts, notice].sort();
// Validate all inputs before changing the previous release.
const files = {};
for (const name of current) {
  const raw = await readFile(source(name));
  const bytes = name === 'index.html' ? Buffer.from(raw.toString('utf8').replace(/\r+\n/g,'\n').replace(/\r/g,'\n'),'utf8') : raw;
  files[name] = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}
let previous = {};
try { previous = JSON.parse(await readFile(path.join(site, manifest), 'utf8')).files; }
catch (e) { if (e.code !== 'ENOENT') throw e; }
for (const name of current) {
  const dest = path.join(site, name);
  await mkdir(path.dirname(dest), { recursive: true });
  if (name === 'index.html') {
    const html = (await readFile(source(name),'utf8')).replace(/\r+\n/g,'\n').replace(/\r/g,'\n');
    await writeFile(dest,html);
  } else await copyFile(source(name), dest);
}
await writeFile(path.join(site, '.nojekyll'), '');
for (const name of Object.keys(previous)) {
  // Only remove obsolete previously recorded release assets, never Markdown or unrelated files.
  const safeRetiredArt = /^art\/(abode|hud|interior|character|explore)\/[A-Za-z0-9_-]+\.(?:webp|jpg|png)$/;
  const safeRetiredFont = /^fonts\/[a-zA-Z0-9_-]+\.(?:woff2|txt)$/;
  if ((safeAsset.test(name) || safeRetiredArt.test(name) || safeRetiredFont.test(name)) && !Object.hasOwn(files, name)) {
    try { await unlink(path.join(site, name)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
}
await writeFile(path.join(site, manifest), JSON.stringify({ format: 1, files }, null, 2) + '\n');
console.log('Prepared ' + current.length + ' game and license files in docs/ for GitHub Pages.');
