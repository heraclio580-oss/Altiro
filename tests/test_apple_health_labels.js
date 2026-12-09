const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Apple's guideline 2.5.1: an app that uses HealthKit must say so clearly in its interface. On the iPhone:
// Settings names Apple Health and says, in words, what Altiro reads from it and that it never writes to it
// (before and after connecting); Progress -> Steps says the steps are from Apple Health; and the summary of
// a workout that came in from Apple Health says so. On Android the same places name Health Connect.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }

const TODAY = '2026-10-14';
const at = (day, h, m) => new Date(`${day}T${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:00`).toISOString();
function run(id, day, h, miles, mins){
  const start = at(day, h, 0);
  return {platformId: id, workoutType: 'running', startDate: start, endDate: new Date(Date.parse(start) + mins*60000).toISOString(),
    duration: mins*60, totalDistance: miles*1609.344, totalEnergyBurned: mins*11, sourceName: 'com.apple.health'};
}
function plugin(platform){
  return {
    isAvailable: async()=> ({available: true, platform}),
    requestAuthorization: async(o)=> ({readAuthorized: o.read, readDenied: [], writeAuthorized: [], writeDenied: []}),
    queryWorkouts: async()=> ({workouts: [run('hk-today', TODAY, 6, 3.1, 29)]}),
    queryAggregated: async()=> ({samples: [{startDate: at(TODAY, 0, 0), endDate: at(TODAY, 23, 59), value: 4321, unit: 'count'}]}),
  };
}

async function app(platform, lang){
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/',
    beforeParse(w){
      w.__ALTIRO_TEST_TODAY__ = TODAY;
      if(lang) w.localStorage.setItem('altiro_lang', lang);
      if(platform) w.Capacitor = {isNativePlatform: ()=> true, getPlatform: ()=> platform, Plugins: {Health: plugin(platform)}};
    } });
  await wait(60);
  const doc = dom.window.document;
  const go = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
  const t = id => doc.getElementById(id).textContent.replace(/\s+/g,' ').trim();
  return {dom, doc, go, t};
}

(async () => {
  // ---- iPhone ----
  {
    const {dom, doc, go, t} = await app('ios');
    go('settings'); await wait(20);
    check('iPhone Settings: an Apple Health row', !doc.getElementById('healthRow').hidden && t('healthTitle')==='Apple Health');
    check('...that says what it reads from Apple Health, before connecting',
      /reads your workouts, steps, distance and calories from Apple Health/.test(t('healthAbout')), t('healthAbout'));
    check('...and that it never writes to it', /never writes to Apple Health/.test(t('healthAbout')), t('healthAbout'));
    check('...with a Connect Apple Health button', t('healthConnectBtn')==='Connect Apple Health', t('healthConnectBtn'));
    doc.getElementById('healthConnectBtn').click(); await wait(120);
    check('Connected: the explanation stays', /from Apple Health/.test(t('healthAbout')) && doc.getElementById('healthConnectBtn').hidden);

    go('home'); await wait(20);
    const chip = doc.getElementById('stepsChip');
    check('Home steps chip says where the steps are from', !chip.hidden && chip.title==='From Apple Health', chip.title);
    go('progress'); await wait(30);
    check('Progress -> Steps: "From Apple Health"', !doc.getElementById('stepsSection').hidden && t('stepsSource')==='From Apple Health', t('stepsSource'));

    go('home'); await wait(10);
    doc.querySelector(`#weekStrip .day-cell[data-date="${TODAY}"]`).click(); await wait(20);
    const entry = [...doc.querySelectorAll('#dayDetailEntries [data-entry-id]')].find(e=> /3\.1 mi/.test(e.textContent));
    if(entry) entry.click();
    await wait(30);
    const note = doc.getElementById('summarySourceNote');
    check('The summary of a run from Apple Health says "From Apple Health"', !!entry && !doc.getElementById('screen-summary').hidden && !note.hidden && note.textContent==='From Apple Health', note.textContent);
    dom.window.close();
  }

  // ---- iPhone, in Spanish ----
  {
    const {dom, doc, go, t} = await app('ios', 'es');
    go('settings'); await wait(20);
    check('Spanish: "lee ... de Apple Health" and "nunca escribe en Apple Health"',
      /de Apple Health/.test(t('healthAbout')) && /nunca escribe en Apple Health/.test(t('healthAbout')), t('healthAbout'));
    dom.window.close();
  }

  // ---- Android: Health Connect, never Apple Health ----
  {
    const {dom, doc, go, t} = await app('android');
    go('settings'); await wait(20);
    check('Android: Health Connect named instead', /from Health Connect/.test(t('healthAbout')) && !/Apple/.test(t('healthAbout')), t('healthAbout'));
    doc.getElementById('healthConnectBtn').click(); await wait(120);
    go('progress'); await wait(30);
    check('...Progress -> Steps: "From Health Connect"', t('stepsSource')==='From Health Connect', t('stepsSource'));
    dom.window.close();
  }

  // ---- the website: none of it ----
  {
    const {dom, doc, go} = await app(null);
    go('settings'); await wait(20);
    check('Website: no Health row', doc.getElementById('healthRow').hidden);
    dom.window.close();
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
