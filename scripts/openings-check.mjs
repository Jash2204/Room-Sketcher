/**
 * Verifies doors & windows in real Chrome: new blank project, enter walls
 * mode, select a wall, add a door + window, screenshot 3D and 2D.
 */
import puppeteer from 'puppeteer-core';

const OUT = process.argv[2] ?? 'openings';
const URL = 'http://localhost:5173';

const browser = await puppeteer.launch({
  executablePath:
    process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--window-size=1400,950', '--hide-scrollbars'],
  defaultViewport: { width: 1400, height: 950 },
});

try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForSelector('.toolbar', { timeout: 15000 });

  const click = (sel, contains) =>
    page.evaluate(
      (s, c) => {
        const el = [...document.querySelectorAll(s)].find((e) => e.textContent.includes(c));
        if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return !!el;
      },
      sel,
      contains,
    );

  // New blank project.
  await click('.toolbar button', 'Projects');
  await page.waitForSelector('.dialog');
  await click('.dialog button', 'New blank');
  await new Promise((r) => setTimeout(r, 500));

  // Walls mode, select the first wall.
  await click('.toolbar button', 'Walls');
  await new Promise((r) => setTimeout(r, 300));
  await page.evaluate(() =>
    document.querySelector('.wall-row')?.dispatchEvent(new MouseEvent('click', { bubbles: true })),
  );
  await new Promise((r) => setTimeout(r, 250));

  // Add a door and a window.
  await click('.props-panel button', '+ Door');
  await new Promise((r) => setTimeout(r, 250));
  await click('.props-panel button', '+ Window');
  await new Promise((r) => setTimeout(r, 350));

  const state = await page.evaluate(() => ({
    cards: document.querySelectorAll('.opening-card').length,
    heads: [...document.querySelectorAll('.opening-head span')].map((s) => s.textContent),
  }));

  // Switch to furnish mode so wall handles don't cover the openings, face the wall.
  await click('.toolbar button', 'Furnish');
  await new Promise((r) => setTimeout(r, 200));
  await click('.toolbar button', 'Front');
  await new Promise((r) => setTimeout(r, 900));
  await page.screenshot({ path: `${OUT}-3d.png` });

  await click('.toolbar button', '2D');
  await new Promise((r) => setTimeout(r, 900));
  await page.screenshot({ path: `${OUT}-2d.png` });

  console.log(JSON.stringify({ state, errors: errors.slice(0, 6) }, null, 1));
} finally {
  await browser.close();
}
