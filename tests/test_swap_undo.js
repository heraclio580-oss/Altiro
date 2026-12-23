const { makeAccount, openDevice, wait } = require('./account.js');

// Swapping an exercise in "Change exercises" can be undone: from the message, and later from the note under it.
let failed = 0;
const check = (label, ok, detail)=>{ console.log(label+':', ok ? 'OK' : 'FAIL ' + JSON.stringify(detail)); if(!ok) failed++; };
(async()=>{
  const acc = makeAccount({lift_split: 'full', created_at: '2026-12-26T10:00:00+00:00'}), d = await openDevice(acc);
  d.closeAll();
  const toast = ()=> d.flat('toastMsg'), row = i=> d.doc.querySelectorAll('#wpExerciseList .wp-ex')[i], note = i=> d.flat(row(i).querySelector('.wp-ex-note'));
  const change = (i, scope, pick)=>{ row(i).querySelector('[data-change]').click(); const alts = [...d.doc.querySelectorAll('#wpExerciseList [data-alt]')].filter(b=> b.getAttribute('data-alt')!=='skip' && !b.classList.contains('selected'));
    const alt = pick ? d.doc.querySelector(`#wpExerciseList [data-alt="${pick}"]`) : alts[0]; const key = alt.getAttribute('data-alt'); alt.click(); d.doc.querySelector(`[data-scope="${scope}"]`).click(); return key; };
  const saved = ()=> (acc.t.planned_workouts[0] || acc.t.workout_logs[0] || {});
  await d.start(); d.el('logPerfChangeExercisesBtn').click(); await wait(50);
  const before = d.wpKeys(), rx = d.flat(row(1).querySelector('.wp-ex-main'));

  const to = change(1, 'one');
  check('Swapped for today: the message names it, with Undo', new RegExp('^Swapped for .*, just today$').test(toast()) && !d.el('toastUndo').hidden && d.wpKeys()[1]===to, toast());
  check('...and a note under it', /^Replaces .*, just todayUndo$/.test(note(1)), note(1));
  d.el('toastUndo').click(); await wait(50);
  check('Undo in the message: as it was', d.wpKeys().join()===before.join() && d.flat(row(1).querySelector('.wp-ex-main'))===rx, [d.wpKeys(), d.flat(row(1).querySelector('.wp-ex-main')), rx]);

  change(1, 'one'); const second = change(1, 'one');
  check('Swapped twice: the note still names the first one', new RegExp('^Replaces ').test(note(1)) && d.wpKeys()[1]===second, note(1));
  d.el('closeWorkoutPreview').click(); await wait(50);
  await d.start(); d.el('logPerfChangeExercisesBtn').click(); await wait(50);
  check('Closed and opened again: the note is still there', /Undo$/.test(note(1)), note(1));
  d.doc.querySelector('[data-undo-day]').click(); await wait(50);
  check('Undo in the note: the first one, with its own numbers', d.wpKeys().join()===before.join() && d.flat(row(1).querySelector('.wp-ex-main'))===rx && !d.doc.querySelector('[data-undo-day]'), [d.wpKeys(), d.flat(row(1).querySelector('.wp-ex-main')), rx]);

  // A set done, then swapped and undone from the note: the set is back.
  d.el('closeWorkoutPreview').click(); await wait(50);
  const dots = k=> [...d.doc.querySelectorAll('#logPerfExercisesList .exercise-log-row')].find(r=> r.getAttribute('data-exercise-key')===k).querySelectorAll('.set-check-dot.checked').length;
  [...d.doc.querySelectorAll('#logPerfExercisesList .exercise-log-row')].find(r=> r.getAttribute('data-exercise-key')===before[1]).querySelector('.set-check-dot').click(); await wait(30);
  d.el('logPerfChangeExercisesBtn').click(); await wait(50);
  change(1, 'one');
  check('With a set done: the message says it\'s kept', /set is kept/.test(toast()), toast());
  d.doc.querySelector('[data-undo-day]').click(); await wait(30); d.el('closeWorkoutPreview').click(); await wait(50);
  check('...undone: its set is ticked again', dots(before[1])===1, dots(before[1]));
  d.el('logPerfChangeExercisesBtn').click(); await wait(50);
  change(1, 'one'); d.el('toastUndo').click(); await wait(30); d.el('closeWorkoutPreview').click(); await wait(50);
  check('...also from the message', dots(before[1])===1, dots(before[1]));

  // Every workout.
  d.el('logPerfChangeExercisesBtn').click(); await wait(50);
  const every = change(1, 'all'); await wait(400);
  check('In every workout: says so, with Undo', /in every workout$|kept\.$/.test(toast()) && !d.el('toastUndo').hidden && acc.profile.exercise_swaps[before[1]]===every, [toast(), acc.profile.exercise_swaps]);
  d.el('toastUndo').click(); await wait(400);
  check('...undone, in the account too', d.wpKeys().join()===before.join() && !(acc.profile.exercise_swaps||{})[before[1]], [d.wpKeys(), acc.profile.exercise_swaps]);
  d.el('closeWorkoutPreview').click(); await wait(50);
  check('...and its set is still ticked', dots(before[1])===1, dots(before[1]));
  console.log(failed ? `${failed} FAILED` : 'ALL DONE');
  process.exit(failed ? 1 : 0);
})().catch(e=>{ console.log('THREW', e); process.exit(1); });
