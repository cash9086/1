// Record every resource the real browser loads, across viewports and interactions.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const OUT = process.argv[2]; const URL0 = 'https://www.johannis.it/it/';
fs.mkdirSync(path.join(OUT, 'bodies'), { recursive: true });
const index = fs.existsSync(path.join(OUT, 'index.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'index.json'))) : {};
const harvested = new Set();
const save = () => fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));

async function record(resp) {
  try {
    const url = resp.url(); const st = resp.status();
    if (url.startsWith('data:') || st !== 200 || index[url]) return;
    const buf = await resp.body();
    const h = crypto.createHash('sha1').update(url).digest('hex');
    fs.writeFileSync(path.join(OUT, 'bodies', h), buf);
    index[url] = { file: h, type: resp.headers()['content-type'] || '', size: buf.length, rtype: resp.request().resourceType() };
  } catch (e) { /* redirects / aborted */ }
}

async function harvest(p) {
  const urls = await p.evaluate(() => {
    const out = new Set(); const add = u => { try { if (u) out.add(new URL(u, location.href).href); } catch (e) {} };
    document.querySelectorAll('[src],[srcset],[poster],[data-src],[data-srcset],link[href],source').forEach(el => {
      ['src', 'poster', 'data-src'].forEach(a => add(el.getAttribute(a)));
      ['srcset', 'data-srcset'].forEach(a => { const v = el.getAttribute(a); if (v) v.split(',').forEach(c => add(c.trim().split(/\s+/)[0])); });
      if (el.tagName === 'LINK' && /icon|manifest|stylesheet|preload|modulepreload|prefetch/.test(el.rel)) add(el.getAttribute('href'));
    });
    document.querySelectorAll('*').forEach(el => { const bg = getComputedStyle(el).backgroundImage; if (bg && bg !== 'none') bg.replace(/url\("?([^")]+)"?\)/g, (_, u) => add(u)); });
    return [...out];
  });
  urls.forEach(u => harvested.add(u));
}

async function slowScroll(p) {
  let y = 0;
  while (true) {
    const h = await p.evaluate(() => document.documentElement.scrollHeight);
    if (y > h) break;
    await p.mouse.wheel(0, 300); y += 300; await p.waitForTimeout(120);
  }
  await p.waitForTimeout(1500);
}

async function run(b, name, opts) {
  const ctx = await b.newContext({ ...opts, locale: 'it-IT', serviceWorkers: 'block' });
  const p = await ctx.newPage();
  p.on('response', record);
  await p.goto(URL0, { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(2500); await harvest(p);
  // close popup
  const closeBtn = p.locator('.mask_popup .xclose').first();
  if (await closeBtn.count()) { await closeBtn.click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(800); }
  await slowScroll(p); await harvest(p);
  // click every slider "next" a few times
  for (const sel of ['.swiper-button-next', '[class*=next]', '[class*=arrow-right]']) {
    const n = await p.locator(sel).count();
    for (let i = 0; i < n; i++) for (let k = 0; k < 6; k++) { await p.locator(sel).nth(i).click({ timeout: 1500, force: true }).catch(() => {}); await p.waitForTimeout(250); }
  }
  await harvest(p);
  // open the burger menu
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(800);
  const burger = p.locator('header .menu-button').first();
  if (await burger.count()) { await burger.click({ timeout: 3000, force: true }).catch(() => {}); await p.waitForTimeout(2500); await harvest(p);
    // hover all menu entries to trigger hover images
    const items = p.locator('header .menu a'); const n = Math.min(await items.count(), 80);
    for (let i = 0; i < n; i++) { await items.nth(i).hover({ timeout: 500, force: true }).catch(() => {}); await p.waitForTimeout(60); }
    await p.waitForTimeout(1500); await harvest(p);
  }
  await p.screenshot({ path: path.join(OUT, `shot-${name}.png`) });
  await ctx.close(); save();
  console.log(name, 'recorded', Object.keys(index).length, 'harvested', harvested.size);
}

(async () => {
  const b = await chromium.launch();
  await run(b, 'd1920', { viewport: { width: 1920, height: 1080 } });
  await run(b, 'd1440', { viewport: { width: 1440, height: 900 } });
  await run(b, 'd1280', { viewport: { width: 1280, height: 720 } });
  await run(b, 'd2560', { viewport: { width: 2560, height: 1440 } });
  await run(b, 'ipad', { ...devices['iPad Pro 11'] });
  await run(b, 'ipadl', { ...devices['iPad Pro 11 landscape'] });
  await run(b, 'iphone', { ...devices['iPhone 14'] });
  await run(b, 'android', { ...devices['Pixel 7'] });
  await b.close();
  fs.writeFileSync(path.join(OUT, 'harvested.json'), JSON.stringify([...harvested].sort(), null, 1));
  save();
})();
