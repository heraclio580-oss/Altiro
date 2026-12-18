const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// A new user's first steps, from three things seen in real visits:
// - "Allow location" that looked dead: blocked once, the browser never asks again (and no GPS fix was
//   taken for "on"). The sheet now stays open and says what happened: blocked (with how to turn it on on
//   that device, and Try again; Open Settings in the store app), or no position just now -- "on" only when it is.
// - The promo code on the last sign-up step read like the end: it's now under the ways to sign up, optional,
//   and says the account is still to be made (the ways to make it light up); the heading says "Last step".
// - Setup done, no workout ever: right after setup (and once more on a later day) a card shows the first
//   workout -- today's to start now, or its day with a quick GPS walk today (on a phone; the 15-minute starter
//   on a computer, and as a link under the walk) and a reminder that morning.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const flat = el => el ? el.textContent.replace(/\s+/g,' ').trim() : '';

function app(createdAt, before, today, badges){
  function from(table){ let op='select'; const api = { select(){ return api; }, eq(){ return api; }, is(){ return api; }, order(){ return api; }, gte(){ return api; }, not(){ return api; }, in(){ return api; },
    insert(){ op='insert'; return api; }, delete(){ op='delete'; return api; }, update(){ op='update'; return api; }, upsert(){ op='upsert'; return api; },
    maybeSingle(){ return Promise.resolve({data: table==='profiles' ? {id:'u1', goal:'both', training_days:[0,2,4], focus_ratio:2, intensity_idx:1, level:'beginner', equipment:'gym', plan_start:'2026-09-14', created_at: createdAt, badges: badges===undefined ? {day_one: createdAt.slice(0,10)} : badges} : null, error:null}); },
    then(r, j){ return Promise.resolve({data: op==='select' ? [] : null, error:null}).then(r, j); } }; return api; }
  const client = { auth:{ onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async getSession(){ return {data:{session:{user:{id:'u1', email:'new@example.com'}}}}; }, async signOut(){ return {error:null}; } }, from };
  return new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/',
    beforeParse(w){ w.supabase = { createClient: () => client }; w.__ALTIRO_TEST_TODAY__ = today || '2026-09-18'; if(before) before(w); } });
}


// A browser's location: what asking gives (code 1 = blocked, 2 = no position), and what it says it's set to.
function geo(w, {result, state}){
  w.__asked = 0;
  Object.defineProperty(w.navigator, 'geolocation', {configurable: true, value: {
    getCurrentPosition(ok, err){ w.__asked++; setTimeout(()=> result==='ok' ? ok({coords:{latitude:40, longitude:-74, accuracy:20}}) : err({code: result}), 5); },
    watchPosition(){ return 1; }, clearWatch(){} }});
  Object.defineProperty(w.navigator, 'permissions', {configurable: true, value: {query: async()=> ({state: state || 'prompt'})}});
}
const ua = (w, s)=> Object.defineProperty(w.navigator, 'userAgent', {configurable: true, get: ()=> s});

