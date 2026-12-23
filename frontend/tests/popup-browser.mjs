// Dependency-free Chromium smoke tests against a static build and intercepted API fixtures.
// Run: CHROME_PATH=/path/to/chrome node tests/popup-browser.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../out/', import.meta.url));
const chromePath = process.env.CHROME_PATH;
if (!chromePath) throw Error('Set CHROME_PATH to an installed Chromium/Chrome executable.');
const profile = await mkdtemp(path.join(os.tmpdir(), 'sacnm-popup-test-'));
const server = http.createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const file = path.resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''));
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  try {
    const bytes = await readFile(file);
    const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png' }[path.extname(file)] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime }); res.end(bytes);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(4173, '127.0.0.1', resolve));
const browser = spawn(chromePath, ['--headless=new', '--remote-debugging-port=9229', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore', windowsHide: true });
let ws;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  let targets;
  for (let i = 0; i < 20; i++) { try { targets = await (await fetch('http://127.0.0.1:9229/json/list', { signal: AbortSignal.timeout(1000) })).json(); break; } catch { await delay(100); } }
  if (!targets) throw Error('Chrome did not start.');
  ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
  let sequence = 0;
  const pending = new Map(); const errors = []; const events = [];
  let fixture = { id: 10, version: 1, title: 'Admissions test', category: 'Admissions Open', description: 'Begin your nursing career.', image_url: null, image_alt: '', cta_text: 'Apply Now', cta_url: '/apply/', starts_at: null, expires_at: null, published: true, enabled: true, priority: 10, frequency: 'visit', delay_ms: 200, target: 'all', pages: [], background_color: '#ffffff', button_color: '#cf292e', hide_today: true, image_only: false, status: 'Active', event_token: 'fixture' };
  let mode = 'priority'; let unavailable = false; let autoRotate = false;
  function command(method, params = {}) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { pending.delete(id); reject(Error('CDP timeout: '+method)); }, 15000);
      pending.set(id, { resolve: value => { clearTimeout(timeout); resolve(value); }, reject: error => { clearTimeout(timeout); reject(error); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  ws.addEventListener('message', async event => {
    const message = JSON.parse(event.data);
    if (message.id) { const p = pending.get(message.id); if (p) { pending.delete(message.id); message.error ? p.reject(Error(message.error.message)) : p.resolve(message.result); } }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
    if (message.method === 'Fetch.requestPaused') {
      const { requestId, request } = message.params;
      const url = new URL(request.url);
      let body = { data: [], admissions_open: true, hide_admissions_tab: false };
      if (url.pathname.endsWith('/popups')) body = { data: mode === 'carousel' ? [fixture, { ...fixture, id: 11, title: 'Second announcement' }] : [fixture], settings: { mode, auto_rotate: autoRotate } };
      if (url.pathname.endsWith('/admin/popups')) body = { data: [{ ...fixture, impressions: 20, clicks: 2, dismissals: 5 }], settings: { mode, auto_rotate: autoRotate }, daily: [] };
      if (url.pathname.endsWith('/events') && request.method === 'POST' && request.postData) { events.push(JSON.parse(request.postData)); body = {}; }
      await command('Fetch.fulfillRequest', { requestId, responseCode: unavailable ? 503 : 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }], body: Buffer.from(JSON.stringify(body)).toString('base64') });
    }
  });
  await command('Page.enable'); await command('Runtime.enable');
  await command('Fetch.enable', { patterns: [{ urlPattern: '*://*/api/*' }] });
  const evaluate = async expression => {
    const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const waitFor = async expression => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await delay(100); } throw Error('Timed out: '+expression); };
  const navigate = async route => { await command('Page.navigate', { url: `http://127.0.0.1:4173${route}` }); await waitFor('document.readyState === "complete"'); };
  const open = async () => { await navigate('/'); await waitFor('Boolean(document.querySelector("dialog[open]"))'); };
  await open();
  assert.equal(await evaluate('document.body.style.overflow'), 'hidden');
  assert.equal(await evaluate('document.activeElement.tagName'), 'DIALOG');
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  assert.equal(await evaluate('document.activeElement.getAttribute("aria-label")'), 'Close announcement');
  await evaluate('document.querySelector(".popup-close").click()');
  await waitFor('!document.querySelector("dialog[open]")');
  assert.equal(await evaluate('document.body.style.overflow'), '');
  await open(); await evaluate('[...document.querySelectorAll("dialog button")].find(b=>b.textContent==="Continue to Website").click()');
  await waitFor('!document.querySelector("dialog[open]")');
  await open(); await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await waitFor('!document.querySelector("dialog[open]")');
  await open(); await command('Input.dispatchMouseEvent', { type: 'mousePressed', x: 2, y: 2, button: 'left', clickCount: 1 }); await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 2, y: 2, button: 'left', clickCount: 1 });
  await waitFor('!document.querySelector("dialog[open]")');
  fixture.frequency = 'session'; fixture.version++;
  await open(); await evaluate('document.querySelector(".popup-close").click()'); await navigate('/'); await delay(1200);
  assert.equal(await evaluate('Boolean(document.querySelector("dialog[open]"))'), false);
  fixture.version++; await open(); await evaluate('document.querySelector(".popup-close").click()');
  fixture.frequency = 'visit'; fixture.delay_ms = 1800;
  await navigate('/contact/'); await waitFor('Boolean(document.querySelector("input"))'); await evaluate('document.querySelector("input").focus()'); await delay(2200);
  assert.equal(await evaluate('Boolean(document.querySelector("dialog[open]"))'), false);
  fixture.delay_ms = 200;
  for (const route of ['/apply/', '/account/', '/portal/', '/admin/']) { await navigate(route); await delay(700); assert.equal(await evaluate('Boolean(document.querySelector(".sacnm-popup[open]"))'), false); }
  await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  mode = 'carousel'; await open();
  assert.ok(await evaluate('document.querySelector("dialog").getBoundingClientRect().width <= innerWidth'));
  await evaluate(`document.querySelector('[aria-label="Next announcement"]').click()`); await waitFor('document.querySelector("#popup-title")?.textContent === "Second announcement"');
  await evaluate(`document.querySelector('[aria-label="Previous announcement"]').click()`); await waitFor('document.querySelector("#popup-title")?.textContent === "Admissions test"');
  await command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 400 }] });
  await command('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 100, y: 400 }] });
  await command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await waitFor('document.querySelector("#popup-title")?.textContent === "Second announcement"');
  await evaluate('document.querySelector(".popup-close").click()');
  autoRotate = true; await open();
  await waitFor('document.querySelector("#popup-title")?.textContent === "Second announcement"');
  await evaluate('document.querySelector(".popup-close").focus()');
  assert.equal(await evaluate('document.activeElement.getAttribute("aria-label")'), 'Close announcement');
  await delay(6400); assert.equal(await evaluate('document.querySelector("#popup-title").textContent'), 'Second announcement');
  await evaluate('document.querySelector(".popup-close").click()');
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await open(); assert.ok(await evaluate('[...document.querySelectorAll("dialog button")].some(b=>b.textContent==="Resume rotation")'));
  await evaluate('document.querySelector(".popup-close").click()');
  await command('Emulation.setEmulatedMedia', { features: [] });
  autoRotate = false; mode = 'priority';
  for (const [width, height] of [[600, 1000], [1000, 600]]) {
    fixture.image_url = await evaluate(`(() => { const c = document.createElement('canvas'); c.width=${width}; c.height=${height}; const ctx=c.getContext('2d'); ctx.fillStyle='#e5f3ee'; ctx.fillRect(0,0,c.width,c.height); ctx.fillStyle='#10233f'; ctx.font='bold 42px sans-serif'; ctx.fillText('SACNM',40,90); return c.toDataURL('image/png'); })()`);
    fixture.image_alt = 'Test admissions poster';
    await open(); await waitFor('document.querySelector(".popup-poster")?.naturalWidth > 0');
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".popup-poster")).objectFit'), 'contain');
    assert.ok(await evaluate('document.querySelector("dialog").getBoundingClientRect().height <= innerHeight * .9 + 1'));
    if (process.env.POPUP_SCREENSHOT) {
      const screenshot = await command('Page.captureScreenshot', { format: 'png' });
      await writeFile(process.env.POPUP_SCREENSHOT, Buffer.from(screenshot.data, 'base64'));
    }
    await evaluate('document.querySelector(".popup-close").click()');
  }
  fixture.image_url = null;
  await open(); await waitFor('Boolean(document.querySelector("dialog a"))');
  await evaluate('document.querySelector("dialog a").click()'); await waitFor('location.pathname === "/apply/"'); await delay(500);
  assert.ok(events.some(event => event.kind === 'click'));
  const beforePreview = events.length;
  await navigate('/admin/popups/'); await waitFor('[...document.querySelectorAll("button")].some(b=>b.textContent==="Edit")');
  await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent==="Edit").click()');
  await waitFor('Boolean(document.querySelector("#ad-title"))');
  await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent==="Open modal preview").click()');
  await waitFor('Boolean(document.querySelector("dialog[open]"))');
  assert.equal(events.length, beforePreview);
  await evaluate('document.querySelector("dialog[open] .popup-close").click()');
  await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent==="Delete").click()');
  await waitFor('Boolean(document.querySelector("dialog[open] #delete-title"))');
  await evaluate('[...document.querySelectorAll("dialog[open] button")].find(b=>b.textContent==="Cancel").click()');
  mode = 'priority'; unavailable = true; await navigate('/'); await delay(1000); assert.equal(await evaluate('Boolean(document.querySelector("dialog[open]"))'), false);
  assert.ok(events.some(event => event.kind === 'impression')); assert.ok(events.some(event => event.kind === 'dismissal'));
  assert.deepEqual(errors, []);
  console.log('PASS: native modal, scroll/focus, all four dismissal methods, session/version behavior, form interaction suppression, sensitive routes, mobile fit, carousel navigation/rotation/focus pause, reduced motion, CTA analytics, API failure and no uncaught JS errors.');
} finally {
  ws?.close(); browser.kill(); server.close();
  await delay(1500); await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
}
