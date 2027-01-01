const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// An added workout saved by mistake (or not done after all) can be marked not done the same day: its green
// "Completed", on Home and in the day's page, takes it back, with Undo. What was logged stays with it, filled in
// when it's started again, but it isn't counted or used as anybody's last time. And a workout closed with the X
// waits for Resume: opening the app again opens it only if the app closed with its sheet open.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const TODAY = '2026-09-18';
const sets = (weight, reps, n)=> Array.from({length: n}, ()=> ({weight, reps}));
const arms = (curl, push, at)=> ({time: 30, notes: '', loggedAt: at, exercises: [
  {key:'Hammer Curl', name:'Hammer Curl', own: true, weight: curl, reps: 12, sets: sets(curl, 12, 2)},
  {key:'Push-Up', name:'Push-Up', own: true, bodyweight: true, setCount: 1, reps: 30, sets: sets(0, 30, 1)}]});
const armsList = [{key:'Hammer Curl', name:'Hammer Curl', sets:2, reps:12}, {key:'Push-Up', name:'Push-Up', sets:1, reps:30, bodyweight:true}];
function makeBackend(){
  const upper = [{key:'Bench Press', name:'Bench Press', sets:3, reps:8}];
  const logRows = [{id:'l1', user_id:'u1', log_date:TODAY, completed_override:null, planned_type:'strength', planned_title:'Upper', planned_detail:'45 min', planned_exercises:upper, manual_entries:[]}];
  const extraRows = [
    {id:70, user_id:'u1', log_date:'2026-09-11', session_type:'strength', title:'Arms', detail:'30 min', exercises:armsList, completed:true, performance:arms(30, 0, 1)},
    {id:77, user_id:'u1', log_date:TODAY, session_type:'strength', title:'Arms', detail:'30 min', exercises:armsList, completed:true, performance:arms(95, 0, 2)},
    {id:78, user_id:'u1', log_date:TODAY, session_type:'run', title:'Evening run', detail:'3 mi', completed:true, actual_distance:3, performance:null},
  ];
  const progression = [{user_id:'u1', session_type:'strength', title:'Arms\u203aHammer Curl', target:{weight:95, reps:12, sets:sets(95, 12, 2)}}];
  const from = table=>{
    let op = 'select', patch = null;
    const f = {};
    const rows = ()=> (table==='workout_logs' ? logRows : table==='planned_workouts' ? extraRows : []).filter(r=> Object.entries(f).every(([k, v])=> r[k]===undefined || String(r[k])===String(v)));
    const api = {
      select(){ return api; }, eq(c, v){ f[c] = v; return api; }, is(){ return api; }, order(){ return api; }, gte(){ return api; }, in(){ return api; }, limit(){ return api; },
      insert(){ op = 'insert'; return api; }, delete(){ op = 'delete'; return api; }, update(x){ op = 'update'; patch = x; return api; }, upsert(){ op = 'upsert'; return api; }, single(){ return api.maybeSingle(); },
      maybeSingle(){
        if(table==='workout_logs') return Promise.resolve({data: rows()[0] || null, error:null});
        return Promise.resolve({data: table==='profiles' ? {id:'u1', training_days:[0,2,4], focus_ratio:4, intensity_idx:1, level:'intermediate', equipment:'gym', plan_start:'2026-09-07', total_distance:10} : null, error:null});
      },
      then(res, rej){
        if(op==='update' && table==='planned_workouts') rows().forEach(r=> Object.assign(r, patch));
        return Promise.resolve({data: op==='select' ? JSON.parse(JSON.stringify(rows())) : null, error:null}).then(res, rej);
      },
    };
    return api;
  };
  return {extraRows, client: {auth: { onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async getSession(){ return {data:{session:{user:{id:'u1', email:'lifter@example.com'}}}}; }, async signOut(){ return {error:null}; } }, from}};
}
async function openApp(kept, lang, backend = makeBackend()){
  const dom = new JSDOM(html, {runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/', beforeParse(w){
    w.supabase = {createClient: ()=> backend.client};
    w.__ALTIRO_TEST_TODAY__ = TODAY;
    Object.entries(kept || {}).forEach(([k, v])=> w.localStorage.setItem(k, v));
    if(lang) w.localStorage.setItem('altiro_lang', lang);
  }});
  await wait(350);
  const w = dom.window, doc = w.document;
  return {w, doc, backend,
    home: title=> [...doc.querySelectorAll('#homeExtraWorkoutsWrap [data-extra-id]')].find(r=> r.querySelector('.n').textContent===title),
    day: title=> [...doc.querySelectorAll('#dayDetailExtraWorkouts [data-extra-id]')].find(r=> r.textContent.includes(title)),
    row: id=> backend.extraRows.find(r=> r.id===id),
    sheetOpen: ()=> !doc.getElementById('logPerfOverlay').hidden,
    box: key=> [...doc.querySelectorAll('#logPerfExercisesList .exercise-log-row')].find(r=> r.getAttribute('data-exercise-key')===key),
    kept: ()=>{ const o = {}; for(let i=0; i<w.localStorage.length; i++){ const k = w.localStorage.key(i); o[k] = w.localStorage.getItem(k); } return o; },
  };
}
(async () => {
  let app = await openApp();
  let {doc} = app;
  const undone = el=> el && el.querySelector('[data-undone-extra]');

  // ---- On Home ----
  check('Home: an added workout done today has Completed to tap', !!undone(app.home('Arms')) && /Completed/.test(undone(app.home('Arms')).textContent), app.home('Arms') && app.home('Arms').textContent);
  undone(app.home('Arms')).click();
  await wait(40);
  check('A tap marks it not done: Start Workout is back', !undone(app.home('Arms')) && !!app.home('Arms').querySelector('[data-start-extra]'));
  check('...without opening it', !app.sheetOpen() && !doc.getElementById('screen-home').hidden);
  check('...saved to the account, with what was logged still there', app.row(77).completed===false && app.row(77).performance.exercises[0].weight===95, JSON.stringify(app.row(77)).slice(0, 200));
  check('...and its card shows the sets that were logged', /2 x 12 · 95 lb/.test(app.home('Arms').textContent) && /1 x 30(?! ·)/.test(app.home('Arms').textContent), app.home('Arms').textContent);
  check('...and it says so, with Undo', /Marked as not done/.test(doc.getElementById('toast').textContent) && !doc.getElementById('toastUndo').hidden);
  doc.getElementById('toastUndo').click();
  await wait(40);
  check('Undo: done again, as it was', !!undone(app.home('Arms')) && app.row(77).completed===true && !app.row(77).exercises.some(e=> e.plan), JSON.stringify(app.row(77).exercises));

  // ---- A run's distance goes and comes back with it ----
  undone(app.home('Evening run')).click();
  await wait(40);
  check('A run marked not done: its miles go', app.row(78).completed===false && app.row(78).actual_distance===null, app.row(78).actual_distance);
  doc.getElementById('toastUndo').click();
  await wait(40);
  check('...and come back with Undo', app.row(78).completed===true && app.row(78).actual_distance===3, app.row(78).actual_distance);

  // ---- On the day's page ----
  doc.querySelector(`#weekStrip .day-cell[data-date="${TODAY}"]`).click();
  await wait(40);
  check('The day\'s page has it too', !!undone(app.day('Arms')));
  undone(app.day('Arms')).click();
  await wait(40);
  check('...and a tap marks it not done there', !undone(app.day('Arms')) && !!app.day('Arms').querySelector('[data-start-extra]') && app.row(77).completed===false);
  doc.getElementById('closeDayDetail').click();
  await wait(20);

  // ---- Started again: filled in, nothing ticked ----
  app.home('Arms').querySelector('[data-start-extra]').click();
  await wait(950);
  const w0 = app.box('Hammer Curl') && app.box('Hammer Curl').querySelector('[data-field="weight"]').value;
  check('Started again: what was logged is filled in', app.sheetOpen() && w0==='95', w0);
  check('...with no set ticked', !doc.querySelector('#logPerfExercisesList .set-check-dot.checked'));
  const push = app.box('Push-Up'), pw = push.querySelector('[data-field="weight"]').value, pr = push.querySelector('[data-field="reps"]').value;
  check('...and push-ups with no weight stay with no weight', (pw==='' || pw==='0') && pr==='30', `${pw} x ${pr}`);

  // ---- The X: not now ----
  doc.getElementById('closeLogPerf').click();
  await wait(20);
  let kept = app.kept();
  const at = JSON.parse(kept.altiro_workout_start).at;
  app.w.close();
  app = await openApp(kept, null, app.backend); doc = app.doc;
  check('Closed with the X: opening the app stays on Home', !app.sheetOpen() && !doc.getElementById('screen-home').hidden);
  check('...with Resume workout and its clock', /^Resume workout · \d+:\d\d$/.test(doc.getElementById('recordLabel').textContent.replace(/\s+/g, ' ').trim()) && JSON.parse(app.kept().altiro_workout_start).at===at, doc.getElementById('recordLabel').textContent);
  check('...its card still shows the sets that were logged', /2 x 12 · 95 lb/.test(app.home('Arms').textContent), app.home('Arms').textContent);
  doc.getElementById('recordBtn').click();
  await wait(950);
  check('Resume opens it', app.sheetOpen() && !!app.box('Hammer Curl'));
  kept = app.kept();
  app.w.close();
  app = await openApp(kept, null, app.backend);
  check('The app closed with it open: it opens again by itself', app.sheetOpen() && !!app.box('Hammer Curl'));
  app.w.close();

  // ---- Not anybody's last time ----
  const b = makeBackend();
  b.extraRows.find(r=> r.id===77).completed = false;
  b.extraRows.push({id:79, user_id:'u1', log_date:TODAY, session_type:'strength', title:'Arms', detail:'30 min', exercises:armsList, completed:false, performance:null});
  app = await openApp({}, null, b);
  const starts = [...app.doc.querySelectorAll('[data-start-extra]')];
  starts[starts.length-1].click();
  await wait(950);
  const w1 = app.box('Hammer Curl') && app.box('Hammer Curl').querySelector('[data-field="weight"]').value;
  check('Another one like it starts from the last one done (30), not the one not done (95)', w1==='30', w1);
  app.w.close();

  // ---- In Spanish ----
  app = await openApp({}, 'es');
  app.home('Arms').querySelector('[data-undone-extra]').click();
  await wait(40);
  check('In Spanish', /Marcado como no hecho/.test(app.doc.getElementById('toast').textContent), app.doc.getElementById('toast').textContent);

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
