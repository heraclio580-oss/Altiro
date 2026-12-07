const fs = require('fs');
const path = require('path');
const http = require('http');

// A GPS run by someone who uses kilometres keeps its whole distance. Until December 7, 2026 the save screen was
// filled in with the miles under the km label, so a 3.47 km run was kept as 1.34 mi (its splits stayed right,
// its total and pace didn't). Here: a tracked run in km fills in km and saves in full; and runs already saved
// that way are repaired once (with the mileage from them), while a distance typed in by hand, or a run in
// miles, is left as it is. Skipped without Playwright.
let chromium;
for(const p of ['playwright', '/opt/node22/lib/node_modules/playwright']){ try{ ({ chromium } = require(p)); break; }catch(e){} }
if(!chromium){ console.log('(Playwright not installed -- skipped)'); process.exit(0); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const sleep = ms => new Promise(r=> setTimeout(r, ms));
const www = path.join(__dirname, '..', 'www');
const LAT0 = 37.7749, LNG0 = -122.4194, M_LAT = 1/111195;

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
  const browser = await chromium.launch();
  const ctx = await browser.newContext({viewport: {width:390, height:844}, isMobile:true, hasTouch:true});
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e=> errors.push(e.message));
  await page.route(u=> !u.href.startsWith(base), r=> r.abort());
  await page.route(/maplibre-gl\.js$/, r=> r.abort());
  await page.clock.install({time: new Date('2026-09-19T08:00:00')});
  await page.addInitScript(()=>{
    window.__ALTIRO_TEST_TODAY__ = '2026-09-19';
    try{ localStorage.setItem('altiro_dist_unit', 'km'); localStorage.setItem('altiro_tour_done', '1'); }catch(e){}
    window.__geo = {cb:null};
    navigator.geolocation.watchPosition = (cb)=>{ window.__geo.cb = cb; return 7; };
    navigator.geolocation.clearWatch = ()=>{ window.__geo.cb = null; };
    navigator.geolocation.getCurrentPosition = cb=> setTimeout(()=> cb({coords:{latitude:37.7749, longitude:-122.4194, accuracy:12}, timestamp: Date.now()}), 10);
    window.__fix = (lat, lng, acc)=>{ if(window.__geo.cb) window.__geo.cb({coords:{latitude:lat, longitude:lng, accuracy:acc}, timestamp: Date.now()}); };
  });
  await page.goto(base + 'index.html?proto');
  await sleep(400);
  await page.clock.pauseAt(new Date('2026-09-19T08:05:00'));
  await page.evaluate(()=>{ [...document.querySelectorAll('.proto-pill')].find(p=>p.dataset.navId==='home').click(); document.documentElement.classList.remove('proto-on'); });
  await sleep(200);
  const txt = sel=> page.evaluate(s=>{ const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g,' ').trim() : null; }, sel);
  const fix = metres=> page.evaluate(([la, ln])=> window.__fix(la, ln, 6), [LAT0 + metres*M_LAT, LNG0]);

  // ---- A run tracked in km ----
  if(!(await page.evaluate(()=>{ const e = document.getElementById('trackRunBtn'); return !!e && !e.closest('[hidden]'); }))) await page.tap('#homeMoreBtn');
  await page.tap('#trackRunBtn'); await sleep(100);
  await fix(0);
  await page.tap('#gpsStartBtn');
  for(let i=1; i<=174; i++){ await page.clock.fastForward(2000); await fix(i*10); } // about 1.73 km
  const km = await txt('#gpsDist');
  check('The tracker counts it in km (about 1.73)', /^1\.7[2-4]$/.test(km), km);
  await page.evaluate(()=> document.getElementById('gpsHoldFinish').dispatchEvent(new PointerEvent('pointerdown', {bubbles:true})));
  await page.clock.fastForward(1300); await sleep(100);
  const filled = await page.evaluate(()=> document.getElementById('logPerfDistanceInput').value);
  check('Log Performance is filled in km, the tracker\'s number (not the 1.07 miles)', filled===km, `${filled} vs ${km}`);
  await page.tap('#saveLogPerf'); await sleep(300);
  check(`The Summary says ${km} km`, (await txt('#summaryStats')).includes(`${km} km`), await txt('#summaryStats'));
  await page.clock.resume();
  await page.tap('#shareWorkoutBtn');
  let alt = '';
  for(let i=0; i<60; i++){ alt = await page.evaluate(()=> document.getElementById('shareCardPreview').alt); if(/Distance/.test(alt)) break; await sleep(100); }
  check(`The share card says ${km} km, at its real pace (about 3:20/km)`, alt.includes(`Distance: ${km} km`) && /Pace: 3:[12]\d\/km/.test(alt), alt);
  const splitKm = (alt.match(/Km 1: [^.]*\.\s*([\d.]+) km/) || [])[1];
  check('...the same distance its splits add up to', splitKm && (1 + Number(splitKm)).toFixed(2)===km, alt);

  check('No page errors', !errors.length, errors.join(' | '));
  await browser.close(); server.close();

  // ---- Runs already saved too short (the app's own repair, run here with its saving stubbed) ----
  const html = fs.readFileSync(path.join(www, 'index.html'), 'utf8');
  const fn = name=>{ const i = html.indexOf(`function ${name}(`); let d = 0, j = html.indexOf('{', i); for(; j<html.length; j++){ if(html[j]==='{') d++; else if(html[j]==='}' && !--d) break; } return html.slice(i, j+1); };
  const R = new Function(`const MI_M = 1609.344, saved = [];
    const cloudSetDayPerformance = (k)=> saved.push('day '+k), cloudSetActualRunDistance = (k)=> saved.push('dist '+k),
      cloudSetExtraWorkoutPerformance = ()=> saved.push('extra'), cloudSetExtraWorkoutDistance = ()=> saved.push('extraDist'),
      cloudSetManualEntryPerformance = ()=> saved.push('entry'), cloudUpdateManualEntry = ()=> saved.push('entryRow'),
      syncActualRunDistanceFromEntry = ()=>{}, saveProfileToCloud = ()=> saved.push('profile'), fmtDurationClock = m=> String(m),
      routeSegments = ()=> [], haversineM = ()=> 0;
    const state = {dayLog: {}, totalDistance: 20};
    ${fn('routeTrackedMiles')} ${fn('routePartialMiles')} ${fn('kmRunMisSaved')} ${fn('repairKmGpsRuns')}
    return {state, saved, repairKmGpsRuns};`)();
  const route = ['_p~iF~ps|U_ulLnnqC'];
  // The run from the report: km 1-3 and 0.47 km, kept as 1.34 mi (3.47 km is 2.156 mi).
  const friend = {distance: 1.34, time: 41.18, route, splits: [681, 729, 717], lastSplit: {dist: 0.47, sec: 344}, splitUnit: 'km', source: 'gps'};
  const typed = {distance: 2.5, time: 41.18, route, splits: [681, 729, 717], lastSplit: {dist: 0.47, sec: 344}, splitUnit: 'km', source: 'gps'};
  const miles = {distance: 1.34, time: 20, route, splits: [600], lastSplit: {dist: 0.34, sec: 200}, splitUnit: 'mi', source: 'gps'};
  const right = {distance: 0.621, time: 6, route, splits: [360], lastSplit: null, splitUnit: 'km', source: 'gps'};
  const extra = {distance: 0.39, time: 6, route, splits: [360], lastSplit: null, splitUnit: 'km', source: 'gps'};
  const strava = {distance: 1.34, time: 41.18, route, splits: [681, 729, 717], lastSplit: {dist: 0.47, sec: 344}, splitUnit: 'km', source: 'strava'};
  R.state.dayLog = {
    '2026-09-10': {manualEntries: [], extraWorkouts: [], performance: friend, actualRunDistance: 1.34},
    '2026-09-11': {manualEntries: [], extraWorkouts: [{id: 'w1', supabaseId: 5, session: {t: 'run'}, actualDistance: 0.39, performance: extra}], performance: typed, actualRunDistance: 2.5},
    '2026-09-12': {manualEntries: [], extraWorkouts: [{id: 'w2', session: {t: 'run'}, actualDistance: 0.621, performance: right}], performance: miles, actualRunDistance: 1.34},
    '2026-09-13': {manualEntries: [], extraWorkouts: [], performance: strava, actualRunDistance: 1.34},
  };
  R.repairKmGpsRuns();
  const L = R.state.dayLog;
  check('The run from the report gets its splits\' distance back: 2.156 mi (3.47 km), and the day\'s mileage too', friend.distance===2.156 && L['2026-09-10'].actualRunDistance===2.156, `${friend.distance} ${L['2026-09-10'].actualRunDistance}`);
  check('...saved to the account', R.saved.includes('day 2026-09-10') && R.saved.includes('dist 2026-09-10'), R.saved.join(','));
  check('An extra run kept too short (1 km as 0.39 mi) is repaired too: 0.621 mi, its mileage too', extra.distance===0.621 && L['2026-09-11'].extraWorkouts[0].actualDistance===0.621 && R.saved.includes('extra') && R.saved.includes('extraDist'));
  check('A run kept right is left as it is', right.distance===0.621);
  check('A distance typed in by hand is left as it is', typed.distance===2.5 && L['2026-09-11'].actualRunDistance===2.5);
  check('A run in miles is left as it is', miles.distance===1.34);
  check('A run from Strava is left as it is', strava.distance===1.34);
  check('The lifetime distance gets the difference (20 + 0.816 + 0.231 = 21.0)', R.state.totalDistance===21 && R.saved.includes('profile'), R.state.totalDistance);
  R.saved.length = 0;
  R.repairKmGpsRuns();
  check('Repairing again changes nothing', friend.distance===2.156 && extra.distance===0.621 && R.state.totalDistance===21 && !R.saved.length, R.saved.join(','));
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
