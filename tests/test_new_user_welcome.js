// A new user, before their first workout. Today's card welcomes them: when their plan starts and what their first
// workout is, with the tour (asked for, not started by itself), how to get ready, and something light to do; no zeros,
// no pop-ups. On the day: be shown how a workout works, or go straight to it. The first workout's page is walked
// through one part at a time -- once, skippable, its time not counted -- and again when asked for from Settings.
// Location is asked for when they first track a run, Altiro's own explanation before the phone's question.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));
// The scenarios share one thread, so how long a screen takes varies: wait for the screen itself (or give up and let the check say so).
const until = async (cond, max)=>{ const end = Date.now() + (max || 20000); while(!cond() && Date.now()<end) await wait(20); };
let failures = 0;
const check = (label, ok, detail) => { if(!ok) failures++; console.log(label + ':', ok ? 'OK' : `FAIL${detail!==undefined ? ` (${detail})` : ''}`); };
const flat = el => el ? el.textContent.replace(/\s+/g, ' ').trim() : '';

async function app(o){
  const saves = [];
  const profile = {id:'u1', full_name:'Sam', goal:'both', training_days:[0,2,4], focus_ratio:2, intensity_idx:1, level:'beginner', equipment:'gym', plan_start:'2026-12-28', plan_start_date: o.start || '2026-12-28', created_at: (o.joined || o.day)+'T15:00:00Z', badges: o.badges || null, ...(o.profile||{})};
  const from = table => { let op = 'select'; const api = {};
    for(const k of ['select','eq','is','order','gte','lte','not','in','limit']) api[k] = ()=> api;
    for(const k of ['insert','delete','update','upsert']) api[k] = ()=>{ op = k; saves.push(table+':'+k); return api; };
    api.maybeSingle = ()=> Promise.resolve({data: table==='profiles' ? profile : null, error: null}); api.single = api.maybeSingle;
    api.then = (r, j)=> Promise.resolve({data: op==='select' ? (o.rows && o.rows[table]) || [] : null, error: null}).then(r, j);
    return api; };
  const user = {id:'u1', email:'new@example.com', user_metadata:{}, created_at: profile.created_at};
  const client = { auth:{ onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async getSession(){ return {data:{session:{user}}}; }, async signOut(){ return {error:null}; } }, from };
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/', beforeParse(w){
    // (The clock is that day's too: a free trial that's over by the real date isn't over yet.)
    const now = w.Date.now.bind(w.Date), off = Date.parse(o.day+'T15:30:00Z') - now(); w.Date.now = ()=> now() + off;
    w.supabase = { createClient: () => client }; w.__ALTIRO_TEST_TODAY__ = o.day; w.HTMLElement.prototype.scrollIntoView = function(){};
    w.__geoAsked = 0;
    Object.defineProperty(w.navigator, 'geolocation', {configurable: true, value: {getCurrentPosition(ok){ w.__geoAsked++; setTimeout(()=> ok({coords:{latitude:40, longitude:-74, accuracy:20}}), 5); }, watchPosition(){ w.__geoAsked++; return 1; }, clearWatch(){}}});
    Object.defineProperty(w.navigator, 'permissions', {configurable: true, value: {query: async()=> ({state: 'prompt'})}});
    if(o.phone) Object.defineProperty(w.navigator, 'userAgent', {configurable: true, get: ()=> 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36'});
    if(o.push){ w.PushManager = function(){}; w.Notification = {permission: 'default', requestPermission: async()=>{ w.__notifAsked = true; return 'denied'; }};
      Object.defineProperty(w.navigator, 'serviceWorker', {configurable: true, value: {register: async()=> null, ready: new Promise(()=>{})}}); }
    w.localStorage.setItem('altiro_lang', o.lang || 'en');
    for(const k in (o.ls||{})) w.localStorage.setItem(k, o.ls[k]);
  } });
  await wait(1800);
  const w = dom.window, doc = w.document, el = id => doc.getElementById(id);
  return {w, doc, el, saves, hero: el('todayHero'), tap: async(id, ms)=>{ el(id).click(); await wait(ms || 60); },
    // Until it's on screen; and until a workout is open with time for a walkthrough to have come up after it (0.3 s), when none should.
    shows: id=> until(()=> !el(id).hidden), opensPlain: async()=>{ await until(()=> !el('logPerfOverlay').hidden); await wait(900); },
    open: ()=> [...doc.querySelectorAll('[id$="Overlay"]')].filter(e=> !e.hidden).map(e=> e.id).join(), done: ()=> w.close()};
}

