const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Pounds or kilograms: one setting for every weight in the app, switched from the workout (above its
// exercises), from Progress (beside the body weight) or in Settings. Switching converts what's there --
// past workouts (to a tenth, marked with their unit, and saved), each lift's next numbers (to plate
// steps), the weight from setup and what's typed into a workout under way -- and the profile keeps it.
// A new user starts in kilograms when the app is in Spanish or set to kilometers.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }

const squat = sets => ({key:'Back Squat', name:'Back Squat', weight:sets[sets.length-1][0], reps:sets[sets.length-1][1], sets:sets.map(([weight,reps])=>({weight,reps}))});
const logRows = [
  {id:'a', user_id:'u1', log_date:'2026-06-01', completed_override:true, manual_entries:[], performance:{exercises:[squat([[135,10],[155,8],[175,5]])]}},
  {id:'c', user_id:'u1', log_date:'2026-09-14', completed_override:true, manual_entries:[], performance:{exercises:[squat([[155,10],[185,5],[205,3]]),
    {key:'Push-Up', name:'Push-Up', bodyweight:true, setCount:3, reps:12}]}},
  {id:'r', user_id:'u1', log_date:'2026-09-15', completed_override:true, manual_entries:[], performance:{distance:3, time:28}},
];
const extraRows = [
  {id:'x1', user_id:'u1', log_date:'2026-09-16', session_type:'strength', title:'Chest Day', detail:'', completed:true,
   performance:{exercises:[{key:'Bench Press', name:'Bench Press', weight:155, reps:5, sets:[{weight:135,reps:8},{weight:155,reps:5}]}]}},
];
const targetRows = [
  {session_key:'strength:Bench Press', weight:155, reps:5},
  {session_key:'strength:Chest Day \u203a Cable Fly', weight:15, reps:12, sets:[{weight:15, reps:12}, {weight:15, reps:10}]},
  {session_key:'run:Easy Run', pace_min:9.5},
];
const bwRows = [{log_date:'2026-09-01', weight:180, unit:'lb'}, {log_date:'2026-09-15', weight:176, unit:'lb'}];
function makeBackend(){
  const writes = [];
  function from(table){
    let op = 'select', payload = null;
    const api = {
      select(){ return api; }, eq(){ return api; }, is(){ return api; }, order(){ return api; }, gte(){ return api; }, not(){ return api; }, limit(){ return api; },
      insert(p){ op = 'insert'; payload = p; return api; }, delete(){ op = 'delete'; return api; }, update(p){ op = 'update'; payload = p; return api; }, upsert(p){ op = 'upsert'; payload = p; return api; },
      maybeSingle(){
        return Promise.resolve({data: table==='profiles' ? {id:'u1', training_days:[0,2,4], focus_ratio:4, intensity_idx:1, level:'intermediate', equipment:'gym', plan_start:'2026-05-25', weight:180, weight_unit:'lb', created_at:'2026-05-25T10:00:00Z'}
          : table==='workout_logs' ? {id:'today'} : null, error:null});
      },
      single(){ return api.maybeSingle(); },
      then(res, rej){
        if(op!=='select' && op!=='delete') writes.push({table, op, payload});
        const data = op==='select' ? (table==='workout_logs' ? logRows : table==='planned_workouts' ? extraRows : table==='progression_targets' ? targetRows : table==='body_weights' ? bwRows : []) : op==='insert' ? {id:'new'} : null;
        return Promise.resolve({data, error:null}).then(res, rej);
      },
    };
    return api;
  }
  return { writes, createClient: () => ({
    auth: {
      onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; },
      async getSession(){ return {data:{session:{user:{id:'u1', email:'lifter@example.com'}}}}; },
      async signOut(){ return {error:null}; },
    },
    from,
  })};
}

let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }

