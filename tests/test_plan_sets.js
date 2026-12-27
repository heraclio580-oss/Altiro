const {makeAccount, openDevice, checker, wait} = require('./account');
const {OWN, planner} = require('./planner');
const {addCard, setRows} = require('./cards');
// Planning a workout of one's own set by set -- the weight, reps or hold time of each -- for a day ahead, and
// changing any of it before it's done. The weights are that day's: not of the workout by that name on other days.
const check = checker();
const ex = (acc, day) => acc.t.workout_logs.find(r => r.log_date===day).planned_exercises;

(async () => {
  const acc = makeAccount(OWN), a = await openDevice(acc), p = planner(a), {el, w, doc} = a;
  await p.add('2026-12-31');
  check('The sheet says what it\'s for: "Plan · Thursday, Dec 31"', /^Plan · Thursday, Dec 31/.test(a.flat(doc.querySelector('#manualEntryOverlay .sheet-head'))), a.flat(doc.querySelector('#manualEntryOverlay .sheet-head')));
  el('manualNameInput').value = 'Table day';
  addCard(w, 'Wrist wrench');
  p.cell(0, 0, 'w', 40); p.cell(0, 0, 'r', 8);
  check('The first set\'s numbers fill in the ones below it', p.form()[0]==='Wrist wrench: 40x8 40x8 40x8', p.form());
  p.cell(0, 1, 'w', 45); p.cell(0, 1, 'r', 6); p.cell(0, 2, 'w', 50); p.cell(0, 2, 'r', 4);
  p.cell(0, 0, 'w', 42.5);
  check('...but not one that has its own', p.form()[0]==='Wrist wrench: 42.5x8 45x6 50x4', p.form());
  p.cell(0, 0, 'w', 40);
  addCard(w, 'Pronation lift', 3, 12); addCard(w, 'Strap hold', 2, null, {sec: '0:30'}); addCard(w, 'Hook curls', 3, 10);
  addCard(w, 'wrist WRENCH');
  check('One that\'s in it already isn\'t added twice', p.form().length===4, p.form());
  a.doc.getElementById('createAddInput').value = 'Bench Press'; // (typed, Add not tapped)
  await p.save(); a.closeAll();
  const saved = ex(acc, '2026-12-31');
  check('Saved with every set (and the one still in the box)', saved.length===5 && saved[4].key==='Bench Press' && JSON.stringify(saved[0].plan)===JSON.stringify([{weight:40,reps:8},{weight:45,reps:6},{weight:50,reps:4}]) && saved[0].planUnit==='lb', saved);
  check('...older versions of the app still find its sets and reps', saved[0].sets===3 && saved[0].reps===8 && saved[1].reps===12 && saved[2].hold && saved[2].durationSec===30, saved);
  await p.open('2026-12-31');
  check('Opened later: each exercise with its sets', p.lines().slice(0, 4).join(' | ')==='Wrist wrench: 40 × 8 · 45 × 6 · 50 × 4 lb | Pronation lift: 3 × 12 | Strap hold: 2 × 0:30 | Hook curls: 3 × 10', p.lines());
  check('...Edit and Copy or move, and that the weights are this day\'s', !el('wpActions').hidden && a.flat('wpEditBtn')==='Edit' && a.flat('wpCopyBtn')==='Copy or move' && !el('wpDayOnlyNote').hidden);

  // Another day by the same name keeps its own.
  await p.plan('2027-01-07', 'Table day', [['Wrist wrench', 3, 10]]);
  await p.open('2027-01-07');
  check('The same workout a week later isn\'t given those weights', p.lines().join()==='Wrist wrench: 3 × 10' && el('wpDayOnlyNote').hidden, p.lines());

  // Edit: name, sets, reps, weight, an exercise's name, another exercise, one out.
  await p.open('2026-12-31'); await p.edit();
  check('Edit opens it filled in', /^Edit · Thursday, Dec 31/.test(a.flat(doc.querySelector('#manualEntryOverlay .sheet-head'))) && el('manualNameInput').value==='Table day' && p.form()[0]==='Wrist wrench: 40x8 45x6 50x4' && p.form()[2]==='Strap hold: -x0:30 -x0:30' && a.flat('saveManualEntry')==='Save changes', p.form());
  check('...without asking what kind of workout, or whether it\'s done', el('manualTypeSection').hidden && el('createLiveToggle').closest('[hidden]')!==null);
  el('closeManualEntry').click(); await wait(20);
  check('Closing it changes nothing', JSON.stringify(ex(acc, '2026-12-31'))===JSON.stringify(saved));
  await p.edit(); await p.save();
  check('Saving with nothing changed leaves it exactly as it was', JSON.stringify(ex(acc, '2026-12-31'))===JSON.stringify(saved), ex(acc, '2026-12-31'));
  await p.edit();
  el('manualNameInput').value = 'Table night';
  p.cell(0, 2, 'w', 55); p.card(0).querySelector('[data-pc-add]').click(); await wait(5);
  check('+ Add a set repeats the last one', p.form()[0]==='Wrist wrench: 40x8 45x6 55x4 55x4', p.form()[0]);
  p.act(1, 'rename'); { const b = p.card(1).querySelector('.ex-name'); b.value = 'Pronation curl'; b.dispatchEvent(new w.Event('change', {bubbles:true})); }
  p.act(3, 'swap'); { const i = p.card(3).querySelector('#exSwapInput'); i.value = 'Back Pressure'; i.dispatchEvent(new w.Event('input', {bubbles:true})); p.card(3).querySelector('[data-swap-go]').click(); }
  p.act(4, 'remove');
  await p.save();
  check('All of it saved: 4 sets, renamed, swapped, one taken out', p.lines().join(' | ')==='Wrist wrench: 40 × 8 · 45 × 6 · 55 × 4 · 55 × 4 lb | Pronation curl: 3 × 12 | Strap hold: 2 × 0:30 | Back Pressure: 3 × 10' && a.flat('wpTitle')==='Table night', p.lines());
  await p.edit(); p.act(1, 'remove'); await wait(5); await p.undo();
  check('Taken out by mistake: Undo puts it back where it was', p.form().map(x => x.split(':')[0]).join()==='Wrist wrench,Pronation curl,Strap hold,Back Pressure', p.form());
  // Superset, remove the middle one, undo.
  p.card(1).querySelector('.ss-link').click(); p.card(2).querySelector('.ss-link').click();
  check('Three linked: one block', doc.querySelectorAll('#createExercisesList .ex-block').length===2);
  p.act(1, 'remove'); await wait(5); await p.undo();
  check('...the middle one taken out and put back: still in order, still linked', p.form().map(x => x.split(':')[0]).join()==='Wrist wrench,Pronation curl,Strap hold,Back Pressure' && doc.querySelectorAll('#createExercisesList .ex-block').length===2, p.form());
  el('closeManualEntry').click(); a.closeAll();

  // On another phone.
  const b = await openDevice(acc, {name: 'tablet'}), q = planner(b);
  await q.open('2026-12-31');
  check('On another phone: the same', q.lines()[0]==='Wrist wrench: 40 × 8 · 45 × 6 · 55 × 4 · 55 × 4 lb' && b.flat('wpTitle')==='Table night', q.lines());
  b.close(); a.close();

  // The day comes.
  const c = await openDevice(acc, {day: '2026-12-31'}), r = planner(c);
  await c.go('home');
  check('Its day, on Today: the weights planned', /Wrist wrench\s*4 sets · 40–55 lb/.test(c.flat('sessionCard')), c.flat('sessionCard').slice(0, 200));
  await c.start();
  check('Doing it: every set starts from what was planned', r.logged('Wrist wrench')==='40x8 45x6 55x4 55x4' && r.logged('Pronation curl')==='-x12 -x12 -x12' && r.logged('Strap hold')==='-x0:30 -x0:30', [r.logged('Wrist wrench'), r.logged('Pronation curl'), r.logged('Strap hold')]);
  c.set('Wrist wrench', 'weight', '60', 3);
  c.el('saveLogPerf').click(); await wait(120); c.closeAll();
  await c.go('home'); doc && c.doc.querySelector('#weekStrip .day-cell.today').click(); await wait(30);
  check('Done: the day shows what was lifted (up to 60), not what was planned', /40–60 lb/.test(c.flat('dayDetailPlanRow')), c.flat('dayDetailPlanRow'));
  // Planned without a weight: last time's.
  await r.open('2027-01-07');
  check('A week later, planned without weights: what was lifted last, for the reps planned', r.lines()[0]==='Wrist wrench: 40 × 10 · 45 × 10 · 55 × 10 lb' && c.el('wpDayOnlyNote').hidden, r.lines());
  c.close();
  const d = await openDevice(acc, {day: '2027-01-07'}), s = planner(d);
  await d.go('home'); await d.start();
  check('...and on its day, it starts from those', d.keys().join()==='Wrist wrench' && s.logged('Wrist wrench')==='40x10 45x10 55x10', s.logged('Wrist wrench'));
  d.close();

  // Kilograms, and a switch of units after planning.
  {
    const acc2 = makeAccount({...OWN, weight_unit: 'kg'}), k = await openDevice(acc2, {storage: {altiro_weight_unit: 'kg'}}), pk = planner(k);
    await pk.plan('2026-12-30', 'Arms', [['Hook curls', 3, 5, {w: 20}]]);
    await pk.open('2026-12-30');
    const unit = /kg/.test(pk.lines()[0]) ? 'kg' : 'lb';
    check('Planned in the unit used', unit==='kg' && pk.lines()[0]==='Hook curls: 20 × 5 · 20 × 5 · 20 × 5 kg' || pk.lines()[0]==='Hook curls: 3 × 5 · 20 kg', pk.lines());
    k.closeAll(); k.doc.querySelector('[data-wunit="lb"]').click(); await wait(50);
    await pk.open('2026-12-30');
    check('...switched to pounds: shown in pounds', /45( × 5|.*lb)/.test(pk.lines()[0]) && /lb/.test(pk.lines()[0]), pk.lines());
    k.doc.querySelector('[data-wunit="kg"]').click(); await wait(50); await pk.open('2026-12-30');
    check('...and back: 20 kg, as typed', /20/.test(pk.lines()[0]) && /kg/.test(pk.lines()[0]), pk.lines());
    k.close();
  }
  // Spanish.
  {
    const e = await openDevice(makeAccount(OWN), {lang: 'es'}), pe = planner(e);
    await pe.add('2026-12-31');
    check('In Spanish: "Planear · jueves, dic 31"', /jueves/i.test(e.flat(e.doc.querySelector('#manualEntryOverlay .sheet-head'))) && !/Thursday|Plan · T/.test(e.flat(e.doc.querySelector('#manualEntryOverlay .sheet-head'))), e.flat(e.doc.querySelector('#manualEntryOverlay .sheet-head')));
    addCard(e.w, 'Hook curls');
    check('...no English left on the card', !/Add a set|Rename|Swap|Remove|Hold/.test(e.flat(pe.card(0))), e.flat(pe.card(0)));
    e.close();
  }
  check.done();
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
