const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Workout content from the database (supabase/workout-content.sql): exercises and coaches' programs the app
// fetches with workout_content() and keeps on the phone.
// - From the phone's copy (offline): a program is a lifting split to pick ("Arm wrestling · by ..."); its
//   days, in order, have exactly the coach's exercises, sets and reps or holds -- no pyramid, no core
//   finisher added -- and its exercises have their form cues and photos.
// - Without the equipment, an exercise's stand-in.
// - Everyone else's plan is untouched by new exercises that aren't in the rotation, and by new names for the
//   app's own exercises... in the other language.
// - Fetched fresh (kept on the phone), and taken off again: the split goes, the plan falls back.
// - Spanish.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
let failures = 0;
function check(label, ok, detail){
  if(!ok) failures++;
  console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`);
}
const wait = ms => new Promise(r=>setTimeout(r,ms));
const text = el => el ? el.textContent.replace(/\s+/g,' ').trim() : '';

const CONTENT = {
  exercises: [
    {key:'Cupping', name_en:'Cupping', name_es:'Cupping (pulseo)', movement:'grip', substitute:'Hammer Curl', equipment:['gym'], sets:4, reps:8, seed_factor:0.15,
      cues_en:['Keep the elbow pinned', 'Curl the wrist up and in'], cues_es:['Codo fijo', 'Lleva la muñeca arriba y adentro'],
      photo_start:'https://example.com/cupping-start.jpg', photo_end:'https://example.com/cupping-end.jpg', photo_ratio:1.33},
    // A new name for one of the app's own, in Spanish only (its sets and weights stay the app's).
    {key:'Wrist Curl', name_en:'Wrist Curl', name_es:'Curl de muñeca (pulseo)', sets:9, reps:99},
  ],
  programs: [{key:'arm-wrestling', name_en:'Arm wrestling', name_es:'Pulseo', by_name:'Coach Test', by_url:'https://example.com/coach', pro:true,
    modes:['plan','addon'], addon_days:2, addon_skips:['arms','biceps','armstrength','grip'], days:[
    {title_en:'Arm Wrestling A', title_es:'Pulseo A', minutes:50, legs:false, exercises:[{key:'Cupping', sets:4, reps:8}, {key:'Wrist Curl', sets:3, reps:15}, {key:'Dead Hang', sets:3, duration_sec:20}]},
    {title_en:'Arm Wrestling B', title_es:'Pulseo B', minutes:45, legs:false, exercises:[{key:'Hammer Curl', sets:4, reps:10}, {key:'Cupping', sets:3, reps:12}]},
  ]},
  // Only as an add-on: not a split to pick.
  {key:'grip-finisher', name_en:'Grip finisher', name_es:'Final de agarre', modes:['addon'], addon_days:1, days:[
    {title_en:'Grip Finisher', title_es:'Final de agarre', minutes:15, legs:false, exercises:[{key:'Dead Hang', sets:3, duration_sec:30}]}]}],
  version: '2026-12-16T10:00:00Z',
};

// The app with: the phone's copy of the content (cached), and/or a Supabase whose workout_content() answers
// with `served` (a function, so a test can change its answer).
async function app(o = {}){
  const errors = [];
  const dom = new JSDOM(html, {runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/',
    beforeParse(w){
      w.__ALTIRO_TEST_TODAY__ = '2026-09-18';
      if(o.lang) w.localStorage.setItem('altiro_lang', o.lang);
      if(o.cached) w.localStorage.setItem('altiro_workout_content_v1', JSON.stringify(o.cached));
      if(o.served){
        const chain = new Proxy(function(){}, {get: (t, k)=> k==='then' ? (res=> res({data:null, error:null})) : ()=> chain, apply: ()=> chain});
        w.supabase = {createClient: ()=>({
          auth: {async getSession(){ return {data:{session:null}}; }, onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async signOut(){ return {error:null}; }},
          from: ()=> chain,
          async rpc(name){ return name==='workout_content' ? {data: o.served(), error: null} : {data: null, error: {message: '?'}}; },
          functions: {async invoke(){ return {data:null, error:null}; }},
        })};
      }
      w.addEventListener('error', e=> errors.push(e.message));
    }});
  await wait(900);
  const w = dom.window, doc = w.document;
  const go = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
  const chips = () => [...doc.querySelectorAll('#adjLiftSplitChips .chip')].map(c=> c.dataset.key + '=' + text(c));
  // Adjust: lifting only, then a split (and equipment), applied.
  const adjust = async (split, equip) => {
    go('adjust'); await wait(30);
    for(let i=0; i<4; i++) doc.getElementById('adjSliderThumb').dispatchEvent(new w.KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true}));
    await wait(20);
    if(equip){ doc.querySelector(`#adjEquipChips .chip[data-key="${equip}"]`).click(); await wait(20); }
    const chip = doc.querySelector(`#adjLiftSplitChips .chip[data-key="${split}"]`);
    if(chip){ chip.click(); await wait(20); }
    const note = text(doc.getElementById('adjLiftSplitNote'));
    doc.getElementById('applyAdjust').click(); await wait(80);
    return {found: !!chip, note};
  };
  const today = async () => { go('home'); await wait(40); return text(doc.getElementById('sessionCard')); };
  const week = async () => { go('week'); await wait(40); return [...doc.querySelectorAll('#weekList .plan-row[data-week-idx="0"], #weekList .plan-row[data-week-idx="1"]')].map(text).join(' || '); };
  return {dom, w, doc, go, chips, adjust, today, week, errors};
}

