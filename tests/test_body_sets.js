const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Every exercise is logged set by set: a bodyweight, band or assisted move has its reps for each set, and a
// weight box when weight can be added (or taken off, on an assisted machine); a stretch or breathing exercise
// has no weight box. What was done is saved, shown, compared, and where the next time starts.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const wait = ms => new Promise(r=>setTimeout(r,ms));
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }

// Tuesday Sep 15 2026 unless told otherwise. days: {date: [type, title, detail, more]}
function makeBackend(days, extras = []){
  let n = 1;
  const db = { profiles: [{id:'u1', full_name:'Sam', goal:'mix', level:'intermediate', training_days:[0,2,4], focus_ratio:2, intensity_idx:1, plan_start:'2026-08-31', plan_start_date:'2026-08-31', weight_unit:'lb', equipment:'gym', weekly_miles:12}],
    workout_logs: Object.entries(days).map(([log_date, [t, title, detail, more]])=> ({id:'l'+(n++), user_id:'u1', log_date, completed_override:null, planned_type:t, planned_title:title, planned_detail:detail||'', ...more})),
    progression_targets: [], planned_workouts: extras.map(x=> ({id:'x'+(n++), user_id:'u1', completed:false, performance:null, ...x})) };
  function from(table){
    const f = []; let op = 'select', payload = null;
    const api = {};
    ['select','order','in','is','not','gte','lte','limit'].forEach(k=> api[k] = ()=> api);
    api.eq = (c, v)=>{ f.push([c, v]); return api; };
    api.update = p=>{ op = 'update'; payload = p; return api; };
    api.insert = p=>{ op = 'insert'; payload = p; return api; };
    api.upsert = p=>{ op = 'upsert'; payload = p; return api; };
    api.delete = ()=>{ op = 'delete'; return api; };
    async function run(single){
      const rows = db[table];
      if(!rows) return {data: single ? null : [], error: null};
      const hit = ()=> rows.filter(r=> f.every(([c, v])=> r[c]===v));
      let out;
      if(op==='update'){ out = hit(); out.forEach(r=> Object.assign(r, payload)); }
      else if(op==='delete'){ out = hit(); db[table] = rows.filter(r=> !out.includes(r)); }
      else if(op==='insert' || op==='upsert'){
        const old = table==='workout_logs' && rows.find(r=> r.log_date===payload.log_date) || (table==='profiles' && rows[0]);
        const row = old ? Object.assign(old, payload) : {id:'n'+(n++), completed_override:null, performance:null, ...payload};
        if(!old) rows.push(row);
        out = [row];
      } else out = hit();
      out = JSON.parse(JSON.stringify(out)).map(r=> table==='workout_logs' ? {manual_entries: [], ...r} : r);
      return {data: single ? out[0]||null : out, error: null};
    }
    api.maybeSingle = api.single = ()=> run(true);
    api.then = (a, b)=> run(false).then(a, b);
    return api;
  }
  const user = {id:'u1', email:'sam@example.com'};
  return {db, day: d=> db.workout_logs.find(r=> r.log_date===d), createClient: ()=> ({
    auth: { async getSession(){ return {data:{session:{user}}}; }, onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async signOut(){ return {}; } },
    from, async rpc(){ return {data:null, error:null}; }, functions: { async invoke(){ return {data:{connected:false}, error:null}; } } })};
}
async function open(backend, today, opts = {}){
  const dom = new JSDOM(html, { runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/', beforeParse(w){
    w.supabase = {createClient: ()=> backend.createClient()};
    w.__ALTIRO_TEST_TODAY__ = today || '2026-09-15';
    w.localStorage.setItem('altiro_tour_done', '1');
    Object.entries(opts.store || {}).forEach(([k, v])=> w.localStorage.setItem(k, v));
    if(opts.push){ // a browser that can do reminders, not asked yet
      Object.defineProperty(w.navigator, 'serviceWorker', {value: {register: async()=>({}), ready: new Promise(()=>{}), addEventListener(){}}, configurable: true});
      w.PushManager = function(){}; w.Notification = {permission:'default', async requestPermission(){ w.asked = (w.asked||0)+1; return 'denied'; }};
    }
  }});
  await wait(500);
  const doc = dom.window.document, $ = id=> doc.getElementById(id);
  const go = async id=>{ [...doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId===id).click(); await wait(40); };
  await go('home');
  return {dom, w: dom.window, doc, $, go, text: id=> $(id).textContent.replace(/\s+/g, ' ').trim()};
}
const PLAN = [['Push-Up', 'Push-Up', 12], ['Assisted Pull-Up', 'Assisted Pull-Up', 8], ['Band Curl', 'Band Curl', 15], ['Cat-Cow', 'Cat-Cow', 10]]
  .map(([key, en, reps])=> ({key, name: en, en, es: en, sets: 3, reps, bodyweight: true, fromPlan: true}))
  .concat([{key:'Deep Breathing', name:'Deep Breathing', en:'Deep Breathing', es:'Respiración Profunda', sets:2, durationSec:60, bodyweight:true, fromPlan:true}, {key:'Plank', name:'Plank', en:'Plank', es:'Plancha', sets:2, durationSec:45, bodyweight:true, fromPlan:true}]);
