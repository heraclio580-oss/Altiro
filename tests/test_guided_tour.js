const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// The guided tour: a new plan starts it once on Today; it spotlights each part of the app in turn, and
// its Adjust stops let the user change their program in place (saved at the end of them, only if
// something changed). Skippable, replayable from Settings, in English and Spanish.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){
  if(!ok) failures++;
  console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`);
}

(async () => {
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/', beforeParse(w){ w.__ALTIRO_TEST_TODAY__ = '2026-09-18'; } });
  const w = dom.window, doc = w.document;
  await wait(50);
  const go = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
  const ov = doc.getElementById('tourOverlay');
  const title = () => doc.getElementById('tourTitle').textContent;
  const section = () => doc.getElementById('tourCount').textContent;
  const next = async () => { doc.getElementById('tourNext').click(); await wait(20); };
  const back = async () => { doc.getElementById('tourBack').click(); await wait(20); };
  const tapsBlocked = () => !doc.querySelector('.tour-block[data-side="hole"]').hidden;
  const screen = () => [...doc.querySelectorAll('.screen')].find(s=>!s.hidden).id;
  const adjustOpen = () => !doc.getElementById('adjustOverlay').hidden;
  const planDays = () => [...doc.querySelectorAll('.plan-row[data-week-idx="1"]')].filter(r=>!/Rest Day/.test(r.textContent)).length;

  // ---- a new plan is built: the tour starts on Today ----
  check('(set-up) no tour before there\'s a plan', ov.hidden);
  go('loading');
  await wait(4200);
  check('Once the plan is built, the tour starts on Today', !ov.hidden && screen()==='screen-home' && title()==="Today's workout" && section()==='Today', `${ov.hidden} ${screen()} ${title()}`);
  check('...with Skip and Next, but no Back on the first stop', !doc.getElementById('tourSkip').hidden && doc.getElementById('tourBack').hidden && doc.getElementById('tourNext').textContent==='Next');
  check('...and taps on the app blocked while it explains', tapsBlocked());
  await next();
  check('Next: Start Workout', title()==='Start Workout' && !doc.getElementById('tourBack').hidden);
  await back();
  check('Back goes back', title()==="Today's workout");
  const seen = [title()];
  while(doc.getElementById('tourNext').textContent==='Next'){ await next(); seen.push(title()); if(seen.length>14) break; }
  check('Nine stops: Today, the week, the plan, where to change it, Calendar, Progress, a last word',
    seen.join(' > ')==="Today's workout > Start Workout > Your week > The details > Your plan > Make it yours > Calendar > Progress > You're all set", seen.join(' > '));
  check('...no walk through the Adjust sheet (setup just asked those)', !adjustOpen());
  check('...the last word points to Settings for reminders, Strava and classes, and how to replay it',
    /Reminders, Strava and classes are in Settings/.test(doc.getElementById('tourBody').textContent) && /Replay this tour/.test(doc.getElementById('tourBody').textContent)
    && doc.getElementById('tourNext').textContent==="Let's go" && doc.getElementById('tourSkip').hidden, doc.getElementById('tourBody').textContent);
  await back(); await back(); await back();
  check('"Make it yours" says what the wrench changes, on the Plan screen', title()==='Make it yours' && screen()==='screen-week' && section()==='Plan'
    && /running and lifting mix, intensity, days, miles and equipment/.test(doc.getElementById('tourBody').textContent), doc.getElementById('tourBody').textContent);
  while(doc.getElementById('tourNext').textContent==='Next'){ await next(); }
  await next();
  check('Let\'s go ends it on Today', ov.hidden && screen()==='screen-home');

  // ---- only once ----
  go('loading');
  await wait(4200);
  check('It doesn\'t start again by itself', ov.hidden);

  // ---- replay, then skip ----
  go('settings'); await wait(20);
  doc.getElementById('settingsTourBtn').click(); await wait(20);
  check('Settings replays it from the start', !ov.hidden && title()==="Today's workout");
  await next(); await next();
  doc.getElementById('tourSkip').click(); await wait(20);
  check('Skip ends it, back on Today', ov.hidden && screen()==='screen-home');

  // ---- the status bar ----
  // A stop scrolled to the top of the screen is highlighted below the phone's status bar, not behind it.
  check('A screen scrolled to something stops below the status bar', /\.screen\{padding-top:var\(--sat\);scroll-padding-top:calc\(var\(--sat\) \+ \d+px\);\}/.test(html));
  const dev = doc.getElementById('device'), hero = doc.getElementById('todayHero');
  Object.defineProperty(dev, 'clientWidth', {value: 390, configurable: true}); Object.defineProperty(dev, 'clientHeight', {value: 800, configurable: true});
  doc.getElementById('bottomNav').getBoundingClientRect = () => ({top: 700, bottom: 800, left: 0, right: 390});
  hero.getBoundingClientRect = () => ({top: 0, bottom: 200, left: 20, right: 370});
  doc.getElementById('screen-home').style.paddingTop = '47px';
  doc.getElementById('settingsTourBtn').click(); await wait(60);
  const hole = doc.getElementById('tourHole').style;
  check('...and the highlight never goes behind it', hole.top==='51px' && hole.height==='155px', `${hole.top} ${hole.height}`);
  doc.getElementById('tourSkip').click(); await wait(20);
  doc.getElementById('screen-home').style.paddingTop = '';
  delete dev.clientWidth; delete dev.clientHeight;

  // ---- in Spanish ----
  go('settings'); await wait(10);
  doc.querySelector('.lang-btn[data-lang="es"]').click(); await wait(20);
  doc.getElementById('settingsTourBtn').click(); await wait(20);
  check('In Spanish', title()==='El entrenamiento de hoy' && section()==='Hoy' && doc.getElementById('tourNext').textContent==='Siguiente' && doc.getElementById('tourSkip').textContent==='Saltar', `${title()} | ${section()}`);
  check('...and the Settings button too', /recorrido guiado/.test(doc.getElementById('settingsTourBtn').textContent));
  while(doc.getElementById('tourNext').textContent==='Siguiente'){ await next(); if(/Ajustes/.test(doc.getElementById('tourBody').textContent) && doc.getElementById('tourNext').textContent!=='Siguiente') break; }
  check('...its last word in Spanish too', /Los recordatorios, Strava y las clases están en Ajustes/.test(doc.getElementById('tourBody').textContent), doc.getElementById('tourBody').textContent);

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
