// A new account is offered the guided tour on its welcome card (it doesn't start by itself), and no badge pops up
// before, during or after it: Day One is a line on the card. (Seen on a phone: Day One opened just before the
// tour, which then ran over it.)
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
    } });
}

(async () => {
  const dom = app();
  await wait(900);
  const doc = dom.window.document;
  const badge = doc.getElementById('badgeOverlay'), tour = doc.getElementById('tourOverlay');
  [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === 'loading').click();
  doc.documentElement.classList.remove('proto-on');
  // Plan built, Today shows its welcome card.
  const hero = doc.getElementById('todayHero');
  for(let t=0; t<80 && !(hero.classList.contains('welcome') && !doc.getElementById('screen-home').hidden); t++) await wait(100);
  await wait(1800);
  check('After setup: the welcome card, and the tour waits to be asked for', hero.classList.contains('welcome') && tour.hidden);
  check('...Day One is a line on it, not a pop-up', badge.hidden && !doc.getElementById('welDayOne').hidden);
  [...hero.querySelectorAll('button')].find(b=> !b.hidden && /Tour the whole app|Take a quick tour/.test(b.textContent)).click();
  await wait(100);
  check('Asked for: the tour starts', !tour.hidden);
  let badgeDuringTour = false;
  for(let i=0; i<3; i++){ await wait(500); if(!badge.hidden) badgeDuringTour = true; doc.getElementById('tourNext').click(); }
  check('...no badge pops up while it runs', !badgeDuringTour && badge.hidden && !tour.hidden);
  doc.getElementById('tourSkip').click();
  await wait(2000);
  check('Tour skipped: back to the welcome card, nothing over it', tour.hidden && badge.hidden && hero.classList.contains('welcome') && doc.getElementById('locPromptOverlay').hidden);
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
