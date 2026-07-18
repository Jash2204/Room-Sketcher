/**
 * Headless visual verification: loads the dev server in real Chrome,
 * creates the Living Room template through the UI, waits for the WebGL
 * scene to render, and captures screenshots (3D iso + 2D plan).
 */
import puppeteer from 'puppeteer-core';

const OUT = process.argv[2] ?? 'shot';
const URL = 'http://localhost:5173';

const browser = await puppeteer.launch({
  executablePath:
    process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--window-size=1500,950', '--hide-scrollbars', '--force-color-profile=srgb'],
  defaultViewport: { width: 1500, height: 950 },
});

try {
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForSelector('.toolbar', { timeout: 15000 });

  // Fresh headless profile → blank project. Load the furnished template via the UI.
  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const projBtn = [...document.querySelectorAll('.toolbar button')].find((b) =>
      b.textContent.includes('Projects'),
    );
    click(projBtn);
  });
  await page.waitForSelector('.dialog', { timeout: 5000 });
  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const tpl = [...document.querySelectorAll('.dialog button')].find((b) =>
      b.textContent.includes('Furnished Living Room'),
    );
    click(tpl);
  });
  // Let the scene render a few frames (shadows, fades).
  await new Promise((r) => setTimeout(r, 2500));

  const stats = await page.evaluate(() => document.querySelector('.statsbar span')?.textContent);
  const canvasSize = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    return c ? [c.width, c.height] : null;
  });

  await page.screenshot({ path: `${OUT}-3d.png` });

  // 2D floor plan view
  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const btn = [...document.querySelectorAll('.toolbar button')].find(
      (b) => b.textContent.trim() === '2D',
    );
    click(btn);
  });
  await new Promise((r) => setTimeout(r, 1200));
  await page.screenshot({ path: `${OUT}-2d.png` });

  console.log(JSON.stringify({ stats, canvasSize, errors: errors.slice(0, 10) }, null, 1));
} finally {
  await browser.close();
}
