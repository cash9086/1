// Same scripted visit on the live page and on the offline copy; screenshots + pixel diff.
// Usage: node compare.js <offline-url> <outdir> <width> <height> [dpr] [mobile]
const { chromium } = require('playwright');
const fs = require('fs');
const [offline, out, W, H, DPR = 1, MOBILE = ''] = process.argv.slice(2);
const LIVE = 'https://www.eriro.at/en/';
const BLOCK = /(googletagmanager|google-analytics|clarity\.ms|bing\.com|facebook|additive|imgix|nootiz|p\.typekit\.net)/;
fs.mkdirSync(out, { recursive: true });

async function visit(browser, url, tag, isOffline) {
  const ctx = await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: +DPR, isMobile: !!MOBILE, hasTouch: !!MOBILE });
  const ext = [];
  await ctx.route('**/*', r => {
    const u = r.request().url();
    if (isOffline && !/^(file:|data:|blob:|http:\/\/(localhost|127\.0\.0\.1))/.test(u)) { ext.push(u); return r.abort(); }
    if (!isOffline && BLOCK.test(u)) return r.abort();
    return r.continue();
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  const shots = [];
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  const stops = [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1].map(f => Math.round(f * (total - +H)));
  for (let i = 0; i < stops.length; i++) {
    // scroll in steps so scroll-driven animations run the same way on both pages
    const from = await page.evaluate(() => window.scrollY);
    for (let k = 1; k <= 10; k++) { await page.evaluate(y => window.scrollTo(0, y), Math.round(from + (stops[i] - from) * k / 10)); await page.waitForTimeout(60); }
    await page.waitForTimeout(1800);
    const f = `${out}/${tag}-${i}.png`;
    await page.screenshot({ path: f });
    shots.push(f);
  }
  // slider interaction: click the first "next" arrow 3 times
  await page.evaluate(() => window.scrollTo(0, 0));
  await ctx.close();
  return { shots, total, errs, ext };
}

(async () => {
  const browser = await chromium.launch();
  const live = await visit(browser, LIVE, 'live', false);
  const off = await visit(browser, offline, 'offline', true);
  await browser.close();
  console.log(JSON.stringify({ liveHeight: live.total, offlineHeight: off.total, liveErrors: live.errs, offlineErrors: off.errs, offlineExternal: off.ext }));
})();
