const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Light mode, easy to find: a new device starts in whatever the phone or computer is set to (light or
// dark); the first screen has a sun / moon switch beside the language; light mode is blue unless green or lilac is picked (light mode from before blue, with no color
// picked, stays green); and someone who's never tried it gets one card on Home -- "Try it" turns it on and
// asks for a color, × puts it away for good.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }

// The phone's own setting.
function phone(w, light){
  w.matchMedia = q => ({matches: /prefers-color-scheme: light/.test(q) ? light : false, media: q, addEventListener(){}, removeEventListener(){}, addListener(){}, removeListener(){}});
}
function open({store, light, backend} = {}){
  return new JSDOM(html, {runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/',
    beforeParse(w){ phone(w, !!light); Object.entries(store || {}).forEach(([k, v])=> w.localStorage.setItem(k, v));
      w.__ALTIRO_TEST_TODAY__ = '2026-09-18'; if(backend) w.supabase = {createClient: ()=> backend}; }});
}
function signedIn(){
  const rows = [{id:'a', user_id:'u1', log_date:'2026-09-14', completed_override:true, manual_entries:[], performance:{distance:3, time:28}}];
  function from(table){
    let op = 'select';
    const api = { select(){ return api; }, eq(){ return api; }, is(){ return api; }, order(){ return api; }, gte(){ return api; }, not(){ return api; }, in(){ return api; }, limit(){ return api; },
      insert(){ op = 'insert'; return api; }, delete(){ op = 'delete'; return api; }, update(){ op = 'update'; return api; }, upsert(){ op = 'upsert'; return api; },
      maybeSingle(){ return Promise.resolve({data: table==='profiles' ? {id:'u1', goal:'both', training_days:[0,2,4], focus_ratio:2, intensity_idx:1, level:'intermediate', equipment:'gym', plan_start:'2026-08-31', created_at:'2026-08-31T10:00:00Z', total_workouts: 4, badges:{first_workout:'2026-09-01'}} : null, error:null}); },
      then(r, j){ return Promise.resolve({data: op==='select' ? (table==='workout_logs' ? rows : []) : null, error:null}).then(r, j); } };
    return api;
  }
  return { auth:{ onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async getSession(){ return {data:{session:{user:{id:'u1', email:'lifter@example.com'}}}}; }, async signOut(){ return {error:null}; } }, from };
}

(async () => {
  // ---- A new device: the phone's setting ----
  {
    const dom = open({light: true}); await wait(80);
    const doc = dom.window.document, dev = doc.getElementById('device');
    check('A new phone set to light: Altiro opens light, in blue', dev.getAttribute('data-theme')==='light' && dev.getAttribute('data-accent')==='blue');
    check('...the browser\'s bar matches (soft blue-white)', doc.querySelector('meta[name="theme-color"]').getAttribute('content')==='#F5F8FD');
    check('...the first screen\'s switch offers dark (a moon)', doc.getElementById('welcomeTheme').getAttribute('aria-label')==='Dark mode' && /<path/.test(doc.getElementById('welcomeTheme').innerHTML));
    doc.querySelector('#accentRow [data-accent-pick="lilac"]').click(); await wait(10);
    check('A color picked (Settings): the app turns lilac, and keeps it (light mode kept too)', dev.getAttribute('data-accent')==='lilac' && dom.window.localStorage.getItem('altiro_accent')==='lilac' && dom.window.localStorage.getItem('altiro_theme')==='light');
    doc.getElementById('welcomeTheme').click(); await wait(10);
    check('The moon: dark, kept, the switch offers light (a sun)', dev.getAttribute('data-theme')==='dark' && dom.window.localStorage.getItem('altiro_theme')==='dark'
      && doc.getElementById('welcomeTheme').getAttribute('aria-label')==='Light mode' && doc.querySelector('meta[name="theme-color"]').getAttribute('content')==='#0B0B0C');
    dom.window.close();
  }
  {
    const dom = open({light: false}); await wait(80);
    const doc = dom.window.document;
    check('A new phone set to dark: dark, the sun offered', doc.getElementById('device').getAttribute('data-theme')==='dark' && doc.getElementById('welcomeTheme').getAttribute('aria-label')==='Light mode');
    doc.getElementById('welcomeTheme').click(); await wait(10);
    check('...the sun: light, in blue', doc.getElementById('device').getAttribute('data-theme')==='light' && doc.getElementById('device').getAttribute('data-accent')==='blue');
    // Opening the app again: still blue (it once came back green -- taken for light mode from before blue).
    const kept = {}; for(let i=0; i<dom.window.localStorage.length; i++){ const k = dom.window.localStorage.key(i); kept[k] = dom.window.localStorage.getItem(k); }
    dom.window.close();
    const again = open({light: false, store: kept}); await wait(80);
    check('...and opening the app again: still light, still blue', again.window.document.getElementById('device').getAttribute('data-theme')==='light' && again.window.document.getElementById('device').getAttribute('data-accent')==='blue', again.window.document.getElementById('device').getAttribute('data-accent'));
    again.window.close();
  }
  {
    const dom = open({light: false, store: {altiro_theme_auto: '1'}}); await wait(80);
    check('A device following the phone keeps following it (dark now)', dom.window.document.getElementById('device').getAttribute('data-theme')==='dark');
    dom.window.close();
    const dom2 = open({light: true, store: {altiro_theme_auto: '1'}}); await wait(80);
    check('...and light when the phone is', dom2.window.document.getElementById('device').getAttribute('data-theme')==='light');
    dom2.window.close();
  }
  {
    const dom = open({light: true, store: {altiro_lang: 'en'}}); await wait(80);
    check('A device Altiro was already used on (never picked): stays dark, the look it\'s always had', dom.window.document.getElementById('device').getAttribute('data-theme')==='dark');
    dom.window.close();
  }
  {
    const dom = open({light: false, store: {altiro_theme: 'light'}}); await wait(80);
    check('Light mode from before blue, no color picked: still green', dom.window.document.getElementById('device').getAttribute('data-accent')==='green');
    dom.window.close();
  }
  {
    const dom = open({store: {altiro_lang: 'es'}, light: false}); await wait(80);
    const doc = dom.window.document;
    [...doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='settings').click(); await wait(20);
    doc.getElementById('themeToggle').click(); await wait(10);
    check('Settings in Spanish: Azul, Verde, Lila (Azul first and picked)', /Azul\s*Verde\s*Lila/.test(doc.getElementById('accentRow').textContent) && doc.querySelector('#accentRow [data-accent-pick="blue"]').classList.contains('on'));
    dom.window.close();
  }

  // ---- The card on Home, for someone who's never tried it ----
  {
    const dom = open({store: {altiro_lang: 'en', altiro_tour_done: '1'}, light: true, backend: signedIn()}); await wait(400);
    const w = dom.window, doc = w.document, card = doc.getElementById('themeNudge'), dev = doc.getElementById('device');
    [...doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='home').click(); await wait(30);
    check('Home, dark, never picked, a workout logged: "Prefer a lighter look?" with Try it', !card.hidden && /Prefer a lighter look\?/.test(card.textContent) && /blue, green or lilac/.test(card.textContent) && !doc.getElementById('themeNudgeTry').hidden);
    doc.getElementById('themeNudgeTry').click(); await wait(20);
    check('Try it: light mode (blue), and the card asks for a color', dev.getAttribute('data-theme')==='light' && dev.getAttribute('data-accent')==='blue' && /Light mode is on/.test(card.textContent)
      && !doc.getElementById('themeNudgeColors').hidden && doc.getElementById('themeNudgeTry').hidden && w.localStorage.getItem('altiro_theme')==='light');
    doc.querySelector('#themeNudgeColors [data-accent-pick="green"]').click(); await wait(10);
    check('...a color picked there: green', dev.getAttribute('data-accent')==='green' && doc.querySelector('#themeNudgeColors [data-accent-pick="green"]').classList.contains('on'));
    doc.getElementById('themeNudgeClose').click(); await wait(10);
    [...doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='week').click(); await wait(10);
    [...doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='home').click(); await wait(20);
    check('× : gone, and not back', card.hidden && w.localStorage.getItem('altiro_theme_nudge')==='done');
    dom.window.close();
  }
  {
    const dom = open({store: {altiro_lang: 'en', altiro_tour_done: '1'}, backend: signedIn()}); await wait(400);
    const w = dom.window, doc = w.document;
    [...doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='home').click(); await wait(30);
    doc.getElementById('themeNudgeClose').click(); await wait(10);
    check('× straight away: dark stays, the card is done for good', doc.getElementById('device').getAttribute('data-theme')==='dark' && w.localStorage.getItem('altiro_theme_nudge')==='done');
    dom.window.close();
  }
  {
    const dom = open({store: {altiro_lang: 'en', altiro_tour_done: '1', altiro_theme: 'dark'}, backend: signedIn()}); await wait(400);
    const doc = dom.window.document;
    [...doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='home').click(); await wait(30);
    check('Someone who picked dark: no card', doc.getElementById('themeNudge').hidden);
    dom.window.close();
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
