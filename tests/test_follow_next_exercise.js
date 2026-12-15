const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// While logging a workout, ticking a set that moves the highlight to another exercise -- the next one in a
// superset, or the next exercise once this one is done -- scrolls the screen to centre it. Ticking the
// next set of the same exercise doesn't move the screen, and neither does a tick while a weight or reps
// box is being typed in.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const scrolled = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/', beforeParse(w){
  w.__ALTIRO_TEST_TODAY__ = '2026-09-18';
  w.Element.prototype.scrollIntoView = function(opts){ scrolled.push({key: this.getAttribute && this.getAttribute('data-exercise-key'), opts}); };
}});
const { window } = dom;
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }

(async () => {
  await wait(50);
  const doc = window.document;
  const goPill = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
  const items = () => [...doc.querySelectorAll('#createExercisesList .exercise-edit-item')];
  const fill = (item, name, sets, reps) => { item.querySelector('.ex-name').value = name; item.querySelector('.ex-sets').value = sets; item.querySelector('.ex-reps').value = reps; };
  goPill('home'); await wait(20);
  doc.getElementById('addTodayWorkoutBtn').click(); await wait(20);
  doc.getElementById('manualNameInput').value = 'Upper';
  fill(items()[0], 'Bench Press', 2, 8);
  fill(items()[1], 'Seated Row', 2, 10);
  fill(items()[2], 'Lateral Raise', 2, 15);
  items()[1].querySelector('.ss-link').click(); await wait(5);
  doc.getElementById('saveManualEntry').click(); await wait(30);
  doc.querySelector('#homeExtraWorkoutsWrap [data-start-extra]').click(); await wait(950);
  const row = key => doc.querySelector(`#logPerfExercisesList .exercise-log-row[data-exercise-key="${key}"]`);
  const tick = (key, i) => row(key).querySelectorAll('.set-check-dot')[i].click();
  const rowScrolls = () => scrolled.filter(s=> s.key);
  scrolled.length = 0;
  tick('Bench Press', 0); await wait(10);
  check('Superset: a set of A1 -> the screen centres on A2 (Seated Row)', rowScrolls().length===1 && rowScrolls()[0].key==='Seated Row' && rowScrolls()[0].opts && rowScrolls()[0].opts.block==='center', JSON.stringify(rowScrolls()));
  tick('Seated Row', 0); await wait(10);
  check('...a set of A2 -> back up to A1 for round 2', rowScrolls().length===2 && rowScrolls()[1].key==='Bench Press', JSON.stringify(rowScrolls()));
  tick('Bench Press', 1); await wait(10);
  tick('Seated Row', 1); await wait(10);
  check('Superset done -> on to the next exercise (Lateral Raise)', rowScrolls()[rowScrolls().length-1].key==='Lateral Raise', JSON.stringify(rowScrolls()));
  const before = rowScrolls().length;
  doc.getElementById('restSkip').click();
  tick('Lateral Raise', 0); await wait(10);
  check('The next set of the same exercise: the screen stays put', rowScrolls().length===before, JSON.stringify(rowScrolls()));

  // Typing in a box: no jump.
  doc.getElementById('restSkip').click();
  tick('Lateral Raise', 0); await wait(10); // (untick)
  const input = row('Lateral Raise').querySelector('input');
  if(input) input.focus();
  const n = rowScrolls().length;
  tick('Lateral Raise', 0); tick('Lateral Raise', 1); await wait(10);
  check('A tick while a weight or reps box has the cursor: no scroll', !input || rowScrolls().length===n, JSON.stringify(rowScrolls()));

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
