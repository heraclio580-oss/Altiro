const fs = require('fs');
const path = require('path');
const http = require('http');

// Nothing runs off the side of a small phone, in English or Spanish, at any text size. An iPhone mini user
// in Spanish closed a walk they'd started, and "Descartar" was cut off at the edge: the question and its two
// buttons shared one line, which only the shorter English words fit. Every screen and every sheet is looked
// at here, with the parts that are usually hidden showing too. Skipped without Playwright.
let chromium;
for(const p of ['playwright', '/opt/node22/lib/node_modules/playwright']){ try{ ({ chromium } = require(p)); break; }catch(e){} }
const exe = ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome'].find(f=> fs.existsSync(f));
if(!chromium){ console.log('(Playwright not installed -- skipped)'); process.exit(0); }
let failures = 0;
function check(label, ok, detail){
  if(!ok) failures++;
  console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`);
}
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const www = path.join(__dirname, '..', 'www');
const SCREENS = ['home','week','calendar','progress','settings','adjust','summary','exercise-detail','onb-goal','onb-level','onb-days','onb-focus','onb-intensity','onb-lifting','onb-info','onb-account'];

// In the page: what sticks out of the screen's sides, and buttons whose words don't fit inside them.
// Left out: things meant to be swiped sideways, maps, drawings, and buttons with only an icon.
const scanner = ()=>{
  window.__sticksOut = root=>{
    const W = document.documentElement.clientWidth, out = [];
    const name = e=> `${e.id || e.className || e.tagName} "${e.textContent.replace(/\s+/g, ' ').trim().slice(0, 30)}"`;
    root.querySelectorAll('*').forEach(e=>{
      if(!e.offsetParent || e.closest('svg,.gps-map,.route-map,.tut-illus,.tm-phone,canvas,#welcome,.share-slide,.proto-bar')) return;
      const q = e.getBoundingClientRect();
      if(!q.width || !q.height) return;
      for(let a = e.parentElement; a && a!==document.body; a = a.parentElement){
        const s = getComputedStyle(a);
        if((s.overflowX==='auto' || s.overflowX==='scroll') && s.overflowY!=='auto' && a.scrollWidth>a.clientWidth+1) return;
      }
      if(e.tagName==='BUTTON' && e.textContent.trim()){
        const r = document.createRange(); r.selectNodeContents(e); const t = r.getBoundingClientRect();
        if(t.width && (t.left<q.left-1 || t.right>q.right+1)) out.push('words wider than the button: '+name(e));
      }
      if(q.right>W+1 || q.left<-1){
        if(![...e.children].some(c=>{ const z = c.getBoundingClientRect(); return z.right>W+1 || z.left<-1; })) out.push('off the side: '+name(e));
      }
    });
    return out;
  };
};

(async () => {
  const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.svg':'image/svg+xml', '.woff2':'font/woff2'};
  const server = http.createServer((req, res)=>{
    const f = path.join(www, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
    if(!f.startsWith(www) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ res.writeHead(404); return res.end(); }
    res.writeHead(200, {'Content-Type': types[path.extname(f)] || 'application/octet-stream'});
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r=> server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});

  async function look(w, h, size, lang, name){
    const ctx = await browser.newContext({ viewport: {width:w, height:h}, isMobile:true, hasTouch:true });
    const page = await ctx.newPage();
    await page.route(u=> !u.href.startsWith(base), r=> r.abort());
    await page.route(/maplibre-gl\.js$/, r=> r.abort());
    await page.addInitScript(([size, lang])=>{
      window.__ALTIRO_TEST_TODAY__ = '2026-09-19';
      localStorage.setItem('altiro_text_size', size); localStorage.setItem('altiro_lang', lang);
      navigator.geolocation.watchPosition = cb=>{ setTimeout(()=> cb({coords:{latitude:37.7749, longitude:-122.4194, accuracy:6}, timestamp: Date.now()}), 30); return 7; };
      navigator.geolocation.clearWatch = ()=>{};
      navigator.geolocation.getCurrentPosition = cb=> setTimeout(()=> cb({coords:{latitude:37.7749, longitude:-122.4194, accuracy:12}, timestamp: Date.now()}), 10);
    }, [size, lang]);
    await page.addInitScript(scanner);
    await page.goto(base + 'index.html?proto');
    await sleep(700);
    const go = id=> page.evaluate(id=>{ const b = [...document.querySelectorAll('.proto-pill')].find(p=>p.dataset.navId===id); if(b) b.click(); document.documentElement.classList.remove('proto-on'); return !!b; }, id);
    const closeAll = ()=> page.evaluate(()=> document.querySelectorAll('[id$="Overlay"]').forEach(e=> e.hidden = true));

    // A run just started, then closed with the ×: the question, and both answers.
    await go('home'); await sleep(150);
    await page.evaluate(()=>{ const b = document.getElementById('trackRunBtn'); if(b.closest('[hidden]')) document.getElementById('homeMoreBtn').click(); });
    await page.evaluate(()=> document.getElementById('trackRunBtn').click()); await sleep(300);
    await page.evaluate(()=> document.getElementById('gpsStartBtn').click()); await sleep(5400);
    await page.evaluate(()=> document.getElementById('gpsClose').click()); await sleep(400);
    const ask = await page.evaluate(()=>{
      const o = document.getElementById('gpsOverlay').getBoundingClientRect(), box = document.getElementById('gpsDiscardConfirm');
      const all = [box.querySelector('span'), document.getElementById('gpsDiscardKeep'), document.getElementById('gpsDiscardYes')].map(e=> e.getBoundingClientRect());
      return {shown: !box.hidden, seen: all.every(r=> r.width && r.left>=0 && r.right<=innerWidth && r.top>=o.top && r.bottom<=o.bottom+1), tall: all.slice(1).every(r=> r.height>=44), out: __sticksOut(document.getElementById('gpsOverlay')), at: all.map(r=> `${Math.round(r.left)}-${Math.round(r.right)}, ${Math.round(r.top)}-${Math.round(r.bottom)}`).join(' / ')};
    });
    check(`${name}: closing a run asks, with the question and both answers all on screen`, ask.shown && ask.seen, ask.at);
    check(name+': both easy to tap, and nothing on the screen sticks out', ask.tall && !ask.out.length, ask.out.join(' | ') || 'under 44 tall');
    await page.evaluate(()=> document.getElementById('gpsDiscardYes').click()); await sleep(150);

    const bad = [], missing = [];
    for(const id of SCREENS){
      await closeAll(); if(!(await go(id))) missing.push(id); await sleep(120);
      (await page.evaluate(()=> __sticksOut(document.body))).forEach(x=> bad.push(`${id}: ${x}`));
      if(id==='progress'){
        const wide = await page.evaluate(()=> Math.round(document.getElementById('bwInput').getBoundingClientRect().width));
        check(name+': Progress: the weight box has room for a weight', wide>=88, wide+' wide');
      }
    }
    check(`${name}: all ${SCREENS.length} screens fit`, !bad.length && !missing.length, bad.concat(missing.map(m=> m+' not found')).slice(0, 8).join(' | '));

    // Every sheet, with all its hidden parts showing (Altiro Pro with its plans filled in, as people see it).
    await go('home');
    await page.evaluate(()=>{ document.getElementById('proStatusBtn').click(); }); await sleep(300);
    const plan = await page.evaluate(()=> document.querySelector('.paywall-plans').textContent.replace(/\s+/g, ' '));
    check(`${name}: Altiro Pro's plans are in their language`, lang==='es' ? /Ahorra 48%/.test(plan) && !/billed/.test(plan) : /Save 48%/.test(plan), plan);
    const sheets = await page.evaluate(()=> [...document.querySelectorAll('[id$="Overlay"]')].map(e=> e.id)), badSheets = [];
    for(const id of sheets){
      await closeAll();
      (await page.evaluate(id=>{
        const o = document.getElementById(id), was = [o, ...o.querySelectorAll('[hidden]')];
        was.forEach(e=> e.hidden = false); const r = __sticksOut(o); was.forEach(e=> e.hidden = true); return r;
      }, id)).forEach(x=> badSheets.push(`${id}: ${x}`));
    }
    check(`${name}: every sheet (${sheets.length})`, sheets.length>20 && !badSheets.length, badSheets.slice(0, 8).join(' | '));

    // A workout planned set by set, opened, edited (⋯ and the swap box open), copied, and corrected after it's done.
    const mine = [], see = async what=>{ await sleep(80); (await page.evaluate(()=> __sticksOut([...document.querySelectorAll('[id$="Overlay"]')].filter(e=> !e.hidden).pop()))).filter(x=> !/ss-link/.test(x)) /* (its words are for screen readers only) */.forEach(x=> mine.push(`${what}: ${x}`)); };
    const tap = sel=> page.evaluate(sel=>{ const b = document.querySelector(sel); if(b) b.click(); return !!b; }, sel);
    const steps = [];
    await closeAll(); await go('week'); await sleep(100);
    steps.push(await tap('.plan-row[data-flat-idx="8"] .prow-add')); await sleep(150);
    await page.evaluate(()=>{
      const put = (el, v)=>{ el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); };
      document.getElementById('manualNameInput').value = 'Supinación y presión lateral en mesa';
      ['Pronación con correa y polea baja del lado izquierdo', 'Back pressure', 'Strap hold'].forEach(n=>{ put(document.getElementById('createAddInput'), n); document.getElementById('addExerciseBtn').click(); });
      document.querySelectorAll('.plan-card').forEach(c=>{ put(c.querySelector('[data-pc="w"]'), '102.5'); });
      document.querySelectorAll('.plan-card .ss-link')[1].click();
    });
    await see('planning'); await tap('#saveManualEntry'); await sleep(200); await closeAll();
    { const l = page.locator('.plan-row[data-flat-idx="8"]').locator('.prow-title, .prow-extra').last(); await l.scrollIntoViewIfNeeded(); await sleep(200); await l.tap(); await sleep(500); }
    steps.push(await page.evaluate(()=> !document.getElementById('wpActions').hidden && document.getElementById('manualEntryOverlay').hidden)); await see('opened'); // (the tap opened it, and pressed nothing in it)
    steps.push(await tap('#wpEditBtn')); await sleep(100); await tap('.plan-card [data-ex-more]'); await see('its menu'); await tap('.plan-card [data-ex-act="swap"]'); await see('swapping');
    await tap('#closeManualEntry'); steps.push(await tap('#wpCopyBtn')); steps.push(await page.evaluate(()=>{ const c = document.getElementById('cmCal').getBoundingClientRect(); return [...document.querySelectorAll('#cmCal button')].every(b=> b.getBoundingClientRect().right<=c.right); })); await see('copying'); await tap('[data-cm="move"]'); await see('moving');
    check(`${name}: planning, editing and copying a workout`, steps.every(Boolean) && !mine.length, JSON.stringify(steps)+' '+mine.slice(0, 6).join(' | '));
    await ctx.close();
  }

  const PHONES = [[375, 812, '1', 'es', 'iPhone mini, Spanish'], [375, 812, '1.12', 'es', 'iPhone mini, Spanish, larger text'], [375, 667, '1.25', 'es', 'iPhone SE, Spanish, largest text'],
    [360, 640, '1.25', 'es', 'small Android, Spanish, largest text'], [320, 568, '1.25', 'es', 'smallest iPhone, Spanish, largest text'], [320, 568, '1.25', 'en', 'smallest iPhone, English, largest text']];
  for(let i=0; i<PHONES.length; i+=3) await Promise.all(PHONES.slice(i, i+3).map(p=> look(...p)));

  await browser.close();
  server.close();
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
