const { makeAccount, openDevice, checker, wait } = require('./account.js');
// Everything the user changes is saved: in the order it was done, sent again by itself when the connection
// comes back (even if Altiro was closed), never twice, and never over a newer change from another device.
const G = '__add:Full Body Strength', A = 'Alpha Curl', B = 'Beta Press', TODAY = '2026-12-28';
const FB = {exercises_per_workout: 10, lift_split: 'full'};
const check = checker();
const lift = (key, x)=> ({key, name: key, sets: 3, reps: 10, from: '2026-12-01', ...x});
const both = ()=> ({[G]: [lift(A), lift(B)]});
const kept = acc=> ((acc.profile.exercise_swaps || {})[G] || []).map(e=> e.key).join('+') || 'none';
const queued = a=> Object.keys(a.storage()).filter(k=> /^altiro_kept_/.test(k));
// "Take out of plan", on the next full body day.
async function openNext(a){ a.closeAll(); for(let n=1; n<9; n++){ const p = await a.preview(n); if(p && /Full Body/.test(p.title)) return p; } }
const takeOut = (a, k)=> a.doc.querySelector(`[data-stop-keep="${k}"]`).click();
const addWorkout = async (a, day, name)=>{ await a.go('week'); a.doc.querySelector(`.plan-row[data-week-idx="0"][data-day="${day}"] .prow-add`).click(); await wait(15);
  a.el('manualNameInput').value = name; a.el('saveManualEntry').click(); await wait(30); };
// The user's own workouts in the account: a day's own (planned_title), or one more on it.
const saved = acc=> acc.t.planned_workouts.map(r=> r.title).concat(acc.t.workout_logs.map(r=> r.planned_title).filter(t=> t && !/Full Body/.test(t))).sort().join();
const day = acc=> acc.t.workout_logs.find(r=> r.log_date===TODAY) || {};

