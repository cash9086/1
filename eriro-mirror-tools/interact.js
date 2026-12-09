// Interaction smoke test on the offline copy (internet blocked).
const { chromium } = require('playwright');
const url = process.argv[2];
const LOCAL = /^(file:|data:|blob:|http:\/\/(localhost|127))/;
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const blocked = [];
  await ctx.route('**/*', route => {
    const u = route.request().url();
    if (LOCAL.test(u)) return route.continue();
    blocked.push(route.request().resourceType() + ' ' + u);
    return route.abort();
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(url);
  await page.waitForTimeout(2500);
  const res = {};
  const active = () => page.evaluate(() => [...document.querySelectorAll('.swiper-initialized')].map(e => e.swiper && e.swiper.activeIndex));
  res.activeBefore = await active();
  const nexts = await page.$$('.swiper-button-next, [class*="next"]');
  let clicked = 0;
  for (const n of nexts) {
    if (await n.isVisible()) { await n.scrollIntoViewIfNeeded(); await n.click({ force: true }); clicked++; await page.waitForTimeout(900); }
  }
  res.sliderClicks = clicked;
  res.activeAfter = await active();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(800);
  await page.click('.menu-button');
  await page.waitForTimeout(1500);
  const [req] = await Promise.all([
    page.waitForRequest(q => q.isNavigationRequest(), { timeout: 5000 }).catch(() => null),
    page.click('.nav-main a:has-text("Spa")', { force: true }),
  ]);
  res.spaNavigation = req ? req.url() : 'none';
  res.errors = errs;
  res.blocked = blocked;
  console.log(JSON.stringify(res, null, 1));
  await browser.close();
})();
