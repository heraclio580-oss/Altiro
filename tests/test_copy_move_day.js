const {makeAccount, openDevice, checker, wait} = require('./account');
const {OWN, planner} = require('./planner');
// A day's workouts copied to other days, or moved to one -- next to what's there, the days in between as they are.
const check = checker();

(async () => {
  const acc = makeAccount(OWN), a = await openDevice(acc), p = planner(a), {el, doc} = a;
  await p.plan('2026-12-31', 'Table day', [['Wrist wrench', 3, 8, {w: 40}], ['Hook curls', 3, 10]]);
  await p.plan('2026-12-31', 'Core', [['Plank', 2, null, {sec: '0:45'}]]);
  await p.plan('2027-01-07', 'Leg day', [['Back Squat', 3, 5]]);
  await p.open('2026-12-31');
  await p.copy(['2027-01-07', '2027-01-14']);
  const items = [...doc.querySelectorAll('[data-cm-item]')];
  check('Lists the day\'s workouts, both ticked', items.map(a.flat).join(' | ')==='Table day2 exercises, 6 sets | Core1 exercise, 2 sets' && items.every(i => i.getAttribute('aria-checked')==='true'), items.map(a.flat));
  check('A dot on the day with a workout; the day itself and past days can\'t be picked', doc.querySelector('#cmCal [data-date="2027-01-07"]').classList.contains('dot') && !doc.querySelector('#cmCal [data-date="2027-01-08"]').classList.contains('dot'));
  check('The button says how many days', a.flat('cmApply')==='Copy to 2 days', a.flat('cmApply'));
  await p.go();
  check('Copied, and says so', p.toast()==='2 workouts copied to Jan 7 and Jan 14', p.toast());
  check('Next to what was there; the original stays', /Leg day/.test(await p.all('2027-01-07')) && /Table day/.test(await p.all('2027-01-07')) && /Core/.test(await p.all('2027-01-07')) && /Table day/.test(await p.all('2027-01-14')) && /Table day/.test(await p.all('2026-12-31')), await p.all('2027-01-07'));
  { a.closeAll(); await a.go('week'); const x = p.row('2027-01-07').querySelector('.prow-extra');
    for(const t of ['pointerdown', 'pointerup']) x.dispatchEvent(new a.w.PointerEvent(t, {bubbles:true, clientX:10, clientY:10, pointerId:1, button:0})); await wait(30);
    check('...and opens with a tap on the Plan page', !el('workoutPreviewOverlay').hidden && a.flat('wpTitle')==='Table day', a.flat('wpTitle')); }
  await p.open('2027-01-14');
  check('Planned weights come along', p.lines()[0]==='Wrist wrench: 40 × 8 · 40 × 8 · 40 × 8 lb' || p.lines()[0]==='Wrist wrench: 3 × 8 · 40 lb', p.lines());
  await p.edit(); p.cell(0, 0, 'w', 99); await p.save();
  await p.open('2026-12-31');
  check('Changing a copy doesn\'t change the original', !/99/.test(p.lines()[0]), p.lines());
  a.closeAll(); await wait(100);
  { const b = await openDevice(acc, {name: 'tablet'}), q = planner(b);
    check('On another phone: the same days', /Leg day/.test(await q.all('2027-01-07')) && /Table day/.test(await q.all('2027-01-07')) && /Core/.test(await q.all('2027-01-14')), await q.all('2027-01-14'));
    b.close(); }

  // Move, two weeks out; only one day can be picked.
  await p.open('2026-12-31');
  await p.copy(['2027-01-12', '2027-01-15'], {move: true, off: ['Core']});
  check('Move: one day', a.flat('cmApply')==='Move to FRI, Jan 15' && doc.querySelectorAll('#cmCal .sel').length===1, a.flat('cmApply'));
  await p.go();
  check('Moved: off its day (the one not ticked stays), onto the other', !/Table day/.test(await p.all('2026-12-31')) && /Core/.test(await p.all('2026-12-31')) && /Table day/.test(await p.title('2027-01-15')), [await p.all('2026-12-31'), await p.all('2027-01-15')]);
  await p.undo();
  check('Undo: all as it was', /Table day/.test(await p.all('2026-12-31')) && /Core/.test(await p.all('2026-12-31')) && !/Table day/.test(await p.all('2027-01-15')), [await p.all('2026-12-31'), await p.all('2027-01-15')]);
  await p.open('2026-12-31'); await p.copy(['2027-01-20'], {move: true}); await p.go(); await wait(200);
  { const b = await openDevice(acc, {name: 'tablet'}), q = planner(b);
    check('Both moved: the same on another phone', !/Table day|Core/.test(await q.all('2026-12-31')) && /Table day/.test(await q.all('2027-01-20')) && /Core/.test(await q.all('2027-01-20')), [await q.all('2026-12-31'), await q.all('2027-01-20')]);
    b.close(); }
  // Undo of a copy.
  await p.open('2027-01-20'); await p.copy(['2027-01-21', '2027-01-07']); await p.go(); await p.undo(); await wait(150);
  check('Undo of a copy takes the copies off again', !/Table day/.test(await p.all('2027-01-21')) && (await p.all('2027-01-07')).match(/Table day/g).length===1 && /Table day/.test(await p.all('2027-01-20')), [await p.all('2027-01-21'), await p.all('2027-01-07')]);
  a.close();

  // One that's done: copied as it was done; not moved.
  const acc2 = makeAccount(OWN), c = await openDevice(acc2), r = planner(c);
  await r.plan('2026-12-28', 'Table day', [['Wrist wrench', 3, 8, {w: 40}], ['Hook curls', 2, 10]]);
  await r.finish({'Wrist wrench': [[40, 8], [45, 6], [50, 4]]});
  await c.go('home'); c.doc.querySelector('#weekStrip .day-cell.today').click(); await wait(30);
  await r.copy(['2027-01-04'], {from: 'ddCopyBtn'});
  c.doc.querySelector('[data-cm="move"]').click();
  check('One that\'s done can\'t be moved, and says why', c.doc.querySelector('[data-cm-item]').disabled && !c.el('cmDoneNote').hidden && c.el('cmApply').disabled);
  c.doc.querySelector('[data-cm="copy"]').click(); await r.go();
  await r.open('2027-01-04');
  check('...copied, it has the sets that were done, and isn\'t done', r.lines()[0]==='Wrist wrench: 40 × 8 · 45 × 6 · 50 × 4 lb' && !c.el('wpEditBtn').hidden, r.lines());
  c.close();

  // Altiro's own plan: its lifting day, and a class.
  const acc3 = makeAccount({classes: [{name: 'Yoga', day: 1, days: [1]}]}), d = await openDevice(acc3), s = planner(d);
  const wed = await s.open('2026-12-30');
  check('(set-up) a lifting day of Altiro\'s plan', !!wed && wed.keys.length>2, wed);
  await s.copy(['2027-01-02']); await s.go();
  const sat = await s.open('2027-01-02');
  check('Altiro\'s own workout can be copied too, the same exercises', !!sat && sat.keys.join()===wed.keys.join(), [wed, sat]);
  await s.open('2026-12-30'); await s.copy(['2026-12-31'], {move: true}); await s.go();
  const thu = await s.open('2026-12-31');
  check('...or moved: the day it left is a rest day, the rest of the week as it was', !!thu && thu.keys.join()===wed.keys.join() && (await s.title('2026-12-30'))==='Rest Day' && !!(await s.open('2027-01-01')), [thu, await s.title('2026-12-30')]);
  d.closeAll(); await s.undo();
  const back = await s.open('2026-12-30');
  check('...Undo puts it back', !!back && back.keys.join()===wed.keys.join() && (await s.title('2026-12-31'))==='Rest Day', [back, await s.title('2026-12-31')]);
  d.close();

  // Spanish.
  const e = await openDevice(acc2, {lang: 'es', day: '2027-01-04'}), u = planner(e);
  await e.go('home'); e.doc.querySelector('#weekStrip .day-cell.today').click(); await wait(30);
  await u.copy(['2027-01-06'], {from: 'ddCopyBtn'});
  check('In Spanish', /Copiar o mover/.test(e.flat('copyMoveOverlay')) && /¿A qué días\?/.test(e.flat('copyMoveOverlay')) && /Copiar al mié, 6 ene/i.test(e.flat('cmApply')) && !/exercises|sets|From|Pick/.test(e.flat('copyMoveOverlay')), e.flat('copyMoveOverlay'));
  e.close();
  check.done();
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
