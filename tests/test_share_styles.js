const fs = require('fs');
const path = require('path');
const http = require('http');

// The share card's styles as slides -- Full, Clean, Minimal, Photo -- with four dots and the style's name: each
// drawn with the workout's own numbers, swiped through (or a dot tapped), the one on screen being what's saved
// or shared, and remembered on this device (Clean the first time). And it's quick: a choice shows at once (the
// drawing, before its image file is made), Save waits for the new file rather than handing over the old one,
// and a version already made is used again. Skipped without Playwright.
let chromium;
for(const p of ['playwright', '/opt/node22/lib/node_modules/playwright']){ try{ ({ chromium } = require(p)); break; }catch(e){} }
if(!chromium){ console.log('(Playwright not installed -- skipped)'); process.exit(0); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const sleep = ms => new Promise(r=> setTimeout(r, ms));
const www = path.join(__dirname, '..', 'www');

const FAKE = ()=>{
  window.__ALTIRO_TEST_TODAY__ = '2026-10-07';
  try{ localStorage.setItem('altiro_install_nudge_dismissed','1'); localStorage.setItem('altiro_tour_done','1'); }catch(e){}
  const user = {id:'u1', email:'a@example.com', user_metadata:{}, created_at:'2026-09-01T00:00:00Z'};
  const route = []; for(let i=0; i<=40; i++){ const a = i/40*2*Math.PI; route.push([40.78 + 0.018*Math.sin(a), -73.98 + 0.017*Math.cos(a)]); }
  const rows = {
    profiles: [{id:'u1', full_name:'A', goal:'mix', level:'intermediate', training_days:[0,2,4,5], focus_ratio:2, intensity_idx:1, weekly_miles:15, equipment:'gym', plan_start:'2026-09-07', streak:2}],
    workout_logs: [{id:'l1', user_id:'u1', log_date:'2026-10-05', completed_override:true, actual_run_distance:4.7, planned_type:'run', planned_title:'Easy Run', planned_detail:'4.7 mi', manual_entries:[],
      performance:{distance:4.7, time:42.7, route:[route], source:'gps', startedAt: new Date(2026, 9, 5, 7, 32).getTime(), elevGain: 95}}],
    planned_workouts: [],
  };
  const from = t => { const api = { select(){return api;}, eq(){return api;}, order(){return api;}, in(){return api;}, is(){return api;}, not(){return api;}, gte(){return api;}, lte(){return api;}, limit(){return api;},
    upsert(){return api;}, update(){return api;}, insert(){return api;}, delete(){return api;},
    maybeSingle(){ return Promise.resolve({data:(rows[t]||[])[0]||null, error:null}); }, single(){ return api.maybeSingle(); },
    then(res,rej){ return Promise.resolve({data: rows[t]||[], error:null}).then(res,rej); } }; return api; };
  const client = { auth: { async getSession(){ return {data:{session:{user, access_token:'t'}}}; }, onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async signOut(){ return {}; } },
    from, functions:{ async invoke(){ return {data:{connected:false}, error:null}; } } };
  Object.defineProperty(window, 'supabase', { value: { createClient: () => client }, writable: false, configurable: false });
  // How many image files were made.
  window.__files = 0;
  const tb = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function(cb, type, q){ if(this.width>=1080) window.__files++; return tb.call(this, cb, type, q); };
};

(async () => {
  const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml', '.json':'application/json', '.woff2':'font/woff2'};
  const server = http.createServer((req, res)=>{
    let f = path.join(www, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, ''));
    if(fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if(!f.startsWith(www) || !fs.existsSync(f)){ res.writeHead(404); return res.end(); }
    res.writeHead(200, {'Content-Type': types[path.extname(f)] || 'application/octet-stream'});
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r=> server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({viewport:{width:390, height:844}, acceptDownloads: true});
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e=> errors.push(e.message));
  await page.route(u=> !u.href.startsWith(base), r=> r.abort());
  await page.route(/vendor\/supabase\.js/, r=> r.fulfill({status:200, contentType:'text/javascript', body:''}));
  await page.addInitScript(FAKE);
  await page.goto(base + '?proto'); await sleep(1800);
  await page.evaluate(()=>{ for(const id of ['badgeOverlay','locPromptOverlay']){ const e = document.getElementById(id); if(e) e.hidden = true; } document.documentElement.classList.remove('proto-on'); });
  const go = id=> page.evaluate(id=> [...document.querySelectorAll('.proto-pill')].find(x=> x.dataset.navId===id).click(), id);
  const openShare = async ()=>{
    await go('calendar'); await sleep(200);
    await page.evaluate(()=> document.querySelector('#screen-calendar .mo-cell[data-date="2026-10-05"]').click()); await sleep(300);
    await page.evaluate(()=> document.getElementById('dayDetailPlanRow').click()); await sleep(800);
    await page.evaluate(()=> document.getElementById('shareWorkoutBtn').click()); await sleep(1200);
  };
  const state = ()=> page.evaluate(()=>{
    const slides = document.getElementById('shareSlides');
    return {
      canvases: [...slides.querySelectorAll('.share-slide')].map(s=> s.dataset.style + (s.querySelector('canvas') ? '' : '-')),
      on: (document.querySelector('#shareDots [data-dot].on') || {}).dataset ? document.querySelector('#shareDots [data-dot].on').dataset.dot : '',
      name: document.getElementById('shareStyleName').textContent,
      index: Math.round(slides.scrollLeft / slides.clientWidth),
      file: document.getElementById('shareCardPreview').dataset.style || '',
      src: document.getElementById('shareCardPreview').getAttribute('src') || '',
      clearChip: !document.getElementById('shareClearChip').hidden, backdropChip: !document.getElementById('shareBackdropChip').hidden,
      saved: localStorage.getItem('altiro_share_style'),
    };
  });
  const download = async ()=>{ const [dl] = await Promise.all([page.waitForEvent('download', {timeout: 8000}).catch(()=> null), page.click('#shareCardSaveBtn')]); return dl ? dl.suggestedFilename() : ''; };

  await go('home'); await sleep(200);
  await openShare();
  let st = await state();
  check('First time: the Clean slide, its dot lit, "Clean" under the dots', st.on==='clean' && st.name==='Clean' && st.index===1 && st.file==='clean', JSON.stringify(st));
  check('...all four styles drawn with the workout (Full, Clean, Minimal, Photo)', st.canvases.join()==='full,clean,minimal,photo', st.canvases.join());
  check('...four dots', await page.evaluate(()=> document.querySelectorAll('#shareDots [data-dot]').length)===4);
  check('...Elevation is only for Full (not on Clean)', await page.evaluate(()=> document.getElementById('shareElevChip').hidden));

  // Swipe to Minimal.
  await page.evaluate(()=>{ const s = document.getElementById('shareSlides'); s.scrollTo({left: s.clientWidth*2}); }); await sleep(700);
  st = await state();
  check('Swiped to Minimal: its dot, its name, remembered, and its file made', st.on==='minimal' && st.name==='Minimal' && st.saved==='minimal' && st.file==='minimal', JSON.stringify(st));
  const minimalSrc = st.src;
  // A dot to Photo.
  await page.click('#shareDots [data-dot="photo"]'); await sleep(900);
  st = await state();
  check('Tapping the last dot: Photo, see-through (no Clear chip on it, Backdrop offered)', st.on==='photo' && st.index===3 && !st.clearChip && st.backdropChip, JSON.stringify(st));
  check('...and Save gives the Photo card (a see-through PNG)', /-clear\.png$/.test(await download()));
  // Back to Minimal: the file already made, used again.
  const before = await page.evaluate(()=> window.__files);
  await page.click('#shareDots [data-dot="minimal"]'); await sleep(700);
  st = await state();
  check('Back to Minimal: the same file as before -- none made again', st.file==='minimal' && st.src===minimalSrc && await page.evaluate(()=> window.__files)===before, `${st.src===minimalSrc} ${await page.evaluate(()=> window.__files) - before}`);

  // A choice shows at once: Clear on Minimal redraws the slide right away; Save right after waits for the new file.
  const t0 = Date.now();
  await page.click('#shareClearChip');
  await page.waitForFunction(()=> document.querySelector('#shareSlides .share-slide[data-style="minimal"] canvas.clear'), null, {timeout: 3000}).catch(()=>{});
  const shownIn = Date.now() - t0;
  check('Clear on: the slide shows it at once', await page.evaluate(()=> !!document.querySelector('#shareSlides .share-slide[data-style="minimal"] canvas.clear')) && shownIn < 1500, `${shownIn} ms`);
  const name = await download();
  check('...and Save right after hands over the new, see-through card -- not the old one', /-clear\.png$/.test(name), name);
  await page.click('#shareClearChip'); await sleep(600);
  check('Clear off: back to the dark card (a JPEG)', /\.jpg$/.test(await download()));

  // Remembered: closed and opened again, on Minimal.
  await page.click('#closeShareCard'); await sleep(200);
  await page.evaluate(()=> document.getElementById('shareWorkoutBtn').click()); await sleep(1300);
  st = await state();
  check('Opened again: on Minimal, as left', st.on==='minimal' && st.index===2 && st.file==='minimal', JSON.stringify(st));

  // Story: every slide in the tall size.
  await page.click('#shareFormatChips [data-share-format="story"]'); await sleep(1200);
  check('Story: every slide drawn 1080 × 1920', await page.evaluate(()=> [...document.querySelectorAll('#shareSlides canvas')].every(c=> c.width===1080 && c.height===1920) && document.querySelectorAll('#shareSlides canvas').length===4));
  check('No page errors', !errors.length, errors.join(' | '));
  await browser.close(); server.close();
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
