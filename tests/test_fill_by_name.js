const {makeAccount, openDevice, checker, wait} = require('./account');
const {OWN, planner} = require('./planner');
const {addCard, put} = require('./cards');
// Typing a past workout's name fills in all of it: exercises in order, supersets, and every set as last done.
const check = checker();

(async () => {
  const acc = makeAccount(OWN), a = await openDevice(acc, {day: '2026-12-28'}), p = planner(a);
  await p.plan('2026-12-28', 'Table day', [['Wrist wrench', 3, 8, {w: 40}], ['Pronation lift', 2, 12], ['Strap hold', 2, null, {sec: '0:30', link: true}]]);
  await p.finish({'Wrist wrench': [[40, 8], [45, 6], [50, 4]]});
  await p.plan('2026-12-30', 'Leg day', [['Back Squat', 3, 5, {w: 135}]]);
  a.close();
  const b = await openDevice(acc, {day: '2027-01-04'}), q = planner(b), {el, doc, w} = b;
  const box = el('manualNameInput'), list = () => [...doc.querySelectorAll('#createNameSuggest [data-past]')].map(b.flat);
  const type = v => { box.focus(); put(w, box, v); };
  const pick = async i => { doc.querySelectorAll('#createNameSuggest [data-past]')[i||0].click(); await wait(20); };
  await q.add('2027-01-07');
  box.focus(); await wait(5);
  check('Tapping the empty box: the recent workouts, the ones done first', list().length===2 && /^Table day\s*Dec 28 · 3 exercises/.test(list()[0]) && /^Leg day\s*planned Dec 30 · 1 exercise/.test(list()[1]), list());
  type('ta'); check('Typing: the ones that match', list().length===1 && /^Table day/.test(list()[0]), list());
  type('day'); check('...by any word', list().length===2, list());
  type('zzz'); check('...none: no list', el('createNameSuggest').hidden);
  type('Tab'); await pick();
  check('Tapped: its name and all of it, as done (not as planned)', box.value==='Table day' && q.form().join(' | ')==='Wrist wrench: 40x8 45x6 50x4 | Pronation lift: -x12 -x12 | Strap hold: -x0:30 -x0:30', q.form());
  check('...the superset too', q.card(2).querySelector('.ss-link').getAttribute('aria-pressed')==='true' && q.card(1).querySelector('.ss-link').getAttribute('aria-pressed')==='false');
  check('...and says from when', /Filled in from Dec 28/.test(b.flat('createFillNote')) && el('createNameSuggest').hidden);
  q.cell(0, 2, 'w', 60); await q.save(); b.closeAll();
  await q.open('2027-01-07');
  check('Changed and saved: this day\'s', q.lines()[0]==='Wrist wrench: 40 × 8 · 45 × 6 · 60 × 4 lb', q.lines());
  check('...the one done stays as it was', acc.t.workout_logs.find(r => r.log_date==='2026-12-28').performance.exercises[0].sets.map(s => s.weight).join()==='40,45,50');

  // Something already there: asks first.
  await q.add('2027-01-08'); addCard(w, 'Curls', 2, 9); type('Table'); await pick();
  check('Exercises already added: asks before replacing them', q.form().join()==='Curls: -x9 -x9' && /Replace the exercises below with Table day\?/.test(b.flat('createFillNote')), b.flat('createFillNote'));
  doc.querySelector('[data-fill-no]').click();
  check('...Keep mine: nothing changes', q.form().join()==='Curls: -x9 -x9' && el('createFillNote').hidden);
  type('Table'); await pick(); doc.querySelector('[data-fill-yes]').click();
  check('...Replace: they\'re its', q.form().length===3, q.form());
  b.closeAll();
  // Done twice: the latest, or another day.
  await q.plan('2027-01-04', 'Table day', [['Wrist wrench', 2, 5, {w: 70}]]);
  await q.finish();
  await q.add('2027-01-09'); type('table day'); await pick();
  check('Done twice: the latest first', q.form().join()==='Wrist wrench: 70x5 70x5', q.form());
  const chip = [...doc.querySelectorAll('[data-fill-day]')].find(c => /Dec 28/.test(c.textContent));
  chip && chip.click(); await wait(10);
  check('...or the day before that, with one tap', !!chip && q.form()[0]==='Wrist wrench: 40x8 45x6 50x4' && el('createNameSuggest').hidden, q.form());
  b.closeAll();
  // Not in the way of the rest of the form.
  await q.add('2027-01-10'); [...doc.querySelectorAll('#manualTypeRow .type-btn')].find(x => x.dataset.type==='run').click(); type('Table');
  check('A run\'s name: no workouts to fill in', el('createNameSuggest').hidden);
  b.close();
  // In Spanish, and in kilograms.
  const c = await openDevice(acc, {day: '2027-01-05', lang: 'es'}), r = planner(c);
  await r.add('2027-01-11'); c.el('manualNameInput').focus(); await wait(5);
  check('In Spanish', /recientes/.test(c.flat('createNameSuggest')) && /ejercicio/.test(c.flat('createNameSuggest')) && !/exercise|planned/.test(c.flat('createNameSuggest')), c.flat('createNameSuggest'));
  c.close();
  check.done();
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
