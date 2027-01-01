const fs = require('fs');
const path = require('path');
const http = require('http');

// Something marked hidden is really off the screen. A style with a display of its own beats the hidden mark, so an
// empty profile picture circle showed on Today, the Run/Walk/Hike/Ride choice stayed during a run, and "Open Altiro"
// showed on a computer -- while every check of .hidden said they were hidden. Looked at in a real browser.
// Also: the week's ring keeps its words inside it. Skipped without Playwright.
let chromium;
for(const p of ['playwright', '/opt/node22/lib/node_modules/playwright']){ try{ ({ chromium } = require(p)); break; }catch(e){} }
const exe = ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome'].find(f=> fs.existsSync(f));
if(!chromium){ console.log('(Playwright not installed -- skipped)'); process.exit(0); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const www = path.join(__dirname, '..', 'www');
(async () => {
  const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png'};
  const server = http.createServer((req, res)=>{
    const f = path.join(www, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
    if(!f.startsWith(www) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ res.writeHead(404); return res.end(); }
    res.writeHead(200, {'Content-Type': types[path.extname(f)] || 'application/octet-stream'});
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r=> server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  for(const lang of ['en', 'es']){
    const page = await (await browser.newContext({ viewport: {width:390, height:844}, isMobile:true, hasTouch:true })).newPage();
    await page.route(u=> !u.href.startsWith(base), r=> r.abort());
    await page.addInitScript(l=>{ window.__ALTIRO_TEST_TODAY__ = '2026-09-18'; localStorage.setItem('altiro_lang', l); }, lang);
    await page.goto(base);
    await page.waitForTimeout(700);
    if(lang==='en'){
      const seen = await page.evaluate(()=>{ const off = e=>{ const c = getComputedStyle(e); return c.display==='none' || c.visibility==='hidden'; };
        return [...document.querySelectorAll('[hidden]')].filter(e=> !off(e)).map(e=> e.id || e.className); });
      check('Everything marked hidden is off the screen', !seen.length, seen.join(', '));
      const later = await page.evaluate(()=> ['homeAvatar', 'deleteAccountBtn', 'appHandoffOpen', 'appHandoffPlay', 'gpsActRow', 'gpsClose'].filter(id=>{ const e = document.getElementById(id), was = e.hidden; e.hidden = true; const c = getComputedStyle(e), on = c.display!=='none' && c.visibility!=='hidden'; e.hidden = was; return on; }));
      check('...and so are the ones hidden later on', !later.length, later.join(', '));
    }
    await page.evaluate(()=> [...document.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='home').click());
    await page.waitForTimeout(300);
    // The words' corners, from the ring's middle: inside its inner edge (27 of 72).
    const far = await page.evaluate(()=>{
      const ring = document.querySelector('#thRing').getBoundingClientRect(), cx = ring.left + ring.width/2, cy = ring.top + ring.height/2;
      const rng = document.createRange(); rng.selectNodeContents(document.querySelector('.th-ring-label span'));
      return Math.max(...[...rng.getClientRects()].map(r=> Math.max(...[[r.left, r.top+1], [r.right, r.top+1], [r.left, r.bottom-2], [r.right, r.bottom-2]].map(([x, y])=> Math.hypot(x-cx, y-cy))))) / ring.width * 72;
    });
    check(`The week's ring: its words stay inside it (${lang})`, far > 0 && far <= 27.5, far.toFixed(1));
    await page.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
