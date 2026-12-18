// A new account's badges wait for the guided tour: none pops up while it runs (or in the moment before it
// opens) -- they show once it's finished or skipped. (Seen on a phone: Day One opened just before the tour,
// which then ran over it.)
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));
let failures = 0;
const check = (label, ok, detail) => { if(!ok) failures++; console.log(label + ':', ok ? 'OK' : `FAIL${detail!==undefined ? ` (${detail})` : ''}`); };

function app(){
  function from(table){ let op = 'select'; const api = { select(){ return api; }, eq(){ return api; }, is(){ return api; }, order(){ return api; }, gte(){ return api; }, not(){ return api; }, in(){ return api; },
    insert(){ op = 'insert'; return api; }, delete(){ op = 'delete'; return api; }, update(){ op = 'update'; return api; }, upsert(){ op = 'upsert'; return api; },
    // (Just made: no plan yet, so the setup questions and "Building your plan" come first.)
    maybeSingle(){ return Promise.resolve({data: table==='profiles' ? {id:'u1', created_at:'2026-12-18T15:00:00Z'} : null, error:null}); },
    then(r, j){ return Promise.resolve({data: op==='select' ? [] : null, error:null}).then(r, j); } }; return api; }
  const client = { auth:{ onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async getSession(){ return {data:{session:{user:{id:'u1', email:'new@example.com'}}}}; }, async signOut(){ return {error:null}; } }, from };
  return new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/',
    beforeParse(w){
      w.supabase = { createClient: () => client }; w.__ALTIRO_TEST_TODAY__ = '2026-12-18';
      w.HTMLElement.prototype.scrollIntoView = function(){};
      // (The first-workout sheet already seen: Day One is its own pop-up, as in the store build.)
      w.localStorage.setItem('altiro_first_workout_card', JSON.stringify({uid:'u1', n:2, last:''}));
    } });
}

(async () => {
  const dom = app();
  await wait(900);
  const doc = dom.window.document;
  const badge = doc.getElementById('badgeOverlay'), tour = doc.getElementById('tourOverlay');
  [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === 'loading').click();
  doc.documentElement.classList.remove('proto-on');
  // Plan built, Today shows; the tour opens a moment later.
  // (This account was greeted with Day One at sign-in, before setup: still open when the tour comes.)
  const openAtStart = !badge.hidden;
  for(let t=0; t<80 && tour.hidden; t++) await wait(100);
  check('The tour starts on Today after setup', !tour.hidden);
  check('...and a Day One still open steps aside for it (not left under the tour)', openAtStart && badge.hidden, `open before: ${openAtStart}`);
  let badgeDuringTour = false;
  for(let i=0; i<3; i++){ await wait(800); if(!badge.hidden) badgeDuringTour = true; doc.getElementById('tourNext').click(); }
  await wait(1600);
  check('...or under it while it runs', !badgeDuringTour && badge.hidden && !tour.hidden);
  doc.getElementById('tourSkip').click();
  await wait(2500);
  check('Tour skipped: then Day One shows', tour.hidden && !badge.hidden && /Day One/.test(doc.getElementById('badgeBody').textContent), doc.getElementById('badgeBody').textContent.replace(/\s+/g,' ').slice(0, 60));
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
