const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Holds (isometrics) in workouts of the user's own -- an arm wrestler's static holds, a plank, a dead hang.
// Each exercise is Reps or Hold (a name that sounds like a hold switches by itself); a hold's sets keep a
// time and a weight if there is one, with a stopwatch on each set (▶ when the hold starts, ■ when it's let
// go: the time goes in and the set is ticked). Holds add no reps or volume. The Summary marks a new longest
// hold, and the trophy case keeps the longest holds.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
function open(today, before){
  return new JSDOM(html, {runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/Altiro/',
    beforeParse(w){ w.__ALTIRO_TEST_TODAY__ = today; if(before) before(w); }});
}

(async () => {
  const dom = open('2026-09-19'); // a Saturday: a rest day on the default plan
  await wait(80);
  const w = dom.window, doc = w.document;
  const go = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
  const txt = el => (typeof el==='string' ? doc.getElementById(el) : el).textContent.replace(/\s+/g,' ').trim();
  const set = (el, v)=>{ el.value = v; el.dispatchEvent(new w.Event('input', {bubbles:true})); };
  const typeIn = (el, keys)=>{ for(const k of keys){ el.value = el.value + k; el.dispatchEvent(new w.Event('input', {bubbles:true})); } };
  const row = key => [...doc.querySelectorAll('#logPerfExercisesList .exercise-log-row')].find(r=> r.getAttribute('data-exercise-key')===key);
  const holds = key => [...row(key).querySelectorAll('.set-log-row')].map(r=> [r.querySelector('[data-field="weight"]').value, r.querySelector('[data-field="hold"]').value]);
  let now = Date.now();
  w.Date.now = ()=> now;

  // ---- Building a workout of their own: Reps | Hold ----
  go('home'); await wait(20);
  (doc.getElementById('addTodayWorkoutBtn') || doc.getElementById('addWorkoutBtn')).click(); await wait(20);
  if(!doc.getElementById('cardioLogSection').hidden || !doc.getElementById('createCompletedToggle').classList.contains('on')){}
  if(doc.getElementById('createCompletedToggle').classList.contains('on')){ doc.getElementById('createCompletedToggle').click(); await wait(10); }
  doc.getElementById('manualNameInput').value = 'Table day';
  const items = () => [...doc.querySelectorAll('#createExercisesList .exercise-edit-item')];
  const mode = it => it.classList.contains('is-hold') ? 'hold' : 'reps';
  check('Each exercise row has Reps | Hold, on Reps', items().length>=3 && items().every(it=> it.querySelector('[data-ex-mode="reps"]') && it.querySelector('[data-ex-mode="hold"]') && mode(it)==='reps'));
  check('...the column heading says "Reps / time"', /Reps \/ time/.test(txt(doc.querySelector('.exercise-edit-head'))));
  set(items()[0].querySelector('.ex-name'), 'Isometric curl');
  set(items()[1].querySelector('.ex-name'), 'Plank');
  set(items()[2].querySelector('.ex-name'), 'Bench Press');
  check('Names that sound like holds switch to Hold by themselves (Isometric curl, Plank); Bench Press stays Reps', mode(items()[0])==='hold' && mode(items()[1])==='hold' && mode(items()[2])==='reps', items().map(mode).join(','));
  check('...and a hold\'s box is its target time', getComputedStyleOk(items()[0]));
  function getComputedStyleOk(it){ return it.querySelector('.ex-hold') && it.querySelector('.ex-reps'); }
  items()[2].querySelector('[data-ex-mode="hold"]').click(); await wait(5);
  check('Hold can be picked by hand', mode(items()[2])==='hold');
  items()[2].querySelector('[data-ex-mode="reps"]').click(); await wait(5);
  set(items()[2].querySelector('.ex-name'), 'Bench Press hold');
  check('...and once picked, the name doesn\'t change it back', mode(items()[2])==='reps');
  set(items()[2].querySelector('.ex-name'), 'Bench Press');
  items()[0].querySelector('.ex-sets').value = '3';
  items()[1].querySelector('.ex-sets').value = '2';
  typeIn(items()[1].querySelector('.ex-hold'), '45');
  check('The target time types like the round timer: 4, 5 -> "0:45"', items()[1].querySelector('.ex-hold').value==='0:45');
  items()[2].querySelector('.ex-sets').value = '2'; items()[2].querySelector('.ex-reps').value = '8';
  doc.getElementById('saveManualEntry').click(); await wait(40);
  const card = txt('sessionCard');
  check('Today: "Isometric curl 3 x hold", "Plank 2 x 0:45", "Bench Press 2 x 8"', /Isometric curl\s*3 x hold/.test(card) && /Plank\s*2 x 0:45/.test(card) && /Bench Press\s*2 x 8/.test(card), card.slice(0, 300));

  // ---- Doing it ----
  doc.getElementById('recordBtn').click(); await wait(600);
  check('The workout: holds have a weight, a time and a stopwatch on each set', holds('Isometric curl').length===3 && row('Isometric curl').querySelectorAll('[data-hold-go]').length===3 && /Hold/.test(txt(row('Isometric curl').querySelector('.set-log-head'))));
  check('...the plank starts from its target (0:45), the curl empty', JSON.stringify(holds('Plank'))===JSON.stringify([['', '0:45'], ['', '0:45']]) && holds('Isometric curl').every(h=> h[1]===''), JSON.stringify([holds('Plank'), holds('Isometric curl')]));
  check('...the bench press keeps weight and reps', !!row('Bench Press').querySelector('[data-field="reps"]') && !row('Bench Press').querySelector('[data-field="hold"]'));
  // A hold with a time counts down from it and stops by itself at 0:00.
  const plankSets = () => [...row('Plank').querySelectorAll('.set-log-row')];
  plankSets()[0].querySelector('[data-hold-go]').click(); await wait(10);
  check('A hold with a time (the plank\'s 0:45): ▶ counts down from it', plankSets()[0].querySelector('[data-field="hold"]').value==='0:45' && plankSets()[0].querySelector('[data-hold-go]').classList.contains('on'));
  now += 20200; await wait(300);
  check('...0:25 left after 20 seconds', plankSets()[0].querySelector('[data-field="hold"]').value==='0:25', plankSets()[0].querySelector('[data-field="hold"]').value);
  now += 25000; await wait(300);
  check('...at 0:00 it stops by itself: the set done at 0:45, ticked', plankSets()[0].querySelector('[data-field="hold"]').value==='0:45' && plankSets()[0].querySelector('.set-check-dot').classList.contains('checked') && !plankSets()[0].querySelector('[data-hold-go]').classList.contains('on'), plankSets()[0].querySelector('[data-field="hold"]').value);
  const curl = row('Isometric curl'), curlSets = () => [...curl.querySelectorAll('.set-log-row')];
  set(curlSets()[0].querySelector('[data-field="weight"]'), '50');
  curlSets()[0].querySelector('[data-hold-go]').click(); await wait(10);
  check('▶: the stopwatch runs (0:00), the button turns to stop', curlSets()[0].querySelector('[data-field="hold"]').value==='0:00' && curlSets()[0].querySelector('[data-hold-go]').classList.contains('on'));
  now += 38200; await wait(300);
  check('...counting up (0:38)', curlSets()[0].querySelector('[data-field="hold"]').value==='0:38', curlSets()[0].querySelector('[data-field="hold"]').value);
  curlSets()[0].querySelector('[data-hold-go]').click(); await wait(20);
  check('■: the time stays (0:38) and the set is ticked', curlSets()[0].querySelector('[data-field="hold"]').value==='0:38' && curlSets()[0].querySelector('.set-check-dot').classList.contains('checked') && !curlSets()[0].querySelector('[data-hold-go]').classList.contains('on'));
  check('...and the rest starts, as after any set', !doc.getElementById('restBar') || !doc.getElementById('restBar').hidden);
  typeIn(curlSets()[1].querySelector('[data-field="hold"]'), '42');
  set(curlSets()[1].querySelector('[data-field="weight"]'), '50');
  check('A time typed by hand: 4, 2 -> "0:42"', curlSets()[1].querySelector('[data-field="hold"]').value==='0:42');
  curl.querySelector('[data-step="1"]').click(); await wait(10);
  check('+ a set: it starts from the last one (50 lb, 0:30 typed? no: the last row)', curlSets().length===4 && curlSets()[3].querySelector('[data-field="weight"]').value===curlSets()[2].querySelector('[data-field="weight"]').value, JSON.stringify(holds('Isometric curl')));
  curl.querySelector('[data-step="-1"]').click(); await wait(10);
  typeIn(curlSets()[2].querySelector('[data-field="hold"]'), '35');
  // Adding one mid-workout.
  const box = doc.getElementById('logPerfAddExerciseInput');
  set(box, 'Wrist hold');
  check('Adding one mid-workout: Reps | Hold beside the box, on Hold for "Wrist hold"', doc.querySelector('#liveAddMode [data-live-mode="hold"]').getAttribute('aria-pressed')==='true');
  doc.getElementById('logPerfAddExerciseBtn').click(); await wait(40);
  check('...added as a hold', !!row('Wrist hold') && !!row('Wrist hold').querySelector('[data-field="hold"]'));
  check('...and the switch goes back to Reps for the next name', doc.querySelector('#liveAddMode [data-live-mode="reps"]').getAttribute('aria-pressed')==='true');
  typeIn(row('Wrist hold').querySelector('[data-field="hold"]'), '25');
  // Closing mid-workout keeps it.
  await wait(20);
  doc.getElementById('closeLogPerf').click(); await wait(20);
  doc.getElementById('recordBtn').click(); await wait(600);
  check('Closed and opened again: every hold as it was', JSON.stringify(holds('Isometric curl'))===JSON.stringify([['50', '0:38'], ['50', '0:42'], ['', '0:35']]) && holds('Wrist hold')[0][1]==='0:25', JSON.stringify([holds('Isometric curl'), holds('Wrist hold')]));
  set(row('Bench Press').querySelectorAll('[data-field="weight"]')[0], '135'); set(row('Bench Press').querySelectorAll('[data-field="weight"]')[1], '135');
  doc.getElementById('saveLogPerf').click(); await wait(80);
  if(!doc.getElementById('reviewOverlay')?.hidden) doc.getElementById('submitReviewBtn')?.click();
  await wait(40);
  const ex = txt('summaryExercisesList'), st = txt('summaryStats');
  check('Its Summary: "Isometric curl 50 lb × 0:38, 50 lb × 0:42, 0:35"', /Isometric curl\s*50 lb × 0:38, 50 lb × 0:42, 0:35/.test(ex), ex);
  check('...the plank "0:45, 0:45", the wrist hold "0:25"; no "New best" the first time', /Plank\s*0:45, 0:45/.test(ex) && /Wrist hold\s*0:25/.test(ex) && !/New best/.test(ex), ex);
  check('...the volume is the bench press\'s alone (2,160 lb: holds add none)', /Volume\s*2,160 lb/.test(st), st);

  // ---- Later the same day: the curl held longer ----
  const w3 = w, d3 = doc;
  const go3 = go;
  const row3 = row;
  go3('home'); await wait(20);
  (d3.getElementById('addTodayWorkoutBtn') || d3.getElementById('addWorkoutBtn')).click(); await wait(20);
  if(d3.getElementById('createCompletedToggle').classList.contains('on')){ d3.getElementById('createCompletedToggle').click(); await wait(10); }
  d3.getElementById('manualNameInput').value = 'Curl test';
  const it3 = [...d3.querySelectorAll('#createExercisesList .exercise-edit-item')][0];
  it3.querySelector('.ex-name').value = 'Wrist hold'; it3.querySelector('.ex-name').dispatchEvent(new w3.Event('input', {bubbles:true}));
  const it3b = [...d3.querySelectorAll('#createExercisesList .exercise-edit-item')][1];
  it3b.querySelector('.ex-name').value = 'isometric curl'; it3b.querySelector('.ex-name').dispatchEvent(new w3.Event('input', {bubbles:true}));
  check('Typed again (other capitals): Hold, because it was logged as a hold', it3b.classList.contains('is-hold'));
  it3.querySelector('.ex-sets').value = '1'; it3b.querySelector('.ex-sets').value = '1';
  d3.getElementById('saveManualEntry').click(); await wait(40);
  d3.getElementById('recordBtn').click(); await wait(600);
  const c3 = row3('Isometric curl');
  check('...it is the same lift (its logged name, "Isometric curl")', !!c3 && !!c3.querySelector('[data-field="hold"]'), [...d3.querySelectorAll('#logPerfExercisesList .exercise-log-row')].map(r=> r.getAttribute('data-exercise-key')).join('|'));
  set(c3.querySelector('[data-field="weight"]'), '50');
  const h3 = c3.querySelector('[data-field="hold"]'); h3.value = ''; typeIn(h3, '55');
  const wh = row3('Wrist hold').querySelector('[data-field="hold"]'); wh.value = ''; typeIn(wh, '20');
  d3.getElementById('saveLogPerf').click(); await wait(80);
  if(!d3.getElementById('reviewOverlay')?.hidden) d3.getElementById('submitReviewBtn')?.click();
  await wait(40);
  const ex3 = d3.getElementById('summaryExercisesList').textContent.replace(/\s+/g,' ');
  check('Held longer (0:55 > 0:42): "New best"; the wrist hold shorter (0:20 < 0:25): no', /Isometric curl\s*50 lb × 0:55 · New best/.test(ex3) && /Wrist hold\s*0:20/.test(ex3) && !/0:20 · New best/.test(ex3), ex3);
  check('...shown in green', !!d3.querySelector('#summaryExercisesList .se-row.best'));
  go3('progress'); await wait(40);
  const tog = d3.getElementById('trophyToggle');
  if(tog && tog.getAttribute('aria-expanded')!=='true') tog.click();
  await wait(20);
  const hb = d3.querySelector('.hold-bests'), hbt = hb ? hb.textContent.replace(/\s+/g,' ') : '';
  check('Trophy case: Longest holds -- Isometric curl 0:55, 0:42, 0:38 (with the weight)', !!hb && /Longest holds/.test(hbt) && /Isometric curl\s*1\s*0:55\s*50 lb.*2\s*0:42\s*50 lb.*3\s*0:38/.test(hbt), hbt);
  check('...the plank and the wrist hold too', /Plank\s*1\s*0:45/.test(hbt) && /Wrist hold\s*1\s*0:25.*2\s*0:20/.test(hbt), hbt);
  w3.close();

  // ---- Spanish ----
  {
    const dom4 = open('2026-09-19', x=> x.localStorage.setItem('altiro_lang', 'es'));
    await wait(80);
    const d4 = dom4.window.document;
    const go4 = id => [...d4.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
    go4('home'); await wait(20);
    (d4.getElementById('addTodayWorkoutBtn') || d4.getElementById('addWorkoutBtn')).click(); await wait(20);
    const it4 = d4.querySelector('#createExercisesList .exercise-edit-item');
    check('In Spanish: Reps | Isométrico, "Reps / tiempo"', /Isométrico/.test(it4.querySelector('.ex-mode').textContent) && /Reps \/ tiempo/.test(d4.querySelector('.exercise-edit-head').textContent));
    it4.querySelector('.ex-name').value = 'Isométrico de muñeca'; it4.querySelector('.ex-name').dispatchEvent(new dom4.window.Event('input', {bubbles:true}));
    check('..."Isométrico de muñeca" switches to Isométrico', it4.classList.contains('is-hold'));
    dom4.window.close();
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
