/**
 * Clean single-model showcase: new blank project, place one item, frame it,
 * screenshot. Repeats for a few distinctive new models.
 */
import puppeteer from 'puppeteer-core';

const OUT = process.argv[2] ?? 'showcase';
const URL = 'http://localhost:5173';

const browser = await puppeteer.launch({
  executablePath:
    process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--window-size=1200,900', '--hide-scrollbars'],
  defaultViewport: { width: 1200, height: 900 },
});

async function showcase(page, name) {
  // New blank project.
  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    click(
      [...document.querySelectorAll('.toolbar button')].find((b) =>
        b.textContent.includes('Projects'),
      ),
    );
  });
  await page.waitForSelector('.dialog');
  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    click(
      [...document.querySelectorAll('.dialog button')].find((b) =>
        b.textContent.includes('New blank'),
      ),
    );
  });
  await new Promise((r) => setTimeout(r, 500));
  // Place the named item.
  const ok = await page.evaluate((n) => {
    const item = [...document.querySelectorAll('.catalogue-item')].find((el) =>
      el.querySelector('.ci-name')?.textContent?.startsWith(n),
    );
    if (item) item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    return !!item;
  }, name);
  await new Promise((r) => setTimeout(r, 300));
  await page.keyboard.press('f'); // frame selection
  await new Promise((r) => setTimeout(r, 900));
  await page.screenshot({ path: `${OUT}-${name.replace(/[^\w]+/g, '')}.png` });
  return ok;
}

try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForSelector('.toolbar', { timeout: 15000 });

  const items = process.argv.slice(3);
  const targets = items.length
    ? items
    : ['Refrigerator', 'Kitchen Island', 'Toilet', 'Round Dining Table'];
  const done = {};
  for (const t of targets) done[t] = await showcase(page, t);
  console.log(JSON.stringify({ done, errors: errors.slice(0, 5) }, null, 1));
} finally {
  await browser.close();
}
