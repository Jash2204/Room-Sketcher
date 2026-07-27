/**
 * Verifies the expanded catalogue + per-item config in real Chrome: places a
 * spread of new models, recolours one, and screenshots the scene. Also reports
 * the catalogue count and category chips.
 */
import puppeteer from 'puppeteer-core';

const OUT = process.argv[2] ?? 'catalogue';
const URL = 'http://localhost:5173';

const browser = await puppeteer.launch({
  executablePath:
    process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--window-size=1500,950', '--hide-scrollbars'],
  defaultViewport: { width: 1500, height: 950 },
});

try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForSelector('.toolbar', { timeout: 15000 });

  const meta = await page.evaluate(() => ({
    count: document.querySelector('.count-pill')?.textContent,
    chips: [...document.querySelectorAll('.cat-chips .chip')].map((c) => c.textContent),
  }));

  // Place a spread of new items via the keyboard path (Enter on catalogue item).
  const place = (name) =>
    page.evaluate((n) => {
      const item = [...document.querySelectorAll('.catalogue-item')].find((el) =>
        el.querySelector('.ci-name')?.textContent?.startsWith(n),
      );
      if (item) item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      return !!item;
    }, name);

  const spread = [
    'Refrigerator',
    'Oven',
    'Kitchen Island',
    'Toilet',
    'Bathtub',
    'Sofa (2-seat)',
    'Bar Stool',
    'Round Dining Table',
    'Parasol',
    'Sun Lounger',
  ];
  const placed = {};
  // Grow the room a bit first so everything fits.
  await page.evaluate(() => {
    // no-op; rely on default 5x4
  });
  for (const n of spread) {
    placed[n] = await place(n);
    await new Promise((r) => setTimeout(r, 80));
  }
  // Spread them out so they don't all stack at origin: nudge each via the store
  // is not exposed; instead just accept overlap for the render check.
  await new Promise((r) => setTimeout(r, 400));

  const stats = await page.evaluate(() => document.querySelector('.statsbar span')?.textContent);

  // Recolour the currently-selected item (last placed) bright orange.
  const recoloured = await page.evaluate(() => {
    const colour = [...document.querySelectorAll('.prop-row-color input[type=color]')][0];
    if (!colour) return false;
    colour.value = '#ff7a1a';
    colour.dispatchEvent(new Event('input', { bubbles: true }));
    colour.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  });

  await new Promise((r) => setTimeout(r, 400));
  await page.screenshot({ path: `${OUT}-3d.png` });

  console.log(
    JSON.stringify({ meta, placed, stats, recoloured, errors: errors.slice(0, 8) }, null, 1),
  );
} finally {
  await browser.close();
}
