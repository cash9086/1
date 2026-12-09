// Live capture: load the page in Chromium at several viewports, scroll, open the
// menu, click through sliders, and store every first-party response body.
// Usage: node crawl.js <store-dir> <shots-dir>
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const STORE = process.argv[2];
const SHOTS = process.argv[3];
const URL0 = 'https://www.eriro.at/en/';
const KEEP = /^https:\/\/(www\.eriro\.at|typo3\.eriro\.at|api\.eriro\.at|use\.typekit\.net)\//;
const BLOCK = /(googletagmanager|google-analytics|clarity\.ms|bing\.com|facebook|additive|imgix|nootiz|p\.typekit\.net|doubleclick)/;

fs.mkdirSync(STORE, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });
const indexFile = path.join(STORE, 'index.json');
const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile)) : {};

const VIEWPORTS = [
  { name: 'desktop-1920', width: 1920, height: 1080 },
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'laptop-1280', width: 1280, height: 800 },
  { name: 'tablet-1024', width: 1024, height: 768 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844, isMobile: true, hasTouch: true },
];

async function run(vp) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch, locale: 'en-US',
  });
  await ctx.route('**/*', r => BLOCK.test(r.request().url()) ? r.abort() : r.continue());
  const page = await ctx.newPage();
  const pending = [];
  page.on('response', res => {
    const url = res.url();
    if (!KEEP.test(url) || res.request().method() !== 'GET') return;
    pending.push((async () => {
      try {
        const status = res.status();
        if (status >= 300) { index[url] = index[url] || { status }; return; }
        const body = await res.body();
        const name = crypto.createHash('sha1').update(url).digest('hex');
        fs.writeFileSync(path.join(STORE, name), body);
        index[url] = { file: name, status, type: res.headers()['content-type'] || '', rtype: res.request().resourceType() };
      } catch (e) { /* body not available (e.g. redirect) */ }
    })());
  });
  await page.goto(URL0, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(SHOTS, `${vp.name}-0.png`) });
  const H = await page.evaluate(() => document.documentElement.scrollHeight);
  let shot = 1;
  for (let y = 0; y < H; y += Math.round(vp.height / 2)) {
    await page.evaluate(y => window.scrollTo(0, y), y);
    await page.waitForTimeout(300);
    if (vp.name === 'desktop-1440' && y % (vp.height * 2) === 0) {
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(SHOTS, `${vp.name}-${shot++}.png`) });
    }
  }
  // Click every slider "next" control a few times to pull lazy slides.
  for (const sel of ['.swiper-button-next', '[class*="next"]', '[class*="arrow-right"]']) {
    const els = await page.$$(sel);
    for (const el of els) {
      for (let i = 0; i < 6; i++) { try { await el.click({ timeout: 800, force: true }); await page.waitForTimeout(250); } catch { break; } }
    }
  }
  // Open and close the main menu.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  try {
    await page.click('.menu-button', { timeout: 3000 });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(SHOTS, `${vp.name}-menu.png`) });
    // Hover each main nav item to trigger hover images.
    const items = await page.$$('.nav-main a');
    for (const it of items) { try { await it.hover({ timeout: 500 }); await page.waitForTimeout(200); } catch {} }
    await page.click('.menu-button', { timeout: 3000 });
  } catch (e) { console.log('menu', vp.name, e.message.split('\n')[0]); }
  await page.waitForTimeout(2000);
  await Promise.all(pending);
  await browser.close();
  console.log('done', vp.name, Object.keys(index).length);
}

(async () => {
  for (const vp of VIEWPORTS) await run(vp);
  fs.writeFileSync(indexFile, JSON.stringify(index, null, 1));
})();
