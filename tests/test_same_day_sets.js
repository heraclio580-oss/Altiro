const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Push-ups through the day: the next set starts from the last one done, today's too -- not from an older day's
// (240 lb x 50 kept coming back after 0 lb x 30 was saved). 0 lb means no weight, and a done workout's card
// shows what was done.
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
const row = (a, key)=> a.doc.querySelector(`#logPerfExercisesList .exercise-log-row[data-exercise-key="${key}"]`);
const boxes = (r, f)=> [...r.querySelectorAll(`.set-log-row [data-field="${f}"]`)];
const shownW = r=> boxes(r, 'weight').filter(x=> x.type!=='hidden').length;
const vals = (r, f)=> boxes(r, f).map(x=> x.value).join();
const type = (a, r, f, list)=> boxes(r, f).forEach((x, i)=>{ if(list[i]==null) return; x.value = String(list[i]); x.dispatchEvent(new a.w.Event('input', {bubbles:true})); });
const step = (r, n)=> r.querySelector(`[data-step="${n}"]`).click();
const rx = r=> r.querySelector('.ex-rx').textContent;
const start = async a=>{ a.$('recordBtn').click(); await wait(420); };

const mine = (sets, reps, more)=> [{key:'Push-Up', name:'Push-Up', en:'Push-Up', es:'Flexiones', sets, reps, bodyweight:true, ...more}];
const heavy = {time: 5, unit: 'lb', exercises: [{key:'Push-Up', name:'Push-Up', bodyweight:true, setCount:1, reps:50, weight:240, sets:[{weight:240, reps:50}], own:true}]};
const old = ()=> ['strength', 'Push-ups', '', {completed_override:true, planned_exercises: mine(1, 50), performance: JSON.parse(JSON.stringify(heavy))}];
const DAY = '2026-09-15';
const both = r=> r ? vals(r, 'weight')+'x'+vals(r, 'reps') : 'no row';
const save = async a=>{ a.$('saveLogPerf').click(); await wait(200); await a.go('home'); };
// + Add a workout -> Push-ups, picked from the past ones: its sets, as filled in (last time's weight, left empty, in brackets).
async function add(a){
  a.$('addTodayWorkoutBtn').click(); await wait(60);
  const name = a.$('manualNameInput'); name.focus(); name.value = 'Push-ups'; name.dispatchEvent(new a.w.Event('input', {bubbles:true})); await wait(20);
  a.doc.querySelector('#createNameSuggest [data-past]').click();
  await wait(60);
  return ()=> [...a.doc.querySelectorAll('#createExercisesList .pc-set')].map(r=> [r.querySelector('[data-pc="w"]').value || '('+(r.querySelector('[data-pc="w"]').dataset.last || '')+')', r.querySelector('[data-pc="r"]').value].join('x')).join();
}
const done = (a, on)=>{ const t = a.$('createCompletedToggle'); if(t.classList.contains('on')!==on) t.click(); };
const startLast = async a=>{ const b = [...a.doc.querySelectorAll('[data-start-extra]')].pop() || a.$('recordBtn'); b.click(); await wait(420); };

(async () => {
  // ---- today's own workout, then the same again ----
  let b = makeBackend({'2026-09-08': old(), [DAY]: ['strength', 'Push-ups', '', {planned_exercises: mine(1, 30)}]});
  let a = await open(b);
  await start(a);
  check('The first of the day starts from the last time', both(row(a, 'Push-Up'))==='240x50', both(row(a, 'Push-Up')));
  type(a, row(a, 'Push-Up'), 'weight', [0]); type(a, row(a, 'Push-Up'), 'reps', [30]);
  await save(a);
  check('Saved: no weight, 30 reps', JSON.stringify(b.day(DAY).performance.exercises[0].sets)==='[{"weight":0,"reps":30}]', JSON.stringify(b.day(DAY).performance.exercises[0]));

  const cards = await add(a);
  check('Added again today: filled in from today\'s, not the older day\'s', /x30$/.test(cards()) && !/240/.test(cards()), cards());
  done(a, false);
  a.$('saveManualEntry').click(); await wait(200); await a.go('home');
  await startLast(a);
  check('...and started: no weight, 30 reps', both(row(a, 'Push-Up'))==='x30', both(row(a, 'Push-Up')));
  type(a, row(a, 'Push-Up'), 'reps', [35]);
  await save(a);
  check('Its card shows what was done', /1 x 35/.test(a.text('homeExtraWorkoutsWrap')), a.text('homeExtraWorkoutsWrap'));
  check('...and the day\'s own still its own', /1 x 30/.test(a.text('sessionDescTap')), a.text('sessionDescTap'));

  const c3 = await add(a);
  check('A third: from the second', /x35$/.test(c3()) && !/240/.test(c3()), c3());
  a.$('closeManualEntry').click(); await wait(20);

  a = await open(b, '2026-09-16');
  const c4 = await add(a);
  check('The next day: from the last one done', /x35$/.test(c4()) && !/240/.test(c4()), c4());

  // ---- logged as done straight from the form, with no weight ----
  b = makeBackend({'2026-09-08': old(), [DAY]: ['strength', 'Push-ups', '', {planned_exercises: mine(1, 30)}]});
  a = await open(b);
  const c5 = await add(a);
  const w = a.doc.querySelector('#createExercisesList [data-pc="w"]'), r = a.doc.querySelector('#createExercisesList [data-pc="r"]');
  [[w, '0'], [r, '30']].forEach(([el, v])=>{ el.value = v; el.dispatchEvent(new a.w.Event('input', {bubbles:true})); });
  done(a, true); a.$('saveManualEntry').click(); await wait(250); await a.go('home');
  const c6 = await add(a);
  check('Logged from the form with 0 lb: the next is filled in without weight', /x30$/.test(c6()) && !/240/.test(c6()), c6());
  done(a, false); a.$('saveManualEntry').click(); await wait(250); await a.go('home');
  await startLast(a);
  check('...and it starts without weight', both(row(a, 'Push-Up'))==='x30', both(row(a, 'Push-Up')));
  a.$('closeLogPerf').click(); await wait(20);

  // ---- planned with 0 lb ----
  b = makeBackend({'2026-09-08': old()});
  a = await open(b);
  const c7 = await add(a);
  const w7 = a.doc.querySelector('#createExercisesList [data-pc="w"]'), r7 = a.doc.querySelector('#createExercisesList [data-pc="r"]');
  [[w7, '0'], [r7, '30']].forEach(([el, v])=>{ el.value = v; el.dispatchEvent(new a.w.Event('input', {bubbles:true})); });
  done(a, false); a.$('saveManualEntry').click(); await wait(250); await a.go('home');
  await startLast(a);
  check('Planned with 0 lb: no weight when it\'s started', both(row(a, 'Push-Up'))==='x30', both(row(a, 'Push-Up')));

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})();
