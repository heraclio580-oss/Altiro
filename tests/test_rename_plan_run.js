const {makeAccount, openDevice, checker, wait} = require('./account');
// A plan's own run (or lifting day) can be given a name of the user's own once it's done -- a recovery run
// that became a trail run. The pencil by its name on the Summary, or Edit. The name shows everywhere the
// workout does, on every device, with the miles that were run; underneath it's still the plan's workout,
// so the week and the weeks ahead don't change. Cleared, the plan's name is back.
const RUNNER = {goal: 'marathon', training_days: [1, 3, 5, 6], focus_ratio: 0, weekly_miles: 20, level: 'intermediate'};
const DAY = '2026-12-27';
(async()=>{
  const check = checker();
  const acc = makeAccount(RUNNER), a = await openDevice(acc, {day: DAY});
  const {el, w, doc, flat} = a;
  const key = (x, k)=> x.dispatchEvent(new w.KeyboardEvent('keydown', {key: k, bubbles: true, cancelable: true}));
  const plan = async x=>{ x.closeAll(); await x.go('week'); return [...x.doc.querySelectorAll('#weekList .plan-row')].map(r=> x.flat(r.querySelector('.prow-title'))); };
  const log = ()=> acc.t.workout_logs.find(r=> r.log_date===DAY);
  const name = async(x, to)=>{ x.el('summaryRenameBtn').click(); await wait(10); x.el('summaryRenameInput').value = to; x.el('summaryRenameSave').click(); await wait(60); };

  const before = await plan(a);
  const was = before[6];
  check('Sunday is a run from the plan', !!was && !/rest/i.test(was), before);
  await a.go('home');
  await a.start();
  check('no name box while it is being recorded', el('logPerfNameSection').hidden);
  el('logPerfDistanceInput').value = '5.07'; el('logPerfTimeHInput').value = '1'; el('logPerfTimeMInput').value = '9'; el('logPerfTimeSInput').value = '24';
  el('saveLogPerf').click(); await wait(150); el('badgeOverlay').hidden = true;
  const shown = flat('summarySessTitle'), planName = log().performance.session.en.title;
  check('Workout Complete has the plan\'s name, and a pencil', shown.startsWith(planName) && !el('summaryRenameBtn').hidden, shown);
  check('the pencil says what it does', el('summaryRenameBtn').getAttribute('aria-label')==='Rename this workout');

  el('summaryRenameBtn').click();
  check('tapped, it opens a box with the name in it', !el('summaryRename').hidden && el('summaryRenameInput').value===planName);
  el('summaryRenameInput').value = 'Nope'; key(el('summaryRenameInput'), 'Escape');
  check('Escape leaves it alone', el('summaryRename').hidden && flat('summarySessTitle')===shown);
  await name(a, '  Trail   Run ');
  check('named: the new name, with the miles run', flat('summarySessTitle')==='Trail Run, 5.07 mi', flat('summarySessTitle'));
  check('...and it says so', flat('toastMsg')==='Name saved', flat('toastMsg'));
  check('saved with the run, the plan\'s workout kept underneath', log().performance.named==='Trail Run' && log().performance.session.en.title===planName && !log().performance.session.named && !log().planned_title, log());
  check('its miles and time are untouched', log().performance.distance===5.07 && log().actual_run_distance===5.07, log().performance);
  check('the share card has it', (()=>{ el('shareWorkoutBtn').click(); return true; })());
  a.closeAll();

  await a.go('home');
  check('Today shows it', /^Trail Run, 5\.07 mi/.test(flat(doc.querySelector('#sessionCard .title'))), flat(doc.querySelector('#sessionCard .title')));
  check('...without the plan\'s steps for the run it wasn\'t', !doc.querySelector('#sessionCard .run-steps, #sessionCard .run-breakdown'));
  const after = await plan(a);
  check('Plan shows it that day, every other day as it was', after[6]==='Trail Run' && before.every((t, i)=> i===6 || t===after[i]), after);

  // Another device.
  const b = await openDevice(acc, {day: DAY, name: 'tablet', lang: 'es'});
  check('another device shows it, in either language', /^Trail Run, /.test(b.flat(b.doc.querySelector('#sessionCard .title'))), b.flat(b.doc.querySelector('#sessionCard .title')));
  b.close();

  // The next day: from the Plan page, Edit has the name too.
  const c = await openDevice(acc, {day: '2026-12-28', name: 'later'});
  const next = await openDevice(makeAccount(RUNNER), {day: '2026-12-28'});
  check('next week is the plan it would have been', JSON.stringify((await plan(c)).slice(1))===JSON.stringify((await plan(next)).slice(1)));
  next.close(); c.close();

  // Edit: the box is there, and keeps the rest.
  a.closeAll(); await a.go('home');
  doc.getElementById('sessionDescTap').click(); await wait(60);
  check('opened again, its Summary has the name and the pencil', flat('summarySessTitle').startsWith('Trail Run · ') && !el('summaryRenameBtn').hidden, flat('summarySessTitle'));
  el('summaryEditBtn').click(); await wait(40);
  check('Edit says it is an edit, with the name at the top', flat('logPerfTitleLabel').startsWith('Edit') && flat('saveLogPerf')==='Save changes' && !el('logPerfNameSection').hidden && el('logPerfNameInput').value==='Trail Run', [flat('logPerfTitleLabel'), flat('saveLogPerf')]);
  el('logPerfDistanceInput').value = '5.2'; el('saveLogPerf').click(); await wait(100);
  check('a corrected distance keeps the name', log().performance.named==='Trail Run' && log().performance.distance===5.2, log().performance);
  el('summaryEditBtn').click(); await wait(40);
  el('logPerfNameInput').value = 'Holiday Trail Run'; el('saveLogPerf').click(); await wait(100);
  check('renamed from Edit', log().performance.named==='Holiday Trail Run' && flat('summarySessTitle').startsWith('Holiday Trail Run · '), flat('summarySessTitle'));

  // Cleared, or the plan's name typed back.
  await name(a, '');
  check('left empty, the plan\'s name is back', !('named' in log().performance) && flat('summarySessTitle').startsWith(planName+' · '), flat('summarySessTitle'));
  await name(a, 'Hills <b>x</b>');
  a.closeAll(); await a.go('home');
  check('a name is shown as it is typed', flat(doc.querySelector('#sessionCard .title')).startsWith('Hills <b>x</b>'));
  doc.getElementById('sessionDescTap').click(); await wait(60);
  await name(a, planName);
  check('the plan\'s name typed back is the plan\'s name', !('named' in log().performance), log().performance);
  check('and the plan is as it was', JSON.stringify(await plan(a))===JSON.stringify(before));
  a.close();

  // Offline: kept, and sent once back.
  const acc2 = makeAccount(RUNNER);
  const d = await openDevice(acc2, {day: DAY});
  await d.start(); d.el('logPerfDistanceInput').value = '4'; d.el('logPerfTimeMInput').value = '40'; d.el('saveLogPerf').click(); await wait(150); d.el('badgeOverlay').hidden = true;
  d.net.down = true; await name(d, 'Beach Run'); d.net.down = false; await d.online(); await wait(200);
  check('named with no signal, it is saved once there is', acc2.t.workout_logs[0].performance.named==='Beach Run', acc2.t.workout_logs[0].performance);
  d.close();

  // A lifting day of the plan's.
  const acc3 = makeAccount({}), g = await openDevice(acc3, {day: '2026-12-28'});
  await g.start(); g.el('saveLogPerf').click(); await wait(150); g.el('badgeOverlay').hidden = true;
  const lifts = JSON.stringify(acc3.t.workout_logs[0].performance.exercises);
  await name(g, 'Garage Session');
  check('a lifting day too, its sets as they were', g.flat('summarySessTitle').startsWith('Garage Session') && JSON.stringify(acc3.t.workout_logs[0].performance.exercises)===lifts, g.flat('summarySessTitle'));
  g.close();
  check.done();
})();
