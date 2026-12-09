const fs = require('fs');
const path = require('path');
const http = require('http');

// My Day: the whole day on one share card. A day with two activities or more offers "Share your whole day"
// (in its Calendar sheet, and on the Summary of one of them); the card has the day, a title of what it held
// in the order it happened ("Jiu-Jitsu + Run + Lift"), the stamp (HYBRID DAY COMPLETE when it had a run and a
// lift, FULL DAY otherwise; on unless turned off, remembered), the totals, and one line per activity with its
// one stat -- a lift's exercises, sets, reps and weight; a run's distance and pace, by what was logged (a GPS
// run on a lifting day is a run). Tapping an activity leaves it off (one always stays). Skipped without
// Playwright.
let chromium;
for(const p of ['playwright', '/opt/node22/lib/node_modules/playwright']){ try{ ({ chromium } = require(p)); break; }catch(e){} }
if(!chromium){ console.log('(Playwright not installed -- skipped)'); process.exit(0); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const sleep = ms => new Promise(r=> setTimeout(r, ms));
const www = path.join(__dirname, '..', 'www');

const FAKE = ({lang})=>{
  window.__ALTIRO_TEST_TODAY__ = '2026-10-07';
  try{ localStorage.setItem('altiro_install_nudge_dismissed','1'); localStorage.setItem('altiro_tour_done','1'); localStorage.setItem('altiro_lang', lang); localStorage.setItem('altiro_weather', JSON.stringify({})); }catch(e){}
  const user = {id:'u1', email:'alex@example.com', user_metadata:{}, created_at:'2026-09-01T00:00:00Z'};
  const route = []; for(let i=0; i<=40; i++){ const a = i/40*2*Math.PI; route.push([40.78 + 0.018*Math.sin(a), -73.98 + 0.017*Math.cos(a)]); }
  const runAt = new Date(2026, 9, 5, 7, 32).getTime(), liftAt = new Date(2026, 9, 5, 18, 10).getTime();
  const lift = {time: 52, startedAt: liftAt, exercises: [
    {key:'Bench Press', name:'Bench Press', sets:[{weight:135,reps:8},{weight:155,reps:6},{weight:175,reps:4},{weight:155,reps:6}]},
    {key:'Overhead Press', name:'Overhead Press', sets:[{weight:95,reps:8},{weight:95,reps:8},{weight:95,reps:8}]},
    {key:'Bent-Over Row', name:'Bent-Over Row', sets:[{weight:115,reps:10},{weight:115,reps:10},{weight:115,reps:10}]},
    {key:'Cable Lateral Raise', name:'Cable Lateral Raise', sets:[{weight:15,reps:15},{weight:15,reps:15},{weight:15,reps:15}]}]};
  const rows = {
    profiles: [{id:'u1', full_name:'Alex Rivera', goal:'mix', level:'intermediate', training_days:[0,2,4,5], focus_ratio:2, intensity_idx:1, weekly_miles:15, equipment:'gym', plan_start:'2026-09-07', streak:4,
      classes:[{id:'c1', kind:'jiujitsu', name:'Jiu-Jitsu', days:[0], time:'06:30', minutes:90, from:'2026-09-07', skips:[]}]}],
    // Oct 5: the day's own workout done as a GPS run (4.7 mi). Oct 6: one lift, nothing else.
    workout_logs: [
      {id:'l1', user_id:'u1', log_date:'2026-10-05', completed_override:true, actual_run_distance:4.7, manual_entries:[], performance:{distance:4.7, time:42.7, route:[route], source:'gps', startedAt: runAt, finishedAt: runAt + 42.7*60000, elevGain: 95}},
      {id:'l2', user_id:'u1', log_date:'2026-10-06', completed_override:true, manual_entries:[], performance: lift},
      // Oct 1, a rest day: a run logged afterwards (it became the day's own workout) and a lift.
      {id:'l3', user_id:'u1', log_date:'2026-10-01', completed_override:true, actual_run_distance:3, planned_type:'run', planned_title:'Morning run', planned_detail:'3 mi',
        manual_entries:[{id:'m1', name:'Morning run', type:'run', volume:'3 mi · 30:00', distance:3, duration_min:30, performance:{distance:3, time:30}},
          {id:'m2', name:'Stair climber', type:'stairs', volume:'42 floors · 25:00', distance:null, duration_min:25, performance:{time:25, floors:42}}]},
    ],
    planned_workouts: [
      {id:901, log_date:'2026-10-05', session_type:'class', title:'Jiu-Jitsu', detail:'6:30 AM · 1h 30m', completed:true, performance:{time:90}},
      {id:902, log_date:'2026-10-05', session_type:'strength', title:'Upper Body Strength', detail:'45 min', completed:true, performance: lift},
      {id:903, log_date:'2026-10-01', session_type:'strength', title:'Armwrestling workout', detail:'Cupping', completed:true, performance: lift},
    ],
  };
  const from = t => { const api = { select(){return api;}, eq(){return api;}, order(){return api;}, in(){return api;}, is(){return api;}, not(){return api;}, gte(){return api;}, lte(){return api;}, limit(){return api;},
    upsert(){return api;}, update(){return api;}, insert(){return api;}, delete(){return api;},
    maybeSingle(){ return Promise.resolve({data:(rows[t]||[])[0]||null, error:null}); }, single(){ return api.maybeSingle(); },
    then(res,rej){ return Promise.resolve({data: rows[t]||[], error:null}).then(res,rej); } }; return api; };
  const client = { auth: { async getSession(){ return {data:{session:{user, access_token:'t'}}}; }, onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async signOut(){ return {}; } },
    from, functions:{ async invoke(){ return {data:{connected:false}, error:null}; } } };
  Object.defineProperty(window, 'supabase', { value: { createClient: () => client }, writable: false, configurable: false });
  // Every word drawn on a canvas, for the checks.
  window.__drawn = [];
  // Every line and filled shape's colour, for the route and backdrop checks.
  window.__paint = [];
  const st = CanvasRenderingContext2D.prototype.stroke, fl = CanvasRenderingContext2D.prototype.fill;
  CanvasRenderingContext2D.prototype.stroke = function(){ window.__paint.push('stroke ' + String(this.strokeStyle)); return st.apply(this, arguments); };
  CanvasRenderingContext2D.prototype.fill = function(){ window.__paint.push('fill ' + String(this.fillStyle)); return fl.apply(this, arguments); };
  const di = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function(){ if(this.canvas && this.canvas.width>=1080) window.__paint.push('image ' + this.globalAlpha); return di.apply(this, arguments); };
  const f = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function(text){ window.__drawn.push(String(text)); return f.apply(this, arguments); };
};

(async () => {
  const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml', '.json':'application/json'};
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
  async function open(lang){
    const ctx = await browser.newContext({viewport:{width:390, height:844}});
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e=> errors.push(e.message));
    await page.route(u=> !u.href.startsWith(base), r=> r.abort());
    await page.route(/vendor\/supabase\.js/, r=> r.fulfill({status:200, contentType:'text/javascript', body:''}));
    // (The Full card, and only the slide on screen drawn: these checks read every word drawn on it -- see test_share_styles.)
    await page.addInitScript(()=> { try{ localStorage.setItem('altiro_share_style', 'full'); }catch(e){} window.__ALTIRO_SHARE_ONE_SLIDE__ = true; });
    await page.addInitScript(FAKE, {lang});
    await page.goto(base + '?proto'); await sleep(1800);
    await page.evaluate(()=>{ for(const id of ['badgeOverlay','locPromptOverlay']){ const e = document.getElementById(id); if(e) e.hidden = true; } });
    await page.evaluate(()=> [...document.querySelectorAll('.proto-pill')].find(x=> x.dataset.navId==='calendar').click()); await sleep(300);
    const day = async key=>{ await page.evaluate(k=>{ document.getElementById('dayDetailOverlay').hidden = true; document.querySelector(`#screen-calendar .mo-cell[data-date="${k}"]`).click(); }, key); await sleep(300); };
    // What the card drew last.
    // (A card is drawn footer first: everything from the last footer on is the last card.)
    const card = async ()=>{ await sleep(1500); return page.evaluate(()=>{ const d = window.__drawn, i = Math.max(d.lastIndexOf('TRACKED WITH ALTIRO'), d.lastIndexOf('REGISTRADO CON ALTIRO')); return i>=0 ? d.slice(i) : []; }); };
    return {ctx, page, errors, day, card};
  }

  {
    const {ctx, page, errors, day, card} = await open('en');
    await day('2026-10-06');
    check('A day with one activity: no "Share your whole day" (its own card is enough)', await page.evaluate(()=> document.getElementById('dayShareBtn').hidden));
    await day('2026-10-01');
    await page.evaluate(()=> document.getElementById('dayShareBtn').click());
    let t1 = await card();
    check('A run logged onto a day (and so made the day\'s own workout) is on its card once', t1.join(' ').includes('Lift + Run + Stair climber') && t1.filter(x=> x==='Morning run').length===1 && t1.includes('3.0 mi'), t1.join(' | '));
    check('A stair climber on the card: its floors and time (and no miles from it)', t1.includes('STAIR CLIMBER') && t1.includes('Stair climber') && t1.includes('42 floors · 25 min'), t1.join(' | '));
    check('...and so are its chips', JSON.stringify(await page.evaluate(()=> [...document.querySelectorAll('#shareDayChips .chip')].map(c=> c.textContent.trim()).filter(x=> !/Stamp|Maps/.test(x))))===JSON.stringify(['Armwrestling workout','Morning run','Stair climber']));
    await page.evaluate(()=> document.getElementById('shareCardClose') ? document.getElementById('shareCardClose').click() : document.getElementById('shareCardOverlay').hidden = true); await sleep(300);
    await day('2026-10-05');
    check('A day with three: "Share your whole day" in its Calendar sheet', await page.evaluate(()=> !document.getElementById('dayShareBtn').hidden && document.getElementById('dayShareBtn').textContent==='Share your whole day'));
    await page.evaluate(()=> document.getElementById('dayShareBtn').click());
    let t = await card();
    check('...the sheet opens over the day ("Share your day")', await page.evaluate(()=>{ const e = document.elementFromPoint(195, 420); return !!(e && e.closest('#shareCardOverlay')) && document.getElementById('shareSheetTitle').textContent==='Share your day'; }));
    check('The card: the day, and what it held in the order it happened', t.includes('MONDAY, OCT 5') && t.includes('Jiu-Jitsu + Run + Lift'), t.slice(0, 12).join(' | '));
    check('...stamped HYBRID DAY COMPLETE (a run and a lift)', t.some(x=> /HYBRID DAY COMPLETE/.test(x)));
    check('...with the totals: time, distance, weight lifted', t.includes('3h 5m') && t.includes('4.7 mi') && t.includes('10,045 lb'), t.join(' | '));
    check('...a line for the class: when, its name, how long', t.includes('6:30 AM · CLASS') && t.includes('Jiu-Jitsu') && t.includes('1h 30m'));
    check('...the run (logged on a lifting day: a run, by what was logged), its distance, pace and elevation gain', t.includes('7:32 AM · RUN') && t.includes('Run') && t.some(x=> /^4\.70 mi · 9:0\d\/mi · ↑ 312 ft$/.test(x)), t.join(' | '));
    check('...and the lift: exercises, sets, reps and weight', t.includes('6:10 PM · LIFT') && t.includes('Upper Body Strength') && t.includes('4 exercises · 13 sets · 123 reps · 10,045 lb'), t.join(' | '));
    const chips = await page.evaluate(()=> [...document.querySelectorAll('#shareDayChips .chip')].map(c=> c.textContent + (c.classList.contains('sel') ? '*' : '')));
    check('Chips: the stamp and maps (on), and each activity', JSON.stringify(chips)===JSON.stringify(['Stamp*','Maps*','Jiu-Jitsu*','Run*','Upper Body Strength*']), chips.join(' | '));
    // The run's route: large and faint green behind the whole card -- on the Clear card too -- and off with Maps.
    const paint = ()=> page.evaluate(()=> window.__paint.splice(0));
    const GREEN_ROUTE = 'stroke rgba(46, 204, 113, 0.2)';
    await page.evaluate(()=> window.__paint.splice(0)); await page.evaluate(()=> document.querySelector('#shareFormatChips [data-share-format="story"]').click()); await card();
    let pt = await paint();
    check('The run\'s route: large and faint green behind the card (no dark edge on the dark card)', pt.includes(GREEN_ROUTE) && !pt.includes('stroke rgba(0, 0, 0, 0.55)'), pt.filter(x=> /46, 204|2ecc71/i.test(x)).slice(0, 4).join(' | '));
    check('...the logo as it is (no dark edge on the dark card)', !pt.includes('image 0.8'));
    check('...no Backdrop chip on a regular card', await page.evaluate(()=> document.getElementById('shareBackdropChip').hidden));
    await page.evaluate(()=> document.getElementById('shareClearChip').click()); await card();
    pt = await paint();
    check('Clear card: the route stays on it, stronger and with a dark edge (so a busy photo doesn\'t swallow it)', pt.includes('stroke rgba(46, 204, 113, 0.4)') && pt.includes('stroke rgba(0, 0, 0, 0.55)') && !pt.includes(GREEN_ROUTE), pt.filter(x=> /46, 204|0, 0, 0, 0.55/.test(x)).slice(0, 4).join(' | '));
    check('Clear card: a dark edge around the logo too (its shape, all around it)', pt.filter(x=> x==='image 0.8').length>=16, pt.filter(x=> /^image/.test(x)).length);
    check('...and there\'s a Backdrop chip, off', await page.evaluate(()=>{ const c = document.getElementById('shareBackdropChip'); return !c.hidden && !c.classList.contains('sel') && c.textContent==='Backdrop'; }));
    check('...no dark panel unless it\'s on', !pt.includes('fill rgba(8, 8, 10, 0.46)'));
    await page.evaluate(()=> document.getElementById('shareBackdropChip').click()); await card();
    pt = await paint();
    check('Backdrop on: a see-through dark panel behind the words', pt.includes('fill rgba(8, 8, 10, 0.46)') && await page.evaluate(()=> document.getElementById('shareBackdropChip').classList.contains('sel')));
    await page.evaluate(()=> document.getElementById('shareBackdropChip').click());
    await page.evaluate(()=> document.getElementById('shareClearChip').click());
    await page.evaluate(()=> document.querySelector('#shareFormatChips [data-share-format="post"]').click()); await card();
    await paint();
    await page.evaluate(()=> document.querySelector('#shareDayChips [data-day-pref="maps"]').click()); await card();
    pt = await paint();
    check('Maps off: no route', !pt.includes(GREEN_ROUTE));
    await page.evaluate(()=> document.querySelector('#shareDayChips [data-day-pref="maps"]').click()); await card();
    // The stamp, off -- and still off next time.
    await page.evaluate(()=> document.querySelector('#shareDayChips [data-day-pref="stamp"]').click());
    t = await card();
    check('Stamp off: no stamp on the card', !t.some(x=> /HYBRID DAY|FULL DAY/.test(x)), t.join(' | '));
    await page.evaluate(()=> document.getElementById('closeShareCard').click()); await sleep(100);
    await page.evaluate(()=> document.getElementById('dayShareBtn').click());
    t = await card();
    check('...remembered the next time', !t.some(x=> /HYBRID DAY|FULL DAY/.test(x)));
    await page.evaluate(()=> document.querySelector('#shareDayChips [data-day-pref="stamp"]').click());
    // Leaving the run off: no longer a hybrid day, just a full one.
    await page.evaluate(()=> document.querySelector('#shareDayChips [data-day-item="plan"]').click());
    t = await card();
    check('Run left off: "Jiu-Jitsu + Lift", stamped FULL DAY, no distance', t.includes('Jiu-Jitsu + Lift') && t.some(x=> /✓ FULL DAY/.test(x)) && !t.includes('4.7 mi'), t.slice(0, 8).join(' | '));
    // One always stays.
    for(const id of ['x:w901', 'x:w902']) await page.evaluate(id=> document.querySelector(`#shareDayChips [data-day-item="${id}"]`).click(), id);
    await sleep(300);
    const on = await page.evaluate(()=> [...document.querySelectorAll('#shareDayChips [data-day-item].sel')].length);
    check('Leaving everything off: one activity always stays', on===1, on);
    await page.evaluate(()=> document.getElementById('closeShareCard').click());
    // The Summary of one of the day's workouts offers it too.
    await page.evaluate(()=> document.getElementById('dayDetailPlanRow').click()); await sleep(600);
    check('Its Summary: "Share your whole day" too', await page.evaluate(()=> !document.getElementById('screen-summary').hidden && !document.getElementById('shareDayBtn').hidden));
    check('No page errors', !errors.length, errors.join(' | '));
    await ctx.close();
  }
  {
    const {ctx, page, day, card} = await open('es');
    await day('2026-10-05');
    await page.evaluate(()=> document.getElementById('dayShareBtn').click());
    const t = await card();
    check('In Spanish: "Jiu-Jitsu + Carrera + Pesas", DÍA HÍBRIDO COMPLETADO, ejercicios · series · repeticiones', t.join(' ').includes('Jiu-Jitsu + Carrera + Pesas') && t.some(x=> /DÍA HÍBRIDO COMPLETADO/.test(x))
      && t.includes('4 ejercicios · 13 series · 123 repeticiones · 10.045 lb'), t.join(' | '));
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
