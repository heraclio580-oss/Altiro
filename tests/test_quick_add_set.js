const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Add set: a bodyweight move done through the day, one tap a set from Today -- into the day's one workout of it,
// with the last set's reps and added weight. Undo takes it off. The next day it's there for the first one.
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

(async () => {
  // ---- done once today: the next ones are a tap ----
  let b = makeBackend({'2026-09-08': old(), [DAY]: done('Push-ups', light(30))});
  let a = await open(b);
  check('Done today: the box has its total, and the last reps', total(a)==='1 set · 30 reps today' && reps(a)==='30', total(a));
  check('...in place of the workout\'s list, no x', !a.doc.querySelector('#sessionDescTap .r-exercise-list') && !box(a).querySelector('[data-quick-hide]') && a.doc.querySelectorAll('.quick-add').length===1);
  await tap(a);
  check('One tap: a set in the same workout', total(a)==='2 sets · 60 reps today' && sets(b.day(DAY).performance)==='0x30,0x30' && b.db[P].length===0, JSON.stringify(b.day(DAY).performance));
  check('...the toast says so, with Undo', /Push-Up: set 2 added, 30 reps/.test(a.$('toastMsg').textContent) && !a.$('toastUndo').hidden, a.$('toastMsg').textContent);
  box(a).querySelector('[data-quick-step="-1"]').click(); box(a).querySelector('[data-quick-step="-1"]').click();
  check('Minus: fewer reps', reps(a)==='28');
  await tap(a);
  check('...added as picked, and the next starts there', sets(b.day(DAY).performance)==='0x30,0x30,0x28' && reps(a)==='28' && total(a)==='3 sets · 88 reps today', total(a));
  await undo(a);
  check('Undo takes only that one off', sets(b.day(DAY).performance)==='0x30,0x30' && total(a)==='2 sets · 60 reps today' && reps(a)==='30', total(a));
  const inp = box(a).querySelector('input'); inp.value = '45'; inp.dispatchEvent(new a.w.Event('input', {bubbles:true}));
  await a.go('progress'); await a.go('home');
  check('Typed reps stay while they look around', reps(a)==='45', reps(a));
  await tap(a);
  check('...and are added', sets(b.day(DAY).performance)==='0x30,0x30,0x45');
  check('A tap in the box opens nothing', [...a.doc.querySelectorAll('.overlay, [id$="Overlay"]')].every(o=> o.hidden || o.id==='badgeOverlay'), [...a.doc.querySelectorAll('[id$="Overlay"]')].filter(o=> !o.hidden).map(o=> o.id).join());
  a = await open(b);
  check('Opened again: still there', total(a)==='3 sets · 105 reps today' && reps(a)==='45', total(a));
  a.$('sessionDescTap').click(); await wait(80);
  check('The workout itself: every set, one workout', /30, 30, 45 reps/.test(a.text('summaryExercisesList')), a.text('summaryExercisesList'));
  a.$('summaryEditBtn').click(); await wait(120);
  check('...and can be corrected set by set', vals(row(a, 'Push-Up'), 'reps')==='30,30,45', vals(row(a, 'Push-Up'), 'reps'));

  // ---- the next day ----
  a = await open(b, '2026-09-16');
  check('The next day it\'s there, not done yet', total(a)==='Not done yet today' && reps(a)==='45', total(a));
  const before = JSON.stringify(b.day('2026-09-16') || null);
  const planned = a.$('sessionDescTap').textContent;
  await tap(a);
  check('The first set makes the day\'s workout of them, done', b.db[P].length===1 && b.db[P][0].completed===true && b.db[P][0].title==='Push-ups' && sets(b.db[P][0].performance)==='0x45', JSON.stringify(b.db[P]));
  check('...the day\'s planned workout stays, still to do', a.$('sessionDescTap').textContent===planned && !(b.day('2026-09-16') || {}).completed_override, a.text('sessionDescTap'));
  await tap(a);
  check('...the next goes in it', b.db[P].length===1 && sets(b.db[P][0].performance)==='0x45,0x45' && total(a)==='2 sets · 90 reps today', total(a));
  await undo(a);
  check('...undone', sets(b.db[P][0].performance)==='0x45');
  a = await open(b, '2026-09-16');
  check('...and loaded back', total(a)==='1 set · 45 reps today', total(a));

  // ---- undoing the first set ----
  a = await open(b, '2026-09-17');
  await tap(a); check('First set of another day', b.db[P].length===2, b.db[P].length);
  await undo(a);
  check('Undo: no workout left behind', b.db[P].length===1 && total(a)==='Not done yet today', JSON.stringify(b.db[P]));
  box(a).querySelector('[data-quick-hide]').click(); await wait(60);
  check('x hides it', !box(a));

  // ---- a planned one of just push-ups ----
  b = makeBackend({'2026-09-13': done('Push-ups', light(20)), '2026-09-14': done('Push-ups', {...light(25, 20), exercises: [{...light(25, 20).exercises[0], weight: 10, sets: [{weight:0, reps:25}, {weight:10, reps:20}]}]}), [DAY]: ['strength', 'Push-ups', '', {planned_exercises: mine(1, 30)}]});
  a = await open(b);
  check('Planned today: the box too, with the weight added last time', total(a)==='Not done yet today' && /\+10 lb/.test(box(a).textContent), box(a) && box(a).textContent);
  await tap(a);
  check('The first set goes in it, and it\'s done', b.db[P].length===0 && b.day(DAY).completed_override===true && sets(b.day(DAY).performance)==='10x20', JSON.stringify(b.day(DAY)));
  await undo(a);
  check('Undone: to do again', !b.day(DAY).performance && b.day(DAY).completed_override!==true && total(a)==='Not done yet today' && !a.$('recordBtn').classList.contains('done'), JSON.stringify(b.day(DAY)));
  await tap(a); await tap(a);
  check('...and again, one workout', sets(b.day(DAY).performance)==='10x20,10x20' && b.db[P].length===0);

  // ---- who doesn't get one ----
  const gym = {time: 40, unit:'lb', exercises: [{key:'Bench Press', name:'Bench Press', weight:135, reps:8, sets:[{weight:135, reps:8}], own:true}, ...light(20).exercises]};
  const ofPlan = {time: 40, exercises: light(12, 12).exercises.map(e=> ({...e, own:false}))};
  b = makeBackend({'2026-09-12': done('Gym', gym), '2026-09-13': done('Gym', gym), '2026-09-14': done('Body', ofPlan), [DAY]: done('Body', ofPlan)});
  a = await open(b);
  check('Push-ups in a gym workout or the plan\'s own: no box', !a.doc.querySelector('.quick-add'));
  b = makeBackend({'2026-09-14': done('Push-ups', light(20))});
  a = await open(b);
  check('Done once, another day: not yet', !a.doc.querySelector('.quick-add'));

  // ---- several cards already today, logged from the form (only how many sets, and the reps) ----
  const x = (n, r)=> ({log_date: DAY, session_type:'strength', title:'Push-ups', exercises: mine(1, r), completed:true, performance: n ? light(r) : {exercises: [{key:'Push-Up', name:'Push-Up', setCount:2, reps:r}]}});
  b = makeBackend({[DAY]: done('Push-ups', light(30))}, [x(1, 30), x(0, 25)]);
  a = await open(b, null, {store: {altiro_lang: 'es'}});
  check('Cards already there: one total, in Spanish', total(a)==='4 series · 110 reps hoy' && a.doc.querySelectorAll('.quick-add').length===1, total(a));
  await tap(a);
  check('...the next set goes in the last one', sets(b.db[P][1].performance)==='0x25,0x25,0x25' && total(a)==='5 series · 135 reps hoy' && /serie 5 añadida/.test(a.$('toastMsg').textContent), JSON.stringify(b.db[P][1].performance)+a.$('toastMsg').textContent);

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})();
