// Open a URL with every non-local request blocked; report failures, console errors
// and screenshots.  Usage: node offline_check.js <url> <outdir> [width] [height]
const { chromium } = require('playwright');
const fs = require('fs');
const [url, out, W = 1440, H = 900] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: +W, height: +H } });
  const external = new Set(), failed = [], consoleMsgs = [], local = new Set();
  await ctx.route('**/*', r => {
    const u = r.request().url();
    if (u.startsWith('file:') || u.startsWith('http://localhost') || u.startsWith('http://127.0.0.1') || u.startsWith('data:') || u.startsWith('blob:')) { local.add(u); return r.continue(); }
    external.add(u); return r.abort();
  });
  const page = await ctx.newPage();
  page.on('requestfailed', r => failed.push(r.url() + ' ' + (r.failure() || {}).errorText));
  page.on('response', r => { if (r.status() >= 400) failed.push(r.status() + ' ' + r.url()); });
  page.on('console', m => consoleMsgs.push(m.type() + ': ' + m.text().slice(0, 300)));
  page.on('pageerror', e => consoleMsgs.push('PAGEERROR: ' + e.message.slice(0, 300)));
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: out + '/0.png' });
  const Hh = await page.evaluate(() => document.documentElement.scrollHeight);
  let n = 1;
  for (let y = 0; y < Hh; y += +H / 2) {
    await page.evaluate(y => window.scrollTo(0, y), y); await page.waitForTimeout(300);
    if (y % (H * 2) === 0) { await page.waitForTimeout(700); await page.screenshot({ path: `${out}/${n++}.png` }); }
  }
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(600);
  let menu = 'n/a';
  try { await page.click('.menu-button', { timeout: 3000 }); await page.waitForTimeout(1800); await page.screenshot({ path: out + '/menu.png' }); menu = 'clicked'; } catch (e) { menu = 'ERR ' + e.message.split('\n')[0]; }
  const info = await page.evaluate(() => ({ href: location.href, hydrated: !!(window.useNuxtApp || document.querySelector('#__nuxt')?.__vue_app__), height: document.documentElement.scrollHeight, swipers: document.querySelectorAll('.swiper-initialized').length }));
  console.log(JSON.stringify({ info, menu, external: [...external].map(u => u.slice(0, 160)), failed: failed.map(u => u.slice(0, 200)), console: consoleMsgs }, null, 1));
  await browser.close();
})();