const tests = [
async function order(){
  // The first save slower than the second.
  let n = 0, slow = false;
  const acc = makeAccount({...FB, exercise_swaps: both()}), a = await openDevice(acc, {net: {delay: (t, op)=> slow && t==='profiles' && op==='update' ? (++n===1 ? 400 : 10) : 0}});
  await openNext(a); slow = true;
  takeOut(a, A); await wait(30); takeOut(a, B); await wait(700);
  check('Two changes quickly, the first save slower: the last one stands', kept(acc)==='none', kept(acc));
  check('...only what changed is sent', acc.writes.filter(w=> w.table==='profiles').every(w=> Object.keys(w.payload).sort().join()==='exercise_swaps,updated_at' || 'badges' in w.payload), acc.writes.filter(w=> w.table==='profiles').map(w=> Object.keys(w.payload).join()));
  a.close();
},
async function offline(){
  // Offline: changes to the plan and to workouts, then Altiro is closed.
  const acc = makeAccount({...FB, exercise_swaps: both()}), net = {}, a = await openDevice(acc, {net});
  net.down = true;
  await openNext(a); takeOut(a, A); await wait(40); takeOut(a, B); await wait(60);
  check('With no signal, it says the change is kept', !a.el('netBar').hidden && /kept on this device/.test(a.flat('netBar')), a.flat('netBar'));
  a.closeAll();
  await addWorkout(a, 1, 'Garage Circuit'); await addWorkout(a, 1, 'Second One');
  await a.go('home'); await a.start();
  const k = a.keys()[1]; a.set(k, 'weight', '77'); await a.tick(k);
  a.el('saveLogPerf').click(); await wait(120);
  check('(nothing reached the account)', kept(acc)===A+'+'+B && !acc.t.planned_workouts.length && !day(acc).performance);
  check('It\'s all written down on the phone', queued(a).length===2, queued(a));
  const storage = a.storage(); a.close();
  // Opened again, with signal.
  const b = await openDevice(acc, {storage, settle: 700});
  check('Opened again with signal: the plan changes are in the account', kept(acc)==='none', kept(acc));
  check('...the workout too, with its weights', !!day(acc).performance && day(acc).performance.exercises.find(e=> e.key===k).sets[0].weight===77 && day(acc).completed_override===true, day(acc).performance);
  check('...and the ones added, once each', saved(acc)==='Garage Circuit,Second One', [acc.t.planned_workouts.map(r=> r.title), acc.t.workout_logs.map(r=> r.planned_title)]);
  check('...nothing is left waiting', !queued(b).length, queued(b));
  await b.go('week');
  check('...and it all shows', /Garage Circuit/.test(b.flat('weekList')));
  b.close();
},
async function comesBack(){
  // The signal comes back while it's open.
  const acc = makeAccount({...FB, exercise_swaps: both()}), net = {}, a = await openDevice(acc, {net});
  net.down = true;
  await openNext(a); takeOut(a, A); await wait(40); a.closeAll();
  await addWorkout(a, 1, 'Garage Circuit'); await wait(40);
  await a.online();
  check('Back online: saved by itself', kept(acc)===B && !queued(a).length, [kept(acc), queued(a)]);
  check('...and it says Saved', a.el('netBar').hidden && a.flat('saveChip')==='Saved', [a.flat('netBar'), a.flat('saveChip')]);
  // A server having a bad moment: tried again without a tap.
  net.status = 503; await openNext(a); takeOut(a, B); await wait(80);
  check('The server not answering properly: kept', kept(acc)===B && queued(a).length===1);
  net.status = 0; await wait(4400);
  check('...and sent again by itself a few seconds later', kept(acc)==='none' && !queued(a).length, kept(acc));
  a.close();
},
async function onceOnly(){
  // The change landed but the answer was lost: sent again, still only there once.
  const acc = makeAccount(FB), net = {}, a = await openDevice(acc, {net});
  net.loseAnswers = true; await addWorkout(a, 1, 'Garage Circuit'); await wait(60);
  net.loseAnswers = false; await a.online(); await wait(150);
  const rows = acc.t.planned_workouts.concat(acc.t.manual_entries).filter(r=> (r.title || r.name)==='Garage Circuit');
  const days = acc.t.workout_logs.filter(r=> r.planned_title==='Garage Circuit');
  check('An answer lost on the way: the workout is there once', rows.length + days.length===1, [rows, days]);
  check('...one row per day', new Set(acc.t.workout_logs.map(r=> r.log_date)).size===acc.t.workout_logs.length && !queued(a).length, queued(a));
  a.close();
},
async function changedBeforeSaved(){
  // Added, moved on and deleted, all before the account has any of it.
  const acc = makeAccount(FB), net = {}, a = await openDevice(acc, {net});
  net.down = true;
  for(const n of ['First', 'Second', 'Third']) await addWorkout(a, 1, n);
  await wait(30);
  a.doc.querySelector('.plan-row[data-week-idx="0"][data-day="1"]').click(); await wait(20);
  a.closeAll();
  await a.online();
  check('Three added to a day with no signal: all saved', saved(acc)==='First,Second,Third', saved(acc));
  const ids = acc.t.planned_workouts.map(r=> r.id);
  check('...with ids made on the phone, so they can be changed before they\'re saved', ids.length===2 && ids.every(x=> /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x)), ids);
  a.close();
},
async function twoDevices(){
  // A phone left open since before the browser took them out of the plan.
  const acc = makeAccount({...FB, exercise_swaps: both()}), phone = await openDevice(acc, {name: 'phone'}), web = await openDevice(acc, {name: 'web'});
  await openNext(web); takeOut(web, A); await wait(60); takeOut(web, B); await wait(80);
  check('(set-up) taken out on the web', kept(acc)==='none');
  await phone.start(); await phone.tick(phone.keys()[0]); phone.el('saveLogPerf').click(); await wait(250);
  check('A workout saved on the phone still open from before doesn\'t bring them back', kept(acc)==='none' && !!day(acc).performance, kept(acc));
  // The phone changes something in the same list: its change goes in beside the browser's.
  phone.closeAll(); await openNext(phone);
  phone.doc.querySelector('#wpExerciseList [data-change="1"]').click(); await wait(15); phone.doc.querySelector('#wpExerciseList [data-alt]').click(); await wait(15); phone.doc.querySelector('[data-scope="all"]').click(); await wait(250);
  const sw = acc.profile.exercise_swaps || {};
  check('A swap for every workout made there goes in beside the change made on the web', !sw[G] && Object.keys(sw).length===1, sw);
  phone.close(); web.close();
},
async function comesDown(){
  // Opened again after a while: what was changed on the other device shows.
  const acc = makeAccount({...FB, exercise_swaps: both()}), phone = await openDevice(acc, {name: 'phone'}), web = await openDevice(acc, {name: 'web'});
  await openNext(web); takeOut(web, A); await wait(80); web.closeAll(); await addWorkout(web, 1, 'Garage Circuit'); await wait(60);
  phone.hide(); await phone.show(0.1);
  check('Back after a few seconds: no need to look', !/Garage Circuit/.test(phone.flat('weekList')));
  await phone.go('home'); phone.hide(); await phone.show(5);
  await phone.go('week');
  check('Back after 5 minutes: the workout added on the web is there', /Garage Circuit/.test(phone.flat('weekList')), phone.flat('weekList').slice(0, 160));
  const p = await openNext(phone);
  check('...and the exercise taken out there is gone', p.keys.includes(B) && !p.keys.includes(A), p.keys);
  // Not while something's open.
  await openNext(web); takeOut(web, B); await wait(80);
  phone.hide(); await phone.show(5);
  check('Not while a sheet is open', phone.wpKeys().includes(B));
  phone.close(); web.close();
},
async function couldntLoad(){
  // Started with no signal: what's on screen isn't the account's, so none of it is saved over it.
  const acc = makeAccount({...FB, exercise_swaps: both(), goal: 'mix', focus_ratio: 1, training_days: [1,3,5], total_workouts: 44, badges: {day_one: '2026-11-30', w10: '2026-12-20'}}), net = {down: true};
  const a = await openDevice(acc, {net, settle: 600});
  a.w.document.querySelector('.nav-tab[data-go="settings"]').click(); await wait(20);
  a.doc.querySelector('[data-unit="kg"]').click(); // (one thing changed there)
  await wait(60); await a.go('home'); a.el('badgeOverlay').hidden = true;
  await a.online(); await wait(700);
  check('Started with no signal: the account keeps its own plan, totals and trophies', acc.profile.goal==='mix' && acc.profile.training_days.join()==='1,3,5' && acc.profile.total_workouts===44 && acc.profile.badges.day_one==='2026-11-30' && acc.profile.badges.w10==='2026-12-20' && kept(acc)===A+'+'+B, acc.profile);
  check('...and gets the one thing changed there', acc.profile.weight_unit==='kg', acc.profile.weight_unit);
  await a.go('week');
  check('...and once there\'s signal, the plan on screen is theirs', /TUE 29(?! ?Rest)/i.test(a.flat('weekList')) && !/^MON 28 ?(Full Body|Upper)/i.test(a.flat('weekList')), a.flat('weekList').slice(0, 160));
  a.close();
}];
(async ()=>{
  const only = process.argv[2];
  for(const t of tests) if(!only || t.name===only) await t();
  check.done();
})().catch(e=>{ console.log('TEST THREW:', e.stack || e); process.exit(1); });
