const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// A weights plan started mid-week: no "Peak of the week" on the very first workout (the whole first week
// is light, the first workout shorter still), and peaks from the next week. On today's workout sheet:
// Start Workout, the pyramid under the whole row, Change gliding down to its choices. And the plan's
// timed moves (Side Plank) get the hold's time and stopwatch.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){
  if(!ok) failures++;
  console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`);
}
function backend(planStart){
  const user = {id:'u1', email:'sam@example.com', user_metadata:{}};
  // (plan_start: the plan's first Monday, as an account stores it; plan_start_date: the day it began.)
  const rows = {profiles: [{id:'u1', full_name:'Sam', goal:'mix', level:'intermediate', training_days:[2,4,6], focus_ratio:4, intensity_idx:1, equipment:'gym', plan_start: planStart==='2026-12-28' ? planStart : '2026-12-14', plan_start_date: planStart}]};
  const from = t => { const api = { select(){return api;}, eq(){return api;}, order(){return api;}, in(){return api;}, is(){return api;}, not(){return api;}, gte(){return api;}, lte(){return api;}, limit(){return api;},
    upsert(){return api;}, update(){return api;}, insert(){return api;}, delete(){return api;},
    maybeSingle(){ return Promise.resolve({data:(rows[t]||[])[0]||null, error:null}); }, single(){ return api.maybeSingle(); },
    then(res,rej){ return Promise.resolve({data: rows[t]||[], error:null}).then(res,rej); } }; return api; };
  return { auth: { async getSession(){ return {data:{session:{user, access_token:'t'}}}; }, onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async signOut(){ return {}; } },
    from, functions:{ async invoke(){ return {data:{connected:false}, error:null}; } } };
}
async function open(today, planStart){
  const scrolled = [];
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/',
    beforeParse(w){
      w.__ALTIRO_TEST_TODAY__ = today;
      w.HTMLElement.prototype.scrollIntoView = function(o){ scrolled.push({el: this, o}); };
      w.localStorage.setItem('altiro_tour_done', '1');
      w.localStorage.setItem('altiro_loc_asked', 'later');
      const client = backend(planStart);
      w.supabase = { createClient: () => client };
    } });
  await wait(500);
  const doc = dom.window.document;
  for(const id of ['badgeOverlay','firstWorkoutOverlay','locPromptOverlay']){ const e = doc.getElementById(id); if(e) e.hidden = true; }
  return {w: dom.window, doc, scrolled};
}
const txt = el => (el ? el.textContent : '').replace(/\s+/g, ' ').trim();
async function openToday(doc){
  doc.querySelector('[data-lift-key]').click(); await wait(80);
  const c = doc.querySelector('[data-tune-cancel]'); if(c){ c.click(); await wait(40); }
}

(async () => {
  // Wed / Fri / Sun, started Friday Dec 18: Friday would have been the week's peak.
  {
    const {doc, scrolled} = await open('2026-12-18', '2026-12-18');
    await openToday(doc);
    const detail = txt(doc.getElementById('wpDetail')), coach = txt(doc.getElementById('wpCoach'));
    check('Started Friday: the first workout is a light day, not the peak', /Light day/.test(detail) && !/Peak/.test(detail), detail);
    check('...with "Your first workout" coaching, not "Peak of the week"', /Your first workout: lighter today/.test(coach) && !/Peak of the week/.test(coach), coach.slice(0, 120));
    const rx = txt(doc.querySelector('#wpExerciseList .wp-ex .wp-ex-rx'));
    check('...a shorter pyramid (10 sets), no top single', /10 sets/.test(rx) && !doc.querySelector('.pyr-step[data-stage="top"]'), rx);
    const first = doc.querySelector('#wpExerciseList .wp-ex');
    check('The pyramid sits under the whole row (Change beside the name, not beside the ladder)', first.classList.contains('has-below') && first.querySelector('.wp-ex-below .wp-pyramid') && !first.querySelector('.wp-ex-main .wp-pyramid'));
    first.querySelector('[data-change="0"]').click(); await wait(60);
    const chooser = doc.querySelector('#wpExerciseList .wp-chooser');
    check('Change: the swap choices open, and the sheet glides down to them', !!chooser && scrolled.some(s=> s.el===chooser && s.o && s.o.behavior==='smooth'));
    const start = doc.getElementById('wpStartBtn');
    check('Today\'s workout sheet has Start Workout', !start.hidden && /Start Workout/i.test(txt(start)));
    start.click(); await wait(600);
    check('...which opens the workout', !doc.getElementById('logPerfOverlay').hidden && doc.getElementById('workoutPreviewOverlay').hidden);
    const plank = [...doc.querySelectorAll('#logPerfExercisesList .exercise-log-row')].find(r=> /Plank|Hang|Hollow|Wall Sit/.test(r.textContent));
    check('The plan\'s timed move gets the hold\'s time box (its target) and stopwatch', !!plank && plank.querySelectorAll('[data-hold-go]').length>=1 && /^\d+:\d\d$/.test(plank.querySelector('[data-field="hold"]').value), plank ? txt(plank).slice(0, 80) : 'none');
  }
  // The next week (Wed 23, Fri 25, Sun 27): its peak is back.
  {
    const seen = [];
    for(const day of ['2026-12-23', '2026-12-25', '2026-12-27']){
      const {doc} = await open(day, '2026-12-18');
      await openToday(doc);
      seen.push(day.slice(8) + ': ' + txt(doc.getElementById('wpDetail')));
    }
    check('The next week has its peak day again', seen.filter(x=> /Peak day/.test(x)).length===1, seen.join(' | '));
  }
  // Started on a Monday (Dec 28): the whole first week is light, its first workout the shorter one; the peak is back after.
  {
    const week = [], next = [];
    for(const day of ['2026-12-28', '2026-12-30', '2027-01-01', '2027-01-03', '2027-01-04', '2027-01-06', '2027-01-08', '2027-01-10']){
      const {doc} = await open(day, '2026-12-28');
      if(!doc.querySelector('[data-lift-key]')) continue; // (a rest day)
      await openToday(doc);
      const d = txt(doc.getElementById('wpDetail'));
      (day < '2027-01-04' ? week : next).push(d);
    }
    check('Started on a Monday: no peak day in the first week', week.length>=2 && week.every(x=> !/Peak/.test(x)), week.join(' | '));
    check('...the next week has one', next.filter(x=> /Peak day/.test(x)).length===1, next.join(' | '));
  }
  // A future day's sheet: no Start Workout.
  {
    const {doc} = await open('2026-12-18', '2026-12-18');
    doc.querySelector('.proto-pill[data-nav-id="week"]').click(); await wait(60);
    const row = [...doc.querySelectorAll('#weekList .plan-row')].find(r=> /SUN 20/.test(txt(r)));
    if(row){ for(const t of ['pointerdown','pointerup']) row.dispatchEvent(new doc.defaultView.MouseEvent(t, {bubbles:true, clientX:10, clientY:10})); row.click(); }
    await wait(100);
    const sheet = doc.getElementById('workoutPreviewOverlay');
    check('A coming day\'s workout sheet: no Start Workout yet', !sheet.hidden && doc.getElementById('wpStartBtn').hidden, row ? txt(row) : 'no row');
  }
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
