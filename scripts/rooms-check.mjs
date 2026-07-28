/**
 * Verifies multiple rooms in real Chrome: new project, add a 2nd room, place
 * furniture in each, switch active room, screenshot. Reports room tabs + state.
 */
import puppeteer from 'puppeteer-core';

const OUT = process.argv[2] ?? 'rooms';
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

  const clickText = (sel, t) =>
    page.evaluate(
      (s, c) => {
        const el = [...document.querySelectorAll(s)].find((e) => e.textContent.includes(c));
        if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return !!el;
      },
      sel,
      t,
    );
  const place = (name) =>
    page.evaluate((n) => {
      const item = [...document.querySelectorAll('.catalogue-item')].find((el) =>
        el.querySelector('.ci-name')?.textContent?.startsWith(n),
      );
      if (item) item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      return !!item;
    }, name);

  // New blank project.
  await clickText('.toolbar button', 'Projects');
  await page.waitForSelector('.dialog');
  await clickText('.dialog button', 'New blank');
  await new Promise((r) => setTimeout(r, 500));

  // Place a bed in room 1.
  await place('King Bed');
  await new Promise((r) => setTimeout(r, 150));

  // Add a 2nd room (becomes active), place a sofa.
  await clickText('.room-tab-add', '+ Room');
  await new Promise((r) => setTimeout(r, 300));
  await place('Sofa (3-seat)');
  await new Promise((r) => setTimeout(r, 300));

  const afterTwo = await page.evaluate(() => ({
    tabs: [...document.querySelectorAll('.room-tab-name')].map((b) => b.textContent),
    stats: document.querySelector('.statsbar span')?.textContent,
  }));

  // Top-down 2D to see both rooms side by side.
  await clickText('.toolbar button', '2D');
  await new Promise((r) => setTimeout(r, 400));
  // Zoom out a touch so both rooms fit: press arrow keys / recenter already fits active.
  await page.keyboard.press('Home');
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: `${OUT}-2d.png` });

  // 3D iso.
  await clickText('.toolbar button', '3D');
  await new Promise((r) => setTimeout(r, 300));
  await clickText('.toolbar button', 'Iso');
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: `${OUT}-3d.png` });

  // Switch back to room 1 by clicking its tab.
  const switched = await page.evaluate(() => {
    const tab = document.querySelector('.room-tab:not(.active) .room-tab-name');
    if (!tab) return false;
    tab.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return true;
  });
  await new Promise((r) => setTimeout(r, 400));
  const afterSwitch = await page.evaluate(() => ({
    activeTab: document.querySelector('.room-tab.active .room-tab-name')?.textContent,
    stats: document.querySelector('.statsbar span')?.textContent,
  }));

  console.log(
    JSON.stringify({ afterTwo, switched, afterSwitch, errors: errors.slice(0, 8) }, null, 1),
  );
} finally {
  await browser.close();
}
