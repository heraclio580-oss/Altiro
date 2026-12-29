const fs = require('fs');
const path = require('path');
const http = require('http');

// Start Free Week on the website: the app first. People who signed up on the website went through the whole
// set-up in the browser and never met the stores. Now Start Free Week (and the tour's Get Started) opens a
// sheet: on an iPhone, one button to the App Store; on an Android phone, to Google Play; on a computer, a code
// to scan (getaltiro.app/get) and both stores. "Continue on the web instead" carries on here as before; the
// store apps skip the sheet. And getaltiro.app/get itself: a phone goes on to its store, a computer
// gets both. In a real browser, as each device. Set STORE_SHEET_OUT=<folder> to keep screenshots.
let chromium, devices;
for(const p of ['playwright', '/opt/node22/lib/node_modules/playwright']){ try{ ({ chromium, devices } = require(p)); break; }catch(e){} }
if(!chromium){ console.log('(Playwright not installed -- skipped)'); process.exit(0); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const www = path.join(__dirname, '..', 'www');
const outDir = process.env.STORE_SHEET_OUT;
const APP = 'https://apps.apple.com/app/altiro-run-strength-plans/id6840811282';
const PLAY = 'https://play.google.com/store/apps/details?id=com.altiro.app';

(async () => {
  const types = {'.html':'text/html', '.js':'text/javascript', '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp', '.wav':'audio/wav', '.webmanifest':'application/manifest+json'};
  const server = http.createServer((req, res)=>{
    let f = path.join(www, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
    if(!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html'; // (as the website serves /get)
    if(!f.startsWith(www) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ res.writeHead(404); return res.end(); }
    res.writeHead(200, {'Content-Type': types[path.extname(f)] || 'application/octet-stream'});
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r=> server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const shot = async (page, name) => { if(!outDir) return; fs.mkdirSync(outDir, {recursive:true}); await page.screenshot({path: path.join(outDir, name)}); };

  async function open(device, opts){
    opts = opts || {};
    const ctx = await browser.newContext({ ...(device ? devices[device] : {viewport:{width:1280, height:860}}), ...(outDir ? {deviceScaleFactor: 2} : {}) });
    const page = await ctx.newPage();
    const errors = [], left = [];
    page.on('pageerror', e=> errors.push(e.message));
    await page.route(u=> !u.href.startsWith(base), r=>{ left.push(r.request().url()); r.abort(); });
    await page.addInitScript(o=>{
      window.__ALTIRO_TEST_TODAY__ = '2026-12-17';
      if(o.lang) try{ localStorage.setItem('altiro_lang', o.lang); }catch(e){}
      if(o.native) window.Capacitor = { isNativePlatform: ()=> true, getPlatform: ()=> o.native, Plugins: {} };
    }, opts);
    await page.goto(base + 'index.html');
    await sleep(900);
    return {ctx, page, errors, left};
  }
  const sheet = page => page.evaluate(()=>{
    const o = document.getElementById('storeSheetOverlay'), go = document.getElementById('storeSheetGo');
    return {open: !o.hidden, title: document.getElementById('storeSheetTitle').textContent, sub: document.getElementById('storeSheetSub').textContent,
      why: [...o.querySelectorAll('.store-sheet-why li')].map(li=> li.textContent), go: go.hidden ? null : {href: go.href, text: go.textContent},
      desk: !document.getElementById('storeSheetDesk').hidden, qr: document.getElementById('storeSheetQr').naturalWidth,
      badges: [...o.querySelectorAll('#storeSheetDesk a')].map(a=> a.href), web: document.getElementById('storeSheetWeb').textContent};
  });
  const tapStart = page => page.evaluate(()=> document.querySelector('#heroCta [data-store-first]').click());

  // ---- An iPhone ----
  {
    const {ctx, page, errors} = await open('iPhone 13');
    await tapStart(page); await sleep(300);
    const s = await sheet(page);
    check('iPhone: Start Free Week opens "Get Altiro on your phone"', s.open && s.title==='Get Altiro on your phone', JSON.stringify(s));
    check('...one button, straight to the App Store', s.go && s.go.href===APP && /App Store/.test(s.go.text) && !s.desk, JSON.stringify(s.go));
    check('...why the app: screen-off GPS, Apple Health, reminders', /screen off/.test(s.why[0]) && /Apple Health/.test(s.why[1]) && !/Health Connect/.test(s.why[1]) && /reminders/i.test(s.why[2]), s.why.join(' | '));
    check('...and the web one tap away: "Continue on the web instead"', s.web==='Continue on the web instead');
    await shot(page, 'sheet-iphone.png');
    await page.evaluate(()=> document.getElementById('closeStoreSheet').click()); await sleep(150);
    check('Closing it stays on the homepage', await page.evaluate(()=> document.getElementById('storeSheetOverlay').hidden && !document.getElementById('screen-welcome').hidden));
    await page.evaluate(()=> document.querySelector('.welcome-footer [data-store-first]').click()); await sleep(200);
    check('The Start Free Week at the bottom opens it too', await page.evaluate(()=> !document.getElementById('storeSheetOverlay').hidden));
    await page.evaluate(()=> document.getElementById('storeSheetWeb').click()); await sleep(300);
    check('"Continue on the web instead": the questions, here, as before', await page.evaluate(()=> !document.getElementById('screen-onb-goal').hidden && document.getElementById('storeSheetOverlay').hidden));
    check('No page errors', !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // ---- Sign in isn't sent anywhere ----
  {
    const {ctx, page} = await open('iPhone 13');
    await page.evaluate(()=> document.getElementById('welcomeSignInBtn').click()); await sleep(300);
    check('"I have an account · Sign in" goes to sign in, no store sheet', await page.evaluate(()=> document.getElementById('storeSheetOverlay').hidden && !document.getElementById('screen-onb-account').hidden));
    await ctx.close();
  }
  // ---- An Android phone, in Spanish ----
  {
    const {ctx, page} = await open('Pixel 7', {lang: 'es'});
    await tapStart(page); await sleep(300);
    const s = await sheet(page);
    check('Android (Spanish): "Descarga Altiro en tu teléfono", one button to Google Play', s.open && s.title==='Descarga Altiro en tu teléfono' && s.go && s.go.href===PLAY && /Google Play/.test(s.go.text), JSON.stringify(s));
    check('...Health Connect, and "Seguir en la web"', /Health Connect/.test(s.why[1]) && !/Apple Health/.test(s.why[1]) && s.web==='Seguir en la web', s.why.join(' | '));
    await shot(page, 'sheet-android-es.png');
    await ctx.close();
  }
  // ---- A computer ----
  {
    const {ctx, page} = await open(null);
    await tapStart(page); await sleep(400);
    const s = await sheet(page);
    check('Computer: the code to scan with a phone, and both stores (no single store button)', s.open && s.desk && !s.go && s.qr>0 && s.badges.includes(APP) && s.badges.includes(PLAY), JSON.stringify(s));
    check('...it says why: "Altiro is made for your phone"', /made for your phone/.test(s.sub));
    await shot(page, 'sheet-computer.png');
    await page.keyboard.press('Escape'); await sleep(150);
    check('...Escape closes it', await page.evaluate(()=> document.getElementById('storeSheetOverlay').hidden));
    await ctx.close();
  }
  // ---- The store apps: no sheet ----
  {
    const {ctx, page} = await open('iPhone 13', {native: 'ios'});
    await page.evaluate(()=>{ const b = document.querySelector('[data-store-first]'); if(b) b.click(); }); await sleep(300);
    check('In the store apps, Start Free Week goes straight to the questions', await page.evaluate(()=> document.getElementById('storeSheetOverlay').hidden && !document.getElementById('screen-onb-goal').hidden));
    await ctx.close();
  }
  // ---- getaltiro.app/get ----
  for(const [device, store, name] of [['iPhone 13', APP, 'an iPhone'], ['iPad (gen 7)', APP, 'an iPad'], ['Pixel 7', PLAY, 'an Android phone']]){
    const ctx = await browser.newContext(devices[device]);
    const page = await ctx.newPage(), went = [];
    await page.route(u=> !u.href.startsWith(base), r=>{ if(r.request().isNavigationRequest()) went.push(r.request().url()); r.abort(); });
    await page.goto(base + 'get').catch(()=>{});
    // (HeyCatch can't be reached here, so it's the longest wait there is: 1.5 seconds. See test_get_link.js.)
    for(let i=0; i<50 && !went.length; i++) await sleep(100);
    check(`getaltiro.app/get on ${name}: on to its store`, went.includes(store), went.join(', '));
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({viewport:{width:1280, height:860}, ...(outDir ? {deviceScaleFactor: 2} : {})});
    const page = await ctx.newPage(), went = [];
    await page.route(u=> !u.href.startsWith(base), r=>{ if(r.request().isNavigationRequest()) went.push(r.request().url()); r.abort(); });
    await page.goto(base + 'get'); await sleep(500);
    const g = await page.evaluate(()=> ({title: document.querySelector('h1').textContent, links: [...document.querySelectorAll('a')].map(a=> a.getAttribute('href'))}));
    check('getaltiro.app/get on a computer: stays, with both stores and the website', !went.length && g.title==='Get Altiro' && g.links.some(h=> h.startsWith('https://apps.apple.com/')) && g.links.some(h=> h.startsWith('https://play.google.com/')) && g.links.includes('/'), JSON.stringify(g) + went.join(','));
    const fb = await page.evaluate(()=> { const a = document.getElementById('playBadge').parentNode; return a.classList.contains('failed') && getComputedStyle(a.querySelector('.fb')).display!=='none'; });
    check('...a store badge that can\'t load shows as a plain button with the same words', fb);
    await shot(page, 'get-computer.png');
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({...devices['iPhone 13'], locale: 'es-MX'});
    const page = await ctx.newPage();
    await page.route(u=> !u.href.startsWith(base), r=> r.abort());
    await page.goto(base + 'get?stay'); await sleep(400);
    const t = await page.evaluate(()=> document.querySelector('h1').textContent);
    check('...?stay keeps a phone on the page; in Spanish when the phone is', t==='Descarga Altiro', t);
    await ctx.close();
  }

  await browser.close();
  server.close();
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
