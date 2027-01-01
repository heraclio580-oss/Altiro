const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Every set can be corrected or taken off: on Today's "Add set" box (each of today's sets is there, with its ×), and
// in the workout sheet (× on each set, not only the last one with −), doing a workout or editing a finished one.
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

const chips = a=> box(a) ? [...box(a).querySelectorAll('[data-quick-set]')].map(x=> x.value).join() : 'no box';
const del = async (a, i)=>{ box(a).querySelector(`[data-quick-del="${i}"]`).click(); await wait(120); };
const change = async (a, i, v)=>{ const x = box(a).querySelector(`[data-quick-set="${i}"]`); x.value = v; x.dispatchEvent(new a.w.Event('change', {bubbles:true})); await wait(20); };
const toast = a=> a.$('toastMsg').textContent;
const cut = async (r, i)=>{ r.querySelectorAll('[data-set-x]')[i].click(); await wait(30); };
const ticks = r=> [...r.querySelectorAll('.set-check-dot')].map(d=> d.classList.contains('checked') ? 'x' : d.textContent).join('');

(async () => {
  // ---- Today's box ----
  let b = makeBackend({[DAY]: done('Push-ups', light(30, 40, 50))});
  let a = await open(b);
  check("Today's sets are in the box", chips(a)==='30,40,50' && total(a)==='3 sets · 120 reps today', chips(a));
  await del(a, 1);
  check('One in the middle taken off: saved, the rest stay', sets(b.day(DAY).performance)==='0x30,0x50' && chips(a)==='30,50' && total(a)==='2 sets · 80 reps today' && /Set 2 removed/.test(toast(a)), chips(a)+toast(a));
  await undo(a);
  check('...Undo puts it back where it was', sets(b.day(DAY).performance)==='0x30,0x40,0x50' && chips(a)==='30,40,50', chips(a));
  await change(a, 2, '45');
  check('A number changed: saved, with the new total', sets(b.day(DAY).performance)==='0x30,0x40,0x45' && total(a)==='3 sets · 115 reps today' && /Set 3 is now 45 reps/.test(toast(a)), total(a)+toast(a));
  await tap(a);
  check('...the tap on Add set that ended the typing still counts', chips(a)==='30,40,45,50', chips(a));
  await wait(450); check('...and it is drawn right', chips(a)==='30,40,45,50' && total(a)==='4 sets · 165 reps today', chips(a));
  await change(a, 0, ''); check('Left empty: back to what it was', chips(a)==='30,40,45,50' && b.day(DAY).performance.exercises[0].sets.length===4);
  await change(a, 0, '35'); await undo(a); check('A change undone', sets(b.day(DAY).performance)==='0x30,0x40,0x45,0x50' && chips(a)==='30,40,45,50', chips(a));
  a.dom.window.close();

  // ---- the last one: the day's own workout is there to do again ----
  b = makeBackend({[DAY]: done('Push-ups', light(50))}); a = await open(b);
  await del(a, 0);
  check("The day's own workout, its only set off: not done any more, still there", !b.day(DAY).performance && b.day(DAY).completed_override!==true && !a.$('recordBtn').classList.contains('done') && /Push-ups/.test(a.$('sessionDescTap').textContent), JSON.stringify(b.day(DAY)));
  await undo(a); check('...and Undo: done again', sets(b.day(DAY).performance)==='0x50' && b.day(DAY).completed_override===true && a.$('recordBtn').classList.contains('done') && chips(a)==='50', chips(a));
  a.dom.window.close();
  // one made by "Add set" goes with its last set
  b = makeBackend({'2026-09-13': done('Push-ups', light(30, 30)), '2026-09-14': done('Push-ups', light(30, 30))}); a = await open(b);
  await tap(a); check('A first set by mistake', b.db[P].length===1 && chips(a)==='30', chips(a));
  await del(a, 0); check('...taken off: no workout left on the day', total(a)==='Not done yet today' && !a.$('toastUndo').hidden, total(a)+toast(a));
  await undo(a); check('...Undo brings it back', chips(a)==='30' && b.db[P].length===1, chips(a));
  await del(a, 0); await wait(5600); check('...gone for good after the Undo time', b.db[P].length===0 && total(a)==='Not done yet today', JSON.stringify(b.db[P]));
  a.dom.window.close();

  // ---- an added workout, and with weight; two moves in one workout ----
  b = makeBackend({}, [{log_date:DAY, session_type:'strength', title:'Push-ups', detail:'', exercises:mine(1, 20), completed:true, performance:{time:5, unit:'lb', exercises:[{key:'Push-Up', name:'Push-Up', bodyweight:true, setCount:1, reps:20, weight:10, sets:[{weight:10, reps:20}], own:true}]}}]);
  a = await open(b);
  check('The weight added is shown with the set', /\+10 lb/.test(box(a).querySelector('.qa-set').textContent), box(a).querySelector('.qa-set').textContent);
  await del(a, 0); check("An added workout's only set off: kept, not done", b.db[P].length===1 && b.db[P][0].completed===false && !b.db[P][0].performance, JSON.stringify(b.db[P]));
  await undo(a); check('...Undo', b.db[P][0].completed===true && sets(b.db[P][0].performance)==='10x20'); a.dom.window.close();
  const two = light(30); two.exercises.push({...light(12).exercises[0], key:'Pull-Up', name:'Pull-Up'});
  b = makeBackend({[DAY]: done('Calisthenics', two, [...mine(1, 30), {...mine(1, 12)[0], key:'Pull-Up', name:'Pull-Up', en:'Pull-Up'}])}); a = await open(b);
  await del(a, 0); check('The only set of one of two moves off: the other stays, the workout done', b.day(DAY).performance.exercises.map(e=> e.key).join()==='Pull-Up' && b.day(DAY).completed_override===true && !!box(a, 'Pull-Up'), JSON.stringify(b.day(DAY).performance));
  a.dom.window.close();

  // ---- the workout sheet ----
  const lift = (sets, more)=> [{key:'Bench Press', name:'Bench Press', en:'Bench Press', es:'Press de banca', sets, reps:10, planUnit:'lb', plan:[[50,10],[60,8],[70,6],[80,4]].slice(0, sets).map(([weight, reps])=> ({weight, reps})), ...more}];
  b = makeBackend({[DAY]: ['strength', 'Chest', '', {planned_exercises: lift(4)}]}); a = await open(b); await start(a);
  let r = row(a, 'Bench Press');
  check('Each set has its x', r.querySelectorAll('[data-set-x]').length===4 && r.classList.contains('many-sets'));
  r.querySelectorAll('.set-check-dot')[2].click(); await wait(20);
  await cut(r, 1);
  check('The second of four off: the others keep their numbers and ticks', vals(r, 'weight')==='50,70,80' && vals(r, 'reps')==='10,6,4' && ticks(r)==='1x3' && /Set 2 removed/.test(toast(a)), vals(r, 'weight')+' '+ticks(r));
  r.querySelectorAll('.set-check-dot')[2].click(); await wait(20);
  check('...and the ticks still go on the right set', ticks(r)==='1xx', ticks(r));
  await undo(a);
  check('Undo puts it back in its place', vals(r, 'weight')==='50,60,70,80' && vals(r, 'reps')==='10,8,6,4' && ticks(r)==='12xx', vals(r, 'weight')+' '+ticks(r));
  r.querySelectorAll('.set-check-dot')[1].click(); await wait(20); check('...and its tick works', ticks(r)==='1xxx', ticks(r));
  await cut(r, 0); await cut(r, 0); await cut(r, 0);
  check('Down to one: no x, and − keeps it', vals(r, 'weight')==='80' && !r.classList.contains('many-sets') && (step(r, -1), vals(r, 'weight')==='80') && /at least one set/.test(toast(a)), vals(r, 'weight'));
  step(r, 1); await wait(20); check('+ adds one again, with its x', vals(r, 'reps')==='4,4' && r.querySelectorAll('[data-set-x]').length===2 && r.classList.contains('many-sets'));
  a.dom.window.close();

  // (Closed mid-workout after taking one off: it stays off.)
  const kept = {}; b = makeBackend({[DAY]: ['strength', 'Chest', '', {planned_exercises: lift(3)}]}); a = await open(b); await start(a); await cut(row(a, 'Bench Press'), 0);
  kept.altiro_log_draft = a.w.localStorage.getItem('altiro_log_draft');
  check('The workout being done remembers it', JSON.parse(kept.altiro_log_draft).ex['Bench Press'].sets.map(x=> x.weight).join()==='60,70', kept.altiro_log_draft); await save(a); await wait(200);
  check('...and it is saved without that set', b.day(DAY).performance && sets(b.day(DAY).performance)==='60x8,70x6', JSON.stringify(b.day(DAY).performance)); a.dom.window.close();

  // ---- a hold ----
  b = makeBackend({[DAY]: ['strength', 'Core', '', {planned_exercises: [{key:'Plank', name:'Plank', en:'Plank', es:'Plancha', hold:true, bodyweight:true, sets:3, planUnit:'lb', plan:[30,45,60].map(sec=> ({weight:0, sec}))}]}]}); a = await open(b); await start(a);
  r = row(a, 'Plank'); const was = vals(r, 'hold'); await cut(r, 1);
  check('A hold: one in the middle off, and back', was==='0:30,0:45,1:00' && vals(r, 'hold')==='0:30,1:00' && (await undo(a), vals(r, 'hold')===was), was+' '+vals(r, 'hold'));
  a.dom.window.close();
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
