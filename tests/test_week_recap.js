const { makeAccount, openDevice, wait } = require('./account.js');

// Your week: on Sunday and Monday, a card on Today opens it -- only what's true, a lighter week after a quiet
// one, and gone once it's done with. (The plan: Mon, Wed, Sat, running and lifting.)
let failed = 0;
const check = (label, ok, detail)=>{ console.log(label+':', ok ? 'OK' : 'FAIL ' + JSON.stringify(detail)); if(!ok) failed++; };
const day = (d, x)=> ({id: 'w'+d, user_id: 'u1', log_date: d, completed_override: true, ...x});
const lift = (w, more)=> ({planned_type: 'strength', planned_title: 'Bench Day', planned_detail: '60 min', performance: {time: 60, exercises: [{key: 'Barbell Bench Press', name: 'Barbell Bench Press', weight: w, reps: 5, sets: [{weight: w, reps: 5}, {weight: w, reps: 5}]}]}, ...more});
const run = mi=> ({actual_run_distance: mi, performance: {distance: mi, time: mi*10}, planned_type: 'run', planned_title: 'Easy Run', planned_detail: mi+' mi'});
const PLAN = {goal: 'mix', focus_ratio: 2, training_days: [0,2,5], intensity_idx: 1, weekly_miles: 10, plan_start: '2026-12-07', plan_start_date: '2026-12-07'};
const past = [day('2026-12-07', lift(100)), day('2026-12-09', run(3)), day('2026-12-14', lift(105)), day('2026-12-16', run(3)), day('2026-12-21', lift(110)), day('2026-12-23', run(4))];
const full = [...past, day('2026-12-28', lift(120)), day('2026-12-30', run(3)), day('2027-01-02', run(5))];
const quiet = [...past, day('2026-12-30', run(2))];
const open = async(rows, today, o)=>{
  const acc = (o && o.acc) || makeAccount({...PLAN, ...(o && o.profile)});
  if(!(o && o.acc)) acc.t.workout_logs = JSON.parse(JSON.stringify(rows));
  // (An account in its first week has Pro.)
  if(!(o && o.free)) acc.profile.created_at = today + 'T00:00:00+00:00';
  const d = await openDevice(acc, {day: today, ...o});
  d.closeAll();
  return d;
};
const T = d=> d.flat('recapCard');
const body = d=> d.flat('recapBody');

