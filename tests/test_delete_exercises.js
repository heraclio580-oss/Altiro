const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Deleting exercises from the workout being done. There's no × right beside an exercise's − / + any more
// (it was easy to hit mid-workout, reaching for +, and took the exercise and its sets away at once):
// "Delete exercises" sits under the list, puts a square on each exercise, and only the ones tapped go,
// with Undo bringing them back with every set typed and ticked. − and + are labelled "Sets".
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }

// A signed-in user whose last Friday had an "Arms" workout of their own, with Hammer Curl in it.
function makeBackend(){
  const arms = [{key:'Hammer Curl', name:'Hammer Curl', sets:3, reps:12}];
  const upper = [{key:'Bench Press', name:'Bench Press', sets:3, reps:8}];
  const logRows = [
    {id:'w1', user_id:'u1', log_date:'2026-09-11', completed_override:true, planned_type:'strength', planned_title:'Arms', planned_detail:'30 min', planned_exercises:arms, manual_entries:[],
     performance:{exercises:[{key:'Hammer Curl', name:'Hammer Curl', weight:40, reps:10, sets:[{weight:30,reps:12},{weight:35,reps:12},{weight:40,reps:10}]}]}},
    {id:'w2', user_id:'u1', log_date:'2026-09-18', completed_override:null, planned_type:'strength', planned_title:'Upper', planned_detail:'45 min', planned_exercises:upper, manual_entries:[]},
  ];
  function from(table){
    let op = 'select';
    const filters = {};
    const api = {
      select(){ return api; }, eq(c, v){ filters[c] = v; return api; }, is(){ return api; }, order(){ return api; }, gte(){ return api; },
      insert(){ op = 'insert'; return api; }, delete(){ return api; }, update(){ op = 'update'; return api; }, upsert(){ op = 'upsert'; return api; },
      maybeSingle(){
        if(table==='workout_logs') return Promise.resolve({data: logRows.find(r=>r.log_date===filters.log_date) || null, error:null});
        return Promise.resolve({data: table==='profiles' ? {id:'u1', training_days:[0,2,4], focus_ratio:4, intensity_idx:1, level:'intermediate', equipment:'gym', plan_start:'2026-09-07'} : null, error:null});
      },
      then(res, rej){ return Promise.resolve({data: op==='select' && table==='workout_logs' ? logRows : op==='select' ? [] : null, error:null}).then(res, rej); },
    };
    return api;
  }
  return { createClient: () => ({
    auth: { onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async getSession(){ return {data:{session:{user:{id:'u1', email:'lifter@example.com'}}}}; }, async signOut(){ return {error:null}; } },
    from,
  })};
}

