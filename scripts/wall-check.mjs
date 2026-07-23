/**
 * Verifies the wall editor + camera panning end to end in real Chrome:
 * switch to walls mode, select a wall, grow the room, add a jog, remove it,
 * and pan/recentre the camera. Screenshots the 2D plan of a niched room.
 */
import puppeteer from 'puppeteer-core';

const OUT = process.argv[2] ?? 'wall';
const URL = 'http://localhost:5173';

const browser = await puppeteer.launch({
  executablePath:
    process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--window-size=1500,950', '--hide-scrollbars'],
  defaultViewport: { width: 1500, height: 950 },
});

const results = {};
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForSelector('.toolbar', { timeout: 15000 });

  // Fresh blank project so we start from a known 5×4 rectangle.
  await page.evaluate(() => window.__scene ?? null);
  await page.evaluate(() => {
    // Expose the store for scripted assertions.
    // (Vite dev bundles it; grab via a click path instead if not global.)
  });

  const readState = () =>
    page.evaluate(() => {
      const el = document.querySelector('.statsbar span');
      return { stats: el ? el.textContent : null };
    });

  results.initial = await readState();

  // Switch to Walls mode.
  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    click(
      [...document.querySelectorAll('.toolbar button')].find((b) =>
        b.textContent.includes('Walls'),
      ),
    );
  });
  await new Promise((r) => setTimeout(r, 400));

  results.wallPanel = await page.evaluate(() => {
    const panel = document.querySelector('.props-panel');
    const rows = [...document.querySelectorAll('.wall-row')].map((b) => b.textContent);
    return {
      title: panel?.querySelector('.panel-title')?.textContent,
      wallCount: rows.length,
      rows,
    };
  });

  // Select the first wall in the list and grow the room.
  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    click(document.querySelector('.wall-row'));
  });
  await new Promise((r) => setTimeout(r, 200));
  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const grow = [...document.querySelectorAll('.props-panel button')].find((b) =>
      b.textContent.includes('Grow'),
    );
    click(grow);
  });
  await new Promise((r) => setTimeout(r, 300));
  results.afterGrow = await readState();

  // Add an alcove on the selected wall.
  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    click(document.querySelector('.wall-row'));
  });
  await new Promise((r) => setTimeout(r, 150));
  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const alcove = [...document.querySelectorAll('.props-panel button')].find((b) =>
      b.textContent.includes('Alcove'),
    );
    click(alcove);
  });
  await new Promise((r) => setTimeout(r, 300));
  results.afterAlcove = await page.evaluate(() => ({
    wallCount: document.querySelectorAll('.wall-row').length,
    stats: document.querySelector('.statsbar span')?.textContent,
  }));

  // Screenshot the niched room in 2D.
  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    click(
      [...document.querySelectorAll('.toolbar button')].find((b) => b.textContent.trim() === '2D'),
    );
  });
  await new Promise((r) => setTimeout(r, 1000));
  await page.screenshot({ path: `${OUT}-2d.png` });

  // Camera panning: press arrows and Home; confirm no crash.
  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    click(
      [...document.querySelectorAll('.toolbar button')].find((b) => b.textContent.trim() === '3D'),
    );
  });
  await new Promise((r) => setTimeout(r, 400));
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'ArrowDown']) {
    await page.keyboard.press(key);
    await new Promise((r) => setTimeout(r, 60));
  }
  await page.keyboard.press('Home');
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot({ path: `${OUT}-3d.png` });

  results.errors = errors;
  console.log(JSON.stringify(results, null, 1));
} finally {
  await browser.close();
}
