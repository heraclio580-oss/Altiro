const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// "Exercises per workout" (Adjust): Auto, or 5 to 10 with the core move included; 9 and 10 go with high
// lifting intensity only. And a lifting workout's minutes come from its own sets, not a fixed 45.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const wait = ms=> new Promise(r=> setTimeout(r, ms));

// ---- the plan engine, on its own (see test_plan_engine.js) ----
const src = html.slice(html.indexOf('/* ---------------- plan engine ---------------- */'), html.indexOf('function fmtExercisePrescription(ex){'));
const E = new Function(`
  function ses(type, enT, enD, esT, esD){return {t:type, en:{title:enT, detail:enD}, es:{title:esT, detail:esD}};}
  function dateKey(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  function parseDateKey(key){ const [y,m,d] = key.split('-').map(Number); return new Date(y,m-1,d); }
  const WEEK_MONDAY = new Date(2026,8,28), TODAY_DATE = WEEK_MONDAY;
  let state = {};
  function exerciseProgressionKey(key){ return 'strength:'+key; }
  let asked = 0;
  function getExerciseTarget(){ asked++; return {weight:100, reps:10}; }
  ${src}
  return {asked: ()=> asked, setState: s=> { state = s; }, planWeekFor, plannedSessionFor, exercisesForSession, fitsUser, ARM_MOVEMENTS, LIFT_SET_SECS, OTHER_SET_SECS, SETUP_SECS};
`)();
const AUTO = {beginner:5, intermediate:6, advanced:7};
const base = {focusRatio:4, goal:null, weeklyMiles:null, planStart:'2026-09-28', lang:'en', progression:{}, classes:[], hardRunDay:null, longRunDay:null, exerciseSwaps:{}};
const bad = {count:'', repeat:'', order:'', fits:'', sets:'', time:'', light:'', weights:''};
let looked = 0;
for(const liftSplit of ['auto','full','ppl','bodypart']) for(const days of [[0],[0,3],[0,2,4],[0,1,3,4],[0,1,2,3,4],[0,1,2,3,4,5]])
for(const equipment of ['gym','kettlebells','dumbbells','bodyweight']) for(const level of ['beginner','intermediate','advanced'])
for(const exerciseCount of [5,7,8,10]) for(const intensityIdx of [1,2]){
  E.setState({...base, trainingDays:days, level, intensityIdx, equipment, liftSplit, exerciseCount});
  for(const n of [0,1,3]) days.forEach(d=>{
    const asked = E.asked(), date = new Date(2026, 8, 28+n*7+d), wave = E.planWeekFor(date)[d].wave, p = E.plannedSessionFor(date).p;
    if(E.asked()!==asked) bad.weights = 'asked for weights';
    const list = E.exercisesForSession(p, date);
    const at = `${equipment} ${level} ${p.en.title} ${exerciseCount} int${intensityIdx} wk${n}: ${list.map(e=> e.key+' '+e.sets)}`;
    const want = Math.min(exerciseCount, intensityIdx<2 ? 8 : 10), light = n===3 || wave.pos==='recovery';
    looked++;
    if(light ? list.length>Math.min(want, AUTO[level]) : list.length!==want) bad[light ? 'light' : 'count'] = bad[light ? 'light' : 'count'] || at;
    if(new Set(list.map(e=> e.key)).size!==list.length) bad.repeat = bad.repeat || at;
    const last = list.slice(1).map(e=> e.finisher ? 2 : E.ARM_MOVEMENTS.has(e.movement) ? 1 : 0);
    if(last.some((x, i)=> i && x<last[i-1]) || !list[list.length-1].finisher) bad.order = bad.order || at;
    if(list.some(e=> !E.fitsUser(e.key, equipment, level))) bad.fits = bad.fits || at;
    if(!light && want>=8 && list.slice(1).some(e=> e.sets>3)) bad.sets = bad.sets || at;
    const secs = list.reduce((t, e)=> t + E.SETUP_SECS + (e.pyramid ? e.pyramid.steps.reduce((x, s)=> x + E.LIFT_SET_SECS[s.stage], 0) : e.sets*E.OTHER_SET_SECS), 0);
    if(Math.abs(secs/60 - parseInt(p.en.detail, 10))>2.6) bad.time = bad.time || at+' says '+p.en.detail;
  });
}
check(`Every workout has the number asked for, 8 at most below high intensity (${looked} looked at)`, !bad.count, bad.count);
check('...lighter weeks and recovery days never more than the level\'s own', !bad.light, bad.light);
check('...no exercise twice', !bad.repeat, bad.repeat);
check('...arms after the bigger lifts, core last', !bad.order, bad.order);
check('...all of them ones the user can do', !bad.fits, bad.fits);
check('...3 sets at most after the main lift from 8 up', !bad.sets, bad.sets);
check('...and the minutes are those of its own sets', !bad.time, bad.time);
// (Asking for a lift's weight the first time sets it: done while the app opened, it set the wrong ones.)
check('...worked out without setting any lift\'s starting weight', !bad.weights, bad.weights);

