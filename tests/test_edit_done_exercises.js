const {makeAccount, openDevice, checker, wait} = require('./account');
const {OWN, planner} = require('./planner');
// Correcting a workout after it's done: its exercises too -- added, swapped, renamed, taken out -- all kept only
// when it's saved. And while it's being done: rename, swap or remove under ⋯.
const check = checker();

(async () => {
  const acc = makeAccount(OWN), a = await openDevice(acc), p = planner(a), {el, doc, w} = a;
  const perf = () => acc.t.workout_logs.find(r => r.log_date==='2026-12-28').performance.exercises.map(e => e.key + ' ' + e.sets.map(s => (s.weight || '-') + 'x' + s.reps).join(' ')).join(' | ');
  const act = async (k, what) => { a.row(k).querySelector(`[data-ex-act="${what}"]`).click(); await wait(30); };
  const swap = async (k, to) => { await act(k, 'swap'); const i = el('exSwapInput'); i.value = to; i.dispatchEvent(new w.Event('input', {bubbles:true})); doc.querySelector('[data-swap-go]').click(); await wait(40); };
  const rename = async (k, to) => { await act(k, 'rename'); const b = a.row(k).querySelector('[data-rename-input]'); b.value = to; b.dispatchEvent(new w.Event('change', {bubbles:true})); await wait(40); };
  const fix = async () => { a.closeAll(); await a.go('home'); doc.querySelector('#weekStrip .day-cell.today').click(); await wait(30); el('ddEditBtn').click(); await wait(60); };

  // While doing it.
  await p.plan('2026-12-28', 'Table day', [['Wrist wrench', 2, 8, {w: 40}], ['Pronation lift', 2, 12], ['Hook curls', 2, 10], ['Strap work', 2, 10]]);
  await a.go('home'); await a.start();
  a.set('Pronation lift', 'weight', '25', 0); await a.tick('Pronation lift', 0);
  await rename('Pronation lift', 'Pronation curl');
  check('Doing it, renamed: the set typed and ticked stays', a.keys().join()==='Wrist wrench,Pronation curl,Hook curls,Strap work' && p.logged('Pronation curl').startsWith('25x12') && a.row('Pronation curl').querySelector('.set-check-dot').classList.contains('checked'), [a.keys(), p.logged('Pronation curl')]);
  await rename('Hook curls', 'Wrist wrench');
  check('...not to one that\'s there already', a.keys().includes('Hook curls') && /already/.test(p.toast()), p.toast());
  await swap('Hook curls', 'Back pressure');
  check('Doing it, swapped for any exercise', a.keys().join()==='Wrist wrench,Pronation curl,Back pressure,Strap work', a.keys());
  await act('Strap work', 'remove');
  check('Doing it, taken out', a.keys().join()==='Wrist wrench,Pronation curl,Back pressure', a.keys());
  el('saveLogPerf').click(); await wait(120);
  check('Saved with those', perf()==='Wrist wrench 40x8 40x8 | Pronation curl 25x12 -x12 | Back pressure -x10 -x10' || /^Wrist wrench 40x8 40x8 \| Pronation curl 25x12/.test(perf()), perf());

  // After.
  const before = perf();
  await fix();
  check('Done: "Edit · Monday, Dec 28", What you did, Save changes', /^Edit · Monday, Dec 28/.test(a.flat('logPerfTitleLabel')) && !el('logPerfDidLabel').hidden && !el('logPerfEditNote').hidden && a.flat('saveLogPerf')==='Save changes', a.flat('logPerfTitleLabel'));
  await a.add('Rows'); a.set('Rows', 'weight', '95'); a.set('Rows', 'reps', '5'); await act('Back pressure', 'remove'); a.set('Wrist wrench', 'weight', '77', 1);
  check('Exercises added and taken out', a.keys().join()==='Wrist wrench,Pronation curl,Rows' && p.logged('Wrist wrench')==='40x8 77x8', [a.keys(), p.logged('Wrist wrench')]);
  el('closeLogPerf').click(); await wait(60);
  check('Closed without saving: nothing changed', perf()===before, perf());
  await fix();
  check('...and it opens as it was', a.keys().join()==='Wrist wrench,Pronation curl,Back pressure' && p.logged('Wrist wrench')==='40x8 40x8', a.keys());
  await act('Back pressure', 'remove'); await p.undo();
  check('Undo puts one back', a.keys().join()==='Wrist wrench,Pronation curl,Back pressure', a.keys());
  a.set('Wrist wrench', 'weight', '45', 1);
  await swap('Back pressure', 'Side pressure');
  await a.add('Rows'); a.set('Rows', 'weight', '95'); a.set('Rows', 'reps', '5');
  el('saveLogPerf').click(); await wait(120);
  check('Saved: swapped, added, and the weight corrected', /^Wrist wrench 40x8 45x8 \| Pronation curl 25x12.* \| Side pressure .*x10.* \| Rows 95x5$/.test(perf()), perf());
  { const b = await openDevice(acc, {name: 'tablet'}); await b.go('home'); b.doc.querySelector('#weekStrip .day-cell.today').click(); await wait(30);
    check('On another phone: the same exercises', /Wrist wrench.*Pronation curl.*Side pressure.*Rows/.test(b.flat('dayDetailPlanRow')) && !/Back pressure/.test(b.flat('dayDetailPlanRow')), b.flat('dayDetailPlanRow')); b.close(); }
  await fix(); el('saveLogPerf').click(); await wait(100);
  check('Opened and saved again: the same', /^Wrist wrench 40x8 45x8 \| Pronation curl 25x12.* \| Side pressure .* \| Rows 95x5$/.test(perf()), perf());
  a.close();

  // An older one corrected: the next time still starts from the latest.
  const c = await openDevice(acc, {day: '2027-01-04'}), q = planner(c);
  await q.plan('2027-01-04', 'Table day', [['Wrist wrench', 2, 8]]);
  await q.finish({'Wrist wrench': [[60, 8], [60, 8]]});
  await c.go('calendar');
  const jump = async day => { for(let i = 0; i < 3 && !c.doc.querySelector(`#calGrid [data-date="${day}"]`); i++){ c.el('calPrev') && c.el('calPrev').click(); await wait(20); } const x = c.doc.querySelector(`#calGrid [data-date="${day}"]`); if(x) x.click(); await wait(40); return !!x; };
  if(await jump('2026-12-28')){
    if(!c.el('dayDetailOverlay').hidden){ c.el('ddEditBtn').click(); await wait(60); c.set('Wrist wrench', 'weight', '42', 0); c.el('saveLogPerf').click(); await wait(120); }
    const row = acc.t.progression_targets.filter(t => /Wrist wrench/i.test(t.session_key));
    check('An older workout corrected: that day changes', /42x8/.test(acc.t.workout_logs.find(r => r.log_date==='2026-12-28').performance.exercises[0].sets.map(s => s.weight+'x'+s.reps).join()), 'x');
    check('...the lift still starts from the last time (60)', row.length>0 && row.every(t => t.weight===60), row.map(t => t.session_key+' '+t.weight));
  } else check('(the calendar shows Dec 28)', false);
  c.close();

  // A workout logged as already done, with its exercises (as an older version saved it, without keys).
  const acc2 = makeAccount(OWN);
  acc2.t.workout_logs.push({id: 'l1', user_id: 'u1', log_date: '2026-12-28'});
  acc2.t.manual_entries.push({id: 'e1', user_id: 'u1', workout_log_id: 'l1', type: 'strength', name: 'Garage lift', volume: '', performance: {exercises: [{name: 'Rows', setCount: 3, reps: 10}, {key: 'Curls', name: 'Curls', setCount: 2, reps: 12}]}});
  const d = await openDevice(acc2), r = planner(d);
  await d.go('home'); d.doc.querySelector('#weekStrip .day-cell.today').click(); await wait(30);
  const eb = d.el('ddEditBtn'); if(eb) eb.click(); await wait(60);
  check('One logged as done before: its exercises are there to correct', !!eb && d.keys().join()==='Rows,Curls' && r.logged('Rows')==='-x10 -x10 -x10', [!!eb, d.keys()]);
  if(eb){ d.set('Rows', 'weight', '80', 0); d.el('saveLogPerf').click(); await wait(120); }
  const kept = acc2.t.manual_entries[0].performance.exercises;
  check('...and saving keeps them all', kept && kept.length===2 && kept[0].sets[0].weight===80 && kept[1].sets.length===2, kept);
  d.close();
  check.done();
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
