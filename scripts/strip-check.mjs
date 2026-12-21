// Checks the edge RDT reader on every rendered demo cassette in a real browser.
import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
await page.goto((process.env.BASE ?? 'http://localhost:5173') + '/#chw');
for (const k of ['Positive', 'Faint', 'Negative', 'Invalid']) {
  await page.getByRole('button', { name: new RegExp('^' + k + '$', 'i') }).click();
  await page.waitForTimeout(500);
  const scores = await page.locator('text=/C [0-9.]+ · T/').first().textContent();
  const badge = await page.locator('section:has-text("Step 3") span.rounded-full.font-extrabold').first().textContent();
  console.log(k.padEnd(9), '→', badge, '|', scores);
}
await browser.close();