const day = (more)=> ['strength', 'Body Day', '40 min', {planned_exercises: PLAN, ...more}];
const row = (a, key)=> a.doc.querySelector(`#logPerfExercisesList .exercise-log-row[data-exercise-key="${key}"]`);
const boxes = (r, f)=> [...r.querySelectorAll(`.set-log-row [data-field="${f}"]`)];
const shownW = r=> boxes(r, 'weight').filter(x=> x.type!=='hidden').length;
const vals = (r, f)=> boxes(r, f).map(x=> x.value).join();
const type = (a, r, f, list)=> boxes(r, f).forEach((x, i)=>{ if(list[i]==null) return; x.value = String(list[i]); x.dispatchEvent(new a.w.Event('input', {bubbles:true})); });
const step = (r, n)=> r.querySelector(`[data-step="${n}"]`).click();
const rx = r=> r.querySelector('.ex-rx').textContent;
const start = async a=>{ a.$('recordBtn').click(); await wait(420); };

(async () => {
  const b = makeBackend({'2026-09-15': day(), '2026-09-22': day()});
  let a = await open(b);
  await start(a);
  const push = row(a, 'Push-Up'), help = row(a, 'Assisted Pull-Up'), band = row(a, 'Band Curl'), cat = row(a, 'Cat-Cow');
  check('A bodyweight move has its reps for every set, from the plan', vals(push, 'reps')==='12,12,12' && vals(push, 'weight')===',,', vals(push, 'reps'));
  check('...a weight box too, marked as added and optional', shownW(push)===3 && push.querySelector('.set-log-head span').textContent==='+ lb · optional', push.querySelector('.set-log-head').textContent);
  check('A band: its resistance', shownW(band)===3 && band.querySelector('.set-log-head span').textContent==='lb · optional');
  check('An assisted machine: how much help', shownW(help)===3 && help.querySelector('.set-log-head span').textContent==='lb help');
  check('A mobility move: reps, no weight box', shownW(cat)===0 && vals(cat, 'reps')==='10,10,10' && cat.querySelector('.set-log-head span').textContent==='Reps');
  check('A breathing exercise: its time, no weight box -- a plank keeps one', shownW(row(a, 'Deep Breathing'))===0 && !!row(a, 'Deep Breathing').querySelector('[data-hold-go]') && shownW(row(a, 'Plank'))===2);
  type(a, push, 'reps', [20, 18, 14]);
  check('Reps that differ: the line says how many sets', rx(push)==='3 sets', rx(push));
  type(a, push, 'reps', [20, 20, 20]);
  check('...the same: the reps typed, not the plan\'s', rx(push)==='3 x 20', rx(push));
  type(a, push, 'reps', [20, 18, 14]);
  step(push, 1);
  check('A set added starts from the one before it', vals(push, 'reps')==='20,18,14,14' && push.querySelectorAll('.set-check-dot').length===4, vals(push, 'reps'));
  step(push, -1); step(cat, 1); step(cat, -1); step(cat, -1);
  check('...and sets come off', vals(push, 'reps')==='20,18,14' && boxes(cat, 'reps').length===2);
  type(a, help, 'weight', [60, 60, 50]); type(a, help, 'reps', [8, 8, 6]);
  type(a, band, 'weight', [25, 25, 25]);
  push.querySelectorAll('.set-check-dot').forEach(d=> d.click());
  check('All its sets ticked: done, and its numbers stay', push.classList.contains('set-complete') && vals(push, 'reps')==='20,18,14');
  // Closed part-way and opened again: what was typed is still there.
  await wait(20);
  a.$('closeLogPerf').click(); await wait(40);
  await start(a);
  check('Closed and opened again: still there, ticks and all', vals(row(a, 'Push-Up'), 'reps')==='20,18,14' && vals(row(a, 'Assisted Pull-Up'), 'weight')==='60,60,50' && row(a, 'Push-Up').classList.contains('set-complete'), vals(row(a, 'Push-Up'), 'reps'));
  // To kilos and back: the help and the band convert, the headings say so, the bodyweight box stays empty.
  a.doc.querySelector('#logPerfUnitRow [data-wunit="kg"]').click(); await wait(60);
  check('In kg: the headings and the weights follow', row(a, 'Push-Up').querySelector('.set-log-head span').textContent==='+ kg · optional' && row(a, 'Assisted Pull-Up').querySelector('.set-log-head span').textContent==='kg help' && vals(row(a, 'Push-Up'), 'weight')===',,' && Number(boxes(row(a, 'Assisted Pull-Up'), 'weight')[0].value)>20 && Number(boxes(row(a, 'Assisted Pull-Up'), 'weight')[0].value)<30, vals(row(a, 'Assisted Pull-Up'), 'weight'));
  a.doc.querySelector('#logPerfUnitRow [data-wunit="lb"]').click(); await wait(60);
  type(a, row(a, 'Assisted Pull-Up'), 'weight', [60, 60, 50]); type(a, row(a, 'Band Curl'), 'weight', [25, 25, 25]);
  a.$('saveLogPerf').click(); await wait(200);
  const saved = b.day('2026-09-15').performance, of = k=> saved.exercises.find(e=> e.key===k);
  check('Saved: every set as it was done', of('Push-Up').bodyweight===true && of('Push-Up').sets.map(x=> x.reps).join()==='20,18,14' && of('Push-Up').weight===undefined && of('Push-Up').setCount===3, JSON.stringify(of('Push-Up')));
  check('...with the weight, and its unit', of('Assisted Pull-Up').sets.map(x=> x.weight+'x'+x.reps).join()==='60x8,60x8,50x6' && of('Band Curl').weight===25 && saved.unit==='lb', JSON.stringify(of('Assisted Pull-Up')));
  const list = a.text('summaryExercisesList');
  check('The finish screen shows them', /20, 18, 14 reps/.test(list) && /60 lb help × 8, 60 lb help × 8, 50 lb help × 6/.test(list) && /3 x 15 · 25 lb/.test(list) && /2 x 10/.test(list), list);
  check('...the band counts as weight lifted, a machine\'s help doesn\'t (25 lb × 45)', /1,125 lb/.test(a.text('summaryStats')), a.text('summaryStats'));

  // ---- the next time ----
  a = await open(b, '2026-09-22');
  await start(a);
  check('Next time starts from last time', vals(row(a, 'Push-Up'), 'reps')==='20,18,14' && vals(row(a, 'Assisted Pull-Up'), 'weight')==='60,60,50' && vals(row(a, 'Band Curl'), 'weight')==='25,25,25', vals(row(a, 'Push-Up'), 'reps')+' | '+vals(row(a, 'Assisted Pull-Up'), 'weight'));
  check('...with as many sets as the plan says', boxes(row(a, 'Cat-Cow'), 'reps').length===3);
  type(a, row(a, 'Push-Up'), 'reps', [20, 20, 16]); type(a, row(a, 'Assisted Pull-Up'), 'weight', [50, 50, 50]);
  type(a, row(a, 'Band Curl'), 'reps', ['', 15, 15]);
  a.$('saveLogPerf').click(); await wait(200);
  const chg = [...a.doc.querySelectorAll('#summaryExercisesList .se-row')].map(r=> r.querySelector('.se-name').textContent+': '+((r.querySelector('.chg') || {}).textContent || '-')).join(' | ');
  check('Compared with last time: more reps, and less help is a step up', /Push-Up: ↑ 4 reps/.test(chg) && /Assisted Pull-Up: ↑ 10 lb less help/.test(chg), chg);
  check('Reps left empty: the ones it started with, never 0', b.day('2026-09-22').performance.exercises.find(e=> e.key==='Band Curl').sets[0].reps>0);
  await a.go('home'); a.$('sessionDescTap').click(); await wait(80); a.$('summaryEditBtn').click(); await wait(120);
  check('Edit: what was done, every set ticked', !a.$('logPerfOverlay').hidden && vals(row(a, 'Push-Up'), 'reps')==='20,20,16' && row(a, 'Push-Up').querySelectorAll('.set-check-dot.checked').length===3);
  type(a, row(a, 'Push-Up'), 'reps', [21, 20, 16]); type(a, row(a, 'Push-Up'), 'weight', [10, 10, 10]);
  a.$('saveLogPerf').click(); await wait(200);
  check('...and it can be corrected', b.day('2026-09-22').performance.exercises[0].sets.map(x=> x.weight+'x'+x.reps).join()==='10x21,10x20,10x16', JSON.stringify(b.day('2026-09-22').performance.exercises[0]));
  await a.go('progress');
  const lifts = a.text('liftProgress');
  check('Progress: weight added to a push-up counts, a machine\'s help never does', /Push-Up/.test(lifts) && /Band Curl/.test(lifts) && !/Assisted/.test(lifts), lifts);

  // ---- logged before its sets were kept ----
  const old = {time: 30, exercises: [{key:'Push-Up', name:'Push-Up', bodyweight:true, setCount:4, reps:12, prescription:'4 x 12'}]};
  const b2 = makeBackend({'2026-09-08': ['strength', 'Body Day', '40 min', {completed_override:true, planned_exercises: PLAN.slice(0, 1), performance: old}], '2026-09-15': ['strength', 'Body Day', '40 min', {planned_exercises: PLAN.slice(0, 1)}]});
  b2.db.progression_targets.push({session_key:'strength:Push-Up', user_id:'u1', reps: 30, weight: null, sets: null});
  a = await open(b2);
  await start(a);
  check('Reps set by hand are where it starts', vals(row(a, 'Push-Up'), 'reps')==='30,30,30', vals(row(a, 'Push-Up'), 'reps'));
  a.$('closeLogPerf').click(); await wait(20);
  await a.go('calendar'); a.doc.querySelector('.mo-cell[data-date="2026-09-08"]').click(); await wait(40);
  a.$('dayDetailPlanRow').click(); await wait(120);
  check('An older workout still reads as it did', /4 x 12/.test(a.text('summaryExercisesList')), a.text('summaryExercisesList'));
  a.$('summaryEditBtn').click(); await wait(120);
  check('...and opens with its own sets and reps, not today\'s', vals(row(a, 'Push-Up'), 'reps')==='12,12,12,12', vals(row(a, 'Push-Up'), 'reps'));

  // ---- a workout of the user's own ----
  const b3 = makeBackend({'2026-09-15': ['strength', 'Garage', '', {planned_exercises: [{key:'Push-Up', name:'Push-Up', sets:4, reps:15}, {key:'Grip Walk', name:'Grip Walk', sets:2, reps:5}]}], '2026-09-16': ['strength', 'Chest', '']});
  a = await open(b3);
  await start(a);
  check('Their own push-ups start with no made-up weight', vals(row(a, 'Push-Up'), 'weight')===',,,' && vals(row(a, 'Push-Up'), 'reps')==='15,15,15,15', vals(row(a, 'Push-Up'), 'weight')+' | '+vals(row(a, 'Push-Up'), 'reps'));
  a.$('saveLogPerf').click(); await wait(200);
  check('...and none is saved', b3.day('2026-09-15').performance.exercises[0].sets.every(x=> x.weight===0 && x.reps===15), JSON.stringify(b3.day('2026-09-15').performance.exercises[0]));

  // ---- a workout planned by name alone ----
  a = await open(b3, '2026-09-16');
  await start(a);
  check('Planned by name alone: exercises can be added, with sets of their own', !a.$('logPerfAddExercise').hidden && !a.$('logPerfLiveEmpty').hidden && a.$('logPerfAddTop').hidden);
  a.$('logPerfAddExerciseInput').value = 'Bench Press'; a.$('logPerfAddExerciseBtn').click(); await wait(80);
  const bench = row(a, 'Bench Press');
  if(bench){ step(bench, 1); type(a, bench, 'weight', [135, 145]); type(a, bench, 'reps', [8, 6]); }
  a.$('saveLogPerf').click(); await wait(200);
  check('...saved set by set', !!bench && b3.day('2026-09-16').performance.exercises[0].sets.map(x=> x.weight+'x'+x.reps).join()==='135x8,145x6', JSON.stringify(b3.day('2026-09-16').performance));

  // ---- swapped part-way, and Spanish ----
  const b4 = makeBackend({'2026-09-15': day()});
  a = await open(b4, null, {store: {altiro_lang: 'es'}});
  await start(a);
  check('In Spanish', /^\+ (lb|kg) · opcional$/.test(row(a, 'Push-Up').querySelector('.set-log-head span').textContent) && /^(lb|kg) de ayuda$/.test(row(a, 'Assisted Pull-Up').querySelector('.set-log-head span').textContent), row(a, 'Push-Up').querySelector('.set-log-head').textContent);
  type(a, row(a, 'Push-Up'), 'reps', [20, 18, 14]);
  [0, 1].forEach(i=> row(a, 'Push-Up').querySelectorAll('.set-check-dot')[i].click());
  row(a, 'Push-Up').querySelector('[data-ex-more]').click(); await wait(60);
  row(a, 'Push-Up').querySelector('[data-ex-act="swap"]').click(); await wait(60);
  const alt = row(a, 'Push-Up').querySelector('[data-ex-alt]'); if(alt) alt.click(); await wait(80);
  a.$('saveLogPerf').click(); await wait(200);
  const cut = b4.day('2026-09-15').performance.exercises.find(e=> e.swappedFor);
  check('Swapped after two sets: those two are kept, with their reps', !!cut && cut.sets.map(x=> x.reps).join()==='20,18' && cut.setCount===2, JSON.stringify(cut));

  // ---- the see-through share card's logo: a backdrop that's nearly black is backdrop ----
  const src = /function logoWithoutBlack\(img\)\{[\s\S]*?\n\}/.exec(html)[0];
  const px = [[0,0,0,255], [1,1,1,255], [12,10,14,255], [30,30,30,255], [120,120,120,255], [255,20,20,255], [255,255,255,255]], data = Uint8ClampedArray.from(px.flat());
  const fake = {createElement: ()=> ({getContext: ()=> ({drawImage(){}, getImageData: ()=> ({data}), putImageData(){}})})};
  new Function('document', 'let logoClearCanvas = null; '+src+'; return logoWithoutBlack({naturalWidth: 7, naturalHeight: 1});')(fake);
  const alpha = px.map((_, i)=> data[i*4+3]);
  check('The logo on a see-through card: no grey box behind it, its letters as they were', alpha.slice(0, 3).every(v=> v===0) && alpha[3]>0 && alpha[3]<30 && alpha.slice(4).join()==='120,255,255', alpha.join());

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
