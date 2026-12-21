// Verifies on-device Whisper Tiny transcribes the demo nurse note in a real browser.
import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
page.on('console', (m) => m.type() === 'error' && console.log('console error:', m.text()));
await page.goto((process.env.BASE ?? 'http://localhost:5173') + '/#chw');
await page.getByRole('button', { name: /Demo nurse note/ }).click();
const t0 = Date.now();
await page.waitForFunction(() => document.querySelector('textarea')?.value.length > 20, null, { timeout: 240000 });
console.log('seconds:', ((Date.now() - t0) / 1000).toFixed(1));
console.log('TRANSCRIPT:', await page.locator('textarea').first().inputValue());
console.log('BADGE:', await page.locator('text=Whisper Tiny').first().textContent());
console.log('TRIAGE:', await page.locator('[role=status]').first().textContent());
await browser.close();