(async () => {
  // ---- From the phone's copy ----
  {
    const a = await app({cached: CONTENT});
    a.go('adjust'); await wait(30);
    check('A program is a lifting split to pick: "Arm wrestling · by Coach Test"', a.chips().includes('p:arm-wrestling=Arm wrestling · by Coach Test'), a.chips().join(' | '));
    const r = await a.adjust('p:arm-wrestling');
    check('...its days in order, by their own names: "Arm Wrestling A · Arm Wrestling B · Arm Wrestling A"', /Arm Wrestling A · Arm Wrestling B · Arm Wrestling A/.test(r.note), r.note);
    const t = await a.today();
    check('Today: "Arm Wrestling A, 50 min"', /Arm Wrestling A, 50 min/.test(t), t.slice(0, 120));
    check('...exactly the coach\'s exercises: Cupping 4 x 8, Wrist Curl 3 x 15, Dead Hang 3 x 0:20', /Cupping 4 x 8/.test(t) && /Wrist Curl 3 x 15/.test(t) && /Dead Hang 3 x 0:20/.test(t), t);
    check('...in their order, nothing added: no pyramid, no core finisher', !/Pyramid/.test(t) && t.indexOf('Cupping') < t.indexOf('Wrist Curl') && t.indexOf('Wrist Curl') < t.indexOf('Dead Hang')
      && !/Plank|Dead Bug|Crunch|Side Plank|Knee Raise/.test(t), t);
    check('...and Wrist Curl keeps the app\'s own sets and weights (the content only renamed it)', /Wrist Curl 3 x 15 · \d+ lb/.test(t) && !/x 99/.test(t), t);
    // The exercise's photos and cues: the "how it's done" window.
    a.doc.getElementById('changeExercisesBtn').click(); await wait(80);
    const demo = a.doc.querySelector('#wpExerciseList [data-demo="Cupping"]');
    check('Cupping has a "how it\'s done" button', !!demo);
    if(demo){ demo.click(); await wait(60); }
    const md = a.doc.getElementById('moveDemoOverlay');
    const imgs = [...md.querySelectorAll('img')].map(i=> i.getAttribute('src'));
    check('...with the coach\'s photos and cues', imgs.includes('https://example.com/cupping-start.jpg') && imgs.includes('https://example.com/cupping-end.jpg')
      && /Keep the elbow pinned/.test(text(md)) && /Curl the wrist up and in/.test(text(md)), imgs.join(', ') + ' | ' + text(md).slice(0, 150));
    check('No page errors', !a.errors.length, a.errors.join(' | '));
    a.dom.window.close();
  }

  // ---- Without the equipment: the stand-in ----
  {
    const a = await app({cached: CONTENT});
    await a.adjust('p:arm-wrestling', 'dumbbells');
    const t = await a.today();
    check('Dumbbells only: Cupping (gym) becomes its stand-in, Hammer Curl, with the coach\'s sets', /Hammer Curl 4 x/.test(t) && !/Cupping/.test(t), t);
    a.dom.window.close();
  }

  // ---- Everyone else's plan is untouched ----
  {
    const plain = await app();
    await plain.adjust('auto');
    const p1 = await plain.today(), w1 = await plain.week();
    plain.dom.window.close();
    const withContent = await app({cached: CONTENT});
    await withContent.adjust('auto');
    const p2 = await withContent.today(), w2 = await withContent.week();
    withContent.dom.window.close();
    check('"Let Altiro choose" with the content loaded: the same workout today and the same weeks', p1===p2 && w1===w2, p1===p2 ? `${w1} /// ${w2}` : `${p1} /// ${p2}`);
  }

  // ---- Fetched fresh, then taken off ----
  {
    let served = CONTENT;
    const a = await app({served: ()=> served});
    a.go('adjust'); await wait(30);
    check('Fetched at start (nothing on the phone yet): the program is offered', a.chips().some(c=> c.startsWith('p:arm-wrestling=')), a.chips().join(' | '));
    check('...and kept on the phone', JSON.parse(a.w.localStorage.getItem('altiro_workout_content_v1') || '{}').version===CONTENT.version);
    await a.adjust('p:arm-wrestling');
    check('(set-up) on the program', /Arm Wrestling A/.test(await a.today()));
    // Taken off (approved = false): the next check, an hour on, no longer has it.
    served = {exercises: [], programs: [], version: null};
    const now = a.w.Date.now();
    a.w.Date.now = ()=> now + 2*3600000;
    a.doc.dispatchEvent(new a.w.Event('visibilitychange'));
    await wait(200);
    a.go('adjust'); await wait(30);
    check('Taken off: no longer offered', !a.chips().some(c=> c.startsWith('p:')), a.chips().join(' | '));
    a.doc.getElementById('closeAdjust') && a.doc.getElementById('closeAdjust').click();
    const t = await a.today();
    check('...and the plan falls back to Altiro\'s own lifting days (no error)', !/Arm Wrestling|Cupping/.test(t) && t.length > 20 && !a.errors.length, t.slice(0, 120) + ' | ' + a.errors.join(' | '));
    a.dom.window.close();
  }

  // ---- As an add-on, next to the user's own plan ----
  {
    const a = await app({cached: CONTENT});
    // A lifting plan, full body every day: Friday's workout ends with arm work.
    await a.adjust('full');
    const before = await a.today();
    a.go('adjust'); await wait(30);
    const sec = a.doc.getElementById('adjAddonSection');
    const addonChips = [...a.doc.querySelectorAll('#adjAddonChips .chip')].map(text);
    check('Adjust: "Add a program to your training" -- None, and both add-on programs', !sec.hidden && addonChips.join(' / ')==='None / Arm wrestling · by Coach Test / Grip finisher', addonChips.join(' / '));
    check('...an add-on-only program isn\'t a lifting split to pick', !a.chips().some(c=> c.startsWith('p:grip-finisher')) && a.chips().some(c=> c.startsWith('p:arm-wrestling')), a.chips().join(' | '));
    a.doc.querySelector('#adjAddonChips .chip[data-key="arm-wrestling"]').click(); await wait(20);
    const days = [...a.doc.querySelectorAll('#adjAddonDays .chip.sel')].map(text).join(',');
    check('Picked: its suggested 2 days a week, spread out (Tuesday, Friday), and what it does', days==='TUE,FRI'
      && /Arm wrestling · by Coach Test on Tuesday, Friday, next to your own plan\. On those days your lifting leaves out the arm and grip extras\./.test(text(a.doc.getElementById('adjAddonNote'))), days + ' | ' + text(a.doc.getElementById('adjAddonNote')));
    a.doc.getElementById('applyAdjust').click(); await wait(80);
    const t = await a.today();
    check('Today (Friday): the plan\'s workout stays, and "Add-on program: Arm Wrestling A · Add-on · Arm wrestling · by Coach Test" with Start', /Full Body Strength/.test(t)
      && /Add-on program Arm Wrestling A/.test(t) && /Add-on · Arm wrestling · by Coach Test · 50 min/.test(t) && !!a.doc.querySelector('[data-addon-start]'), t.slice(-260));
    const armMoves = /Bicep Curl|Hammer Curl|Triceps Pushdown|Reverse Curl|Wrist Curl|Dead Hang/;
    check('...the plan\'s own workout leaves out its arm work that day (the add-on covers it)', armMoves.test(before) && !armMoves.test(t.split('Add-on program')[0]), before.slice(0, 300) + ' /// ' + t.slice(0, 300));
    // Next up: Tuesday has the program's next day.
    a.go('calendar'); await wait(40);
    a.doc.querySelector('#screen-calendar .mo-cell[data-date="2026-09-22"]').click(); await wait(80);
    check('Tuesday (Day Detail): its next day, "Arm Wrestling B"', !a.doc.getElementById('dayDetailClassSection').hidden && text(a.doc.getElementById('dayDetailClassLabel'))==='Add-on program'
      && /Arm Wrestling B/.test(text(a.doc.getElementById('dayDetailClasses'))), text(a.doc.getElementById('dayDetailClasses')));
    a.doc.getElementById('closeDayDetail').click(); await wait(30);
    // Start: today's added workout, the coach's exercises.
    await a.today();
    a.doc.querySelector('[data-addon-start]').click(); await wait(120);
    const wp = text(a.doc.getElementById('wpExerciseList'));
    check('Start: it opens as a workout with the coach\'s exercises (Cupping 4 x 8, Wrist Curl 3 x 15)', /Cupping 4 x 8/.test(wp) && /Wrist Curl 3 x 15/.test(wp), wp.slice(0, 200));
    const after = await a.today();
    check('...and it\'s now today\'s added workout (the add-on row gone)', !a.doc.querySelector('[data-addon-start]') && /Arm Wrestling A/.test(after), after.slice(-200));
    check('No page errors', !a.errors.length, a.errors.join(' | '));
    a.dom.window.close();
  }
  {
    // Skipped: that day doesn't count, so Tuesday has A.
    const a = await app({cached: CONTENT});
    await a.adjust('full');
    a.go('adjust'); await wait(30);
    a.doc.querySelector('#adjAddonChips .chip[data-key="arm-wrestling"]').click(); await wait(20);
    a.doc.getElementById('applyAdjust').click(); await wait(80);
    await a.today();
    a.doc.querySelector('[data-addon-skip]').click(); await wait(60);
    const t = await a.today();
    check('Skipped today: gone ("Skipped for today"), and the arm work is back in the plan\'s workout', !/Arm Wrestling A/.test(t) && /Skipped for today/.test(text(a.doc.getElementById('toastMsg'))), t.slice(-200));
    a.go('calendar'); await wait(40);
    a.doc.querySelector('#screen-calendar .mo-cell[data-date="2026-09-22"]').click(); await wait(80);
    check('...so Tuesday has "Arm Wrestling A"', /Arm Wrestling A/.test(text(a.doc.getElementById('dayDetailClasses'))), text(a.doc.getElementById('dayDetailClasses')));
    a.doc.getElementById('closeDayDetail').click(); await wait(30);
    // Taken off in Adjust (None).
    a.go('adjust'); await wait(30);
    a.doc.querySelector('#adjAddonChips .chip[data-key=""]').click(); await wait(20);
    a.doc.getElementById('applyAdjust').click(); await wait(80);
    a.go('calendar'); await wait(40);
    a.doc.querySelector('#screen-calendar .mo-cell[data-date="2026-09-22"]').click(); await wait(80);
    check('"None" in Adjust: no add-on on Tuesday any more', !/Arm Wrestling/.test(text(a.doc.getElementById('dayDetailClasses'))));
    a.dom.window.close();
  }

  // ---- Spanish ----
  {
    const a = await app({cached: CONTENT, lang: 'es'});
    a.go('adjust'); await wait(30);
    check('In Spanish: "Pulseo · de Coach Test"', a.chips().includes('p:arm-wrestling=Pulseo · de Coach Test'), a.chips().join(' | '));
    await a.adjust('p:arm-wrestling');
    const t = await a.today();
    check('...Today: "Pulseo A", "Cupping (pulseo)", and the app\'s Wrist Curl by its new Spanish name', /Pulseo A/.test(t) && /Cupping \(pulseo\) 4 x 8/.test(t) && /Curl de muñeca \(pulseo\) 3 x 15/.test(t), t);
    a.dom.window.close();
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
