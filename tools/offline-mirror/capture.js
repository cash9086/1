// Usage: node capture.js <url> <outdir>
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const [url, out] = process.argv.slice(2);
const viewports = [
  { name: 'desktop-1920', width: 1920, height: 1080 },
  { name: 'laptop-1366', width: 1366, height: 768 },
  { name: 'tablet-1024', width: 1024, height: 1366 },
  { name: 'mobile-390', width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 },
];
(async () => {
  const browser = await chromium.launch({ proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined });
  const all = {};
  for (const vp of viewports) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor || 1, locale: 'it-IT' });
    const page = await ctx.newPage();
    const reqs = [];
    page.on('requestfinished', async r => { const resp = await r.response(); reqs.push({ url: r.url(), type: r.resourceType(), status: resp ? resp.status() : 0 }); });
    page.on('requestfailed', r => reqs.push({ url: r.url(), type: r.resourceType(), status: 'FAILED ' + (r.failure() || {}).errorText }));
    await page.goto(url, { waitUntil: 'load', timeout: 90000 }); await page.waitForTimeout(4000);
    await page.waitForTimeout(2000);
    // scroll slowly to trigger lazy/scroll-loaded content
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < h + vp.height; y += Math.floor(vp.height / 2)) { await page.evaluate(y => window.scrollTo(0, y), y); await page.waitForTimeout(250); }
    await page.waitForTimeout(2500);
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(out, `orig-${vp.name}-top.png`) });
    await page.screenshot({ path: path.join(out, `orig-${vp.name}-full.png`), fullPage: true });
    all[vp.name] = reqs;
    console.log(vp.name, 'requests:', reqs.length, 'height:', h);
    await ctx.close();
  }
  fs.writeFileSync(path.join(out, 'requests.json'), JSON.stringify(all, null, 1));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
