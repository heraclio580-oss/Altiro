const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Swimming. A user asked to log his swim test: a timed 50 and a timed mile. Swim is a Cardio choice (after
// the rowing machine), timed with the workout clock like the machines, with its own fields: the pool (25 m,
// 25 yd or 50 m, remembered), the distance or the laps, and timed swims -- a distance and its time, each
// with its pace per 100 (the colon goes in by itself). The Summary lists them and marks a new best; the
// trophy case keeps the swim bests (the top three for each distance). A swim already done can be added with
// all of it too. Nothing of it counts as running miles.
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
  const typeIn = (el, keys)=>{ for(const k of keys){ el.value = el.value + k; el.dispatchEvent(new w.Event('input', {bubbles:true})); } };
  const set = (el, v)=>{ el.value = v; el.dispatchEvent(new w.Event('input', {bubbles:true})); };
  const sf = () => doc.getElementById('logPerfSwimFields');
  const pieces = el => [...el.querySelectorAll('.swim-piece')].map(r=> [r.querySelector('[data-sp="d"]').value, r.querySelector('[data-sp="t"]').value, txt(r.querySelector('.swim-pp'))]);
  const addWorkout = async (done)=>{
    go('home'); await wait(20);
    (doc.getElementById('addTodayWorkoutBtn') || doc.getElementById('addWorkoutBtn')).click(); await wait(20);
    doc.querySelector('#manualTypeRow .type-pick .type-btn').click(); await wait(10);
    doc.querySelector('#manualTypeRow [data-cardio="swim"]').click(); await wait(10);
    if(done===doc.getElementById('cardioLogSection').hidden){ doc.getElementById('createCompletedToggle').click(); await wait(10); }
  };

  // ---- Add workout: Swim is a Cardio choice ----
  go('home'); await wait(20);
  (doc.getElementById('addTodayWorkoutBtn') || doc.getElementById('addWorkoutBtn')).click(); await wait(20);
  doc.querySelector('#manualTypeRow .type-pick .type-btn').click(); await wait(10);
  const opts = [...doc.querySelectorAll('#manualTypeRow .type-menu [data-cardio]')].map(b=> b.textContent.trim());
  check('Cardio has Swim, after the rowing machine, with its icon', opts[opts.length-1]==='Swim' && opts[opts.length-2]==='Rowing machine' && !!doc.querySelector('#manualTypeRow [data-cardio="swim"] svg'), opts.join('|'));
  doc.getElementById('closeManualEntry').click(); await wait(10);

  // ---- Planned, then swum with the workout clock ----
  await addWorkout(false);
  check('Planned: one field, "Time"', doc.getElementById('manualVolumeLabel').textContent==='Time');
  doc.getElementById('manualNameInput').value = 'Swim test';
  doc.getElementById('manualVolumeInput').value = '45 min';
  doc.getElementById('saveManualEntry').click(); await wait(40);
  check('Today: the swim, with its icon', /Swim test/.test(txt('sessionCard')), txt('sessionCard').slice(0, 120));
  doc.getElementById('recordBtn').click(); await wait(600);
  check('Recording it: the swim\'s fields and the workout clock (no miles, no GPS, no machine number)', !doc.getElementById('logPerfOverlay').hidden && !doc.getElementById('logPerfSwimSection').hidden
    && doc.getElementById('logPerfMachineSection').hidden && doc.getElementById('logPerfDistanceSection').hidden && !doc.getElementById('logPerfTimeSection').hidden);
  const chips = [...sf().querySelectorAll('[data-swim-pool]')];
  check('Pool: 25 m, 25 yd, 50 m -- 25 yd to start (the app in miles)', chips.map(c=> c.textContent).join('|')==='25 m|25 yd|50 m' && sf().querySelector('[data-swim-pool="25yd"]').classList.contains('sel'));
  check('...the quick distances in yards, the mile being 1650', /\+ 1650 \(mile\)/.test(txt(sf().querySelector('.swim-quick'))), txt(sf().querySelector('.swim-quick')));
  set(sf().querySelector('[data-swim="laps"]'), '40');
  check('40 laps of a 25 yd pool: 1000 yd', sf().querySelector('[data-swim="dist"]').value==='1000');
  sf().querySelector('[data-swim-add="50"]').click(); await wait(10);
  check('+ 50: a timed swim of 50 yd, ready for its time', pieces(sf()).length===1 && pieces(sf())[0][0]==='50' && doc.activeElement===sf().querySelector('.swim-piece [data-sp="t"]'));
  typeIn(sf().querySelector('.swim-piece [data-sp="t"]'), '38');
  check('Typing 3, 8: "0:38", and its pace "1:16/100yd"', pieces(sf())[0][1]==='0:38' && pieces(sf())[0][2]==='1:16/100yd', JSON.stringify(pieces(sf())));
  sf().querySelector('[data-swim-add="1650"]').click(); await wait(10);
  typeIn(sf().querySelectorAll('.swim-piece [data-sp="t"]')[1], '3210');
  check('+ 1650 (mile), 32:10: 1:57/100yd', JSON.stringify(pieces(sf())[1])===JSON.stringify(['1650', '32:10', '1:57/100yd']), JSON.stringify(pieces(sf())));
  check('...the 50 is still there', pieces(sf())[0][1]==='0:38');
  sf().querySelector('[data-swim-add=""]').click(); await wait(10);
  check('+ Other distance: an empty one, ready for its distance', pieces(sf()).length===3 && pieces(sf())[2][0]==='' && doc.activeElement===sf().querySelectorAll('.swim-piece [data-sp="d"]')[2]);
  sf().querySelectorAll('[data-sp-del]')[2].click(); await wait(10);
  check('Remove: gone', pieces(sf()).length===2);
  // Closing mid-swim keeps it all.
  await wait(20);
  doc.getElementById('closeLogPerf').click(); await wait(20);
  doc.getElementById('recordBtn').click(); await wait(600);
  check('Closed and opened again: the pool, the distance and the timed swims are still there', sf().querySelector('[data-swim="dist"]').value==='1000' && pieces(sf()).length===2 && pieces(sf())[1][1]==='32:10', JSON.stringify(pieces(sf())));
  doc.getElementById('logPerfTimeHInput').value = '0'; doc.getElementById('logPerfTimeMInput').value = '45'; doc.getElementById('logPerfTimeSInput').value = '0';
  doc.getElementById('logPerfTimeMInput').dispatchEvent(new w.Event('input', {bubbles:true}));
  doc.getElementById('saveLogPerf').click(); await wait(80);
  if(!doc.getElementById('reviewOverlay')?.hidden) doc.getElementById('submitReviewBtn')?.click();
  await wait(40);
  const st = txt('summaryStats');
  check('Its Summary: 45:00, 1,000 yd, pace 4:30 /100yd', /45:00/.test(st) && /1,000 yd/.test(st) && /Pace \/100yd\s*4:30/.test(st), st);
  const ex = txt('summaryExercisesList');
  check('...and its timed swims: "50 yd 0:38 · 1:16/100yd", "1,650 yd (mile) 32:10 · 1:57/100yd"', /50 yd\s*0:38 · 1:16\/100yd/.test(ex) && /1,650 yd \(mile\)\s*32:10 · 1:57\/100yd/.test(ex) && !/New best/.test(ex), ex);
  check('...the draft is cleared', !w.localStorage.getItem('altiro_swim_draft'));

  // ---- A second swim today, faster over 50 ----
  await addWorkout(false);
  doc.getElementById('manualNameInput').value = 'Sprints';
  doc.getElementById('manualVolumeInput').value = '30 min';
  doc.getElementById('saveManualEntry').click(); await wait(40);
  go('home'); await wait(20);
  check('Today: the first swim done, "Sprints" up next', /Swim test done/.test(txt('sessionCard')) && /Sprints/.test(txt('sessionCard')), txt('sessionCard').slice(0, 120));
  doc.getElementById('recordBtn').click(); await wait(600);
  check('(set-up) the second swim is being recorded', !doc.getElementById('logPerfOverlay').hidden && !doc.getElementById('logPerfSwimSection').hidden);
  check('...the pool remembered (25 yd), and nothing carried over from the first', sf().querySelector('[data-swim-pool="25yd"]').classList.contains('sel') && !pieces(sf()).length && sf().querySelector('[data-swim="dist"]').value==='');
  sf().querySelector('[data-swim-add="50"]').click(); await wait(10);
  typeIn(sf().querySelector('.swim-piece [data-sp="t"]'), '35');
  doc.getElementById('saveLogPerf').click(); await wait(80);
  if(!doc.getElementById('reviewOverlay')?.hidden) doc.getElementById('submitReviewBtn')?.click();
  await wait(40);
  const ex2 = txt('summaryExercisesList'), st2 = txt('summaryStats');
  check('Its Summary: "50 yd 0:35 · 1:10/100yd · New best"', /50 yd\s*0:35 · 1:10\/100yd · New best/.test(ex2), ex2);
  check('...with no distance typed, the timed swims are its distance (50 yd)', /50 yd/.test(st2), st2);

  // ---- One already done, from Add workout, in a 50 m pool ----
  await addWorkout(true);
  check('Done: its time, and the swim\'s fields in place of the distance', !doc.getElementById('manualSwimFields').hidden && doc.getElementById('manualDistanceInput').closest('.stat-row').hidden && doc.getElementById('manualPaceDisplay').closest('.stat-row').hidden);
  const mf = doc.getElementById('manualSwimFields');
  mf.querySelector('[data-swim-pool="50m"]').click(); await wait(10);
  check('A 50 m pool: metres, the quick distances in metres (1500 the metric mile)', /Distance \(m\)/.test(txt(mf)) && /\+ 1500 \(metric mile\)/.test(txt(mf)));
  doc.getElementById('manualNameInput').value = 'Long course';
  doc.getElementById('manualDurationHInput').value = '0'; doc.getElementById('manualDurationMInput').value = '50'; doc.getElementById('manualDurationSInput').value = '0';
  set(mf.querySelector('[data-swim="laps"]'), '40');
  check('40 laps of 50 m: 2000 m', mf.querySelector('[data-swim="dist"]').value==='2000');
  mf.querySelector('[data-swim-add="100"]').click(); await wait(10);
  typeIn(mf.querySelector('.swim-piece [data-sp="t"]'), '125');
  doc.getElementById('saveManualEntry').click(); await wait(60);
  go('calendar'); await wait(20);
  doc.querySelector('.mo-cell[data-date="2026-09-19"]').click(); await wait(30);
  const day = txt('dayDetailOverlay');
  check('The day lists it: "2,000 m · 50:00"', /2,000 m · 50:00/.test(day), day.slice(0, 400));
  doc.getElementById('closeDayDetail').click(); await wait(10);

  // ---- The trophy case: swim bests ----
  go('progress'); await wait(40);
  const tog = doc.getElementById('trophyToggle');
  if(tog && tog.getAttribute('aria-expanded')!=='true') tog.click();
  await wait(20);
  const sb = doc.querySelector('.swim-bests');
  const sbt = sb ? txt(sb) : '';
  check('Swim bests: 50 yd, 0:35 then 0:38', !!sb && /50 yd\s*1\s*0:35.*2\s*0:38/.test(sbt), sbt);
  check('...1,650 yd (mile): 32:10; 100 m: 1:25', /1,650 yd \(mile\)\s*1\s*32:10/.test(sbt) && /100 m\s*1\s*1:25/.test(sbt), sbt);
  check('Not running miles: Progress shows no walk/hike/ride miles from it', doc.getElementById('otherActSection').hidden);
  go('home'); await wait(20);
  check('...nor running distance this week (0.0)', /^0\.0\//.test(txt('ovDistanceVal')), txt('ovDistanceVal'));
  w.close();

  // ---- Spanish, and the app in km: a 25 m pool to start ----
  {
    const dom2 = open('2026-09-19', w=>{ w.localStorage.setItem('altiro_lang', 'es'); w.localStorage.setItem('altiro_dist_unit', 'km'); });
    await wait(80);
    const w2 = dom2.window, d2 = w2.document;
    const go2 = id => [...d2.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
    go2('home'); await wait(20);
    (d2.getElementById('addTodayWorkoutBtn') || d2.getElementById('addWorkoutBtn')).click(); await wait(20);
    d2.querySelector('#manualTypeRow .type-pick .type-btn').click(); await wait(10);
    const sw = d2.querySelector('#manualTypeRow [data-cardio="swim"]');
    check('In Spanish: "Natación"', sw && sw.textContent.trim()==='Natación', sw && sw.textContent);
    sw.click(); await wait(10);
    if(d2.getElementById('cardioLogSection').hidden){ d2.getElementById('createCompletedToggle').click(); await wait(10); }
    const m2 = d2.getElementById('manualSwimFields'), t2 = m2.textContent.replace(/\s+/g,' ');
    check('...Piscina, Largos, Nados cronometrados; 25 m to start (the app in km)', /Piscina/.test(t2) && /Largos/.test(t2) && /Nados cronometrados/.test(t2) && m2.querySelector('[data-swim-pool="25m"]').classList.contains('sel'), t2.slice(0, 200));
    w2.close();
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
