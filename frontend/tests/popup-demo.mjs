// Capture the real built popup in Chromium using a local sample, without publishing it.
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const harness = await readFile(new URL('./popup-browser.mjs', import.meta.url), 'utf8');
const start = harness.indexOf('  await open();');
const end = harness.lastIndexOf('} finally {');
const desktop = fileURLToPath(new URL('../../deployment/popup-demo-desktop.png', import.meta.url));
const mobile = fileURLToPath(new URL('../../deployment/popup-demo-mobile.png', import.meta.url));
const demo = `
  fixture.title = 'Admissions Open 2026–27';
  fixture.description = 'Begin your journey towards a rewarding healthcare career at Shamim Akhtar College of Nursing & Midwifery, Mirpur AJK.';
  fixture.image_url = '/images/campus-building.jpg';
  fixture.image_alt = 'Shamim Akhtar College of Nursing and Midwifery campus';
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await open();
  await waitFor('document.querySelector(".popup-poster")?.naturalWidth > 0');
  await delay(1500);
  const desktop = await command('Page.captureScreenshot', { format: 'png' });
  await writeFile(${JSON.stringify(desktop)}, Buffer.from(desktop.data, 'base64'));
  await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await delay(1000);
  const mobile = await command('Page.captureScreenshot', { format: 'png' });
  await writeFile(${JSON.stringify(mobile)}, Buffer.from(mobile.data, 'base64'));
  console.log('Saved desktop and mobile demo screenshots.');
`;
const temporary = new URL('./.popup-demo-run.mjs', import.meta.url);
await writeFile(temporary, harness.slice(0, start) + demo + harness.slice(end));
try {
  const child = spawn(process.execPath, [fileURLToPath(temporary)], { stdio: 'inherit', windowsHide: true });
  const code = await new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', resolve); });
  if (code !== 0) process.exitCode = code || 1;
} finally {
  await unlink(temporary).catch(() => {});
}
