// Browser smoke test: drives the full demo on a phone-size and a desktop-size screen, screenshots each step.
// Usage: node scripts/smoke.mjs [outDir]   (GENERATE=1 also runs the live Gemini consult)
import fs from 'node:fs';
import { chromium } from 'playwright';

const out = process.argv[2] ?? 'qa-shots';
fs.mkdirSync(out, { recursive: true });
const base = process.env.BASE ?? 'http://localhost:5173';
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const shot = (p, name) => p.screenshot({ path: `${out}/${name}.png`, fullPage: true });

// ---- Phone: health worker -------------------------------------------------------
const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
phone.on('pageerror', (e) => errors.push(`phone: ${e}`));
await phone.goto(base + '/#/');
await phone.waitForTimeout(800);
await shot(phone, '01-landing-phone');
await phone.getByRole('link', { name: /Health Worker/ }).click();
await phone.waitForTimeout(800);
await phone.getByLabel(/Online\. Tap/).click(); // airplane mode on
await phone.locator('select').nth(1).selectOption('0'); // example patient
await phone.waitForTimeout(800);
await shot(phone, '02-chw-step1');
for (let i = 0; i < 4; i++) {
  await phone.locator('button.btn-primary.flex-1').click();
  await phone.waitForTimeout(400);
  await shot(phone, `03-chw-step${i + 2}`);
}
await phone.getByRole('button', { name: /Save/ }).click();
await phone.waitForTimeout(600);
await shot(phone, '04-chw-saved-offline');
await phone.getByLabel(/No signal\. Tap/).click(); // signal returns
await phone.waitForTimeout(3000);
await shot(phone, '05-chw-synced');
await phone.getByRole('link', { name: 'Patients' }).click();
await phone.waitForTimeout(500);
await shot(phone, '06-chw-patients');
await phone.getByRole('link', { name: /^Send/ }).click();
await phone.waitForTimeout(500);
await shot(phone, '07-chw-send');

// ---- Desktop: hub and doctor ---------------------------------------------------------
const desk = await browser.newPage({ viewport: { width: 1440, height: 950 } });
desk.on('pageerror', (e) => errors.push(`desk: ${e}`));
await desk.goto(base + '/#/hub');
await desk.waitForTimeout(1500);
await shot(desk, '08-hub');
await desk.getByRole('button', { name: /Start consultation/ }).click();
await desk.waitForTimeout(800);
await desk.getByRole('button', { name: /Demo consultation/ }).click();
await desk.waitForTimeout(2500);
await shot(desk, '09-doctor');
if (process.env.GENERATE) {
  await desk.getByRole('button', { name: /Write my notes with Gemini/ }).click();
  await desk.waitForSelector('text=Full conversation', { timeout: 240000 }).catch(() => {});
  await shot(desk, '10-doctor-gemini');
}
// Doctor on a phone
const dp = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
await dp.goto(base + '/#/doctor');
await dp.waitForTimeout(1000);
await shot(dp, '11-doctor-phone');
const hp = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
await hp.goto(base + '/#/hub');
await hp.waitForTimeout(1000);
await shot(hp, '12-hub-phone');

console.log('PAGE ERRORS:', JSON.stringify(errors, null, 1));
await browser.close();
