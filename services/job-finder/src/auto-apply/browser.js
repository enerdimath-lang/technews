let chromium;
try {
  chromium = require('playwright').chromium;
} catch (e) {
  console.warn('[Browser] Playwright not installed. Auto-apply will not work. Run: npm install playwright && npx playwright install chromium');
  chromium = null;
}
const fs = require('fs');
const path = require('path');

const BROWSER_PROFILE_DIR = path.join(__dirname, '../../data/browser-profile');
const SCREENSHOTS_DIR = path.join(__dirname, '../../data/screenshots');

let browserContext = null;

async function launchBrowser(headless = false) {
  if (browserContext) return browserContext;
  if (!chromium) throw new Error('Playwright not installed. Run: npm install playwright && npx playwright install chromium');

  const options = {
    headless,
    viewport: { width: 1366, height: 768 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    args: [
      '--disable-blink-features=AutomationControlled'
    ],
    locale: 'en-US',
    timezoneId: 'Asia/Kolkata'
  };
  // Playwright's own Chromium has to be downloaded for each version; Edge or
  // Chrome, already on most computers, works just as well.
  for (const channel of [undefined, 'msedge', 'chrome']) {
    try {
      browserContext = await chromium.launchPersistentContext(BROWSER_PROFILE_DIR, { ...options, channel });
      break;
    } catch (err) {
      if (!/Executable doesn't exist|is not found at/i.test(err.message)) throw err;
    }
  }
  if (!browserContext) throw new Error('No browser found. Run: npx playwright install chromium');
  // The user closes this window by hand; the next call must open a new one.
  browserContext.on('close', () => { browserContext = null; });

  // Remove webdriver flag from all pages
  browserContext.on('page', async (page) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false });
    });
  });

  console.log('[Browser] Launched persistent browser context');
  return browserContext;
}

/** A separate, windowless browser for printing. Shares nothing with the one above. */
async function launchHeadless() {
  if (!chromium) throw new Error('Playwright not installed. Run: npm install playwright');
  for (const channel of [undefined, 'msedge', 'chrome']) {
    try { return await chromium.launch({ channel }); }
    catch (err) { if (!/Executable doesn't exist|is not found at/i.test(err.message)) throw err; }
  }
  throw new Error('No browser found. Run: npx playwright install chromium');
}

async function getPage() {
  const ctx = await launchBrowser();
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
  });
  return page;
}

async function takeScreenshot(page, name) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  const filename = `${Date.now()}_${name}.png`;
  const filepath = path.join(SCREENSHOTS_DIR, filename);
  await page.screenshot({ path: filepath, fullPage: false });
  return filepath;
}

async function closeBrowser() {
  if (browserContext) {
    await browserContext.close();
    browserContext = null;
    console.log('[Browser] Closed browser context');
  }
}

function randomDelay(min = 30000, max = 90000) {
  return new Promise(resolve =>
    setTimeout(resolve, min + Math.random() * (max - min))
  );
}

module.exports = { launchBrowser, launchHeadless, getPage, takeScreenshot, closeBrowser, randomDelay };
