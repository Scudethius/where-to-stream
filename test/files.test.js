// Both pages share pictures, fonts and styles, so a moved or renamed file breaks them quietly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const links = {
  '.html': /(?:href|src)="([^"#]+)"/g,
  '.css': /url\(["']?([^"')]+)["']?\)/g,
  '.webmanifest': /"src": "([^"]+)"/g,
};
for (const file of ['index.html', 'style.css', 'preview/index.html', 'preview/brand.css', 'preview/style.css', 'preview/manifest.webmanifest']) {
  test(`every file ${file} asks for exists`, () => {
    const asked = [...readFileSync(path.join(root, file), 'utf8').replace(/<script>[^]*<\/script>/, '').matchAll(links[path.extname(file)])].map(m => m[1]).filter(at => !/^(https?|data):/.test(at));
    assert.deepEqual(asked.filter(at => !existsSync(path.join(root, path.dirname(file), at))), []);
  });
}
