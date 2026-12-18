const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Exercise demos: a small looping figure beside each exercise that has one (the workout preview and
// Log Performance), which opens a bigger one with pause, slow motion and form cues.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){
  if(!ok) failures++;
  console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`);
}

// ---- the figure itself: every frame keeps the body's proportions, and planted feet stay put ----
const start = html.indexOf('/* ---------------- exercise demos');
const end = html.indexOf('// The part of the picture a move uses');
const engine = new Function(html.slice(start, end) + '\nreturn {MV, MOVES, mvSkeleton, mvPoseAt, mvShapes, mvFold};')();
const {MV, MOVES, mvSkeleton, mvPoseAt, mvFold} = engine;
const dist = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1]);
const DEMO_KEYS = Object.keys(MOVES);
let worst = 0, worstAt = '';
const planted = [], wrongWay = [];
DEMO_KEYS.forEach(key=>{
  const move = MOVES[key], total = move.loop.reduce((s, st)=> s + st[1], 0);
  for(let i=0; i<=60; i++){
    const pose = mvPoseAt(move, total*i/60), s = mvSkeleton(pose);
    const off = (got, want, what) => { const d = Math.abs(got - want); if(d > worst){ worst = d; worstAt = `${key} ${what}`; } };
    off(dist(s.hip, s.shoulder), MV.TORSO, 'torso');
    s.legs.forEach((l, n)=>{ off(dist(s.hip, l.knee), MV.THIGH, 'thigh'+n); off(dist(l.knee, l.ankle), MV.SHIN, 'shin'+n);
      const spec = pose.legs[n]; if(Array.isArray(spec.at)) planted.push(dist(l.ankle, spec.at));
      const f = mvFold(s.hip, l.knee, l.ankle); if(f > 0.5 || f < -165) wrongWay.push(`${key} knee ${f.toFixed(0)}°`); });
    s.arms.forEach((a, n)=>{ off(dist(s.shoulder, a.elbow), MV.UARM, 'upper arm'+n); off(dist(a.elbow, a.hand), MV.FARM, 'forearm'+n);
      const spec = pose.arms[n]; if(Array.isArray(spec.at)) planted.push(dist(a.hand, spec.at));
      const f = mvFold(s.shoulder, a.elbow, a.hand); if(!spec.out && (f < -0.5 || f > 165)) wrongWay.push(`${key} elbow ${f.toFixed(0)}°`); });
  }
});
check('Every frame of every demo keeps the body in proportion', worst < 0.01, `${worst.toFixed(3)} at ${worstAt}`);
check('...and a planted hand or foot stays where it is', Math.max(...planted) < 0.5, Math.max(...planted).toFixed(2));
// Knees only bend back and elbows only bend forward (the point of the elbow faces back) -- in the
// push-up that sends the elbows back toward the body, never out past the hands.
check('Every joint bends the way the body does', !wrongWay.length, [...new Set(wrongWay)].slice(0, 4).join(', '));
// Photo demos: two pictures per move in www/demos/, named after the exercise.
const PHOTOS = [...html.match(/const DEMO_PHOTOS = new Map\(\[([\s\S]*?)\n\]\);/)[1].matchAll(/^\s*\['([^']+)',\s*\{/gm)].map(m=> m[1]);
const slug = k => k.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// (A hold -- still: true -- has just the start picture.)
const STILL = [...html.match(/const DEMO_PHOTOS = new Map\(\[([\s\S]*?)\n\]\);/)[1].matchAll(/^\s*\['([^']+)',\s*\{[^\n]*still: true/gm)].map(m=> m[1]);
// (A longer move -- frames: n -- has its pictures numbered 1..n instead.)
const SEQ = Object.fromEntries([...html.match(/const DEMO_PHOTOS = new Map\(\[([\s\S]*?)\n\]\);/)[1].matchAll(/^\s*\['([^']+)',\s*\{[^\n]*frames: (\d+)/gm)].map(m=> [m[1], +m[2]]));
const missing = PHOTOS.flatMap(k=> (SEQ[k] ? Array.from({length: SEQ[k]}, (_, i)=> String(i+1)) : STILL.includes(k) ? ['start'] : ['start', 'end']).map(e=> `${slug(k)}-${e}.webp`)).filter(f=> !fs.existsSync(path.join(__dirname, '..', 'www', 'demos', f)));
check(`Every photo demo has both of its pictures (${PHOTOS.length} with photos)`, PHOTOS.length && !missing.length, missing.join(', '));
// ...and a move with a middle picture too (start -> middle -> end and back): that one as well.
const WITH_MID = [...html.match(/const DEMO_PHOTOS = new Map\(\[([\s\S]*?)\n\]\);/)[1].matchAll(/^\s*\['([^']+)',\s*\{[^\n]*mid: true/gm)].map(m=> m[1]);
check(`Three-picture demos have their middle one (${WITH_MID.join(', ')})`, WITH_MID.includes('Deadlift') && WITH_MID.every(k=> fs.existsSync(path.join(__dirname, '..', 'www', 'demos', `${slug(k)}-mid.webp`))));
check(`Longer moves have every picture of their sequence (${Object.entries(SEQ).map(([k, n])=> `${k}: ${n}`).join(', ')})`, SEQ['Turkish Get-Up']===8 && SEQ['Kettlebell Windmill']===4);
check('Each demo has form cues in English and Spanish', DEMO_KEYS.every(k=> MOVES[k].cues.en.length>=3 && MOVES[k].cues.en.length===MOVES[k].cues.es.length));

(async () => {
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/', beforeParse(w){ w.__ALTIRO_TEST_TODAY__ = '2026-09-18'; } });
  const w = dom.window, doc = w.document;
  await wait(50);
  const go = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
  const click = async sel => { doc.querySelector(sel).click(); await wait(20); };
  const rows = () => [...doc.querySelectorAll('#wpExerciseList .wp-ex')];

  // A weights-only plan, so today is a lifting day; swap in a move that has a demo.
  go('adjust');
  for(let i=0;i<2;i++) doc.getElementById('adjSliderThumb').dispatchEvent(new w.KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true}));
  doc.getElementById('applyAdjust').click();
  await wait(10);
  go('home'); await wait(20);
  await click('#changeExercisesBtn');
  // (By each move's key: a lift's shown name can differ from it -- "Barbell Back Squat" for Back Squat.)
  let swapped = rows().map(r=> r.getAttribute('data-key')).find(n=> DEMO_KEYS.includes(n)) || null;
  for(let i=0; i<rows().length && !swapped; i++){
    await click(`#wpExerciseList [data-change="${i}"]`);
    const chip = [...doc.querySelectorAll('.wp-chooser [data-alt]')].find(c=> DEMO_KEYS.includes(c.getAttribute('data-alt')));
    if(chip){ swapped = chip.getAttribute('data-alt'); chip.click(); await wait(20); await click('.wp-chooser [data-scope="one"]'); }
    else await click('.wp-chooser [data-cancel-change]');
  }
  check('(set-up) a move with a demo is in the workout (planned or swapped in)', !!swapped);
  const withThumb = rows().filter(r=> r.querySelector('.ex-demo-btn:not(.howto)')).map(r=> r.getAttribute('data-key'));
  const without = rows().filter(r=> !r.querySelector('.ex-demo-btn:not(.howto)')).map(r=> r.getAttribute('data-key'));
  const thumb = doc.querySelector(`#wpExerciseList [data-demo="${swapped}"] [data-move]`);
  const shows = !thumb ? null : PHOTOS.includes(swapped)
    ? [...thumb.querySelectorAll('img')].map(i=>i.getAttribute('src')).join(' ')===`demos/${slug(swapped)}-start.webp demos/${slug(swapped)}-end.webp`
    : !!thumb.querySelector('line, path');
  check(`The workout shows a little demo beside the move that has one (${PHOTOS.includes(swapped) ? 'photos' : 'drawn figure'})`, withThumb.includes(swapped) && shows, withThumb.join(', '));
  // (Once every move in this workout has a picture, there's nothing here without one -- the "How to"
  // for a move without a picture is checked in test_exercise_howto.js.)
  check('...and any move without one gets a "How to" (their steps) instead', without.every(n=> !DEMO_KEYS.includes(n)) && rows().filter(r=> !r.querySelector('.ex-demo-btn:not(.howto)')).every(r=> r.querySelector('.ex-demo-btn.howto')), without.join(', '));

  // (Its shown name, as the workout lists it.)
  const swappedName = (rows().find(r=> r.getAttribute('data-key')===swapped).querySelector('.wp-ex-name').textContent || '').trim();
  await click(`#wpExerciseList [data-demo="${swapped}"]`);
  const ov = doc.getElementById('moveDemoOverlay');
  check('Tapping it opens the demo over the workout', !ov.hidden && !doc.getElementById('workoutPreviewOverlay').hidden && doc.getElementById('mdTitle').textContent===swappedName, doc.getElementById('mdTitle').textContent + ' / ' + swappedName);
  check('...with the bigger figure moving', doc.querySelector('#mdStage [data-move]').getAttribute('data-move')===swapped && doc.querySelector('#mdStage [data-move]').dataset.speed==='1');
  check('...and its form cues', [...doc.querySelectorAll('#mdCues li')].map(li=>li.textContent).join('|')===MOVES[swapped].cues.en.join('|'));
  check('...without opening the exercise\'s own options', !doc.querySelector('.wp-chooser'));
  await click('#mdPlayBtn');
  check('Pause stops it', doc.querySelector('#mdStage [data-move]').dataset.speed==='0' && /Play/.test(doc.getElementById('mdPlayBtn').textContent));
  await click('#mdSlowBtn');
  check('Slow motion plays it at half speed', doc.querySelector('#mdStage [data-move]').dataset.speed==='0.5' && doc.getElementById('mdSlowBtn').classList.contains('on') && /Pause/.test(doc.getElementById('mdPlayBtn').textContent));
  await click('#mdSlowBtn');
  check('...and tapping it again goes back to normal', doc.querySelector('#mdStage [data-move]').dataset.speed==='1');
  await click('#closeMoveDemo');
  check('Closing it goes back to the workout', ov.hidden && !doc.getElementById('workoutPreviewOverlay').hidden);
  await click('#closeWorkoutPreview');

  // While recording it, the same figure sits beside the exercise.
  doc.querySelector('#weekStrip .day-cell.today').click(); await wait(20);
  doc.getElementById('dayDetailPlanRow').click(); await wait(20);
  const logBtn = doc.querySelector(`#logPerfExercisesList .exercise-log-row[data-exercise-key="${swapped}"] .ex-demo-btn`);
  check('Log Performance shows the figure beside the move too', !doc.getElementById('logPerfOverlay').hidden && !!logBtn);
  logBtn.click(); await wait(20);
  check('...and it opens the demo', !ov.hidden && doc.getElementById('mdTitle').textContent===swappedName);
  await click('#closeMoveDemo');

  // In Spanish
  go('settings'); await wait(10);
  doc.querySelector('.lang-btn[data-lang="es"]').click(); await wait(20);
  go('home'); await wait(20);
  doc.querySelector('#weekStrip .day-cell.today').click(); await wait(20);
  doc.getElementById('dayDetailPlanRow').click(); await wait(20);
  doc.querySelector(`#logPerfExercisesList [data-demo="${swapped}"]`).click(); await wait(20);
  check('In Spanish: the cues and buttons', [...doc.querySelectorAll('#mdCues li')].map(li=>li.textContent).join('|')===MOVES[swapped].cues.es.join('|') && doc.getElementById('mdPlayBtn').textContent.includes('Pausa') && doc.getElementById('mdSlowBtn').textContent==='Cámara lenta', doc.getElementById('mdTitle').textContent);

  // Every photo demo opens with its form cues (here in Spanish), whether or not it has a drawn figure too.
  const noCues = PHOTOS.filter(k=>{
    const b = doc.createElement('button'); b.setAttribute('data-demo', k); doc.body.appendChild(b); b.click(); b.remove();
    const n = doc.querySelectorAll('#mdCues li').length, shown = doc.querySelector('#mdStage .mv-photo img');
    doc.getElementById('closeMoveDemo').click();
    return n < 3 || !shown || doc.getElementById('mdCuesSection').hidden;
  });
  check('Every photo demo opens with its pictures and form cues', !noCues.length, noCues.join(', '));
  {
    const b = doc.createElement('button'); b.setAttribute('data-demo', 'Deadlift'); doc.body.appendChild(b); b.click(); b.remove();
    const imgs = [...doc.querySelectorAll('#mdStage .mv-photo img')].map(i=> i.getAttribute('src')).join(' ');
    check('The deadlift plays its three pictures: start, middle, top', imgs==='demos/deadlift-start.webp demos/deadlift-mid.webp demos/deadlift-end.webp'
      && doc.querySelector('#mdStage .mv-photo-mid') && doc.querySelector('#mdStage .mv-photo-end3'), imgs);
    doc.getElementById('closeMoveDemo').click();
    const g = doc.createElement('button'); g.setAttribute('data-demo', 'Turkish Get-Up'); doc.body.appendChild(g); g.click(); g.remove();
    const seq = [...doc.querySelectorAll('#mdStage .mv-photo img')];
    check('The Turkish get-up: its 8 pictures in order, the first one showing, with Pause and Slow motion',
      seq.map(i=> i.getAttribute('src')).join(' ')===Array.from({length: 8}, (_, i)=> `demos/turkish-get-up-${i+1}.webp`).join(' ')
      && seq.filter(i=> i.classList.contains('on')).length===1 && seq[0].classList.contains('on')
      && doc.querySelector('#mdStage .mv-photo').dataset.frames==='8' && !doc.querySelector('#moveDemoOverlay .md-controls').hidden, seq.length);
    doc.getElementById('mdPlayBtn').click(); await wait(10);
    check('...Pause stops it', doc.querySelector('#mdStage .mv-photo').dataset.speed==='0');
    doc.getElementById('closeMoveDemo').click();
    const p = doc.createElement('button'); p.setAttribute('data-demo', 'Plank'); doc.body.appendChild(p); p.click(); p.remove();
    check('A hold (the plank): its one photo, with no Pause or Slow motion', [...doc.querySelectorAll('#mdStage .mv-photo img')].map(i=> i.getAttribute('src')).join(' ')==='demos/plank-start.webp'
      && doc.querySelector('#moveDemoOverlay .md-controls').hidden && doc.querySelectorAll('#mdCues li').length===4);
    doc.getElementById('closeMoveDemo').click();
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