const scenarios = {
  // ---- Joined on a Saturday, the plan starts Monday ----
  async soon(){
    const a = await app({day:'2026-12-26', push:true}), {el, hero} = a;
    check('Joined Saturday, starting Monday: "Your plan starts in 2 days", "Welcome to Altiro, Sam."', hero.classList.contains('welcome') && /Your plan starts in 2 days/.test(flat(el('thEyebrow'))) && flat(el('thTitle'))==='Welcome to Altiro, Sam.', flat(hero));
    check('...a thank-you, the day, and time to settle in', /Thank you for making us part of your health journey\. Your plan starts Monday, so you have a couple of days to settle in\./.test(flat(el('thSub'))), flat(el('thSub')));
    check('...the greeting too, and no "0 week streak"', flat(el('homeGreeting'))==='Welcome, Sam.' && el('streakChip').style.display==='none');
    check('...their first workout, with Remind me', /First workout: Monday/.test(flat(el('welFirst'))) && /min/.test(flat(el('welFirst'))) && !!el('welRemindBtn'), flat(el('welFirst')));
    check('...three choices: tour, get ready, something light', flat(el('recordBtn'))==='Take a quick tour' && flat(el('thAltA'))==='Get ready for Monday' && flat(el('thAltB'))==='Do something light');
    check('...and nothing pops up: no tour, badge or location question', a.open()==='', a.open());
    await a.tap('welRemindBtn');
    check('Remind me asks to turn reminders on', a.w.__notifAsked===true);
    await a.tap('thAltA');
    check('Get ready for Monday: water, sleep, food, their bag', !el('welcomeOverlay').hidden && /Get ready for Monday.*Drink water.*Sleep well.*Eat something light.*Pack your bag/.test(flat(el('welcomeOverlay'))), flat(el('welcomeOverlay')));
    await a.tap('welSheetBtn');
    check('...closes', el('welcomeOverlay').hidden);
    await a.tap('recordBtn');
    check('Take a quick tour: it starts, on what a rest day\'s card is', !el('tourOverlay').hidden && flat(el('tourTitle'))==='Your day', flat(el('tourTitle')));
    await a.tap('tourNext');
    check('...skipping Start Workout (nothing to start today)', flat(el('tourTitle'))==='Your week', flat(el('tourTitle')));
    await a.tap('tourSkip'); await until(()=> el('tourOverlay').hidden && flat(el('thAltA'))==='Take the tour again');
    check('Back from it: get ready is the main button, the tour can be taken again', el('tourOverlay').hidden && flat(el('recordBtn'))==='Get ready for Monday' && flat(el('thAltA'))==='Take the tour again', flat(hero));
    await a.tap('thAltB');
    check('Something light, on a computer: the starter or a stretch, no walk', /Something light today.*15-minute starter.*10-minute stretch/.test(flat(el('welcomeOverlay'))) && !/quick walk/.test(flat(el('welcomeOverlay'))));
    a.doc.querySelector('[data-wel-act="starter"]').click(); await a.shows('tourOverlay');
    const keys = [...a.doc.querySelectorAll('#logPerfExercisesList .exercise-log-row')].map(r=> r.getAttribute('data-exercise-key'));
    check('The starter opens: squats, knee push-ups, glute bridges, a plank', !el('logPerfOverlay').hidden && keys.join('|')==='Bodyweight Squat|Knee Push-Up|Glute Bridge|Plank', keys.join('|'));
    check('...with the walkthrough: it\'s their first workout', !el('tourOverlay').hidden && /^1 of \d$/.test(flat(el('tourCount'))), flat(el('tourCount')));
    a.done();
  },
  async others(){
    let a = await app({day:'2026-12-27', joined:'2026-12-26'});
    check('The day before: "Your plan starts tomorrow"', /Your plan starts tomorrow/.test(flat(a.el('thEyebrow'))) && flat(a.el('thAltA'))==='Get ready for tomorrow', flat(a.hero));
    a.done();
    a = await app({day:'2026-12-19', start:'2026-12-28', lang:'es'});
    check('Nine days ahead, in Spanish: with the date', /Tu plan empieza en 9 días/.test(flat(a.el('thEyebrow'))) && /el lunes, Dic 28/i.test(flat(a.el('thSub'))) && flat(a.el('thAltA'))==='Prepárate para el primer día', flat(a.hero));
    a.done();
    a = await app({day:'2026-12-29', joined:'2026-12-29', start:'2026-12-29'});
    check('Started, first workout tomorrow: counted to the workout', /Your first workout is tomorrow/.test(flat(a.el('thEyebrow'))), flat(a.hero));
    a.done();
    a = await app({day:'2027-01-26', joined:'2026-12-26'});
    check('A month in: Today\'s usual card', !a.hero.classList.contains('welcome') && a.el('streakChip').style.display==='', flat(a.hero));
    a.done();
    a = await app({day:'2026-12-30', joined:'2026-12-26', badges:{day_one:'2026-12-26', first_workout:'2026-12-28'}});
    check('Their first workout done: Today\'s usual card', !a.hero.classList.contains('welcome'));
    await a.tap('recordBtn'); await a.opensPlain();
    check('...and the next workout isn\'t walked through', !a.el('logPerfOverlay').hidden && a.el('tourOverlay').hidden, a.open());
    a.done();
  },
  // ---- The first workout is today ----
  async today(){
    const a = await app({day:'2026-12-28'}), {el, hero, w} = a;
    check('Joined today, first workout today: "Before we start, would you like a tour?"', hero.classList.contains('welcome') && /Your first workout is today\. Before we start, would you like a tour\?/.test(flat(el('thSub'))) && flat(el('thEyebrow'))==='Day one', flat(hero));
    check('...shown how it works, straight to it, or the whole app', flat(el('recordBtn'))==='Show me how it works' && flat(el('thAltA'))==='Go straight to my workout' && el('thAltB').hidden && flat(el('welLink'))==='Tour the whole app instead');
    await a.tap('recordBtn'); await a.shows('tourOverlay');
    check('Show me how it works: the workout opens, and its walkthrough', !el('logPerfOverlay').hidden && !el('tourOverlay').hidden && flat(el('tourCount'))==='1 of 7' && flat(el('tourSkip'))==='Skip', a.open());
    const walking = Date.now(); // the walkthrough is under way from here at the latest
    const seen = [], ticked = ()=> a.doc.querySelectorAll('#logPerfExercisesList .set-check-dot.on, #logPerfExercisesList .set-check-dot.done, #logPerfExercisesList .set-check-dot[aria-pressed="true"]').length;
    let restShown = false, restElse = false;
    for(let i=0; i<8 && flat(el('tourCount')); i++){
      const t = flat(el('tourTitle')); seen.push(t);
      if(/rest timer/.test(t)) restShown = !el('restBar').hidden && /2:30/.test(flat(el('restBar'))); else if(!el('restBar').hidden) restElse = true;
      await a.tap('tourNext', 40);
    }
    check('Seven parts: how to do it, weight and reps, a set done, the rest timer, sets and swaps, their own exercises, Save', seen.join('|')==='New to this move?|Weight and reps|Finished a set?|Your rest timer|Make it yours|Got a move of your own?|All done?', seen.join('|'));
    check('...the rest timer shown for its own stop only, no set ticked for them', restShown && !restElse && ticked()===0, `${restShown} ${restElse} ${ticked()}`);
    check('...then "You\'re ready, Sam."', flat(el('tourTitle'))==="You're ready, Sam." && flat(el('tourNext'))==='Start my workout');
    const before = JSON.parse(w.localStorage.getItem('altiro_workout_start')).at;
    await wait(1200);
    const tapped = Date.now();
    await a.tap('tourNext');
    const after = JSON.parse(w.localStorage.getItem('altiro_workout_start')).at;
    check('Start my workout: still in the workout, its clock from now', el('tourOverlay').hidden && !el('logPerfOverlay').hidden && tapped - walking >= 1200 && after - before >= tapped - walking && after <= w.Date.now(), `${after-before} ${tapped-walking}`);
    await a.tap('closeLogPerf');
    check('Closed part-way: Resume, not the welcome', !hero.classList.contains('welcome') && /Resume/.test(flat(el('recordBtn'))), flat(hero));
    await a.tap('recordBtn'); await a.opensPlain();
    check('...and it isn\'t walked through again', !el('logPerfOverlay').hidden && el('tourOverlay').hidden);
    await a.tap('closeLogPerf');
    await a.tap('settingsWalkBtn');
    check('Settings: See how a workout works -- the next time one is started', /next time you start a workout/.test(flat(el('toast'))));
    await a.tap('recordBtn'); await a.shows('tourOverlay');
    check('...and it is', !el('tourOverlay').hidden && flat(el('tourCount'))==='1 of 7');
    await a.tap('tourSkip');
    check('Skip leaves them in the workout', el('tourOverlay').hidden && !el('logPerfOverlay').hidden);
    a.done();
  },
  async straight(){
    const a = await app({day:'2026-12-28', joined:'2026-12-26'}), {el} = a;
    check('Joined days ago, first workout today: "Today\'s the day, Sam."', flat(el('thTitle'))==="Today's the day, Sam." && !/Thank you/.test(flat(el('thSub'))), flat(a.hero));
    await a.tap('thAltA'); await a.opensPlain();
    check('Go straight to my workout: it opens, with no walkthrough', !el('logPerfOverlay').hidden && el('tourOverlay').hidden, a.open());
    a.done();
  },
  // ---- The first workout is a run, on a phone ----
  async run(){
    const a = await app({day:'2026-12-28', phone:true, profile:{focus_ratio:0, level:'intermediate', weekly_miles:20}}), {el, w} = a;
    check('(set-up) the first workout is a run', /Run/.test(flat(el('welFirst'))), flat(el('welFirst')));
    await a.tap('recordBtn'); await a.shows('locPromptOverlay');
    check('Show me how it works: Altiro says why it needs location first', !el('locPromptOverlay').hidden && /Track your runs with GPS/.test(flat(el('locPromptOverlay'))) && el('gpsOverlay').hidden && w.__geoAsked===0, `${a.open()} ${w.__geoAsked}`);
    await a.tap('locPromptAllow'); await a.shows('gpsOverlay'); await a.shows('tourOverlay');
    check('...then the phone\'s question, and the GPS screen', el('locPromptOverlay').hidden && !el('gpsOverlay').hidden && w.__geoAsked>0, a.open());
    const seen = []; let holdOnly = true;
    for(let i=0; i<7 && flat(el('tourCount')); i++){ const t = flat(el('tourTitle')); seen.push(t); if((t==='Hold to finish')===el('gpsHoldFinish').hidden) holdOnly = false; await a.tap('tourNext', 40); }
    check('Walked through: their activity, the signal, start and pause, hold to finish', seen.join('|')==='Select your activity|Finding you|Start and pause|Hold to finish', seen.join('|'));
    check('...Hold to finish shown for its own stop only', holdOnly && el('gpsHoldFinish').hidden);
    await a.tap('tourNext');
    check('...then the GPS screen, ready and not started', el('tourOverlay').hidden && !el('gpsOverlay').hidden && flat(el('gpsStartBtn'))==='Start');
    a.done();
  },
  async walk(){
    const a = await app({day:'2026-12-26', phone:true}), {el} = a;
    await a.tap('thAltB');
    check('Something light, on a phone: a quick walk first', /^Take a quick walk/.test(flat(el('welSheetList'))));
    a.doc.querySelector('[data-wel-act="walk"]').click();
    await a.shows('locPromptOverlay'); await a.tap('locPromptLater'); await a.shows('gpsOverlay'); await wait(300);
    const on = a.doc.querySelector('#gpsOverlay [data-gps-act="walk"]');
    check('...the GPS tracker, set to Walk', !el('gpsOverlay').hidden && on && on.getAttribute('aria-checked')==='true');
    a.done();
  },
  async stretch(){
    const a = await app({day:'2026-12-26'}), {el} = a;
    await a.tap('thAltB');
    a.doc.querySelector('[data-wel-act="stretch"]').click(); await a.opensPlain();
    check('A stretch: opens, and isn\'t the workout to be walked through', !el('logPerfOverlay').hidden && el('tourOverlay').hidden, a.open());
    a.done();
  },
};

(async () => {
  await Promise.all(Object.values(scenarios).map(f=> f()));
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