(async () => {
  // ---- Location: blocked when asked ----
  {
    const dom = app('2026-09-16T15:00:00Z', w=>{ geo(w, {result: 1}); w.localStorage.setItem('altiro_first_workout_card', JSON.stringify({uid:'u1', n:2, last:''})); });
    await wait(1900);
    const doc = dom.window.document, sheet = doc.getElementById('locPromptOverlay');
    check('(set-up) the location question comes up on Home', !sheet.hidden && /Track your runs with GPS/.test(flat(sheet)), flat(sheet).slice(0, 80));
    doc.getElementById('locPromptAllow').click(); await wait(1);
    check('Allow location: the sheet stays, "Waiting for your browser", the button says Checking', !sheet.hidden && /Waiting for your browser/.test(flat(sheet)) && doc.getElementById('locPromptAllow').disabled);
    await wait(40);
    check('Blocked: "Location is blocked for Altiro", with how to turn it on (a computer: the icon by the address)', !sheet.hidden && /Location is blocked for Altiro/.test(flat(sheet)) && /icon to the left of the address/.test(flat(doc.getElementById('locPromptSteps'))), flat(sheet));
    check('...and Try again, and Close', doc.getElementById('locPromptAllow').textContent==='Try again' && !doc.getElementById('locPromptAllow').disabled && doc.getElementById('locPromptLater').textContent==='Close');
    check('...not "Location is on", and the step isn\'t ticked', !/Location is on/.test(flat(doc.getElementById('toast'))) && dom.window.localStorage.getItem('altiro_weather_ok')!=='1');
    doc.getElementById('locPromptAllow').click(); await wait(40);
    check('Try again asks again', dom.window.__asked===2 && !sheet.hidden);
    dom.window.close();
  }
  // ---- Location: allowed, but no position just now; then allowed ----
  {
    const dom = app('2026-09-16T15:00:00Z', w=>{ geo(w, {result: 2}); w.localStorage.setItem('altiro_first_workout_card', JSON.stringify({uid:'u1', n:2, last:''})); });
    await wait(1900);
    const w = dom.window, doc = w.document, sheet = doc.getElementById('locPromptOverlay');
    doc.getElementById('locPromptAllow').click(); await wait(40);
    check('No position: "Couldn\'t find your location", try outside -- not "on"', !sheet.hidden && /Couldn't find your location/.test(flat(sheet)) && /outside or near a window/.test(flat(sheet)) && w.localStorage.getItem('altiro_weather_ok')!=='1', flat(sheet));
    geo(w, {result: 'ok'});
    doc.getElementById('locPromptAllow').click(); await wait(60);
    check('Try again, and it works: closed, "Location is on", the step ticked', sheet.hidden && /Location is on/.test(flat(doc.getElementById('toast'))) && w.localStorage.getItem('altiro_weather_ok')==='1'
      && doc.querySelector('#homeChecklist [data-ck="location"]').classList.contains('done'));
    w.close();
  }
  // ---- Location: blocked already -- not popped up; the checklist's step opens it on "blocked" ----
  {
    const dom = app('2026-09-16T15:00:00Z', w=>{ geo(w, {result: 1, state: 'denied'}); ua(w, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1');
      w.localStorage.setItem('altiro_first_workout_card', JSON.stringify({uid:'u1', n:2, last:''})); });
    await wait(1900);
    const doc = dom.window.document, sheet = doc.getElementById('locPromptOverlay');
    check('Blocked already: it isn\'t popped up on its own', sheet.hidden);
    doc.querySelector('#homeChecklist [data-ck="location"]').click(); await wait(30);
    check('The checklist\'s "Allow location": straight to blocked, with iPhone Safari\'s steps (aA, Website Settings)', !sheet.hidden && /blocked/.test(flat(sheet)) && /aA/.test(flat(sheet)) && /Website Settings/.test(flat(sheet)) && dom.window.__asked===0, flat(sheet));
    dom.window.close();
  }
  // ---- Location in the store app: refused -> Open Settings ----
  {
    const opened = [];
    const dom = app('2026-09-16T15:00:00Z', w=>{
      w.localStorage.setItem('altiro_first_workout_card', JSON.stringify({uid:'u1', n:2, last:''}));
      w.Capacitor = {isNativePlatform: ()=> true, getPlatform: ()=> 'android', Plugins: {BackgroundGeolocation: {
        addWatcher: async(o, cb)=>{ setTimeout(()=> cb(null, {code: 'NOT_AUTHORIZED'}), 5); return 'w1'; }, removeWatcher: async()=>{}, openSettings: async()=>{ opened.push(1); } }}};
    });
    await wait(1900);
    const doc = dom.window.document, sheet = doc.getElementById('locPromptOverlay');
    if(sheet.hidden) doc.querySelector('#homeChecklist [data-ck="location"]').click();
    await wait(20);
    doc.getElementById('locPromptAllow').click(); await wait(40);
    check('The phone app, refused: blocked, "Waiting for your phone" gone, an Open Settings button', /blocked/.test(flat(sheet)) && !doc.getElementById('locPromptSettings').hidden && /Open Settings/.test(flat(sheet)), flat(sheet));
    doc.getElementById('locPromptSettings').click(); await wait(10);
    check('...which opens the phone\'s settings for Altiro', opened.length===1);
    dom.window.close();
  }

  // ---- The promo code on the last step ----
  {
    const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/', beforeParse(w){ w.__ALTIRO_TEST_TODAY__ = '2026-09-18'; } });
    await wait(80);
    const w = dom.window, doc = w.document;
    [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === 'onb-account').click(); await wait(20);
    const box = doc.getElementById('promoBox'), signup = doc.getElementById('emailSignupBtn');
    check('Last step: "Last step: save your plan", 8 of 8 (balanced plan)', /Last step: save your plan/.test(flat(doc.getElementById('accountHeadline'))) && /Step 8 of 8/.test(flat(doc.getElementById('accountStepTag'))));
    check('The promo code comes after the ways to sign up, and says it\'s optional', !!(signup.compareDocumentPosition(box) & w.Node.DOCUMENT_POSITION_FOLLOWING) && !!(doc.getElementById('googleSignInBtn').compareDocumentPosition(box) & w.Node.DOCUMENT_POSITION_FOLLOWING)
      && /Have a promo code\? \(optional\)/.test(flat(doc.getElementById('promoToggleBtn'))));
    doc.getElementById('promoToggleBtn').click(); await wait(5);
    doc.getElementById('promoInput').value = 'friend7';
    doc.getElementById('promoApplyBtn').click(); await wait(60);
    const note = flat(doc.getElementById('promoNote'));
    check('Applied: it says the account is still to be made, above', /FRIEND7/.test(note) && /account above/.test(note), note);
    check('...and the ways to make it light up', doc.getElementById('googleSignInBtn').parentElement.classList.contains('signup-nudge'));
    w.close();
  }

  // ---- Your first workout: today ----
  {
    const dom = app('2026-09-16T15:00:00Z', w=>{ geo(w, {result: 'ok'}); }, '2026-09-18'); // a Friday: a workout day
    await wait(1900);
    const doc = dom.window.document, card = doc.getElementById('firstWorkoutOverlay');
    check('Setup done, nothing logged: "Your plan is ready -- Your first workout is today"', !card.hidden && /Your plan is ready/.test(flat(card)) && /Your first workout is today/.test(flat(card)), flat(card));
    check('...today\'s workout, and "Start it now" (no starter, no reminder)', /Start it now/.test(flat(doc.getElementById('fwStartBtn'))) && doc.getElementById('fwRemindBtn').hidden && doc.getElementById('fwNote').hidden && flat(doc.getElementById('fwCard')).length > 3, flat(doc.getElementById('fwCard')));
    check('...and the location question waits', doc.getElementById('locPromptOverlay').hidden);
    doc.getElementById('fwStartBtn').click(); await wait(800);
    check('Start it now: the workout is under way', card.hidden && (!doc.getElementById('logPerfOverlay').hidden || !doc.getElementById('gpsOverlay').hidden || !doc.getElementById('timerOverlay')?.hidden));
    dom.window.close();
  }
  // ---- A brand-new account: one sheet, not two -- Day One is a line on "your first workout" ----
  {
    const dom = app('2026-09-18T15:00:00Z', w=>{ geo(w, {result: 'ok'}); }, '2026-09-18', null);
    await wait(2600);
    const doc = dom.window.document, card = doc.getElementById('firstWorkoutOverlay');
    check('Just joined: "Your first workout is today" comes up', !card.hidden && /Your first workout is today/.test(flat(card)), flat(card).slice(0, 120));
    check('...with "Day One trophy earned" on it (its shield beside it)', !doc.getElementById('fwDayOne').hidden && /Day One trophy earned/.test(flat(doc.getElementById('fwDayOne'))) && !!doc.querySelector('#fwDayOne svg'));
    check('...and no separate Day One sheet before or behind it', doc.getElementById('badgeOverlay').hidden);
    doc.getElementById('fwLaterBtn').click(); await wait(300);
    doc.querySelector('.nav-tab[data-go="progress"]').click(); await wait(200);
    check('...the trophy is theirs all the same (in the trophy case)', /Day One/.test(flat(doc.getElementById('trophyCase'))), flat(doc.getElementById('trophyCase')).slice(0, 120));
    await wait(1200);
    check('...closing it: still no Day One sheet afterwards', doc.getElementById('badgeOverlay').hidden);
    dom.window.close();
  }
  {
    const dom = app('2026-09-16T15:00:00Z', w=>{ geo(w, {result: 'ok'}); }, '2026-09-18');
    await wait(1900);
    check('An account that had its Day One already: no Day One line on the sheet', !dom.window.document.getElementById('firstWorkoutOverlay').hidden && dom.window.document.getElementById('fwDayOne').hidden);
    dom.window.close();
  }
  // ---- Your first workout: Monday -- the starter today, or a reminder ----
  {
    // (A browser that can do reminders.)
    const dom = app('2026-09-16T15:00:00Z', w=>{ geo(w, {result: 'ok'}); w.PushManager = function(){}; w.Notification = {permission: 'default'};
      Object.defineProperty(w.navigator, 'serviceWorker', {configurable: true, value: {register: async()=> null, ready: new Promise(()=>{})}}); }, '2026-09-19'); // a Saturday: rest
    await wait(1900);
    const w = dom.window, doc = w.document, card = doc.getElementById('firstWorkoutOverlay');
    check('A rest day: "Your first workout is on Monday"', !card.hidden && /Your first workout is on Monday/.test(flat(card)), flat(card));
    check('..."Do a 15-minute starter today", what it is, and "Remind me on Monday at 7:00 AM"', /Do a 15-minute starter today/.test(flat(doc.getElementById('fwStartBtn'))) && /counts as your first workout/.test(flat(doc.getElementById('fwNote')))
      && !doc.getElementById('fwRemindBtn').hidden && /Remind me on Monday at 7:00/.test(flat(doc.getElementById('fwRemindBtn'))), flat(card));
    doc.getElementById('fwLaterBtn').click(); await wait(1900);
    check('Not now: closed, and then the location question', card.hidden && !doc.getElementById('locPromptOverlay').hidden);
    doc.getElementById('locPromptLater').click();
    // Opening Today again the same day: not again.
    [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === 'week').click();
    [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === 'home').click(); await wait(1200);
    check('...not shown again the same day', card.hidden);
    // Once more on a later day (still nothing logged), then never.
    const rec = JSON.parse(w.localStorage.getItem('altiro_first_workout_card'));
    check('...it can come once more on a later day', rec.n===1 && rec.last==='2026-09-19');
    w.close();
  }
  {
    const dom = app('2026-09-16T15:00:00Z', w=>{ geo(w, {result: 'ok'}); }, '2026-09-19');
    await wait(1900);
    const doc = dom.window.document, card = doc.getElementById('firstWorkoutOverlay');
    doc.getElementById('fwStartBtn').click(); await wait(900);
    const lp = !doc.getElementById('logPerfOverlay').hidden;
    const keys = [...doc.querySelectorAll('#logPerfExercisesList .exercise-log-row')].map(r=> r.getAttribute('data-exercise-key'));
    check('The starter: today\'s "Starter workout", under way', card.hidden && lp && /Starter workout/.test(flat(doc.getElementById('sessionCard'))), flat(doc.getElementById('sessionCard')).slice(0, 120));
    check('...squats, (knee) push-ups, glute bridges and a plank hold', keys.join('|')==='Bodyweight Squat|Knee Push-Up|Glute Bridge|Plank' && !!doc.querySelector('#logPerfExercisesList [data-exercise-key="Plank"] [data-field="hold"]'), keys.join('|'));
    dom.window.close();
  }
  // ---- On a phone: a quick walk with GPS instead, the starter as a link under it ----
  {
    const dom = app('2026-09-16T15:00:00Z', w=>{ geo(w, {result: 'ok'}); ua(w, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'); }, '2026-09-19');
    await wait(1900);
    const doc = dom.window.document, card = doc.getElementById('firstWorkoutOverlay');
    check('A phone, rest day: "Take a quick walk today", walking 5 minutes anywhere counts', !card.hidden && /Take a quick walk today/.test(flat(doc.getElementById('fwStartBtn'))) && /walk anywhere for 5 minutes or more/.test(flat(doc.getElementById('fwNote'))) && /counts as your first workout/.test(flat(doc.getElementById('fwNote'))), flat(card));
    check('...with "Or do a 15-minute starter at home" under it', !doc.getElementById('fwStarterLink').hidden && /Or do a 15-minute starter at home/.test(flat(doc.getElementById('fwStarterLink'))));
    doc.getElementById('fwStartBtn').click(); await wait(500);
    const walkOn = doc.querySelector('#gpsOverlay [data-gps-act="walk"]');
    check('The walk: the GPS tracker opens, set to Walk', card.hidden && !doc.getElementById('gpsOverlay').hidden && walkOn && walkOn.getAttribute('aria-checked')==='true');
    check('...and nothing is added to today until it\'s finished', !/Walk/.test(flat(doc.getElementById('sessionCard'))) || /Rest/.test(flat(doc.getElementById('sessionCard'))));
    dom.window.close();
  }
  {
    const dom = app('2026-09-16T15:00:00Z', w=>{ geo(w, {result: 'ok'}); ua(w, 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36'); }, '2026-09-19');
    await wait(1900);
    const doc = dom.window.document, card = doc.getElementById('firstWorkoutOverlay');
    doc.getElementById('fwStarterLink').click(); await wait(900);
    check('The link: the starter, under way', card.hidden && !doc.getElementById('logPerfOverlay').hidden && /Starter workout/.test(flat(doc.getElementById('sessionCard'))));
    dom.window.close();
  }
  {
    const dom = app('2026-09-16T15:00:00Z', w=>{ geo(w, {result: 'ok'}); }, '2026-09-19');
    await wait(1900);
    check('A computer: no walk (the starter is the button, no link)', /Do a 15-minute starter today/.test(flat(dom.window.document.getElementById('fwStartBtn'))) && dom.window.document.getElementById('fwStarterLink').hidden);
    dom.window.close();
  }
  {
    const dom = app('2026-08-01T15:00:00Z', null, '2026-09-19');
    await wait(1900);
    check('An account older than a week: no card', dom.window.document.getElementById('firstWorkoutOverlay').hidden);
    dom.window.close();
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
