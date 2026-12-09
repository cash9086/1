// Open the offline copy with ALL internet blocked; report every failed/blocked request and JS error,
// exercise popup, menu, sliders, videos, and screenshot the same states as the live site.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const BASE = process.argv[2] || 'http://127.0.0.1:8080/it/'; const TAG = process.argv[3] || 'off'; const OFFLINE = TAG === 'off';
const OUT = process.argv[4] || 'verify-out'; fs.mkdirSync(OUT, { recursive: true });
const report = {};
async function run(b, name, opts) {
  const ctx = await b.newContext({ ...opts, locale: 'it-IT', serviceWorkers: 'block' });
  const p = await ctx.newPage(); const r = report[name] = { blocked: [], failed: [], http4xx: [], errors: [], checks: {} };
  if (OFFLINE) await ctx.route('**/*', route => { const u = route.request().url(); if (u.startsWith('http://127.0.0.1') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue(); r.blocked.push(u); return route.abort('internetdisconnected'); });
  p.on('requestfailed', q => { const t = q.failure()?.errorText || ''; if (!/ERR_ABORTED|internetdisconnected/.test(t)) r.failed.push(t + ' ' + q.url()); });
  p.on('response', s => { if (s.status() >= 400) r.http4xx.push(s.status() + ' ' + s.url()); });
  p.on('pageerror', e => r.errors.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') r.errors.push('console: ' + m.text().slice(0, 200)); });
  await p.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 }); await p.waitForTimeout(3000);
  r.checks.hydrated = await p.evaluate(() => !!(window.useNuxtApp || document.querySelector('#__nuxt')?.__vue_app__));
  r.checks.popupVisible = await p.locator('.mask_popup').isVisible().catch(() => false);
  await p.screenshot({ path: `${OUT}/${TAG}-${name}-0popup.png` });
  await p.locator('.mask_popup .xclose').first().click({ timeout: 3000 }).catch(e => r.errors.push('popup close: ' + e.message.split('\n')[0]));
  await p.waitForTimeout(1200);
  r.checks.popupClosed = !(await p.locator('.mask_popup').isVisible().catch(() => false));
  r.checks.fonts = await p.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family + ' ' + f.weight); });
  await p.evaluate(() => document.querySelectorAll('video').forEach(v => { v.pause(); v.currentTime = 0; }));
  await p.screenshot({ path: `${OUT}/${TAG}-${name}-1hero.png` });
  // scroll through the page in steps, screenshot a few positions
  const h = await p.evaluate(() => document.documentElement.scrollHeight); r.checks.height = h;
  for (let y = 0; y < h; y += 300) { await p.mouse.wheel(0, 300); await p.waitForTimeout(90); }
  await p.waitForTimeout(1500);
  r.checks.videos = await p.evaluate(() => [...document.querySelectorAll('video')].map(v => ({ src: (v.currentSrc || '').replace(location.origin, ''), ready: v.readyState, w: v.videoWidth })));
  r.checks.imagesBroken = await p.evaluate(() => [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.currentSrc).map(i => i.currentSrc));
  r.checks.imagesLoaded = await p.evaluate(() => [...document.images].filter(i => i.complete && i.naturalWidth > 0).length);
  for (const frac of [0.2, 0.4, 0.6, 0.8, 1.0]) {
    await p.evaluate(f => window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * f), frac); await p.waitForTimeout(1500);
    await p.evaluate(() => document.querySelectorAll('video').forEach(v => { v.pause(); v.currentTime = 0; }));
    await p.waitForTimeout(300);
    await p.screenshot({ path: `${OUT}/${TAG}-${name}-s${Math.round(frac * 100)}.png` });
  }
  // sliders: click swiper navigation if any
  const nav = p.locator('.swiper-button-next, .swiper .next, [class*=slider] [class*=next]');
  r.checks.sliderButtons = await nav.count();
  // menu
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(800);
  await p.locator('header .menu-button').first().click({ timeout: 3000, force: true }).catch(e => r.errors.push('menu: ' + e.message.split('\n')[0]));
  await p.waitForTimeout(2500);
  r.checks.menuOpen = await p.evaluate(() => { const m = document.querySelector('header .menu'); return m ? getComputedStyle(m).visibility + '/' + getComputedStyle(m).opacity + '/' + m.getBoundingClientRect().width : 'none'; });
  await p.screenshot({ path: `${OUT}/${TAG}-${name}-2menu.png` });
  // click an internal link inside the menu: copy must NOT break (live page opens / notice shown)
  if (OFFLINE) {
    const pagesBefore = ctx.pages().length;
    await p.locator('header .menu a[href^="/it/"]').nth(2).click({ timeout: 3000, force: true }).catch(e => r.errors.push('link: ' + e.message.split('\n')[0]));
    await p.waitForTimeout(1500);
    r.checks.afterLinkUrl = p.url(); r.checks.newTabs = ctx.pages().length - pagesBefore;
  }
  r.checks.text = (await p.evaluate(() => document.body.innerText)).length;
  await ctx.close();
}
(async () => {
  const b = await chromium.launch();
  await run(b, 'd1440', { viewport: { width: 1440, height: 900 } });
  await run(b, 'iphone', { ...devices['iPhone 14'] });
  await run(b, 'ipad', { ...devices['iPad Pro 11'] });
  await b.close();
  fs.writeFileSync(`${OUT}/${TAG}-report.json`, JSON.stringify(report, null, 1));
  for (const [k, r] of Object.entries(report)) {
    console.log(`== ${k}: blocked=${r.blocked.length} failed=${r.failed.length} 4xx=${r.http4xx.length} errors=${r.errors.length}`);
    [...new Set(r.blocked)].slice(0, 15).forEach(x => console.log('  BLOCKED', x.slice(0, 150)));
    [...new Set(r.failed)].slice(0, 15).forEach(x => console.log('  FAILED', x.slice(0, 150)));
    [...new Set(r.http4xx)].slice(0, 15).forEach(x => console.log('  HTTP', x.slice(0, 150)));
    [...new Set(r.errors)].slice(0, 15).forEach(x => console.log('  ERR', x.slice(0, 200)));
    console.log('  checks', JSON.stringify(r.checks));
  }
})();