// ---- Adjust ----
function backendFor(o){
  const saved = [];
  function from(table){
    let op = 'select', payload = null;
    const api = {
      select(){ return api; }, eq(){ return api; }, is(){ return api; }, not(){ return api; }, in(){ return api; }, order(){ return api; }, gte(){ return api; }, limit(){ return api; },
      insert(){ op = 'insert'; return api; }, delete(){ op = 'delete'; return api; }, update(p){ op = 'update'; payload = {...p}; return api; }, upsert(p){ op = 'upsert'; payload = p; return api; },
      single(){ return api.maybeSingle(); },
      maybeSingle(){ return Promise.resolve({data: table==='profiles' ? o.profile : null, error:null}); },
      then(res, rej){
        if(table==='profiles' && op==='update'){
          if(o.noColumn && 'exercises_per_workout' in payload) return Promise.resolve({data:null, error:{message:'column does not exist'}}).then(res, rej);
          saved.push(payload);
        }
        return Promise.resolve({data: op==='select' ? [] : null, error:null}).then(res, rej);
      },
    };
    return api;
  }
  return {saved, createClient: ()=> ({ auth: { onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async getSession(){ return {data:{session:{user:{id:'u1', email:'lifter@example.com'}}}}; }, async signOut(){ return {error:null}; } }, from })};
}
async function openApp(profile, x){
  const backend = backendFor({profile: {id:'u1', goal:'strength', training_days:[0,1,3,4], focus_ratio:4, intensity_idx:2, level:'intermediate', equipment:'gym', plan_start:'2026-11-30', plan_start_date:'2026-11-30', ...profile}, ...x});
  const dom = new JSDOM(html, { runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/',
    beforeParse(w){ w.supabase = {createClient: ()=> backend.createClient()}; w.__ALTIRO_TEST_TODAY__ = '2026-12-28'; if(x && x.es) w.localStorage.setItem('altiro_lang', 'es'); } });
  await wait(300);
  const doc = dom.window.document;
  const go = id=> [...doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId===id).click();
  const chip = t=> [...doc.querySelectorAll('#adjCountChips .chip')].find(c=> c.textContent===String(t));
  const rows = ()=> [...doc.querySelectorAll('#sessionCard .ex-nm, #sessionCard .r-exercise-list.card > *')];
  return {doc, go, chip, rows, backend, note: ()=> doc.getElementById('adjCountNote').textContent, picked: ()=> (doc.querySelector('#adjCountChips .sel')||{}).textContent, title: ()=> doc.querySelector('#sessionCard .title').textContent};
}
(async ()=>{
  let a = await openApp({});
  a.go('home'); await wait(20);
  check('Auto: the level\'s 6', a.rows().length>0 && a.doc.querySelectorAll('#sessionCard [data-lift-key]').length>=5, a.title());
  const before = a.title();
  a.go('adjust'); await wait(20);
  check('Adjust: Auto and 5 to 10, Auto picked', [...a.doc.querySelectorAll('#adjCountChips .chip')].map(c=> c.textContent).join()==='Auto,5,6,7,8,9,10' && a.picked()==='Auto', a.picked());
  check('...and what Auto gives', /^Auto: 6 for your level, core included\. About 70 min\.$/.test(a.note()), a.note());
  a.chip(10).click();
  check('10: its length, and what stays short', a.picked()==='10' && /^10 exercises, core included\. About 85 min\. 3 sets each, after your main lift\. Lighter weeks/.test(a.note()), a.note());
  a.doc.querySelectorAll('#adjIntensityTabs > *')[1].click(); await wait(5);
  check('Down to moderate: 8, and 9 and 10 can\'t be picked', a.picked()==='8' && a.chip(9).disabled && a.chip(10).disabled && !a.chip(8).disabled && /9 and 10 go with high/.test(a.note()), a.picked()+' '+a.note());
  a.doc.querySelectorAll('#adjIntensityTabs > *')[2].click(); await wait(5);
  check('Back to high: 10 again', a.picked()==='10', a.picked());
  a.doc.getElementById('applyAdjust').click(); await wait(40);
  const p = a.backend.saved[a.backend.saved.length-1];
  check('Applied: saved to the account', p && p.exercises_per_workout===10, JSON.stringify(p && p.exercises_per_workout));
  a.go('home'); await wait(20);
  check('...and today\'s workout is longer', parseInt(a.title().split(', ')[1], 10) > parseInt(before.split(', ')[1], 10), before+' -> '+a.title());

  a = await openApp({exercises_per_workout:9});
  a.go('adjust'); await wait(20);
  check('Still there the next time the app opens', a.picked()==='9', a.picked());
  a = await openApp({}, {noColumn:true});
  a.go('adjust'); await wait(20); a.chip(8).click(); a.doc.getElementById('applyAdjust').click(); await wait(60);
  const q = Object.assign({}, ...a.backend.saved); // (each save sends what changed: this is what the account has)
  check('Before the new column exists, the rest still saves', q && !('exercises_per_workout' in q) && q.lift_split==='auto', JSON.stringify(q));
  a = await openApp({focus_ratio:0, weekly_miles:20});
  a.go('adjust'); await wait(20);
  check('Running only: not asked', a.doc.getElementById('adjCountSection').hidden);
  a = await openApp({}, {es:true});
  a.go('adjust'); await wait(20); a.chip(10).click();
  check('In Spanish', /^10 ejercicios, con el de core\. Unos 85 min\. 3 series/.test(a.note()), a.note());
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e=>{ console.log('TEST THREW:', e.stack || e); process.exit(1); });
