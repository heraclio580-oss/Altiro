const {makeAccount, openDevice, checker, wait} = require('./account');
// Editing one of the plan's runs before it's done -- later this week, next week, or today's: its name and
// its distance or time, for that day only. Kept on every device, through reopening and a changed plan;
// Undo and "Reset to plan" bring the plan's back. A new name alone keeps the run's steps and its add-on, and
// a run + lift day keeps its lifting workout.
const RUNNER = {goal: 'marathon', training_days: [1, 3, 5, 6], focus_ratio: 0, weekly_miles: 20, level: 'intermediate'};
const DAY = '2026-12-28'; // a Monday
const iso = n=> new Date(Date.parse(DAY) + n*864e5).toISOString().slice(0, 10);
(async()=>{
  const check = checker();
  const acc = makeAccount(RUNNER), a = await openDevice(acc, {day: DAY});
  const {el, doc, flat} = a;
  const rows = async x=>{ x.closeAll(); await x.go('week'); return [...x.doc.querySelectorAll('#weekList .plan-row')].map(r=> x.flat(r.querySelector('.prow-body') || r.querySelector('.prow-title').parentElement)); };
  const open = async(x, n)=>{ x.closeAll(); return x.preview(n); };
  const steps = x=> [...x.doc.querySelectorAll('#wpBreakdown .wp-ex')].map(li=> x.flat(li)).concat(x.flat('wpRunHow'));
  const edit = async(x, name, amount)=>{ x.el('wpEditBtn').click(); await wait(20); if(name!=null) x.el('manualNameInput').value = name; if(amount!=null) x.el('manualVolumeInput').value = amount; x.el('saveManualEntry').click(); await wait(60); };
  const log = n=> acc.t.workout_logs.find(r=> r.log_date===iso(n)) || {};

  const before = await rows(a);
  const tempo = before.findIndex(t=> /at tempo pace/.test(t)), later = before.findIndex((t, i)=> i>7 && /\d mi/.test(t));
  check('the plan has a tempo run this week and a run next week', tempo>0 && tempo<7 && later>7, before);

  await open(a, tempo);
  const plainSteps = steps(a);
  check('a run to come has Edit', !el('wpEditBtn').hidden && plainSteps.length===4 && plainSteps.every(Boolean), plainSteps);
  el('wpEditBtn').click(); await wait(20);
  check('Edit: its name, and its distance or time -- nothing about lifting or rounds', el('manualNameInput').value==='Tempo Run' && /mi at tempo pace/.test(el('manualVolumeInput').value)
    && !el('manualVolumeSection').hidden && el('createExercisesSection').hidden && el('createIntervalSection').hidden && el('manualTypeSection').hidden && el('createCompletedSection').hidden, el('manualVolumeInput').value);
  el('saveManualEntry').click(); await wait(60);
  check('saved with nothing changed, nothing changes', !log(tempo).planned_type && JSON.stringify(await rows(a))===JSON.stringify(before));

  await open(a, tempo); await edit(a, 'River Path Tempo');
  check('renamed: said so, with Undo', flat('toastMsg')==='Changes saved' && !el('toastUndo').hidden);
  check('the preview has the new name and the same steps', flat('wpTitle').startsWith('River Path Tempo') && JSON.stringify(steps(a))===JSON.stringify(plainSteps), [flat('wpTitle'), steps(a)]);
  let now = await rows(a);
  check('Plan has it that day, the rest as it was', /River Path Tempo/.test(now[tempo]) && before.every((t, i)=> i===tempo || t===now[i]), now[tempo]);
  check('saved to the account, still to do', log(tempo).planned_title==='River Path Tempo' && log(tempo).planned_type==='run' && !log(tempo).completed_override && !log(tempo).performance, log(tempo));
  el('toastUndo').click(); await wait(80);
  check('Undo puts the plan\'s back', JSON.stringify(await rows(a))===JSON.stringify(before) && !log(tempo).planned_title, log(tempo));

  await open(a, tempo); await edit(a, 'River Path Tempo');
  await open(a, later); const nextWas = before[later]; await edit(a, 'Trail Run', '5 mi');
  now = await rows(a);
  check('next week too: name and distance', /Trail Run/.test(now[later]) && /5 mi/.test(now[later]) && !/Trail Run/.test(nextWas), now[later]);

  const b = await openDevice(acc, {day: DAY, name: 'tablet', lang: 'es'});
  const es = await rows(b);
  check('another phone has both', /River Path Tempo/.test(es[tempo]) && /a ritmo de tempo/.test(es[tempo]) && /Trail Run/.test(es[later]), [es[tempo], es[later]]);
  await open(b, tempo);
  check('...with its steps', steps(b).length===plainSteps.length, steps(b));
  await open(b, later); await edit(b, null, '8 km');
  check('changed there', log(later).planned_detail==='8 km' && log(later).planned_title==='Trail Run', log(later));
  b.close();

  // The day it comes: Today, its add-on, recording it.
  const c = await openDevice(acc, {day: iso(tempo), name: 'that day'});
  const plainDay = await openDevice(makeAccount(RUNNER), {day: iso(tempo)});
  const paired = x=> [...x.doc.querySelectorAll('#sessionCard .paired')].map(e=> x.flat(e)).filter(t=> /paired/i.test(t)).join();
  check('on the day, Today has it, with the add-on it was paired with', /^River Path Tempo/.test(c.flat(c.doc.querySelector('#sessionCard .title'))) && paired(c)===paired(plainDay) && !!paired(c), [paired(c), paired(plainDay)]);
  plainDay.close();
  await c.start(); c.el('logPerfDistanceInput').value = '4'; c.el('logPerfTimeMInput').value = '36'; c.el('saveLogPerf').click(); await wait(150); c.el('badgeOverlay').hidden = true;
  check('done, it has that name, with the pencil', c.flat('summarySessTitle').startsWith('River Path Tempo') && !c.el('summaryRenameBtn').hidden, c.flat('summarySessTitle'));
  c.el('summaryRenameBtn').click(); c.el('summaryRenameInput').value = 'River Tempo'; c.el('summaryRenameSave').click(); await wait(80);
  check('and can be renamed again', c.flat('summarySessTitle').startsWith('River Tempo') && /River Tempo/.test((await rows(c))[tempo]), c.flat('summarySessTitle'));
  c.close();

  // The plan's own name and distance typed back: the plan's run again.
  a.close();
  const d = await openDevice(acc, {day: DAY, name: 'again'});
  d.closeAll(); await d.go('week'); await open(d, later);
  const fresh = await openDevice(makeAccount(RUNNER), {day: DAY}); await open(fresh, later); fresh.el('wpEditBtn').click(); await wait(20);
  const planAmount = fresh.el('manualVolumeInput').value, planTitle = fresh.el('manualNameInput').value; fresh.close();
  await edit(d, planTitle, planAmount);
  check('the plan\'s name and distance typed back: the plan\'s run', !log(later).planned_title && (await rows(d))[later]===nextWas, log(later));

  // Reset to plan, on the day.
  await open(d, later); await edit(d, 'Trail Run');
  d.closeAll(); await d.go('calendar');
  for(let i = 0; i < 2 && !d.doc.querySelector(`#calendarGrid [data-date="${iso(later)}"], [data-date="${iso(later)}"]`); i++){ const nx = d.doc.querySelector('#screen-calendar [data-cal-next], #calNext'); if(nx) nx.click(); await wait(20); }
  const cell = d.doc.querySelector(`#screen-calendar [data-date="${iso(later)}"]`);
  if(cell) cell.click(); await wait(40);
  const reset = d.el('ddResetPlanBtn');
  check('the day sheet has Edit and Reset to plan', !!reset && !!d.el('ddEditBtn'), !!cell);
  if(reset){ reset.click(); await wait(80); }
  check('reset: the plan\'s run', !log(later).planned_title && (await rows(d))[later]===nextWas, log(later));
  d.close();

  // Today's own, before it's run; and a km runner sees km.
  const acc2 = makeAccount({...RUNNER, distance_unit: 'km', training_days: [0, 2, 4, 5]}), e = await openDevice(acc2, {day: DAY, storage: {altiro_dist_unit: 'km'}});
  e.closeAll(); await e.go('home'); e.doc.getElementById('sessionDescTap').click(); await wait(40);
  const card = ()=> e.flat(e.doc.querySelector('#sessionCard .title'));
  check('today\'s run has Edit, until it is done', !!e.el('ddEditBtn'));
  e.el('ddEditBtn').click(); await wait(30);
  check('its distance in kilometres', / km/.test(e.el('manualVolumeInput').value) && !/ mi\b/.test(e.el('manualVolumeInput').value), e.el('manualVolumeInput').value);
  e.el('manualNameInput').value = 'Treadmill'; e.el('saveManualEntry').click(); await wait(80); e.closeAll(); await e.go('home');
  check('changed for today, its distance as the plan had it', /^Treadmill, 7\.2 km/.test(card()) && acc2.t.workout_logs[0].planned_detail==='4.5 mi · 2.5 mi at tempo pace', [card(), acc2.t.workout_logs]);
  e.close();

  // A run + lift day: its lifting workout stays.
  const acc3 = makeAccount({goal: 'mix', focus_ratio: 2, training_days: [0, 2, 4], weekly_miles: 15, run_lift_days: [0, 4]}), f = await openDevice(acc3, {day: DAY});
  const mix = await rows(f), lifts = ()=> [...f.doc.querySelectorAll('#weekList .prow-lift')].map(x=> f.flat(x));
  const had = lifts(), at = [...f.doc.querySelectorAll('#weekList .plan-row')].findIndex((r, i)=> i>0 && r.querySelector('.prow-lift'));
  if(at>=0){ await open(f, at); await edit(f, 'Trail Run'); const n = await rows(f);
    check('a run + lift day keeps its lifting workout', /Trail Run/.test(n[at]) && JSON.stringify(lifts())===JSON.stringify(had), [n[at], lifts()]); }
  else check('a run + lift day in this plan', false, mix);
  f.close();
  check.done();
})();
