// Offline guard: every module under app/src and every CSS file must be precached by the service worker,
// otherwise a screen breaks offline the first time it lazy-loads a module that was never cached.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../app');
const walk = (dir, ext) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name), ext) : e.name.endsWith(ext) ? [path.relative(root, path.join(dir, e.name)).split(path.sep).join('/')] : []));

const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const shell = [...sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

test('every app/src module is in the SW SHELL list', () => {
  const missing = walk(path.join(root, 'src'), '.js').filter((f) => !shell.includes(f));
  assert.deepEqual(missing, [], `add to SHELL in app/sw.js: ${missing.join(', ')}`);
});

test('every stylesheet is in the SW SHELL list', () => {
  const missing = walk(path.join(root, 'css'), '.css').filter((f) => !shell.includes(f));
  assert.deepEqual(missing, []);
});

test('every SHELL entry exists', () => {
  const gone = shell.filter((f) => f !== './' && !fs.existsSync(path.join(root, f)));
  assert.deepEqual(gone, []);
});
