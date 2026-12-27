const {wait} = require('./account');
const {cards, fillCards, setRows, put} = require('./cards');
// Someone who makes their own workouts (own_since), and what they do with them: plan(day, name, exercises),
// open(day), edit, copy or move. Days are 'YYYY-MM-DD', from this week's Monday on.
const OWN = {own_since: '2026-12-01', goal: null, plan_start_date: null};
function planner(a){
  const {doc, el, w} = a, today = Date.parse(w.__ALTIRO_TEST_TODAY__), monday = today - (new Date(today).getUTCDay() + 6) % 7 * 864e5;
  const flat = day => Math.round((Date.parse(day) - monday) / 864e5);
  const p = {
    row: day => doc.querySelector(`#weekList .plan-row[data-flat-idx="${flat(day)}"]`),
    title: async day => { await a.go('week'); return a.flat(p.row(day).querySelector('.prow-title')); },
    all: async day => { await a.go('week'); return a.flat(p.row(day)); },
    add: async day => { a.closeAll(); await a.go('week'); p.row(day).querySelector('.prow-add').click(); await wait(20); },
    plan: async (day, name, list) => { await p.add(day); el('manualNameInput').value = name; fillCards(w, list); el('saveManualEntry').click(); await wait(40); a.closeAll(); },
    open: async day => { a.closeAll(); return a.preview(flat(day)); },
    lines: () => [...doc.querySelectorAll('#wpExerciseList .wp-ex')].map(x => a.flat(x.querySelector('.wp-ex-name')) + ': ' + a.flat(x.querySelector('.wp-ex-rx'))),
    edit: async () => { el('wpEditBtn').click(); await wait(20); },
    save: async () => { el('saveManualEntry').click(); await wait(60); },
    form: () => cards(w).map(c => c.querySelector('.plan-ex-name').textContent + ': ' + [...c.querySelectorAll('.pc-set')].map(s => (s.querySelector('[data-pc="w"]').value || '-') + 'x' + (c.classList.contains('is-hold') ? s.querySelector('[data-pc="t"]').value : s.querySelector('[data-pc="r"]').value)).join(' ')),
    card: n => cards(w)[n],
    cell: (n, r, f, v) => put(w, cards(w)[n].querySelectorAll('.pc-set')[r].querySelector(`[data-pc="${f}"]`), String(v)),
    act: (n, what) => cards(w)[n].querySelector(`[data-ex-act="${what}"]`).click(),
    logged: k => [...a.row(k).querySelectorAll('.set-log-row')].map(r => (r.querySelector('[data-field="weight"]').value || '-') + 'x' + (r.querySelector('[data-field="reps"]') || r.querySelector('[data-field="hold"]')).value).join(' '),
    // Today's workout, done as it is (or with these: {key: [[w, r], ...]}).
    finish: async over => { a.closeAll(); await a.go('home'); await a.start();
      Object.entries(over || {}).forEach(([k, sets]) => sets.forEach(([x, r], i) => { a.set(k, 'weight', String(x), i); a.set(k, 'reps', String(r), i); }));
      el('saveLogPerf').click(); await wait(120); a.closeAll(); },
    copy: async (days, o = {}) => { el(o.from || 'wpCopyBtn').click(); await wait(20); if(o.move) doc.querySelector('[data-cm="move"]').click();
      for(const id of o.off || []) [...doc.querySelectorAll('[data-cm-item]')].find(b => a.flat(b).startsWith(id)).click();
      const day = d => doc.querySelector(`#cmCal [data-date="${d}"]`);
      for(const d of days){ for(let i = 0; i < 12 && !day(d); i++){ const at = doc.querySelector('#cmCal [data-date]').getAttribute('data-date'); doc.querySelector(`#cmCal [data-cal-step="${at < d ? 1 : -1}"]`).click(); } day(d).click(); }
      await wait(5); },
    go: async () => { el('cmApply').click(); await wait(80); },
    toast: () => a.flat('toastMsg'),
    undo: async () => { el('toastUndo').click(); await wait(80); },
  };
  return p;
}
module.exports = {OWN, planner};
