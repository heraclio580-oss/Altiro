const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

// getaltiro.app/get: a phone goes on to its store once the visit is counted (never held up for long), and where
// someone came from -- /get?instagram, or the app whose own browser opened it -- goes to HeyCatch and the store.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'get.html'), 'utf8');
let failures = 0;
function check(label, ok, detail){
  if(!ok) failures++;
  console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`);
}
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const IG_ANDROID = 'Mozilla/5.0 (Linux; Android 15; SM-S928U; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 Instagram 360.0.0.30.109 Android';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; SM-S928U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const COMPUTER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
// (HeyCatch's SDK, as far as this page goes: init sends the visit, with the address it finds.)
const SDK = `export const analytics = { init(){ fetch('https://in.heycatch.ai/e/', {method:'POST', body: location.href, keepalive: true}); } };`;

(async () => {
  const browser = await chromium.launch();
  async function open(ua, query, opts = {}){
    const ctx = await browser.newContext({userAgent: ua, locale: 'en-US'});
    const page = await ctx.newPage(), out = {counted: [], store: '', errors: []};
    page.on('pageerror', e => out.errors.push(String(e)));
    await ctx.route('**/*', async r => {
      const u = r.request().url();
      if(u.startsWith('https://getaltiro.app/get')) return r.fulfill({contentType: 'text/html', body: html});
      if(u.startsWith('https://esm.sh/')) return opts.sdkDown ? r.abort() : r.fulfill({contentType: 'text/javascript', headers: {'access-control-allow-origin': '*'}, body: SDK});
      if(u.startsWith('https://in.heycatch.ai/')){ out.counted.push(r.request().postData()); return r.fulfill({status: 200, headers: {'access-control-allow-origin': '*'}, body: '{}'}); }
      if(/^https:\/\/(apps\.apple\.com|play\.google\.com\/store)/.test(u)){ out.store = u; out.countedFirst = out.counted.length > 0; return r.fulfill({contentType: 'text/html', body: 'store'}); }
      return r.fulfill({status: 204, body: ''});
    });
    await page.goto('https://getaltiro.app/get'+query).catch(()=>{});
    for(let i=0; i<40 && !out.store && !opts.stays; i++) await page.waitForTimeout(100);
    if(opts.stays) await page.waitForTimeout(1900);
    if(opts.stays) out.badge = await page.evaluate(()=> document.querySelector('.play').href); // (a page on its way to the store can't be asked)
    out.url = page.url();
    await ctx.close();
    return out;
  }
  const PLAY = 'https://play.google.com/store/apps/details?id=com.altiro.app', APP = 'https://apps.apple.com/app/altiro-run-strength-plans/id6840811282';
  const tagged = f => `${PLAY}&utm_source=${f}&utm_campaign=get&referrer=utm_source%3D${f}%26utm_campaign%3Dget`;
  const [plain, word, inApp, strange, down, iphone, computer, stay] = await Promise.all([
    open(ANDROID, ''), open(ANDROID, '?message'), open(IG_ANDROID, '?fbclid=abc'), open(ANDROID, '?fbclid=abc&x=<b>'),
    open(ANDROID, '?tiktok', {sdkDown: true}), open(IPHONE, '?instagram'), open(COMPUTER, '?flyer', {stays: true}), open(ANDROID, '?stay', {stays: true})]);

  check('An Android phone goes to Google Play, once the visit is counted', plain.store===PLAY && plain.countedFirst, JSON.stringify(plain));
  check('/get?message: Google Play and HeyCatch both know where it came from', word.store===tagged('message') && /utm_source=message/.test(word.counted[0]), JSON.stringify(word));
  check('The plain link opened inside Instagram counts as Instagram', inApp.store===tagged('instagram') && /utm_source=instagram/.test(inApp.counted[0]), JSON.stringify(inApp));
  check('What apps add to links (fbclid) isn\'t taken for a place', strange.store===PLAY, strange.store);
  check('HeyCatch unreachable: the phone still gets to its store', down.store===tagged('tiktok') && !down.counted.length, JSON.stringify(down));
  check('An iPhone goes to the App Store, counted as Instagram', iphone.store.startsWith(APP) && /utm_source=instagram/.test(iphone.counted[0]), JSON.stringify(iphone));
  check('A computer stays, and its badges carry the source too', !computer.store && computer.badge===tagged('flyer') && /utm_source=flyer/.test(computer.counted[0]), JSON.stringify(computer));
  check('?stay shows the page on a phone, with no source', !stay.store && stay.badge===PLAY && /\?stay$/.test(stay.url), JSON.stringify(stay));
  const errs = [plain, word, inApp, strange, down, iphone, computer, stay].flatMap(o=>o.errors);
  check('No errors on the page', !errs.length, errs.join(' | '));

  await browser.close();
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
