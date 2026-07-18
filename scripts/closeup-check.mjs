/**
 * Close-up verification: real mouse click on the sofa (raycast selection),
 * F to frame it, screenshot. Exercises selection + camera framing end-to-end.
 */
import puppeteer from 'puppeteer-core';

const OUT = process.argv[2] ?? 'closeup';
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
  await page.evaluate(() => {
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    click(
      [...document.querySelectorAll('.dialog button')].find((b) =>
        b.textContent.includes('Furnished Living Room'),
      ),
    );
  });
  await new Promise((r) => setTimeout(r, 2000));

  // Real mouse click on the sofa (screen position from the survey shot).
  await page.mouse.click(660, 510);
  await new Promise((r) => setTimeout(r, 500));
  const propsAfterClick = await page.evaluate(
    () => document.querySelector('.props-panel')?.textContent?.slice(0, 120) ?? '',
  );

  // Frame the selection for the close-up.
  await page.keyboard.press('f');
  await new Promise((r) => setTimeout(r, 1500));
  await page.screenshot({ path: `${OUT}-sofa.png` });

  console.log(JSON.stringify({ propsAfterClick, errors }, null, 1));
} finally {
  await browser.close();
}
