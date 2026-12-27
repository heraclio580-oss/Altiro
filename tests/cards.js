// Fills in the Create Workout sheet's exercise cards, the way a person does: a name in the "Add an exercise" box
// and Add, then its sets. fillCards(window, [['Bench Press', 3, 8], ['Plank', 2, null, {sec: '0:45'}], ...])
// opts: {w: weight for every set, sec: hold time for every set, link: superset with the one above}
function cards(w){ return [...w.document.querySelectorAll('#createExercisesList .plan-card')]; }
function put(w, el, v){ el.value = v; el.dispatchEvent(new w.Event('input', {bubbles: true})); }
function setRows(w, card, sets, reps, opts = {}){
  const rows = () => [...card.querySelectorAll('.pc-set')];
  while(sets && rows().length < sets) card.querySelector('[data-pc-add]').click();
  while(sets && rows().length > sets) rows().pop().querySelector('[data-pc-del]').click();
  rows().forEach(r => {
    if(reps != null && reps !== '') put(w, r.querySelector('[data-pc="r"]'), String(reps));
    if(opts.w != null) put(w, r.querySelector('[data-pc="w"]'), String(opts.w));
    if(opts.sec != null) put(w, r.querySelector('[data-pc="t"]'), String(opts.sec));
  });
}
function addCard(w, name, sets, reps, opts = {}){
  put(w, w.document.getElementById('createAddInput'), name);
  w.document.getElementById('addExerciseBtn').click();
  const card = cards(w).pop();
  setRows(w, card, sets, reps, opts);
  if(opts.link) card.closest('.exercise-edit-item, .plan-card').querySelector('.ss-link').click();
  return card;
}
function fillCards(w, list){ return list.map(x => addCard(w, ...x)); }
module.exports = {cards, addCard, setRows, fillCards, put};