(async () => {
  const backend = makeBackend();
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/',
    beforeParse(w){ w.supabase = { createClient: () => backend.createClient() }; w.__ALTIRO_TEST_TODAY__ = '2026-09-18'; } });
  await wait(300);
  const w = dom.window, doc = w.document;
  const go = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
  const txt = el => (typeof el==='string' ? doc.getElementById(el) : el).textContent.replace(/\s+/g,' ').trim();
  const active = sel => { const b = doc.querySelector(sel + ' .lang-btn.active'); return b && b.getAttribute('data-wunit'); };
  const set = (el, v)=>{ el.value = v; el.dispatchEvent(new w.Event('input', {bubbles:true})); };

  // ---- Progress, in pounds ----
  go('progress'); await wait(40);
  check('Progress: an LB | KG switch beside the body weight, on LB', active('#bwUnitToggle')==='lb');
  check('...the body weight in lb (176 lb, −4 lb since Sep 1)', /176\s*lb/.test(txt('bwSummary')) && /−4 lb/.test(txt('bwSummary')), txt('bwSummary'));
  const sqSub = () => txt([...doc.querySelectorAll('#liftProgress .lift-row')].find(r=> /Back Squat/.test(r.textContent)).querySelector('.lr-sub'));
  check('...the squat\'s est. max in lb (226 lb)', /226 lb/.test(sqSub()), sqSub());

  // ---- Switching to kg on Progress ----
  backend.writes.length = 0;
  doc.querySelector('#bwUnitToggle [data-wunit="kg"]').click(); await wait(60);
  check('Tapping KG: the switch moves to KG', active('#bwUnitToggle')==='kg');
  check('...says so', /Weights now in kg/.test(txt('toastMsg')), txt('toastMsg'));
  check('...the weigh-ins show in kg (176 lb -> 79.8 kg, −1.8 kg), the box asks for kg', /79\.8\s*kg/.test(txt('bwSummary')) && /−1\.8 kg/.test(txt('bwSummary')) && doc.getElementById('bwInput').placeholder==='kg' && /79\.8 kg/.test(txt('bwList')), txt('bwSummary') + ' / ' + txt('bwList'));
  check('...the squat\'s est. max in kg (205 lb × 3 -> 93 kg × 3 -> 102 kg)', /102 kg/.test(sqSub()), sqSub());
  const prof = backend.writes.filter(x=> x.table==='profiles').pop();
  check('...the profile keeps kg, and the weight from setup converted (180 lb -> 81.6 kg)', prof && prof.payload.weight_unit==='kg' && prof.payload.weight===81.6, prof && JSON.stringify({u: prof.payload.weight_unit, w: prof.payload.weight}));
  const perfs = backend.writes.filter(x=> x.table==='workout_logs' && x.payload && x.payload.performance).map(x=> x.payload.performance);
  const sq = perfs.find(p=> p.exercises && p.exercises[0].sets[2].reps===3);
  check('...past workouts are converted to a tenth and say they\'re in kg (135, 155, 175 lb -> 61.2, 70.3, 79.4 kg)', perfs.length===2 && perfs.every(p=> p.unit==='kg') && JSON.stringify(perfs.find(p=> p.exercises[0].sets[0].reps===10 && p!==sq).exercises[0].sets.map(s=> s.weight))==='[61.2,70.3,79.4]', JSON.stringify(perfs));
  check('...a lift\'s top weight too (205 lb -> 93 kg); a bodyweight move and a run are left alone', sq && sq.exercises[0].weight===93 && sq.exercises[1].weight===undefined && perfs.every(p=> p.distance===undefined), JSON.stringify(sq));
  const extra = backend.writes.filter(x=> x.table==='planned_workouts' && x.payload && x.payload.performance).map(x=> x.payload.performance)[0];
  check('...an additional workout\'s too', extra && extra.unit==='kg' && extra.exercises[0].weight===70.3 && extra.exercises[0].sets[0].weight===61.2, JSON.stringify(extra));
  const targets = backend.writes.filter(x=> x.table==='progression_targets').map(x=> x.payload);
  const tgt = k => targets.find(t=> t.session_key===k);
  check('...each lift\'s next numbers go to plate steps (155 lb -> 70 kg; 15 lb -> 7 kg, every set)', tgt('strength:Bench Press') && tgt('strength:Bench Press').weight===70 && tgt('strength:Chest Day \u203a Cable Fly').weight===7 && JSON.stringify(tgt('strength:Chest Day \u203a Cable Fly').sets)==='[{"weight":7,"reps":12},{"weight":7,"reps":10}]', JSON.stringify(targets));
  check('...a run\'s pace isn\'t touched', !tgt('run:Easy Run'));
  check('...weigh-ins keep the unit they were logged in (nothing re-saved)', !backend.writes.some(x=> x.table==='body_weights'));

  // A weigh-in now goes in as kg.
  set(doc.getElementById('bwInput'), '79'); doc.getElementById('bwLogBtn').click(); await wait(30);
  const bw = backend.writes.filter(x=> x.table==='body_weights').pop();
  check('A weigh-in typed now is kept in kg', bw && bw.payload.weight===79 && bw.payload.unit==='kg', bw && JSON.stringify(bw.payload));

  // ---- Settings ----
  check('Settings has the same switch, on KG', active('#weightUnitToggle')==='kg');
  check('...with a note on what it does', /Pounds or kilograms, for lifting and body weight/.test(txt(doc.querySelector('[data-i18n="weightUnitNote"]'))));

  // ---- Switching back: what was logged comes back to the same numbers ----
  backend.writes.length = 0;
  doc.querySelector('#weightUnitToggle [data-wunit="lb"]').click(); await wait(60);
  const back = backend.writes.filter(x=> x.table==='workout_logs' && x.payload && x.payload.performance).map(x=> x.payload.performance);
  check('Back to LB: past workouts are back to 135, 155, 175 lb and 205 lb (no drift)', back.length===2 && back.every(p=> p.unit==='lb') && back.some(p=> JSON.stringify(p.exercises[0].sets.map(s=> s.weight))==='[135,155,175]') && back.some(p=> p.exercises[0].weight===205), JSON.stringify(back));
  check('...the weigh-ins show in lb again (the 79 kg one as 174.2 lb)', /174\.2\s*lb/.test(txt('bwSummary')), txt('bwSummary'));
  check('...every switch agrees (LB)', active('#bwUnitToggle')==='lb' && active('#weightUnitToggle')==='lb');

  // ---- The workout ----
  go('home'); await wait(30);
  doc.getElementById('recordBtn').click(); await wait(400);
  const firstWeight = () => doc.querySelector('#logPerfExercisesList .set-log-row [data-field="weight"]');
  check('The workout has the switch above its exercises, on LB', !doc.getElementById('logPerfUnitRow').hidden && active('#logPerfUnitRow')==='lb' && /Weights in/.test(txt('logPerfUnitRow')), txt('logPerfUnitRow'));
  check('...each lift\'s sets say lb', !!firstWeight() && txt(doc.querySelector('#logPerfExercisesList .set-log-head span'))==='lb');
  set(firstWeight(), '135');
  const key = doc.querySelector('#logPerfExercisesList .exercise-log-row').getAttribute('data-exercise-key');
  doc.querySelector('#logPerfUnitRow [data-wunit="kg"]').click(); await wait(80);
  check('Tapping KG mid-workout: still open, what was typed converts to the nearest plate step (135 lb = 61.2 kg -> 60 kg)', !doc.getElementById('logPerfOverlay').hidden && firstWeight().value==='60' && doc.querySelector('#logPerfExercisesList .exercise-log-row').getAttribute('data-exercise-key')===key, firstWeight() && firstWeight().value);
  check('...the sets say kg, and the switch is on KG', txt(doc.querySelector('#logPerfExercisesList .set-log-head span'))==='kg' && firstWeight().placeholder==='kg' && active('#logPerfUnitRow')==='kg');
  backend.writes.length = 0;
  doc.getElementById('saveLogPerf') ? doc.getElementById('saveLogPerf').click() : null;
  await wait(100);
  const saved = backend.writes.filter(x=> x.table==='workout_logs' && x.payload && x.payload.performance).map(x=> x.payload.performance).pop();
  check('The workout saved says it\'s in kg, with the 60 kg set in it', saved && saved.unit==='kg' && saved.exercises[0].sets[0].weight===60, saved && JSON.stringify(saved).slice(0, 300));

  // ---- A new user in Spanish starts in kg ----
  const dom2 = new JSDOM(html, {runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/Altiro/', beforeParse(w){ w.__ALTIRO_TEST_TODAY__ = '2026-09-18'; }});
  await wait(120);
  const doc2 = dom2.window.document;
  check('A new user in English starts in lb', doc2.querySelector('#weightUnitToggle .lang-btn.active').getAttribute('data-wunit')==='lb' && doc2.querySelector('.unit-btn.sel').getAttribute('data-unit')==='lb');
  doc2.querySelector('.lang-btn[data-lang="es"]').click(); await wait(30);
  check('...in Spanish, kg (Settings and the body weight question in Create your plan)', doc2.querySelector('#weightUnitToggle .lang-btn.active').getAttribute('data-wunit')==='kg' && doc2.querySelector('.unit-btn.sel').getAttribute('data-unit')==='kg');
  check('...the Spanish note', /Libras o kilogramos/.test(doc2.querySelector('[data-i18n="weightUnitNote"]').textContent));
  doc2.querySelector('.lang-btn[data-lang="en"]').click(); await wait(30);
  doc2.querySelector('.lang-btn[data-dist="km"]').click(); await wait(30);
  check('...in English with kilometers, kg', doc2.querySelector('#weightUnitToggle .lang-btn.active').getAttribute('data-wunit')==='kg');
  doc2.querySelector('.unit-btn[data-unit="lb"]').click(); await wait(30);
  doc2.querySelector('.lang-btn[data-lang="es"]').click(); await wait(30);
  check('...once picked by hand (LB), it stays, whatever the language', doc2.querySelector('#weightUnitToggle .lang-btn.active').getAttribute('data-wunit')==='lb' && doc2.querySelector('.unit-btn.sel').getAttribute('data-unit')==='lb');

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})();
