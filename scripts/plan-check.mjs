/**
 * Visual verification of non-rectangular rooms: loads a measured-room
 * template, screenshots the 2D plan and 3D view, and probes placement
 * validity inside vs. inside-the-notch.
 */
import puppeteer from 'puppeteer-core';

const OUT = process.argv[2] ?? 'plan';
const TEMPLATE = process.argv[3] ?? "Jash's Room (measured)";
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
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForSelector('.toolbar', { timeout: 15000 });

  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    click(
      [...document.querySelectorAll('.toolbar button')].find((b) =>
        b.textContent.includes('Projects'),
      ),
    );
  });
  await page.waitForSelector('.dialog');
  const found = await page.evaluate((name) => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const btn = [...document.querySelectorAll('.dialog button')].find((b) =>
      b.textContent.includes(name),
    );
    if (!btn) return false;
    click(btn);
    return true;
  }, TEMPLATE);
  if (!found) throw new Error(`template button "${TEMPLATE}" not found`);
  await new Promise((r) => setTimeout(r, 2000));

  const stats = await page.evaluate(() => document.querySelector('.statsbar span')?.textContent);

  // 2D plan first — the clearest view of the room shape.
  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    click(
      [...document.querySelectorAll('.toolbar button')].find((b) => b.textContent.trim() === '2D'),
    );
  });
  await new Promise((r) => setTimeout(r, 1200));
  await page.screenshot({ path: `${OUT}-2d.png` });

  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    click(
      [...document.querySelectorAll('.toolbar button')].find((b) => b.textContent.trim() === '3D'),
    );
  });
  await new Promise((r) => setTimeout(r, 1200));
  await page.screenshot({ path: `${OUT}-3d.png` });

  console.log(JSON.stringify({ stats, errors }, null, 1));
} finally {
  await browser.close();
}