(async()=>{
  let d = await open(full, '2027-01-03');
  check('Sunday, a full week: the card, over a rest day', !d.el('recapCard').hidden && /3 of 3 workouts done/.test(T(d)) && d.el('recapCard').nextElementSibling===d.el('todayHero'), T(d));
  check('...the best week yet (it is: 3 against 2)', /Your best week yet/.test(T(d)), T(d));
  check('...the days done are ticked', [...d.doc.querySelectorAll('#recapCard .rc-dots b')].map(b=> b.className==='on' ? 1 : 0).join('')==='1010010', T(d));
  d.el('recapOpenBtn').click();
  check('It opens: heaviest lift, longest run, streak', !d.el('recapOverlay').hidden && /Bench Press\s*120 lb, your heaviest yet/.test(body(d)) && /Your longest run yet\s*5\.0 mi on Saturday/.test(body(d)) && /4-week streak/.test(body(d)), body(d));
  check('...time, weight lifted (2 sets of 5 at 120) and miles', /1,200 lb\s*Lifted/.test(body(d)) && /8\.0 mi\s*Run/.test(body(d)) && /Time/.test(body(d)), body(d));
  check('...and what the plan has next week', /Next week\s*Mon/i.test(body(d)) && /Wed/i.test(body(d)) && /Sat/i.test(body(d)), body(d));
  check('...no offer of a lighter week after a full one', !d.doc.querySelector('[data-recap="lighter"]') && !!d.doc.querySelector('[data-recap="share"]'));
  d.doc.querySelector('[data-recap="done"]').click();
  check('Done: closed, and gone from Today', d.el('recapOverlay').hidden && d.el('recapCard').hidden);
  const kept = d.w.localStorage.getItem('altiro_recap_done');
  d = await open(full, '2027-01-04', {storage: {altiro_recap_done: kept}});
  check('...still gone on Monday', d.el('recapCard').hidden, T(d));

  d = await open(full, '2027-01-04');
  check('Monday: last week, under today\'s own workout', !d.el('recapCard').hidden && /Dec 28 – Jan 3/.test(T(d)) && /3 of 3/.test(T(d)) && d.el('todayHero').nextElementSibling===d.el('recapCard'), T(d));
  d.el('recapOpenBtn').click();
  check('...and what\'s ahead is this week', /This week\s*Mon/i.test(body(d)), body(d));
  for(const x of ['2027-01-02', '2027-01-05']){ d = await open(full, x); check('Not on ' + x, d.el('recapCard').hidden, T(d)); }

  // A quiet week.
  const acc = makeAccount(PLAN); acc.t.workout_logs = JSON.parse(JSON.stringify(quiet));
  d = await open(null, '2027-01-03', {acc});
  check('A quiet week: no scolding, there\'s still today', /1 of 3 workouts done\. There's still today, and next week/.test(T(d)), T(d));
  check('...the missed workout can be done today: its button stays first', /Still want your/.test(d.flat('todayHero')) && d.el('todayHero').nextElementSibling===d.el('recapCard'), d.flat('todayHero'));
  d.el('recapOpenBtn').click();
  check('...one more today keeps the streak (it does: 2 a week)', /One more today keeps your streak/.test(body(d)) && !/week streak/.test(body(d)), body(d));
  const next = ()=>{ d.closeAll(); d.doc.querySelector('.nav-tab[data-go="week"]').click(); return d.flat(d.doc.querySelector('#screen-week')); };
  const miles = t=> { const m = t.match(/Next Week.*?(Build|Deload) week.*?([\d.]+) mi/i); return m && [m[1], +m[2]]; };
  const before = miles(next());
  d.doc.querySelector('.nav-tab[data-go="home"]').click(); d.el('recapOpenBtn').click();
  d.doc.querySelector('[data-recap="lighter"]').click(); await wait(100);
  check('Lighter week: says so, and the card is gone', /Next week is lighter now/.test(d.flat('toastMsg')) && d.el('recapCard').hidden, d.flat('toastMsg'));
  const after = miles(next());
  check('...next week is a deload week with fewer miles', before && after && before[0]==='Build' && after[0]==='Deload' && after[1] < before[1], [before, after]);
  await wait(400);
  check('...saved with the account', acc.profile.exercise_swaps && acc.profile.exercise_swaps['__light:2027-01-04']===true, acc.profile.exercise_swaps);
  d.el('toastUndo').click(); await wait(500);
  check('Undo: the week as it was, the card back', JSON.stringify(miles(next()))===JSON.stringify(before) && !(acc.profile.exercise_swaps||{})['__light:2027-01-04'], [miles(next()), acc.profile.exercise_swaps]);
  d.doc.querySelector('.nav-tab[data-go="home"]').click();
  check('...', !d.el('recapCard').hidden);
  d.el('recapOpenBtn').click(); d.doc.querySelector('[data-recap="lighter"]').click(); await wait(500);
  d = await open(null, '2027-01-04', {acc, name: 'tablet'});
  d.doc.querySelector('.nav-tab[data-go="week"]').click();
  check('On another device, on Monday: this week is the lighter one', /This Week.*?Deload week/i.test(d.flat('screen-week')), d.flat('screen-week').slice(0, 200));
  d.doc.querySelector('.nav-tab[data-go="home"]').click(); d.el('recapOpenBtn').click();
  check('...and it\'s not offered twice', /This week is already a lighter one/.test(body(d)) && !d.doc.querySelector('[data-recap="lighter"]'), body(d));

  // Monday: a lighter week from today on.
  const acc2 = makeAccount(PLAN); acc2.t.workout_logs = JSON.parse(JSON.stringify(quiet));
  d = await open(null, '2027-01-04', {acc: acc2});
  check('Monday after a quiet week', /A new week starts today/.test(T(d)), T(d));
  d.el('recapOpenBtn').click(); d.doc.querySelector('[data-recap="lighter"]').click(); await wait(100);
  d.doc.querySelector('.nav-tab[data-go="week"]').click();
  check('...lighter: this week, at once', /This Week.*?Deload week/i.test(d.flat('screen-week')) && /This week is lighter now/.test(d.flat('toastMsg')), d.flat('screen-week').slice(0, 160));

  // Nothing done.
  d = await open(past, '2027-01-03');
  check('Nothing done: "A quiet week", nothing made up', /A quiet week\./.test(T(d)) && /fresh start/.test(T(d)), T(d));
  d.el('recapOpenBtn').click();
  check('...no streak promise that one workout can\'t keep', !/keeps your streak/.test(body(d)) && !d.doc.querySelector('[data-recap="share"]'), body(d));
  // A free account: what they did, no plan of ours.
  d = await open(full, '2027-01-03', {free: true, profile: {created_at: '2026-11-01T00:00:00+00:00'}});
  if(!d.el('recapCard').hidden){ d.el('recapOpenBtn').click(); check('Free: no lighter week to offer', !d.doc.querySelector('[data-recap="lighter"]'), body(d)); }
  // New here, or no signal.
  d = await open([], '2027-01-03');
  check('Before a first workout: no recap', d.el('recapCard').hidden, T(d));
  d = await open(full, '2027-01-03', {net: {down: true}});
  check('The account can\'t be read (no signal): no made-up recap', d.el('recapCard').hidden, T(d));
  d = await open(full, '2027-01-03', {lang: 'es'});
  d.el('recapOpenBtn').click();
  check('In Spanish', /3 de 3 entrenamientos hechos/.test(T(d)) && /Lo que salió bien/.test(body(d)) && /La próxima semana/.test(body(d)) && !/undefined|\{/.test(body(d)+T(d)), body(d));
  // Getting started, on a Monday: last week's first workout still counts.
  d = await open([day('2027-01-02', run(3))], '2027-01-04', {profile: {plan_start: '2026-12-28', plan_start_date: '2026-12-28', badges: null}});
  const ck = d.doc.querySelector('#homeChecklist [data-ck="workout"]');
  check('Getting started on Monday: the first workout stays ticked', !ck || ck.classList.contains('done'), d.flat('homeChecklist'));
  // Past workouts are kept by their English name: in Spanish they read in Spanish, and are saved as they were.
  d = await open(quiet, '2027-01-03', {lang: 'es'});
  d.el('recapOpenBtn').click();
  check('In Spanish, a run done reads in Spanish', /Carrera suave/.test(body(d)) && !/Easy Run/.test(body(d)), body(d));
  const mine = [...past, day('2026-12-30', {...run(2), planned_title: 'Easy Run con Ana'}), day('2026-12-28', {...run(3), planned_title: 'Tempo Run', planned_detail: '3 mi · 1.5 mi at tempo pace'})];
  d = await open(mine, '2027-01-03', {lang: 'es'});
  d.el('recapOpenBtn').click(); d.closeAll();
  d.doc.querySelector('.nav-tab[data-go="week"]').click();
  const wk = d.flat('screen-week') + d.doc.body.textContent;
  check('...a name they typed stays as typed', /Easy Run con Ana/.test(wk) && /Carrera de tempo/.test(wk) && !/Carrera suave con Ana/.test(wk), wk.slice(0, 300));
  d = await open(full, '2027-01-03');
  d.el('recapOpenBtn').click();
  check('...and English stays English', !/Carrera/.test(body(d)));
  console.log(failed ? `${failed} FAILED` : 'ALL DONE');
  process.exit(failed ? 1 : 0);
})().catch(e=>{ console.log('THREW', e); process.exit(1); });
