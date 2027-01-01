const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Moves done with your own weight that the app has no entry for (Burpees, or anything logged without weight), and a
// circuit ticked a round at a time.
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
  // ---- a workout named after its exercise: no weight comes in from the workout's guess ----
  for(const [title, name] of [['Burpees', 'Burpees'], ['Wrist wrench', 'Wrist wrench'], ['Jumping jacks', 'Jumping Jacks']]){
    const b = makeBackend({[DAY]: planned(title, typedEx(name))}); let a = await open(b); await start(a);
    check(`${title} > ${name}: opens with no weight`, vals(row(a, name), 'weight')===',,', vals(row(a, name), 'weight'));
    await save(a);
    check('...saved without one', sets(b.day(DAY).performance)==='0x10,0x10,0x10', JSON.stringify(b.day(DAY).performance));
    check('...and it gets the Add set box', total(a, name)==='3 sets · 30 reps today', total(a, name));
    await tap(a, name); check('...which adds one', sets(b.day(DAY).performance)==='0x10,0x10,0x10,0x10', sets(b.day(DAY).performance));
    a.dom.window.close();
  }
  // ---- saved with the wrong 135 before: cleared, it stays cleared (its guess in the account too) ----
  const wrong = {time:5, unit:'lb', exercises:[{key:'Burpees', name:'Burpees', weight:135, reps:10, sets:[1,2,3].map(()=> ({weight:135, reps:10})), own:true}]};
  let b = makeBackend({[DAY]: ['strength', 'Burpees', '', {completed_override:true, planned_exercises:[typedEx('Burpees')], performance:wrong}]});
  b.db.progression_targets.push({id:'t1', user_id:'u1', session_key:'strength:Burpees', weight:135, reps:10});
  let a = await open(b);
  a.$('sessionDescTap').click(); await wait(80); a.$('summaryEditBtn').click(); await wait(120);
  let r = row(a, 'Burpees'); check('Edited: its boxes say the weight is optional', !!r && /\+ lb/.test(weightHead(r)), r && weightHead(r));
  type(a, r, 'weight', ['', '', '']); await save(a);
  check('Cleared and saved: no weight', sets(b.day(DAY).performance)==='0x10,0x10,0x10', JSON.stringify(b.day(DAY).performance)); a.dom.window.close();
  a = await open(b); check('...and after opening the app again', total(a, 'Burpees')==='3 sets · 30 reps today' && !/lb/.test(box(a, 'Burpees').textContent), total(a, 'Burpees')); a.dom.window.close();

  // ---- which names are bodyweight ----
  const many = ['Burpee', 'Sit ups', 'Box Jumps', 'V-Ups', 'Walking Lunges', 'Dips', 'Flexiones', 'Saltos de tijera', 'Dumbbell Lunges', 'Cable Crunch', 'Wrist wrench', 'Back Lat Row'];
  b = makeBackend({[DAY]: planned('Mix', ...many.map(n=> typedEx(n, 1)))}); a = await open(b); await start(a);
  check('Known by name, however spelled; not with something to hold', many.map(n=> /\+/.test(weightHead(row(a, n))) ? 1 : 0).join('')==='111111110000', many.map(n=> /\+/.test(weightHead(row(a, n))) ? 1 : 0).join('')); a.dom.window.close();
  // (A weighted one of the user's own keeps its weight.)
  b = makeBackend({[DAY]: planned('Arms', typedEx('Wrist wrench', 2))}); a = await open(b); await start(a); type(a, row(a, 'Wrist wrench'), 'weight', [50, 60]); await save(a);
  check('One of the user\'s own with weight: kept, no box', sets(b.day(DAY).performance)==='50x10,60x10' && !box(a, 'Wrist wrench'), sets(b.day(DAY).performance)); a.dom.window.close();
  // typed another way
  b = makeBackend({[DAY]: planned('Home', typedEx('Burpees', 1))}); a = await open(b); await start(a);
  a.$('logPerfAddExerciseInput').value = 'pushups'; a.$('logPerfAddExerciseBtn').click(); await wait(80);
  check('"pushups" typed is the app\'s Push-Up', !!row(a, 'Push-Up'), [...a.doc.querySelectorAll('#logPerfExercisesList .exercise-log-row')].map(x=> x.dataset.exerciseKey).join()); a.dom.window.close();

  // ---- a circuit, one tap a round ----
  const ss = {superset:'s1'}, circuit = n=> planned('Home circuit', typedEx('Push-Up', n, 5, {...ss, bodyweight:true}), typedEx('Burpee', n, 1, ss), typedEx('Pull-Up', n, 5, {...ss, bodyweight:true}), typedEx('Bodyweight Squat', n, 10, {...ss, bodyweight:true}));
  const all = ()=> ['Push-Up', 'Burpee', 'Pull-Up', 'Bodyweight Squat'].map(k=> ticks(row(a, k))).join(' '), bar = ()=> a.doc.querySelector('[data-round-bar]').textContent.replace(/\s+/g, ' ');
  b = makeBackend({[DAY]: circuit(3)}); a = await open(b); await start(a);
  check('The round, and what is in it', a.doc.querySelectorAll('[data-round-bar]').length===1 && /^Round 1 of 3/.test(bar()) && /5 Push-Up · 1 Burpee · 5 Pull-Up · 10 Bodyweight Squat/.test(bar()), bar());
  await press(a, '[data-round-go]');
  check('One tap: a set of each', all()==='x23 x23 x23 x23' && /^Round 2 of 3/.test(bar()), all()+' '+bar());
  check('...and the rest starts', !a.$('restBar').hidden);
  a.$('toastUndo').click(); await wait(40); check('Undo takes it back', all()==='123 123 123 123' && /^Round 1 of 3/.test(bar()), all());
  row(a, 'Burpee').querySelector('.set-check-dot').click(); await wait(20);
  await press(a, '[data-round-go]'); check('One ticked by hand already: the others join it', all()==='x23 x23 x23 x23', all());
  type(a, row(a, 'Push-Up'), 'reps', [null, 8]); check('Reps changed: the bar says so', /8 Push-Up/.test(bar()), bar());
  await press(a, '[data-round-go]'); await press(a, '[data-round-go]');
  check('All of them done', all()==='xxx xxx xxx xxx' && /^3 rounds done/.test(bar()) && /Another round/.test(bar()) && a.$('restBar').hidden, bar());
  await press(a, '[data-round-go]'); check('Another one: added, done', all()==='xxxx xxxx xxxx xxxx' && /^4 rounds done/.test(bar()), all()+bar());
  a.$('toastUndo').click(); await wait(40); check('...undone: gone', all()==='xxx xxx xxx xxx' && /^3 rounds done/.test(bar()), all());
  await press(a, '[data-round-go]');
  check('Remembered while it is being done', JSON.parse(a.w.localStorage.getItem('altiro_log_draft')).ex.Burpee.done.join()==='true,true,true,true');
  await save(a);
  check('Saved: four sets of each', b.day(DAY).performance.exercises.map(e=> e.sets.map(x=> x.reps).join('-')).join(' ')==='5-8-5-5 1-1-1-1 5-5-5-5 10-10-10-10', JSON.stringify(b.day(DAY).performance.exercises.map(e=> e.sets)));
  a.dom.window.close();
  b = makeBackend({[DAY]: planned('Not linked', typedEx('Push-Up', 2, 5), typedEx('Burpee', 2, 1))}); a = await open(b); await start(a);
  check('Not linked: no round bar', !a.doc.querySelector('[data-round-bar]')); a.$('logPerfCircuitBtn').click(); await wait(80);
  check('"Make it one circuit" brings it', /^Round 1 of 2/.test(bar()), a.doc.querySelector('[data-round-bar]') && bar()); a.dom.window.close();
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
