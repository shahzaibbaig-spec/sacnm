import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../lib/popups.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const popup = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const store = () => { const values = new Map(); return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), clear: () => values.clear() }; };
globalThis.localStorage = store(); globalThis.sessionStorage = store();
let id = 0;
for (const frequency of ['visit', 'session', 'day', '3days', '7days', 'once']) {
  const ad = { id: ++id, version: 1, frequency };
  assert.equal(popup.canDisplay(ad), true);
  popup.markSeen(ad);
  assert.equal(popup.canDisplay(ad), frequency === 'visit');
  assert.equal(popup.canDisplay({ ...ad, version: 2 }), true);
  if (['day', '3days', '7days'].includes(frequency)) assert.equal(popup.canDisplay(ad, Date.now() + 8 * 86400000), true);
  if (frequency === 'once') assert.equal(popup.canDisplay(ad, Date.now() + 1000 * 86400000), false);
}
const ad = { id: ++id, version: 1, frequency: 'visit' };
popup.markDismissed(ad, true);
assert.equal(popup.canDisplay(ad), false);
assert.equal(popup.canDisplay(ad, Date.now() + 86400000), true);
assert.equal(popup.pakistanDay(Date.parse('2026-12-23T19:00:00Z')), '2026-12-24');
globalThis.localStorage = globalThis.sessionStorage = { getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } };
const fallback = { id: ++id, version: 1, frequency: 'session' };
assert.equal(popup.canDisplay(fallback), true); popup.markSeen(fallback); assert.equal(popup.canDisplay(fallback), false);
console.log('PASS: six frequencies, publication versions, daily dismissal, PKT midnight and blocked-storage fallback.');
