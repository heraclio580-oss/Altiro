const fs = require('fs');
const path = require('path');
const http = require('http');

// A day whose own workout is done keeps it when another is added (a user's Dec 8: the plan's Easy Run, tracked
// with GPS, then "Armwrestling workout" added from the Calendar day with Log as you go -- the run was renamed
// to it, its route kept under the new name and its miles no longer counted). And the Delete button says
// which workout it deletes, or asks on a day with more than one. Skipped without Playwright.
let chromium;
for(const p of ['playwright', '/opt/node22/lib/node_modules/playwright']){ try{ ({ chromium } = require(p)); break; }catch(e){} }
if(!chromium){ console.log('(Playwright not installed -- skipped)'); process.exit(0); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const sleep = ms => new Promise(r=> setTimeout(r, ms));
const www = path.join(__dirname, '..', 'www');

const FAKE = ()=>{
  window.__ALTIRO_TEST_TODAY__ = '2026-12-08'; window.__ALTIRO_UNDO_MS__ = 1500;
  try{ localStorage.setItem('altiro_install_nudge_dismissed','1'); localStorage.setItem('altiro_tour_done','1'); }catch(e){}
  const user = {id:'u1', email:'a@example.com', user_metadata:{}, created_at:'2026-09-01T00:00:00Z'};
  const route = []; for(let i=0;i<=40;i++){ const a=i/40*2*Math.PI; route.push([40.78+0.018*Math.sin(a), -73.98+0.017*Math.cos(a)]); }
  // The plan's Easy Run, done with GPS (nothing of the day's own saved: the plan made it).
  const rows = {
    profiles: [{id:'u1', full_name:'A', goal:'mix', level:'intermediate', training_days:[0,1,2,4,5], focus_ratio:2, intensity_idx:1, weekly_miles:21, equipment:'gym', plan_start:'2026-09-07', streak:2}],
    workout_logs: [{id:'l1', user_id:'u1', log_date:'2026-12-08', completed_override:true, actual_run_distance:4.07, manual_entries:[],
      performance:{session:{t:'run', en:{title:'Easy Run', detail:'4 mi'}, es:{title:'Rodaje suave', detail:'4 mi'}}, distance:4.07, time:45.1, route:[route], source:'gps',
        startedAt: new Date(2026, 11, 8, 7, 0).getTime(), splitUnit:'mi', splits:[679,652,640], lastSplit:{dist:1.07, sec:735}}}],
    planned_workouts: [],
  };
  window.__writes = [];
  const from = t => { let op = 'select', payload = null, f = []; const match = r=> f.every(([c,v])=> r[c]==v);
    const run = single=>{ const list = rows[t] || (rows[t] = []);
      if(op==='update'){ list.filter(match).forEach(r=> Object.assign(r, payload)); window.__writes.push(t+' '+Object.keys(payload).join(',')); return {data:null, error:null}; }
      if(op==='delete'){ rows[t] = list.filter(r=> !match(r)); window.__writes.push(t+' delete'); return {data:null, error:null}; }
      if(op==='insert'){ const r = {id: 'n'+Math.random().toString(36).slice(2,7), user_id:'u1', ...payload}; list.push(r); window.__writes.push(t+' insert'); return {data: r, error:null}; }
      const hit = list.filter(match); return {data: single ? (hit[0]||null) : hit, error:null}; };
    const api = { select(){return api;}, eq(c,v){ f.push([c,v]); return api;}, order(){return api;}, in(){return api;}, is(){return api;}, not(){return api;}, gte(){return api;}, lte(){return api;}, limit(){return api;},
      upsert(){ op='noop'; return api;}, update(p){ op='update'; payload=p; return api;}, insert(p){ op='insert'; payload=p; return api;}, delete(){ op='delete'; return api;},
      maybeSingle(){ return Promise.resolve(run(true)); }, single(){ return api.maybeSingle(); },
      then(res,rej){ return Promise.resolve(run(false)).then(res,rej); } }; return api; };
  const client = { auth: { async getSession(){ return {data:{session:{user, access_token:'t'}}}; }, onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async signOut(){ return {}; } },
    from, functions:{ async invoke(){ return {data:{connected:false}, error:null}; } } };
  Object.defineProperty(window, 'supabase', { value: { createClient: () => client }, writable: false, configurable: false });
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
  const ctx = await browser.newContext({viewport:{width:390, height:844}});
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e=> errors.push(e.message));
  await page.route(u=> !u.href.startsWith(base), r=> r.abort());
  await page.route(/vendor\/supabase\.js/, r=> r.fulfill({status:200, contentType:'text/javascript', body:''}));
  await page.addInitScript(FAKE);
  await page.goto(base + '?proto'); await sleep(1800);
  await page.evaluate(()=>{ for(const id of ['badgeOverlay','locPromptOverlay']){ const e = document.getElementById(id); if(e) e.hidden = true; } document.documentElement.classList.remove('proto-on'); });
  const txt = s=> page.evaluate(s=>{ const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g,' ').trim() : ''; }, s);
  const go = id=> page.evaluate(id=> [...document.querySelectorAll('.proto-pill')].find(x=> x.dataset.navId===id).click(), id);
  const openDay = async ()=>{ await go('calendar'); await sleep(200); await page.evaluate(()=> document.querySelector('#screen-calendar .mo-cell[data-date="2026-12-08"]').click()); await sleep(400); };

  await openDay();
  check('Before: the day\'s own workout is the done Easy Run, and Delete names it', /Easy Run/.test(await txt('#dayDetailOverlay')) && (await txt('#ddDeleteWorkoutBtn'))==='Delete Easy Run', await txt('#ddDeleteWorkoutBtn'));
  // From the Calendar day: + Add Workout, Log as you go, "Armwrestling workout" -- not saved (just showing a friend).
  await page.evaluate(()=> document.getElementById('addWorkoutBtn').click()); await sleep(300);
  await page.evaluate(()=> document.getElementById('createLiveToggle').click()); await sleep(100);
  await page.fill('#manualNameInput', 'Armwrestling workout');
  await page.evaluate(()=> window.__writes.splice(0));
  await page.evaluate(()=> document.getElementById('saveManualEntry').click()); await sleep(900);
  await page.evaluate(()=> document.getElementById('closeLogPerf').click()); await sleep(400);
  const writes = await page.evaluate(()=> window.__writes.slice());
  check('Adding it doesn\'t touch the day\'s own workout (an Additional Workout, not the run renamed)', writes.includes('planned_workouts insert') && !writes.some(w=> /^workout_logs .*planned_type/.test(w)), writes.join(' ; '));
  await openDay();
  const day = await txt('#dayDetailOverlay');
  // (The one still to do shows first, "Start Workout"; the done Easy Run is listed with it, still done.)
  check('The day: the Easy Run still there and done, Armwrestling workout next to it', /Armwrestling workout/.test(day) && /Easy Run[^]*Completed/.test(day), day.slice(0, 300));
  check('Delete now asks which ("Delete a workout…")', (await txt('#ddDeleteWorkoutBtn'))==='Delete a workout…');
  await page.evaluate(()=> document.getElementById('ddDeleteWorkoutBtn').click()); await sleep(200);
  const picks = await page.evaluate(()=> [...document.querySelectorAll('.delete-pick [data-del-pick]')].map(b=> b.textContent.trim()));
  check('...the day\'s workouts to choose from: Easy Run, Armwrestling workout', JSON.stringify(picks)===JSON.stringify(['Easy Run', 'Armwrestling workout']), picks.join(' | '));
  await page.evaluate(()=> [...document.querySelectorAll('.delete-pick [data-del-pick]')].find(b=> /Armwrestling/.test(b.textContent)).click()); await sleep(100);
  check('Picking Armwrestling: "Armwrestling workout deleted", with Undo', /Armwrestling workout/.test(await txt('#toastMsg')) && await page.evaluate(()=> !document.getElementById('toastUndo').hidden), await txt('#toastMsg'));
  await sleep(1700);
  await page.evaluate(()=> document.getElementById('closeDayDetail').click());
  await openDay();
  const after = await txt('#dayDetailOverlay');
  check('Only Armwrestling is gone; the Easy Run stays, and Delete names it again', /Easy Run/.test(after) && !/Armwrestling/.test(after) && (await txt('#ddDeleteWorkoutBtn'))==='Delete Easy Run', after.slice(0, 200));
  await page.evaluate(()=> document.getElementById('dayDetailPlanRow').click()); await sleep(700);
  check('The Easy Run\'s Summary: its route, 4.07 mi', await page.evaluate(()=> !document.getElementById('summaryRouteCard').hidden) && /4\.07 mi/.test(await txt('#summaryStats')), await txt('#summaryStats'));
  await go('home'); await sleep(300);
  check('Its miles still count this week', /4\.1\//.test(await txt('#ovDistanceVal')), await txt('#ovDistanceVal'));

  // On Today: More -> Delete, on a day with two workouts, asks which -- in the More panel, which stays open.
  await page.evaluate(()=> document.getElementById('addTodayWorkoutBtn') ? document.getElementById('addTodayWorkoutBtn').click() : document.getElementById('homeMoreBtn').click()); await sleep(300);
  if(await page.evaluate(()=> document.getElementById('manualEntryOverlay').hidden)){ await page.evaluate(()=> document.getElementById('addTodayWorkoutBtn').click()); await sleep(300); }
  await page.fill('#manualNameInput', 'Push-ups');
  await page.evaluate(()=> document.getElementById('saveManualEntry').click()); await sleep(600);
  if(await page.evaluate(()=> !document.getElementById('logPerfOverlay').hidden)){ await page.evaluate(()=> document.getElementById('closeLogPerf').click()); await sleep(300); }
  await go('home'); await sleep(300);
  await page.evaluate(()=>{ if(document.getElementById('homeMorePanel').hidden) document.getElementById('homeMoreBtn').click(); }); await sleep(200);
  const homeDel = await txt('#deleteTodayWorkoutBtn');
  await page.evaluate(()=> document.getElementById('deleteTodayWorkoutBtn').click()); await sleep(200);
  check('Today, with two workouts: More -> "Delete a workout…" lists them, the panel staying open', homeDel==='Delete a workout…' && await page.evaluate(()=> !document.getElementById('homeMorePanel').hidden && document.querySelectorAll('#homeMorePanel .delete-pick [data-del-pick]').length===2), homeDel);
  await page.evaluate(()=> document.querySelector('#homeMorePanel .delete-pick [data-del-cancel]').click()); await sleep(100);
  check('...Cancel closes the list, deleting nothing', await page.evaluate(()=> !document.querySelector('.delete-pick')) && /Push-ups/.test(await txt('#screen-home')));
  check('No page errors', !errors.length, errors.join(' | '));
  await browser.close(); server.close();
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
