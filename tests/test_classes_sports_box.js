// "Classes and sports": one box in setup, Adjust plan and Settings, and one form -- pick or type it, its days,
// each day's own time if they differ; tap one to change it. Afterwards the app asks "How was your class?"
// (a sport: "your training?"), and never how hard it is.
const { makeAccount, openDevice, checker, wait } = require('./account.js');
const fs = require('fs'), path = require('path'), { JSDOM } = require('jsdom');
const check = checker();
const helpers = (w, doc)=>{
  const el = id=> doc.getElementById(id), text = x=> ((typeof x==='string' ? doc.querySelector(x) : x) || {textContent:''}).textContent.replace(/\s+/g, ' ').trim();
  const tap = async sel=>{ const e = doc.querySelector(sel); if(!e) throw new Error('nothing to tap: '+sel); e.click(); await wait(25); };
  return {el, text, tap, rows: id=> [...doc.querySelectorAll(`#${id} .cs-row`)].map(text),
    kind: async k=>{ if(!doc.querySelector(`[data-cs-kind="${k}"]`)) await tap('[data-cs-more]'); await tap(`[data-cs-kind="${k}"]`); },
    days: async (...ds)=>{ for(const d of ds) await tap(`[data-cs-day="${d}"]`); },
    set: (sel, v)=>{ const e = doc.querySelector(sel); e.value = v; e.dispatchEvent(new w.Event('input', {bubbles:true})); e.dispatchEvent(new w.Event('change', {bubbles:true})); }};
};
(async()=>{
  // ---- Setting up: under the training days, optional ----
  {
    const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
    const dom = new JSDOM(html, {runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/', beforeParse(w){ w.__ALTIRO_TEST_TODAY__ = '2026-12-28'; }});
    const w = dom.window, doc = w.document, h = helpers(w, doc); await wait(60);
    const nav = async id=>{ [...doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId===id).click(); await wait(25); };
    await nav('onb-days');
    check('Setup: the box is under the training days, marked optional', /^Classes and sports\s?Optional.*Add a class or sport$/.test(h.text('#onbClasses')), h.text('#onbClasses'));
    const picked = [...doc.querySelectorAll('#weekdayChips .sel')].map(c=> +c.dataset.weekday);
    await h.tap('#onbClasses [data-class-add]');
    check('Add opens the form, without "just once" or "Remove"', !h.el('classSheetOverlay').hidden && h.el('csRepeatSection').hidden && w.getComputedStyle(h.el('csRemove')).display==='none');
    check('...which never asks how hard it is', !/hard|easy|effort|intens/i.test(h.text('#classSheetOverlay')), h.text('#classSheetOverlay'));
    await h.tap('#csSave');
    check('Nothing picked: it says what is missing', /Pick one, or type your own/.test(h.text('#csErr')) && !h.el('classSheetOverlay').hidden);
    await h.kind('jiujitsu'); await h.tap('#csSave');
    check('...then the days', /Pick at least one day/.test(h.text('#csErr')));
    await h.days(picked[0]); await h.tap('#csSave');
    check('Added with no time: just its day', h.el('classSheetOverlay').hidden && /^Jiu-Jitsu ?[A-Z][a-z]{2}$/.test(h.rows('onbClasses')[0]||''), h.rows('onbClasses').join('|'));
    check('A training day with it: says it gets a lighter workout too', /Jiu-Jitsu plus a lighter workout\. ?Only want the class or sport\?/.test(h.text('#onbClasses .cs-note')), h.text('#onbClasses .cs-note'));
    doc.querySelector(`#weekdayChips [data-weekday="${picked[0]}"]`).click(); await wait(20);
    check('...and tapping that day off takes the note away', !doc.querySelector('#onbClasses .cs-note'));
    await h.tap('#onbClasses [data-class-add]');
    h.set('#csName', 'Volleyball'); await h.days(5); await h.tap('#csSave');
    check('One they typed is kept by its name', /^Volleyball ?Sat$/.test(h.rows('onbClasses')[1]||''), h.rows('onbClasses').join('|'));
    await h.tap('#onbClasses [data-class-add]');
    h.set('#csName', 'bjj'); await h.days(3); await h.tap('#csSave');
    check('...typing one that is on the list is that one', /^Jiu-Jitsu ?Thu$/.test(h.rows('onbClasses')[2]||''), h.rows('onbClasses').join('|'));
    await h.tap('#onbClasses .cs-row:nth-of-type(3)'); await h.tap('#csRemove');
    check('Tapping one can remove it', h.rows('onbClasses').length===2, h.rows('onbClasses').join('|'));
    // A trademarked name isn't offered; one they already had (or type) stays theirs, and the plan still knows it.
    await h.tap('#onbClasses [data-class-add]'); await h.tap('[data-cs-more]');
    check('No trademarked names in the list', !/cross ?fit|zumba|spin/i.test(h.text('#csKinds')) && /HIIT/.test(h.text('#csKinds')), h.text('#csKinds'));
    await h.tap('#closeClassSheet');
    await nav('onb-intensity');
    await nav('week');
    check('The plan made from setup has them', /Volleyball/.test(h.text('#weekList')) && /Jiu-Jitsu/.test(h.text('#weekList')));
    w.close();
  }
  // ---- Signing up, with the email confirmed later: the answers bring the classes along ----
  {
    const acc = makeAccount({goal: null, plan_start: null, plan_start_date: null, training_days: null});
    const cls = [{id:'c1', kind:'armwrestling', name:'Armwrestling', days:[1], time:'19:00', minutes:60, from:'2026-12-20', skips:[]}];
    const d = await openDevice(acc, {storage: {altiro_pending_signup: JSON.stringify({email:'lifter@example.com', at: Date.now(), fields: {goal:'strength', level:'intermediate', trainingDays:[0,2,4], focusRatio:4, classes: cls}})}});
    await wait(200);
    check('Confirmed later: the classes from setup are saved to the account', acc.profile.classes && acc.profile.classes.length===1 && acc.profile.classes[0].kind==='armwrestling' && acc.profile.classes[0].from==='2026-12-28', acc.profile.classes);
    d.close();
  }
  // ---- Adjust plan: add, change (each day its own time), remove; saved to the account ----
  const acc = makeAccount({goal:'mix', focus_ratio: 2, training_days: [0,2,4], classes: [{id:'old1', kind:'jiujitsu', name:'Jiu-Jitsu', days:[0,2], time:'18:00', minutes:90, from:'2026-11-30', skips:[]}]});
  const d = await openDevice(acc, {day: '2026-12-28'}), h = helpers(d.w, d.doc);
  const nav = async id=>{ [...d.doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId===id).click(); await wait(25); };
  await nav('adjust');
  check('Adjust plan has the box under the training days, with the one they had', d.el('adjDaysSection').nextElementSibling===d.el('adjClassesSection') && /^Jiu-Jitsu ?Mon, Wed 6:00 PM$/.test(h.rows('adjClasses')[0]||''), h.rows('adjClasses').join('|'));
  await h.tap('#adjClasses .cs-row');
  check('Tapping it opens it with its days and time', h.text('#classSheetTitle')==='Jiu-Jitsu' && d.doc.querySelectorAll('#csDays .sel').length===2 && d.doc.querySelector('[data-cs-time]').value==='18:00' && d.doc.querySelector('[data-cs-len]').value==='90' && h.el('csKindSection').hidden);
  await h.days(5); await h.tap('#csSame');
  check('Same time off: a time for each day, starting from the shared one', d.doc.querySelectorAll('[data-cs-time]').length===3 && d.doc.querySelector('[data-cs-time="5"]').value==='18:00');
  h.set('[data-cs-time="5"]', '10:00'); h.set('[data-cs-len="5"]', '60');
  await h.tap('#csSave'); await wait(200);
  check('The box shows both times', /^Jiu-Jitsu ?Mon, Wed 6:00 PM · Sat 10:00 AM$/.test(h.rows('adjClasses')[0]||''), h.rows('adjClasses').join('|'));
  check('Adjust stays open', !h.el('adjustOverlay').hidden);
  const saved = acc.profile.classes[0];
  check('Saved to the account, without waiting for Apply', String(saved.days)==='0,2,5' && saved.at['5'].time==='10:00' && saved.at['5'].minutes===60 && saved.time==='18:00' && saved.id==='old1', saved);
  await nav('week');
  const satText = h.text('#weekList');
  check('Plan shows each day its own time', /6:00 PM/.test(satText) && /10:00 AM/.test(satText), satText.slice(0, 300));
  // The Saturday it was added to starts now: last month's Saturdays don't get one.
  const cal = async key=>{ for(let i=0; i<3 && !d.doc.querySelector(`.mo-cell[data-date="${key}"]`); i++){ d.el('calPrev').click(); await wait(20); } d.doc.querySelector(`.mo-cell[data-date="${key}"]`).click(); await wait(20); const t = h.text('#dayDetailClasses'), on = !h.el('dayDetailClassSection').hidden; d.el('closeDayDetail').click(); return on ? t : ''; };
  await nav('calendar');
  const jan = await cal('2026-12-14'), before = await cal('2026-12-12');
  check('A day added to it is only there from now on', /Jiu-Jitsu/.test(jan) && !before, `${jan} / ${before}`);
  // Another device has it too, and a sport added there works around it.
  const e = await openDevice(acc, {day: '2026-12-28', name: 'laptop'}), g = helpers(e.w, e.doc);
  [...e.doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='settings').click(); await wait(30);
  check('Settings has the same box, on another device too', /Sat 10:00 AM/.test(g.rows('myClassesList')[0]||''), g.rows('myClassesList').join('|'));
  await g.tap('#myClassesList .cs-row'); await g.tap('#csSame');
  check('Back to one time: the first day\'s', e.doc.querySelectorAll('[data-cs-time]').length===1 && e.doc.querySelector('[data-cs-time]').value==='18:00');
  await g.tap('#csSave'); await wait(200);
  check('...saved', !acc.profile.classes[0].at && /^Jiu-Jitsu ?Mon, Wed, Sat 6:00 PM$/.test(g.rows('myClassesList')[0]||''), acc.profile.classes[0]);
  e.close();
  // "Create my own workouts": the box stays.
  await nav('adjust'); d.el('adjOwnToggle').click(); await wait(20);
  check('With their own workouts, the box is still there (the plan\'s choices aren\'t)', h.el('adjPlanOptions').hidden && !h.el('adjPlanOptions').contains(h.el('adjClassesSection')) && h.rows('adjClasses').length===1 && !d.doc.querySelector('#adjClasses .cs-note'));
  d.el('adjOwnToggle').click(); await wait(20);
  check('...and goes back under the training days', d.el('adjDaysSection').nextElementSibling===d.el('adjClassesSection'));
  // Jiu-jitsu every training day: the long run has nowhere else to go, so that isn't called lighter.
  {
    const x = await openDevice(makeAccount({goal:'marathon', focus_ratio: 0, training_days: [0,2,4], classes: [{id:'z', kind:'jiujitsu', name:'Jiu-Jitsu', days:[0,2,4], time:'18:00', minutes:90, from:'2026-11-30', skips:[]}]}), {day:'2026-12-28'}), y = helpers(x.w, x.doc);
    [...x.doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='adjust').click(); await wait(30);
    check('No other day for the long run: the note doesn\'t promise a lighter workout', /planned around it/.test(y.text('#adjClasses .cs-note')) && !/lighter/.test(y.text('#adjClasses .cs-note')), y.text('#adjClasses .cs-note'));
    x.close();
  }
  {
    const x = await openDevice(makeAccount({goal:'mix', focus_ratio: 2, training_days: [0,2,4], classes: [{id:'cf', kind:'crossfit', name:'CrossFit', days:[0], time:'18:00', minutes:60, from:'2026-11-30', skips:[]}]}), {day:'2026-12-28'}), y = helpers(x.w, x.doc);
    [...x.doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='adjust').click(); await wait(30);
    check('Someone who had it keeps it, and the plan still works around it', /^CrossFit ?Mon 6:00 PM$/.test(y.rows('adjClasses')[0]||'') && /lighter workout/.test(y.text('#adjClasses .cs-note')), y.text('#adjClasses'));
    await y.tap('#adjClasses .cs-row'); await y.days(3); await y.tap('#csSave');
    check('...and can change it', /^CrossFit ?Mon, Thu 6:00 PM$/.test(y.rows('adjClasses')[0]||''), y.rows('adjClasses').join('|'));
    x.close();
  }
  // A workout marked done on Tuesday stays that day's workout when a hard sport is added on Thursday.
  {
    const acc3 = makeAccount({goal:'marathon', focus_ratio: 0, weekly_miles: 20, training_days: [1,3,5], hard_run_day: 1});
    const titleOf = x=> { const c = x.doc.querySelector('#weekList .plan-row[data-flat-idx="1"]'); return c ? c.textContent.replace(/\s+/g, ' ').trim() : ''; };
    acc3.t.workout_logs.push({id:'wl1', user_id:'u1', log_date:'2026-12-29', completed_override:true});
    const thu = await openDevice(acc3, {day:'2026-12-31'}), y = helpers(thu.w, thu.doc);
    await thu.go('week'); const was = titleOf(thu);
    [...thu.doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='settings').click(); await wait(30);
    await y.tap('#myClassesList [data-class-add]'); await y.kind('jiujitsu'); await y.days(1, 3); await y.tap('#csSave'); await wait(200);
    thu.close();
    const again = await openDevice(acc3, {day:'2026-12-31'}); await again.go('week');
    const name = s=> (s.match(/(Tempo|Interval|Hill|Fartlek|Easy|Long|Recovery)[A-Za-z ]*/)||[''])[0];
    check('A day already done keeps its workout when a hard sport is added', !!name(was) && name(titleOf(again))===name(was), `${was} -> ${titleOf(again)}`);
    again.close();
  }
  // Added and done under the old names: shown by the new one, once, in both languages.
  for(const lang of ['en', 'es']){
    const acc4 = makeAccount({goal:'mix', focus_ratio: 2, training_days: [0,2,4], classes: [{id:'sp', kind:'spin', name:'Clase de spinning', days:[0], time:'18:00', minutes:60, from:'2026-11-30', skips:[]}, {id:'zu', kind:'dance', name:'Dance / Zumba', days:[2], time:'18:00', minutes:60, from:'2026-11-30', skips:[]}]});
    acc4.t.planned_workouts.push({id:'pw1', user_id:'u1', scheduled_date:'2026-12-28', session_type:'class', title_en:'Spin Class', title_es:'Clase de spinning', detail_en:'6:00 PM · 1h', detail_es:'18:00 · 1h', completed:true, performance:{time:60, rating:4}, workout_date:'2026-12-28', log_date:'2026-12-28', type:'class', title:'Spin Class', detail:'6:00 PM · 1h'});
    const x = await openDevice(acc4, {day:'2026-12-28', lang}), y = helpers(x.w, x.doc);
    const rows = [...x.doc.querySelectorAll('#homeClassesWrap .class-entry')].map(r=> y.text(r));
    check(`Done under its old name: on Today once, done (${lang})`, rows.length===1 && /Done|Hecha/.test(rows[0]), rows.join(' | '));
    [...x.doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='settings').click(); await wait(30);
    check(`...and the list has the new names (${lang})`, lang==='en' ? /^Indoor Cycling ?Mon.*Dance ?Wed/.test(y.rows('myClassesList').join(' ')) : /^Ciclismo indoor ?Lun.*Baile ?Mié/.test(y.rows('myClassesList').join(' ')), y.rows('myClassesList').join(' | '));
    if(lang==='en'){ await y.tap('#myClassesList [data-class-add]'); y.set('#csName', 'Zumba'); await y.days(4); await y.tap('#csSave'); check('One they type themselves keeps their word for it', /^Zumba ?Fri$/.test(y.rows('myClassesList')[2]||''), y.rows('myClassesList').join(' | ')); }
    x.close();
  }
  // ---- Afterwards: how was it? ----
  await nav('home');
  const today = ()=> [...d.doc.querySelectorAll('#homeClassesWrap .class-entry')];
  check('(set-up) today has jiu-jitsu, and nothing is asked yet', today().length===1 && !d.doc.querySelector('.class-how'));
  await h.tap('#homeClassesWrap [data-class-toggle]');
  check('A sport done: "How was your training?" with five simple answers', h.text('.class-how .q')==='How was your training?' && d.doc.querySelectorAll('.class-how button').length===5, h.text('.class-how'));
  await h.tap('.class-how [data-class-rate="4"]'); await wait(200);
  check('Answered: it shows with it, and isn\'t asked again', !d.doc.querySelector('.class-how') && /Done · 1h 30m · 💪 Good/.test(h.text(today()[0])), h.text(today()[0]));
  const rec = acc.t.planned_workouts.find(r=> r.performance && r.performance.rating);
  check('...and is saved to the account', !!rec && rec.performance.rating===4 && rec.performance.time===90, acc.t.planned_workouts.map(r=> r.performance));
  await h.tap('#addTodayWorkoutBtn'); await h.tap('#manualTypeRow [data-type="class"]');
  await h.kind('pilates'); await h.tap('#csSave');
  await h.tap('#homeClassesWrap .class-entry:not(:has(.class-done)) [data-class-toggle]');
  check('A class: "How was your class?"', h.text('.class-how .q')==='How was your class?', h.text('.class-how .q'));
  await h.tap('.class-how [data-class-rate="5"]');
  // Through the clock: the finish screen asks the same, and Today doesn't ask twice.
  await h.tap('#addTodayWorkoutBtn'); await h.tap('#manualTypeRow [data-type="class"]');
  await h.kind('handball'); await h.tap('#csSave');
  await h.tap('#homeClassesWrap [data-class-start]'); await h.tap('#saveLogPerf'); await wait(60);
  check('The finish screen asks it too', h.text('#reviewHowLabel')==='How was your training?', h.text('#reviewHowLabel'));
  d.el('reviewRatingSlider').value = '5'; await h.tap('#submitReviewBtn'); await nav('home');
  const hb = today().find(r=> /Handball/.test(r.textContent));
  check('...and once answered, Today doesn\'t ask again', !!hb && !hb.querySelector('.class-how') && /Great/.test(h.text(hb)), hb && h.text(hb));
  // ---- A drop-in, with no time: only that day, its length kept ----
  await h.tap('#addTodayWorkoutBtn'); await h.tap('#manualTypeRow [data-type="class"]');
  await h.kind('yoga'); h.set('[data-cs-len]', '45'); await h.tap('#csRepeat'); await h.tap('#csSave');
  const yoga = today().find(r=> /Yoga/.test(r.textContent));
  check('Just once: on today, not in the weekly list', !!yoga && /45m/.test(h.text(yoga)) && !d.w.document.querySelector('#myClassesList')?.textContent.includes('Yoga'), yoga && h.text(yoga));
  yoga.querySelector('[data-class-toggle]').click(); await wait(20);
  check('...marked done with its 45 minutes', /Done · 45m/.test(h.text(today().find(r=> /Yoga/.test(r.textContent)))));
  d.close();
  // ---- In Spanish ----
  const acc2 = makeAccount({goal:'mix', focus_ratio: 2, classes: [{id:'a', kind:'armwrestling', name:'Armwrestling', days:[0], time:'19:00', minutes:60, from:'2026-11-30', skips:[]}, {id:'b', kind:'yoga', name:'Yoga', days:[0], time:'', minutes:60, from:'2026-11-30', skips:[]}]});
  const s = await openDevice(acc2, {day:'2026-12-28', lang:'es'}), k = helpers(s.w, s.doc);
  [...s.doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='adjust').click(); await wait(30);
  check('In Spanish', /Pulseo ?Lun 19:00/.test(k.rows('adjClasses').join('|')) && /Lunes: ?Pulseo y un entrenamiento planeado alrededor/.test(k.text('#adjClasses .cs-note')), k.text('#adjClasses'));
  s.el('closeAdjust').click();
  s.doc.querySelectorAll('#homeClassesWrap [data-class-toggle]')[0].click(); await wait(20);
  s.doc.querySelectorAll('#homeClassesWrap [data-class-toggle]')[1].click(); await wait(20);
  const qs = [...s.doc.querySelectorAll('.class-how .q')].map(q=> q.textContent);
  check('...a sport and a class are asked each their own way', qs.join()==='¿Qué tal tu entrenamiento?,¿Qué tal tu clase?', qs.join());
  s.close();
  check.done();
})().catch(e=>{ console.log('TEST THREW:', e.stack || e); process.exit(1); });
