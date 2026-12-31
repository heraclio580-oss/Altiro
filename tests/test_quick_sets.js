const {makeAccount, openDevice, checker, wait} = require('./account');
const {OWN, planner} = require('./planner');
const {addCard} = require('./cards');
// Bodyweight sets through the day: Today's "Quick sets" logs the last reps and weight again in one tap, and a
// workout made later the same day starts from them.
const check = checker();

(async () => {
  const acc = makeAccount(OWN), a = await openDevice(acc, {day: '2026-12-28'}), p = planner(a);
  const {el, doc} = a;
  const btn = () => doc.querySelector('#quickSets [data-quick-set]');
  const extras = () => acc.t.planned_workouts.filter(r => r.log_date==='2026-12-29');
  check('Nothing logged yet: no quick sets', el('quickSets').hidden);
  await p.plan('2026-12-28', 'Push-ups', [['Push-Up', 1, 30]]);
  await p.finish({'Push-Up': [[240, 50]]});
  a.close();

  const b = await openDevice(acc, {day: '2026-12-29'}), d = b.doc;
  const tap = async () => { d.querySelector('#quickSets [data-quick-set]').click(); await wait(80); };
  await b.go('home');
  check('The next day: the move, with its last reps and weight', /Push-Up ?50 reps · \+240 lb/.test(b.flat('quickSets')), b.flat('quickSets'));
  await tap();
  check('One tap: logged and done, under the same name', extras().length===1 && extras()[0].completed===true && extras()[0].title==='Push-ups'
    && JSON.stringify(extras()[0].performance.exercises[0].sets)==='[{"weight":240,"reps":50}]', extras());
  await tap(); await tap();
  check('More taps: more sets on the same one', extras().length===1 && extras()[0].performance.exercises[0].sets.length===3, extras());
  check('...counted', /3 sets today/.test(b.flat('quickSets')), b.flat('quickSets'));
  b.el('toastUndo').click(); await wait(80);
  check('Undo takes the last one off', extras()[0].performance.exercises[0].sets.length===2 && /2 sets today/.test(b.flat('quickSets')), b.flat('quickSets'));

  // A new Push-ups workout the same day: its new exercise card starts from today's numbers.
  b.closeAll(); await b.go('home'); d.getElementById('addTodayWorkoutBtn').click(); await wait(20);
  addCard(b.w, 'Push-Up');
  const reps = d.querySelector('#createExercisesList [data-pc="r"]').value, weight = d.querySelector('#createExercisesList [data-pc="w"]').placeholder;
  check('A new card starts from earlier today', reps==='50' && /240/.test(weight), reps+' / '+weight);
  b.close();

  const c = await openDevice(acc, {day: '2026-12-30'});
  c.doc.querySelector('#quickSets [data-quick-set]').click(); await wait(80);
  c.el('toastUndo').click(); await wait(80);
  check('Undo of the day\'s first set removes the workout', !acc.t.planned_workouts.some(r => r.log_date==='2026-12-30'));
  c.close();
  check.done();
})();
