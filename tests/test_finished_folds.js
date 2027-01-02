const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// A finished exercise folds to its name line (a superset's all together), and planned weights stay as typed.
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
const box = (a, key = 'Push-Up')=> a.doc.querySelector(`#sessionCard .quick-add[data-quick="${key}"]`);
const total = (a, key)=> { const b = box(a, key); return b ? b.querySelector('.qa-top span').textContent : 'no box'; };
const reps = (a, key)=> box(a, key).querySelector('input').value;
const tap = async (a, key)=>{ box(a, key).querySelector('[data-quick-go]').click(); await wait(120); };
const undo = async a=>{ a.$('toastUndo').click(); await wait(120); };
const light = (...r)=> ({time: 5, unit: 'lb', exercises: [{key:'Push-Up', name:'Push-Up', bodyweight:true, setCount:r.length, reps:r[0], sets:r.map(x=> ({weight:0, reps:x})), own:true}]});
const done = (title, perf, ex)=> ['strength', title, '', {completed_override:true, planned_exercises: ex || mine(1, 30), performance: perf}];
const sets = p=> p.exercises[0].sets.map(x=> x.weight+'x'+x.reps).join();
const P = 'planned_workouts';

const typedEx = (name, n = 3, reps = 10, more)=> ({key:name, name, en:name, es:name, sets:n, reps, ...more});
const planned = (title, ...ex)=> ['strength', title, '', {planned_exercises: ex}];
const ticks = r=> [...r.querySelectorAll('.set-check-dot')].map(d=> d.classList.contains('checked') ? 'x' : d.textContent).join('');
const weightHead = r=> (r.querySelector('.set-log-head span') || {}).textContent;
const press = async (a, sel)=>{ a.doc.querySelector(sel).click(); await wait(40); };

(async () => {
  const X = 'Wrist wrench left', Y = 'Wrist wrench right', Z = 'Side pressure', ss = {superset:'s1'};
  const plan = [45.5, 50.5, 57.5].map(weight=> ({weight, reps:10}));
  const b = makeBackend({[DAY]: planned('Arms', typedEx(X, 3, 10, {plan, planUnit:'lb', ...ss}), typedEx(Y, 3, 10, ss), typedEx(Z, 2))});
  let a = await open(b); await start(a);
  const shown = (k, sel)=> a.w.getComputedStyle(row(a, k).querySelector(sel)).display!=='none';
  const folded = k=> ['.set-rows', '.set-log-head', '.ex-head-r'].map(sel=> shown(k, sel) ? 0 : 1).join(''), name = k=> row(a, k).querySelector('.exercise-log-name');
  check('Planned weights are the ones typed, not the nearest 5', vals(row(a, X), 'weight')==='45.5,50.5,57.5', vals(row(a, X), 'weight'));
  check('Nothing is folded to start with', [X, Y, Z].map(folded).join()==='000,000,000', [X, Y, Z].map(folded).join());
  await press(a, '[data-round-go]'); await press(a, '[data-round-go]');
  check('...nor with a round to go', folded(X)==='000' && folded(Y)==='000');
  await press(a, '[data-round-go]');
  check('The last round done: both fold, the next one stays open', [X, Y, Z].map(folded).join()==='111,111,000', [X, Y, Z].map(folded).join());
  check('...their names still there', a.w.getComputedStyle(name(X)).display!=='none' && /Wrist wrench left/.test(name(X).textContent));
  name(X).click(); await wait(20); check('Tapped: open again, only that one', folded(X)==='000' && folded(Y)==='111');
  name(X).click(); await wait(20); check('...and tapped again: folded', folded(X)==='111');
  name(X).click(); await wait(20); const dot = ()=> row(a, X).querySelector('.set-check-dot'); dot().click(); await wait(20);
  check('A set unticked: open', folded(X)==='000'); dot().click(); await wait(20); check('...ticked again: folded again', folded(X)==='111', folded(X));
  await press(a, '[data-round-go]'); check('Another round: still folded, and counted', folded(X)==='111' && ticks(row(a, X))==='xxxx', ticks(row(a, X)));
  row(a, Z).querySelectorAll('.set-check-dot').forEach(d=> d.click()); await wait(40); check('One that is in no superset folds too', folded(Z)==='111');
  await save(a); check('Folded ones are saved in full', sets(b.day(DAY).performance)==='45.5x10,50.5x10,57.5x10,57.5x10', sets(b.day(DAY).performance));
  a.$('sessionDescTap').click(); await wait(80); a.$('summaryEditBtn').click(); await wait(120);
  check('Editing a finished workout: everything is open', [X, Y, Z].map(folded).join()==='000,000,000', [X, Y, Z].map(folded).join());
  a.dom.window.close();
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
