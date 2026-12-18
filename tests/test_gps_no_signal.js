const fs = require('fs');
const path = require('path');
const http = require('http');

// No GPS signal, in a real browser with a fake clock:
// - a run GPS never picked up (no fix the whole way) is no longer a dead end: past a minute, finishing keeps
//   the time and Log Performance asks for the distance from a watch or a map (under a minute: nothing to
//   save yet, as before);
// - before Start, after 15 seconds without a fix (or with location blocked), "No GPS signal? Use the timer
//   only": GPS stops, just the timer, an outdoor "Run" (not a treadmill run); "Use GPS instead" undoes it.
// Skipped without Playwright.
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

(async () => {
  const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.wav':'audio/wav', '.png':'image/png'};
  const server = http.createServer((req, res)=>{
    const f = path.join(www, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
    if(!f.startsWith(www) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ res.writeHead(404); return res.end(); }
    res.writeHead(200, {'Content-Type': types[path.extname(f)] || 'application/octet-stream'});
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r=> server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});

  async function openApp(lang){
    const ctx = await browser.newContext({ viewport: {width:390, height:844}, isMobile:true, hasTouch:true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e=> errors.push(e.message));
    await page.route(u=> !u.href.startsWith(base), r=> r.abort());
    await page.route(/maplibre-gl\.js$/, r=> r.abort());
    await page.clock.install({time: new Date('2026-09-19T08:00:00')});
    await page.addInitScript(lang=>{
      window.__ALTIRO_TEST_TODAY__ = '2026-09-19';
      if(lang) localStorage.setItem('altiro_lang', lang);
      window.__geo = {cb:null, watches:0, cleared:0};
      navigator.geolocation.watchPosition = (cb)=>{ window.__geo.cb = cb; window.__geo.watches++; return 7; };
      navigator.geolocation.clearWatch = ()=>{ window.__geo.cb = null; window.__geo.cleared++; };
      navigator.geolocation.getCurrentPosition = ()=>{}; // (no fix, ever)
      window.__fix = (lat, lng)=>{ if(window.__geo.cb) window.__geo.cb({coords:{latitude:lat, longitude:lng, accuracy:5}, timestamp: Date.now()}); };
      window.__said = [];
      try{ window.speechSynthesis.speak = u=> window.__said.push(u.text); }catch(e){}
    }, lang || null);
    await page.goto(base + 'index.html?proto');
    await sleep(400);
    await page.clock.pauseAt(new Date('2026-09-19T08:05:00'));
    await page.evaluate(()=>{ [...document.querySelectorAll('.proto-pill')].find(p=>p.dataset.navId==='home').click(); document.documentElement.classList.remove('proto-on'); });
    await sleep(200);
    return {ctx, page, errors};
  }
  const txt = (page, sel)=> page.evaluate(s=>{ const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g,' ').trim() : null; }, sel);
  const shown = (page, sel)=> page.evaluate(s=>{ const e = document.querySelector(s); if(!e || e.hidden || e.closest('[hidden]')) return false; return getComputedStyle(e).display!=='none'; }, sel);
  const openTracker = async page=>{
    await page.evaluate(()=>{ const b = document.getElementById('trackRunBtn'); if(b.closest('[hidden]')) document.getElementById('homeMoreBtn').click(); });
    await page.evaluate(()=> document.getElementById('trackRunBtn').click());
    await sleep(150);
  };
  const finish = async page=>{
    await page.evaluate(()=> document.getElementById('gpsHoldFinish').dispatchEvent(new PointerEvent('pointerdown', {bubbles:true})));
    await page.clock.fastForward(1300);
    await sleep(150);
  };

  // ---- GPS never picks up: finishing keeps the time ----
  {
    const {ctx, page, errors} = await openApp();
    await openTracker(page);
    check('(set-up) GPS looked for, no fix: "Finding GPS…"', /Finding GPS/.test(await txt(page, '#gpsSignal')));
    check('...no "Use the timer only" yet (it\'s only just started looking)', !(await shown(page, '#gpsTimerOnlyBtn')));
    await page.tap('#gpsStartBtn');
    await page.clock.fastForward(25*60000 + 30000);
    check('25:30 on the clock, 0.00 miles', (await txt(page, '#gpsTime'))==='25:30' && (await txt(page, '#gpsDist'))==='0.00', await txt(page, '#gpsTime'));
    await finish(page);
    check('Finished with no GPS distance: saved anyway -- Log Performance with the time', await shown(page, '#logPerfOverlay')
      && Number(await page.evaluate(()=> document.getElementById('logPerfTimeMInput').value))===25 && Number(await page.evaluate(()=> document.getElementById('logPerfTimeSInput').value))===30);
    check('...the distance empty, with "GPS didn\'t pick up this run. Add the distance from your watch or a map."',
      (await page.evaluate(()=> document.getElementById('logPerfDistanceInput').value))==='' && await shown(page, '#logPerfIndoorNote')
      && (await txt(page, '#logPerfIndoorNote'))==="GPS didn't pick up this run. Add the distance from your watch or a map.", await txt(page, '#logPerfIndoorNote'));
    check('...no route', !(await shown(page, '#logPerfRoute')));
    await page.fill('#logPerfDistanceInput', '3.1');
    await page.tap('#saveLogPerf');
    await sleep(300);
    check('Saved with the distance: Summary, a "Run" (not a treadmill run), 3.1 mi, no route', await shown(page, '#screen-summary')
      && /^Run/.test(await txt(page, '#summarySessTitle')) && !/Treadmill|Indoor/.test(await txt(page, '#summarySessTitle'))
      && /3\.1/.test(await txt(page, '#summaryStats')) && !(await shown(page, '#summaryRouteCard')), `${await txt(page, '#summarySessTitle')} | ${await txt(page, '#summaryStats')}`);
    check('No page errors', !errors.length, errors.join(' | '));
    await ctx.close();
  }
  {
    const {ctx, page} = await openApp();
    await openTracker(page);
    await page.tap('#gpsStartBtn');
    await page.clock.fastForward(30000);
    await finish(page);
    check('Under a minute with no GPS: nothing to save yet, still tracking', await shown(page, '#gpsOverlay') && /Nothing to save yet\. Keep going for a minute, or tap ✕ to discard it\./.test(await txt(page, '#toastMsg') || ''), await txt(page, '#toastMsg'));
    await ctx.close();
  }

  // ---- "Use the timer only", before Start ----
  {
    const {ctx, page, errors} = await openApp();
    await openTracker(page);
    await page.clock.fastForward(16000);
    check('16 seconds without a fix: "No GPS signal? Use the timer only"', await shown(page, '#gpsTimerOnlyBtn') && (await txt(page, '#gpsTimerOnlyBtn'))==='No GPS signal? Use the timer only');
    await page.tap('#gpsTimerOnlyBtn');
    check('Tapped: GPS stopped, "Run · Timer only" at the top, "Timer only" where the signal was', await page.evaluate(()=> !window.__geo.cb)
      && (await txt(page, '#gpsTitleEl'))==='Run · Timer only' && (await txt(page, '#gpsSignal'))==='Timer only', `${await txt(page, '#gpsTitleEl')} | ${await txt(page, '#gpsSignal')}`);
    check('...no map: a stopwatch and "add the distance from your watch or a map"', !(await shown(page, '#gpsMap')) && await shown(page, '#gpsIndoorBox .ib-timer') && !(await shown(page, '#gpsIndoorBox .ib-tread'))
      && /add the distance from your watch or a map/.test(await txt(page, '#gpsIndoorNote')));
    check('...no Indoor switch while it\'s on, and the button now offers GPS back', !(await shown(page, '#gpsIndoorRow')) && (await txt(page, '#gpsTimerOnlyBtn'))==='Use GPS instead');
    await page.tap('#gpsTimerOnlyBtn');
    check('"Use GPS instead": GPS looked for again, the map back', await page.evaluate(()=> !!window.__geo.cb) && await shown(page, '#gpsMap') && /Finding GPS/.test(await txt(page, '#gpsSignal')));
    check('...and the offer waits another 15 seconds', !(await shown(page, '#gpsTimerOnlyBtn')));
    await page.clock.fastForward(16000);
    await page.tap('#gpsTimerOnlyBtn');
    const w0 = await page.evaluate(()=> window.__geo.watches);
    await page.tap('#gpsStartBtn');
    check('Start: just the timer, GPS still off, the button gone', (await txt(page, '#gpsStartBtn'))==='Pause' && await page.evaluate(()=> window.__geo.watches)===w0 && !(await shown(page, '#gpsTimerOnlyBtn')));
    await page.clock.fastForward(40*60000);
    await finish(page);
    check('Finished: Log Performance with 40:00 and the note to add the distance', await shown(page, '#logPerfOverlay')
      && Number(await page.evaluate(()=> document.getElementById('logPerfTimeMInput').value))===40 && /GPS didn't pick up this run/.test(await txt(page, '#logPerfIndoorNote')));
    await page.fill('#logPerfDistanceInput', '5');
    await page.tap('#saveLogPerf');
    await sleep(300);
    check('Saved: a "Run", 5 mi at 8:00/mi', await shown(page, '#screen-summary') && /^Run/.test(await txt(page, '#summarySessTitle')) && /5(\.0)? mi/.test(await txt(page, '#summaryStats')) && /8:00/.test(await txt(page, '#summaryStats')), `${await txt(page, '#summarySessTitle')} | ${await txt(page, '#summaryStats')}`);
    check('No page errors', !errors.length, errors.join(' | '));
    await ctx.close();
  }
  {
    // Location not allowed: offered straight away.
    const {ctx, page} = await openApp('es');
    await page.evaluate(()=>{ navigator.geolocation.watchPosition = (cb, err)=>{ setTimeout(()=> err && err({code: 1, message: 'denied'}), 5); return 9; }; });
    await openTracker(page);
    await page.clock.fastForward(100);
    await sleep(50);
    check('Location blocked: offered at once, in Spanish', await shown(page, '#gpsTimerOnlyBtn') && (await txt(page, '#gpsTimerOnlyBtn'))==='¿Sin señal de GPS? Usa solo el cronómetro', await txt(page, '#gpsTimerOnlyBtn'));
    await page.tap('#gpsTimerOnlyBtn');
    check('...tapped: "Carrera · Solo cronómetro", and the blocked-location warning steps aside', (await txt(page, '#gpsTitleEl'))==='Carrera · Solo cronómetro' && !(await shown(page, '#gpsNote')), await txt(page, '#gpsTitleEl'));
    await page.tap('#gpsStartBtn');
    await page.clock.fastForward(20000);
    await finish(page);
    check('...under a minute: nothing to save yet', await shown(page, '#gpsOverlay') && /Aún no hay nada que guardar\. Sigue un minuto más/.test(await txt(page, '#toastMsg') || ''), await txt(page, '#toastMsg'));
    await ctx.close();
  }

  await browser.close();
  server.close();
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
