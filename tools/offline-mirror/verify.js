// Usage: node verify.js offline <index.html path> <outdir>
//        node verify.js live <url> <outdir>
// offline: every non-file:// request is blocked and logged.
// live: only the site's own origin is allowed (no consent banner, trackers or Vimeo),
//       and the Vimeo iframe is hidden, so both sides show the same cover image.
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const [mode, target, out] = process.argv.slice(2);
const viewports = [
  { name: 'desktop-1920', width: 1920, height: 1080 },
  { name: 'laptop-1366', width: 1366, height: 768 },
  { name: 'tablet-1024', width: 1024, height: 1366 },
  { name: 'mobile-390', width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 },
];
(async () => {
  const launch = mode === 'live' && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {};
  const browser = await chromium.launch(launch);
  const url = mode === 'offline' ? 'file://' + path.resolve(target) : target;
  const report = {};
  for (const vp of viewports) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor || 1, locale: 'it-IT' });
    const blocked = [], failed = [], consoleErrors = [], pageErrors = [];
    await ctx.route('**/*', route => {
      const u = route.request().url();
      const ok = mode === 'offline' ? u.startsWith('file://') || u.startsWith('data:') : new URL(u).hostname === 'www.hotel-avidea.com';
      if (ok) return route.continue();
      blocked.push(u); return route.abort();
    });
    const page = await ctx.newPage();
    page.on('requestfailed', r => { const u = r.url(); if (!blocked.includes(u)) failed.push(u + ' ' + (r.failure() || {}).errorText); });
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', e => pageErrors.push(String(e)));
    if (mode === 'live') await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
      const s = document.createElement('style'); s.textContent = '#ytplayer{visibility:hidden!important}'; document.head.appendChild(s);
    }));
    await page.goto(url, { waitUntil: 'load', timeout: 90000 });
    await page.waitForTimeout(4000);
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < h + vp.height; y += Math.floor(vp.height / 2)) { await page.evaluate(y => window.scrollTo(0, y), y); await page.waitForTimeout(250); }
    await page.waitForTimeout(2500);
    const checks = await page.evaluate(async () => {
      await document.fonts.ready;
      const imgs = [...document.images];
      const broken = imgs.filter(i => i.complete && i.naturalWidth === 0 && getComputedStyle(i).display !== 'none' && i.getAttribute('src')).map(i => i.getAttribute('src'));
      const fonts = [...document.fonts].map(f => `${f.family} ${f.weight} ${f.status}`);
      return { images: imgs.length, broken, fontsLoaded: fonts.filter(f => f.endsWith('loaded')), fontsOther: fonts.filter(f => !f.endsWith('loaded')).length, bodyFont: getComputedStyle(document.body).fontFamily };
    });
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(out, `${mode}-${vp.name}-top.png`) });
    await page.screenshot({ path: path.join(out, `${mode}-${vp.name}-full.png`), fullPage: true });
    report[vp.name] = { height: h, ...checks, blocked: [...new Set(blocked)], failed, consoleErrors, pageErrors };
    await ctx.close();
  }
  fs.writeFileSync(path.join(out, `${mode}-report.json`), JSON.stringify(report, null, 1));
  for (const [vp, r] of Object.entries(report)) {
    console.log(`\n[${mode}] ${vp}: height=${r.height} imgs=${r.images} broken=${r.broken.length} fonts=${r.fontsLoaded.length} loaded | body font: ${r.bodyFont}`);
    console.log('  blocked:', r.blocked.length, r.blocked.slice(0, 8));
    console.log('  failed :', r.failed.length, r.failed.slice(0, 8));
    console.log('  console errors:', r.consoleErrors.length, r.consoleErrors.slice(0, 5));
    console.log('  page errors   :', r.pageErrors.length, r.pageErrors.slice(0, 5));
    if (r.broken.length) console.log('  broken imgs:', r.broken.slice(0, 5));
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
