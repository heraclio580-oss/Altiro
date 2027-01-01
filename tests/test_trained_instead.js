const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// A day with its planned workout not done and another one done: the day is done (Today's strip, Plan, Calendar, the
// week's ring), like the streak already counted it, and the planned one just says "Not done" and can still be moved.
// "Missed" is a day with nothing done. Today's planned workout stays open. A short stretch doesn't count.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const TODAY = '2026-09-18';
const lift = (key)=> [{key, name:key, sets:3, reps:10}];
const logRow = (d, title, more)=> ({id:'l'+d, user_id:'u1', log_date:d, completed_override:null, planned_type:'strength', planned_title:title, planned_detail:'45 min', planned_exercises:lift('Bench Press'), manual_entries:[], ...more});
function makeBackend(extras, logs){
  const t = {workout_logs: logs, planned_workouts: extras, profiles: [{id:'u1', training_days:[0,2,3,4], focus_ratio:4, intensity_idx:1, level:'intermediate', equipment:'gym', plan_start:'2026-09-07'}]};
  const from = table=>{
    let op = 'select', patch = null; const f = {};
    const rows = ()=> (t[table] || []).filter(r=> Object.entries(f).every(([k, v])=> r[k]===undefined || String(r[k])===String(v)));
    const api = {};
    ['select','is','order','gte','lte','in','limit','not'].forEach(k=> api[k] = ()=> api);
    Object.assign(api, {eq(c, v){ f[c] = v; return api; }, insert(){ op = 'insert'; return api; }, delete(){ op = 'delete'; return api; }, update(x){ op = 'update'; patch = x; return api; }, upsert(){ op = 'upsert'; return api; }, single(){ return api.maybeSingle(); },
      maybeSingle(){ return Promise.resolve({data: rows()[0] || null, error:null}); },
      then(res, rej){ if(op==='update') rows().forEach(r=> Object.assign(r, patch)); return Promise.resolve({data: op==='select' ? JSON.parse(JSON.stringify(rows())) : null, error:null}).then(res, rej); }});
    return api;
  };
  return {auth: { onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async getSession(){ return {data:{session:{user:{id:'u1', email:'lifter@example.com'}}}}; }, async signOut(){ return {error:null}; } }, from};
}
const extra = (id, d, title, more)=> ({id, user_id:'u1', log_date:d, session_type:'strength', title, detail:'30 min', exercises:lift('Hammer Curl'), completed:true, performance:{time:30, exercises:[]}, ...more});
async function openApp(extras, logs, lang){
  const dom = new JSDOM(html, {runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/', beforeParse(w){
    w.supabase = {createClient: ()=> makeBackend(extras, logs)}; w.__ALTIRO_TEST_TODAY__ = TODAY; w.localStorage.setItem('altiro_tour_done', '1'); if(lang) w.localStorage.setItem('altiro_lang', lang);
  }});
  await wait(350);
  const doc = dom.window.document, $ = id=> doc.getElementById(id), go = async id=>{ [...doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId===id).click(); await wait(40); };
  await go('home');
  return {w: dom.window, doc, $, go, cell: d=> doc.querySelector(`#weekStrip .day-cell[data-date="${d}"]`), ring: ()=> doc.querySelector('.th-ring-label b').textContent,
    day: async d=>{ doc.querySelector(`#weekStrip .day-cell[data-date="${d}"]`).click(); await wait(40); }, pill: ()=> doc.querySelector('#dayDetailPlanRow .stpill').textContent.trim()};
}
// Today is Friday Sep 18. Wednesday: nothing done. Thursday: the planned workout not done, an added one done.
const WED = '2026-09-16', THU = '2026-09-17';
const logs = ()=> [logRow(WED, 'Upper'), logRow(THU, 'Full Body B'), logRow(TODAY, 'Lower')];
(async () => {
  let a = await openApp([extra(70, THU, 'Arms')], logs()); const {doc} = a;
  check('The day another workout was done is done', a.cell(THU).classList.contains('done') && !a.cell(THU).classList.contains('missed'), a.cell(THU).className);
  check('...one with nothing done is missed', a.cell(WED).classList.contains('missed'), a.cell(WED).className);
  check('...today is still to do', a.cell(TODAY).classList.contains('today') && !a.cell(TODAY).classList.contains('done') && /Lower/.test(a.$('sessionDescTap').textContent));
  check('The ring counts that day', /^1\//.test(a.ring()), a.ring());

  await a.day(THU);
  check('Its page: the planned workout says Not done, without red', a.pill()==='Not done' && !doc.querySelector('#dayDetailPlanRow .missed') && !/\b(missed|done)\b/.test(a.$('dayDetailPlanRow').className), a.pill()+' '+a.$('dayDetailPlanRow').className);
  check('...it can still be moved', !!a.$('ddMoveBtn') && !!a.$('ddShiftBtn'));
  check('...and it isn\'t asked why it was missed', a.$('dayDetailMissedSection').hidden);
  check('...the switch says it\'s the planned workout\'s', !a.$('dayCompleteToggle').classList.contains('on') && /planned workout/.test(a.$('dayDetailCompleteSection').textContent));
  check('...and it doesn\'t say nothing was logged', a.$('dayDetailEntries').hidden && a.$('dayDetailEntries').previousElementSibling.hidden && !a.$('addWorkoutBtn').hidden);
  doc.querySelector('#dayDetailExtraWorkouts [data-undone-extra]').click(); await wait(60);
  check('The other one marked not done: missed again', a.pill()==='Missed' && a.cell(THU).classList.contains('missed') && /^0\//.test(a.ring()) && !a.$('dayDetailMissedSection').hidden, a.pill()+' '+a.ring());
  a.$('toastUndo').click(); await wait(60);
  check('...and Undo: done', a.pill()==='Not done' && a.cell(THU).classList.contains('done') && /^1\//.test(a.ring()));
  a.$('closeDayDetail').click();
  await a.day(WED);
  check('The day with nothing done still says Missed, and asks why', a.pill()==='Missed' && !a.$('dayDetailMissedSection').hidden);
  check('...and that nothing was logged', !a.$('dayDetailEntries').hidden && /Nothing logged/.test(a.$('dayDetailEntries').textContent));
  a.$('closeDayDetail').click();

  await a.go('week');
  const row = [...doc.querySelectorAll('.plan-row')].find(r=> /Full Body B/.test(r.textContent));
  check('Plan: the planned one says Not done, the other one is done', row && row.classList.contains('done') && /Not done/.test(row.querySelector('.prow-pill').textContent) && !!row.querySelector('.prow-extra.done'), row && row.textContent.replace(/\s+/g, ' '));
  await a.go('calendar');
  const mo = doc.querySelector(`#calGrid .mo-cell[data-date="${THU}"]`);
  check('Calendar: done, with the name of the one that was', mo.classList.contains('done') && /Arms/.test(mo.textContent) && !/Full/.test(mo.textContent), mo.textContent.replace(/\s+/g, ' '));
  a.w.close();

  // ---- both done: one day; only a stretch: not trained; today: still open ----
  a = await openApp([extra(70, THU, 'Arms')], [logRow(WED, 'Upper'), logRow(THU, 'Full Body B', {completed_override:true}), logRow(TODAY, 'Lower')]);
  check('The planned one and another the same day count once', /^1\//.test(a.ring()), a.ring());
  await a.day(THU); check('...and the planned one says Done', a.pill()==='Done', a.pill()); a.w.close();
  a = await openApp([extra(70, TODAY, 'Arms')], logs());
  check('Another one done today: the ring counts it, today\'s workout is still there to start', /^1\//.test(a.ring()) && /Start Workout/.test(a.$('recordLabel').textContent) && /Lower/.test(a.$('sessionDescTap').textContent), a.ring()+' '+a.$('recordLabel').textContent); a.w.close();
  a = await openApp([], [logRow(WED, 'Upper'), logRow(THU, 'Full Body B', {manual_entries:[{id:'m1', type:'run', name:'Park run', volume:'2 mi', distance:2}]}), logRow(TODAY, 'Lower')]);
  await a.day(THU);
  check('One logged from the form does the same', a.cell(THU).classList.contains('done') && a.pill()==='Not done' && /^1\//.test(a.ring()), a.pill()+' '+a.ring()); a.w.close();

  a = await openApp([extra(70, THU, 'Mobility & Stretch', {exercises: null})], logs()); await a.day(THU);
  check('Only a stretch: still missed', a.pill()==='Missed' && a.cell(THU).classList.contains('missed') && /^0\//.test(a.ring()), a.pill()+' '+a.ring()); a.w.close();

  a = await openApp([extra(70, THU, 'Arms')], logs(), 'es'); await a.day(THU);
  check('In Spanish', a.pill()==='No hecho' && /entrenamiento planeado/.test(a.$('dayDetailCompleteSection').textContent), a.pill());
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
