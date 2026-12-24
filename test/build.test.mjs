import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('the built script can update itself from GitHub', async () => {
  const script = await read('dist/tsu-portal.user.js');
  const header = script.slice(0, script.indexOf('// ==/UserScript=='));
  const value = (key) => header.match(new RegExp(`^// @${key}\\s+(.+)$`, 'm'))?.[1];
  const raw = 'https://raw.githubusercontent.com/HasHfr/TSU-Portal-Rework/main/dist/tsu-portal.user.js';
  assert.ok(header.startsWith('// ==UserScript=='));
  assert.equal(value('version'), JSON.parse(await read('package.json')).version, 'dist is built from this version');
  assert.equal(value('updateURL'), raw);
  assert.equal(value('downloadURL'), raw);
  // Violentmonkey tells scripts apart by these two. Changing them would install a second copy without the saved settings.
  assert.equal(value('name'), 'TSU Portal Rework');
  assert.equal(value('namespace'), 'tsu-portal-rework');
});
