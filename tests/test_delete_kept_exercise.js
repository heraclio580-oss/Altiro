const { makeAccount, openDevice, checker, wait } = require('./account.js');
// Two exercises added to a 10-exercise full body workout and kept ("Every Full Body day"), then deleted: every
// way of deleting one asks once -- out of the plan, or just this day -- and the answer holds through clearing
// the workout and changing the plan. (They used to come back each time.)
const FB = {exercises_per_workout: 10, lift_split: 'full'}, G = '__add:Full Body Strength', A = 'Alpha Curl', B = 'Beta Press';
const check = checker();
const kept = acc=> ((acc.profile.exercise_swaps || {})[G] || []);
const mine = ks=> (ks || []).filter(k=> k===A || k===B).join('+') || 'none';
async function withTwo(o){
  const acc = makeAccount(FB), a = await openDevice(acc, o);
  await a.start(); await a.keep(A); await a.keep(B); await wait(40);
  return a;
}
// Every full body day coming up on the Plan page: which of the two it has. (Today's: the workout itself.)
async function plan(a){
  a.closeAll(); const out = [];
  for(let n=0; n<14; n++){ const p = await a.preview(n); if(p && /Full Body|Cuerpo/.test(p.title)) out.push(mine(p.keys)); }
  a.closeAll(); return out;
}
async function today(a){ a.closeAll(); await a.go('home'); await a.start(); const k = mine(a.keys()); a.closeAll(); return k; }
const all = (list, v)=> list.length>=3 && list.every(x=> x===v);
// "Clear" on this week (Altiro's workouts), then the plan put back and changed in Adjust.
async function readjust(a){
  await a.go('home');
  const ov = a.el('adjustOverlay');
  [...a.doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='adjust').click(); await wait(30);
  if(ov.hidden) throw new Error('Adjust did not open');
  a.el('applyAdjust').click(); await wait(60);
}
(async ()=>{
  // ---- Out of the plan ----
  let a = await withTwo();
  check('(set-up) the two are kept in the plan, on every full body day', kept(a.acc).length===2 && all(await plan(a), A+'+'+B), await plan(a));
  await a.start();
  const keys = a.keys();
  await a.del([A, B]);
  check('Deleting them asks: from the plan too?', !a.el('keptDelOverlay').hidden && a.flat('keptDelAsk')==='Alpha Curl and Beta Press are in every Full Body day.', a.flat('keptDelAsk'));
  check('...take out of my plan, or just today', a.flat('keptDelPlan')==='Take out of my planGone from every Full Body day from now on' && a.flat('keptDelJust')==='Just todayBack in your next Full Body day', a.flat('keptDelJust'));
  check('...nothing is deleted until it\'s answered', a.keys().length===keys.length);
  a.el('keptDelCancel').click(); await wait(20);
  check('Cancel: nothing changes, and they\'re still picked', a.el('keptDelOverlay').hidden && a.keys().length===keys.length && kept(a.acc).length===2 && !a.el('logPerfDelGo').disabled);
  a.el('logPerfDelGo').click(); await wait(20); a.el('keptDelPlan').click(); await wait(80);
  check('Take out of my plan: gone from the workout', mine(a.keys())==='none' && a.keys().length===keys.length-2, a.keys());
  check('...and from the account\'s plan', kept(a.acc).length===0, kept(a.acc));
  check('...it says so', a.flat('toastMsg')==='2 exercises are out of your Full Body days', a.flat('toastMsg'));
  a.el('toastUndo').click(); await wait(80);
  check('Undo puts back both, in the workout and the plan', mine(a.keys())===A+'+'+B && kept(a.acc).length===2);
  await a.del([A, B]); a.el('keptDelPlan').click(); await wait(80);
  check('Gone from every full body day', all(await plan(a), 'none'), await plan(a));
  await readjust(a);
  check('...still gone after changing the plan', all(await plan(a), 'none'), await plan(a));
  await a.go('week'); a.doc.querySelector('[data-clear-week="0"]').click(); await wait(20); a.el('applyClearBtn').click(); await wait(60);
  await readjust(a);
  const again = await openDevice(a.acc);
  check('...and after clearing the week, changing it again and opening Altiro fresh', (await plan(again)).every(x=> x==='none') && kept(a.acc).length===0, await plan(again));
  a.close(); again.close();

  // ---- Just today ----
  a = await withTwo();
  await a.del([A, B]); a.el('keptDelJust').click(); await wait(80);
  check('Just today: gone from today\'s workout, still in the plan', mine(a.keys())==='none' && kept(a.acc).length===2 && kept(a.acc).every(e=> (e.not||[]).join()==='2026-12-28'), kept(a.acc));
  check('...it says so', a.flat('toastMsg')==="2 exercises removed from today's workout", a.flat('toastMsg'));
  let p = await plan(a);
  check('...the next full body days still have them', all(p, A+'+'+B), p);
  // Today cleared back to the plan's own workout, then the plan changed.
  await a.go('week'); a.doc.querySelector('[data-clear-week="0"]').click(); await wait(20);
  a.el('applyClearBtn').click(); await wait(60); await readjust(a);
  p = await plan(a);
  let now = await today(a);
  check('...clearing the week and changing the plan doesn\'t bring them back today', now==='none' && all(p.slice(-3), A+'+'+B), [now, p]);
  a.close();

  a = await withTwo();
  await a.del([A]);
  check('One of them: asks about that one', a.flat('keptDelAsk')==='Alpha Curl is in every Full Body day.', a.flat('keptDelAsk'));
  a.el('keptDelJust').click(); await wait(60); a.el('toastUndo').click(); await wait(60);
  check('Undo on Just today: back today', mine(a.keys())===A+'+'+B && kept(a.acc).every(e=> !(e.not||[]).length), kept(a.acc));
  // One of the plan's own exercises, or one added just for today: nothing to ask.
  await a.add('Gamma Row'); a.el('logPerfKeepEx').querySelector('[data-keep-just]').click(); await wait(20);
  await a.del([a.keys()[2], 'Gamma Row']);
  check('Others are deleted without asking', a.el('keptDelOverlay').hidden && !a.keys().includes('Gamma Row') && a.flat('toastMsg')==="2 exercises removed from today's workout", a.flat('toastMsg'));

  // ---- On another day, in its preview ----
  a.closeAll();
  let n = 1; while(!(p = await a.preview(n)) || !/Full Body/.test(p.title)) n++;
  a.doc.querySelector(`#wpExerciseList [data-wp-remove="${A}"]`).click(); await wait(30);
  check('The × on another day asks too: just this day', !a.el('keptDelOverlay').hidden && /^Just this day/.test(a.flat('keptDelJust')), a.flat('keptDelJust'));
  a.el('keptDelJust').click(); await wait(60);
  check('...gone from that day only', mine(a.wpKeys())===B && kept(a.acc).length===2, a.wpKeys());
  a.el('toastUndo').click(); await wait(60);
  check('...Undo there too', mine(a.wpKeys())===A+'+'+B, a.wpKeys());
  const i = a.wpKeys().indexOf(B);
  a.doc.querySelector(`#wpExerciseList [data-change="${i}"]`).click(); await wait(20);
  a.doc.querySelector('#wpExerciseList [data-alt="skip"]').click(); await wait(20); a.doc.querySelector('#wpExerciseList [data-scope="one"]').click(); await wait(30);
  check('Change → skip asks too', !a.el('keptDelOverlay').hidden && a.flat('keptDelAsk')==='Beta Press is in every Full Body day.', a.flat('keptDelAsk'));
  a.el('keptDelPlan').click(); await wait(80);
  check('...out of the plan: gone there and everywhere', mine(a.wpKeys())===A && kept(a.acc).map(e=> e.key).join()===A, kept(a.acc));
  a.close();

  // ---- Spanish ----
  a = await withTwo({lang: 'es'});
  await a.del([A, B]);
  check('In Spanish', /^Alpha Curl y Beta Press están en cada «.+»\.$/.test(a.flat('keptDelAsk')) && /^Solo hoy/.test(a.flat('keptDelJust')) && /^Quitar de mi plan/.test(a.flat('keptDelPlan')), a.flat('keptDelAsk'));
  a.close();
  check.done();
})().catch(e=>{ console.log('TEST THREW:', e.stack || e); process.exit(1); });
