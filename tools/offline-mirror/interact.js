// Usage: node interact.js <offline|live> <url-or-index.html> <outdir>
// Opens the menu and advances each slider, screenshotting each state.
const { chromium } = require('playwright');
const path = require('path');
const [mode, target, out] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch(mode === 'live' && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {});
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, locale: 'it-IT' });
  const blocked = [], errors = [];
  await ctx.route('**/*', r => {
    const u = r.request().url();
    const ok = mode === 'offline' ? /^(file|data):/.test(u) : new URL(u).hostname === 'www.hotel-avidea.com';
    if (ok) return r.continue(); blocked.push(u); return r.abort();
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  if (mode === 'live') await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const s = document.createElement('style'); s.textContent = '#ytplayer{visibility:hidden!important}'; document.head.appendChild(s); }));
  await page.goto(mode === 'offline' ? 'file://' + path.resolve(target) : target, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  const libs = await page.evaluate(() => ({
    slick: document.querySelectorAll('.slick-initialized').length,
    swiper: document.querySelectorAll('.swiper-initialized, .swiper-container-initialized').length,
    owl: document.querySelectorAll('.owl-loaded').length,
    jquery: typeof window.jQuery,
  }));
  // menu
  await page.click('.hamburgerMenu'); await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${mode}-menu.png` });
  const menuVisible = await page.evaluate(() => [...document.querySelectorAll('nav, .navigation, .mainMenu, .menu')].some(n => n.offsetParent && n.getBoundingClientRect().height > 200));
  await page.click('.hamburgerMenu').catch(() => {}); await page.keyboard.press('Escape'); await page.waitForTimeout(1200);
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(3000);
  // sliders: click the first visible "next" control after each slider
  const results = [];
  for (const sel of ['.room-slider', '.offer-slider', '.testimonials-slider']) {
    const el = page.locator(sel).first();
    await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(1500);
    const before = await el.evaluate(n => n.querySelector('.slick-current, .swiper-slide-active, .active')?.outerHTML.slice(0, 120) || n.innerText.slice(0, 80));
    const next = await page.evaluateHandle(sel => {
      const s = document.querySelector(sel); const scope = s.closest('section, .section, .frame, div[id^="c"]') || s.parentElement;
      return [...scope.querySelectorAll('.slick-next, .next, .arrowRight, [class*="next"]')].find(b => b.offsetParent) || null;
    }, sel);
    let clicked = false;
    if (await next.evaluate(n => !!n)) { await next.asElement().click({ force: true }); clicked = true; }
    await page.waitForTimeout(1500);
    const after = await el.evaluate(n => n.querySelector('.slick-current, .swiper-slide-active, .active')?.outerHTML.slice(0, 120) || n.innerText.slice(0, 80));
    const box = await el.boundingBox();
    await page.screenshot({ path: `${out}/${mode}-slider${sel.replace(/\W/g, '-')}.png`, clip: { x: 0, y: Math.max(0, box.y - 100), width: 1920, height: Math.min(1000, box.height + 200) }, fullPage: true });
    results.push({ sel, clicked, changed: before !== after });
  }
  console.log(JSON.stringify({ mode, libs, menuVisible, sliders: results, pageErrors: errors, blocked: [...new Set(blocked)].length }, null, 1));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
