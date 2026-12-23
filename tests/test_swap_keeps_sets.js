const { makeAccount, openDevice, checker, wait } = require('./account.js');
// Swapping an exercise in the middle of a workout keeps the sets already done of it: they stay in the workout,
// over the one that took its place, and are saved with it -- in the history, the summary and the account.
const check = checker(), TODAY = '2026-12-28';
const perf = acc=> (acc.t.workout_logs.find(r=> r.log_date===TODAY) || {}).performance;
async function swapInSheet(a, k, n){
  a.row(k).querySelector('[data-ex-more]').click(); await wait(20);
  a.row(k).querySelector('[data-ex-act="swap"]').click(); await wait(20);
  const pick = [...a.row(k).querySelectorAll('[data-ex-act="pick"]')].filter(b=> b.getAttribute('data-ex-alt')!==n)[0], to = pick.getAttribute('data-ex-alt');
  pick.click(); await wait(40);
  return to;
}
const weighted = a=> a.keys().filter(k=> a.row(k).querySelectorAll('[data-field="weight"]').length>=3);
const notes = a=> [...a.doc.querySelectorAll('#logPerfExercisesList .swap-done')].map(x=> a.flat(x));
(async ()=>{
  const acc = makeAccount({}), a = await openDevice(acc);
  await a.start();
  const [k, other] = weighted(a).slice(1), before = a.keys();
  a.set(k, 'weight', '95', 0); a.set(k, 'reps', '8', 0); await a.tick(k, 0);
  a.set(k, 'weight', '105', 1); a.set(k, 'reps', '6', 1); await a.tick(k, 1);
  a.set(other, 'weight', '50', 0); await a.tick(other, 0);
  const name = a.flat(a.row(k).querySelector('.ex-head-t')).replace(/ \d+ x .*/, '');
  const to = await swapInSheet(a, k);
  check('Swapped: the new one takes its place', a.keys().join()===before.map(x=> x===k ? to : x).join(), a.keys());
  check('...the 2 sets done stay, over it', notes(a).length===1 && notes(a)[0].endsWith(': 2 sets done before you swapped') && a.row(to).previousElementSibling.classList.contains('swap-done'), notes(a));
  check('...and it says they\'re kept', /^Swapped for .+\. Your 2 finished .+ sets are kept\.$/.test(a.flat('toastMsg')), a.flat('toastMsg'));
  check('...the new one starts fresh', !a.row(to).querySelector('.set-check-dot.checked'));
  check('...the others are as they were', a.row(other).querySelectorAll('[data-field="weight"]')[0].value==='50' && !!a.row(other).querySelector('.set-check-dot.checked'));
  a.el('toastUndo').click(); await wait(40);
  check('Undo: back with its sets typed and ticked', a.keys().join()===before.join() && !notes(a).length && a.row(k).querySelectorAll('.set-check-dot.checked').length===2 && a.row(k).querySelectorAll('[data-field="weight"]')[1].value==='105');
  await swapInSheet(a, k);
  // Swapped again, then back to the first.
  const third = await swapInSheet(a, to, k);
  check('Swapped again: the first one\'s sets are over the newest', third!==k && a.keys().includes(third) && a.row(third).previousElementSibling.classList.contains('swap-done'), [third, notes(a)]);
  await wait(20);
  // Closed and opened again in the middle.
  const storage = a.storage(), b = await openDevice(acc, {storage});
  b.closeAll(); await b.go('home'); await b.start();
  check('Altiro closed in the middle: still there', notes(b).length===1, notes(b));
  await b.tick(third, 0);
  b.el('saveLogPerf').click(); await wait(120);
  const p = perf(acc), out = p && p.exercises.find(e=> e.key===k), at = p ? p.exercises.findIndex(e=> e.key===k) : -1;
  check('Saved with the workout: the 2 sets done, and only those', out && JSON.stringify(out.sets)==='[{"weight":95,"reps":8},{"weight":105,"reps":6}]' && out.weight===105, out);
  check('...before the one that took its place', p && p.exercises[at+1].key===third, p && p.exercises.map(e=> e.key));
  check('...in the summary', b.flat('summaryExercisesList').includes('95x8, 105x6') && b.flat('summaryExercisesList').includes(p.exercises[at].name), b.flat('summaryExercisesList').slice(0, 300));
  check('...the lift doesn\'t go up for a workout cut short', !acc.t.progression_targets.some(t=> t.session_key==='strength:'+k && t.weight>105), acc.t.progression_targets.filter(t=> t.session_key==='strength:'+k));
  // Edited afterwards: still there.
  await b.go('home'); b.doc.querySelector('#weekStrip .day-cell.today').click(); await wait(30); b.el('dayDetailPlanRow').click(); await wait(40);
  const edit = b.el('summaryEditBtn'); check('(set-up) Edit is there', !edit.hidden);
  if(!edit.hidden){ edit.click(); await wait(60);
    check('Edit shows them', notes(b).length===1 && / 2 sets done before you swapped$/.test(notes(b)[0]), notes(b));
    b.el('saveLogPerf').click(); await wait(100);
    check('...and saving again keeps them, once', perf(acc).exercises.filter(e=> e.key===k).length===1 && perf(acc).exercises.find(e=> e.key===k).sets.length===2, perf(acc).exercises.map(e=> e.key)); }
  a.close(); b.close();

  // Through Change exercises, and back again.
  const acc2 = makeAccount({}), c = await openDevice(acc2);
  await c.start();
  const k2 = weighted(c)[1];
  c.set(k2, 'weight', '77', 0); await c.tick(k2, 0);
  const change = async pick=>{ c.el('logPerfChangeExercisesBtn').click(); await wait(40); const i = c.wpKeys().indexOf(pick.from); c.doc.querySelector(`#wpExerciseList [data-change="${i}"]`).click(); await wait(15);
    const alt = pick.to ? c.doc.querySelector(`#wpExerciseList [data-alt="${pick.to}"]`) : c.doc.querySelector('#wpExerciseList [data-alt]'); const to = alt.getAttribute('data-alt'); alt.click(); await wait(15); c.doc.querySelector('[data-scope="one"]').click(); await wait(30); c.el('closeWorkoutPreview').click(); await wait(60); return to; };
  const t2 = await change({from: k2});
  check('Through Change exercises too', notes(c).length===1 && / 1 set done before you swapped$/.test(notes(c)[0]) && c.keys().includes(t2), notes(c));
  await change({from: t2, to: k2});
  check('Swapped back: it carries on where it was', !notes(c).length && c.row(k2).querySelectorAll('[data-field="weight"]')[0].value==='77' && c.row(k2).querySelectorAll('.set-check-dot.checked').length===1, notes(c));
  // Nothing done yet: nothing to keep.
  const k3 = weighted(c)[2]; await swapInSheet(c, k3);
  check('Nothing done of it yet: just swapped', !notes(c).length && /just today$/.test(c.flat('toastMsg')), c.flat('toastMsg'));
  c.close();
  check.done();
})().catch(e=>{ console.log('TEST THREW:', e.stack || e); process.exit(1); });