(async () => {
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/', beforeParse(w){ w.__ALTIRO_TEST_TODAY__ = '2026-09-18'; } });
  await wait(50);
  const w = dom.window, doc = w.document;
  const goPill = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
  const keys = () => [...doc.querySelectorAll('#logPerfExercisesList .exercise-log-row')].map(r=> r.getAttribute('data-exercise-key'));
  const row = key => [...doc.querySelectorAll('#logPerfExercisesList .exercise-log-row')].find(r=> r.getAttribute('data-exercise-key')===key);
  const click = async el => { (typeof el==='string' ? doc.querySelector(el) : el).click(); await wait(20); };
  const delBtn = () => doc.getElementById('logPerfDelGo');
  // A weights-only plan, so today is one of the plan's lifting workouts.
  goPill('adjust');
  for(let i=0;i<4;i++) doc.getElementById('adjSliderThumb').dispatchEvent(new w.KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true}));
  doc.getElementById('applyAdjust').click();
  await wait(10);
  goPill('home');
  await wait(20);
  doc.getElementById('recordBtn').click();
  await wait(950);
  doc.getElementById('logPerfAddExerciseInput').value = 'Hammer Curl';
  doc.getElementById('logPerfAddExerciseBtn').click();
  await wait(20);
  const all = keys();
  check('(set-up) the plan\'s lifts and an added one', all.length>=3 && all.includes('Hammer Curl'), all.join());

  // − and + : labelled, and nothing that deletes beside them.
  const head = row('Hammer Curl').querySelector('.exercise-log-name');
  check('"Sets" sits beside − and +', /Sets/.test(head.querySelector('.set-stepper').textContent) && head.querySelectorAll('.set-stepper-btn').length===2);
  check('No × beside them any more', !doc.querySelector('#logPerfExercisesList [data-remove-ex], #logPerfExercisesList .live-remove'));
  check('"Delete exercises" is under the list', !doc.getElementById('logPerfDelBar').hidden && /Delete exercises/.test(doc.getElementById('logPerfDelStart').textContent));

  // Some of the workout done: Hammer Curl's first set typed and ticked.
  const wIn = row('Hammer Curl').querySelector('[data-field="weight"]');
  wIn.value = '45.5'; wIn.dispatchEvent(new w.Event('input', {bubbles:true}));
  await click(row('Hammer Curl').querySelector('.set-check-dot'));
  check('(set-up) its first set ticked', row('Hammer Curl').querySelector('.set-check-dot').classList.contains('checked'));

  await click('#logPerfDelStart');
  check('Delete exercises: a square on every exercise', keys().every(k=> row(k).querySelector('.ex-del-box')), keys().filter(k=> !row(k).querySelector('.ex-del-box')).join());
  check('...with what to do', /Tap the exercises you want to delete/.test(doc.getElementById('logPerfDelBar').textContent));
  check('...and Delete waits until one is picked', delBtn().disabled && /Delete \(0\)/.test(delBtn().textContent));
  check('...the − / + are put away while picking', !doc.querySelector('#logPerfExercisesList .set-stepper-btn'));

  await click(row('Hammer Curl'));
  check('Tapping an exercise picks it', row('Hammer Curl').classList.contains('del-picked') && row('Hammer Curl').querySelector('.ex-del-box').getAttribute('aria-checked')==='true');
  check('...Delete (1)', !delBtn().disabled && /Delete \(1\)/.test(delBtn().textContent), delBtn().textContent);
  await click(row('Hammer Curl'));
  check('Tapping it again unpicks it', !row('Hammer Curl').classList.contains('del-picked') && delBtn().disabled);

  await click(row('Hammer Curl'));
  await click('#logPerfDelCancel');
  check('Cancel: nothing deleted, back to normal', keys().join()===all.join() && !doc.querySelector('.ex-del-box') && !!doc.getElementById('logPerfDelStart'));
  check('...what was done is still there', row('Hammer Curl').querySelector('[data-field="weight"]').value==='45.5' && row('Hammer Curl').querySelector('.set-check-dot').classList.contains('checked'));

  await click('#logPerfDelStart');
  await click(row('Hammer Curl'));
  await click(delBtn());
  check('Delete: it\'s gone', !keys().includes('Hammer Curl') && keys().length===all.length-1, keys().join());
  check('...says so, with Undo', !doc.getElementById('toast').hidden && /Hammer Curl removed/.test(doc.getElementById('toastMsg').textContent) && !doc.getElementById('toastUndo').hidden);
  await click('#toastUndo');
  check('Undo: it\'s back, in its place', keys().join()===all.join(), keys().join());
  check('...with its set typed and ticked', row('Hammer Curl').querySelector('[data-field="weight"]').value==='45.5' && row('Hammer Curl').querySelector('.set-check-dot').classList.contains('checked'));

  // Two at once.
  await click('#logPerfDelStart');
  await click(row('Hammer Curl')); await click(row(all[0]));
  check('Two picked: Delete (2)', /Delete \(2\)/.test(delBtn().textContent));
  await click(delBtn());
  check('...both go', !keys().includes('Hammer Curl') && !keys().includes(all[0]));
  check('...one message for both', /2 exercises removed/.test(doc.getElementById('toastMsg').textContent), doc.getElementById('toastMsg').textContent);
  await click('#toastUndo');
  check('...and Undo brings both back', keys().join()===all.join(), keys().join());

  // Every one picked: a workout keeps at least one.
  await click('#logPerfDelStart');
  for(const k of keys()) await click(row(k));
  check('All picked: Delete can\'t be pressed', delBtn().disabled && /keeps at least one exercise/.test(doc.getElementById('logPerfDelBar').textContent));
  await click(row(all[0]));
  check('...one left: it can', !delBtn().disabled);

  // Closing mid-pick: back to normal next time.
  await click('#closeLogPerf');
  await click('#recordBtn'); await wait(400);
  check('Closed while picking: reopens as usual', !doc.querySelector('.ex-del-box') && !!doc.getElementById('logPerfDelStart') && keys().join()===all.join(), keys().join());

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
