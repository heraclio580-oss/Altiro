const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Light mode, easy to find: a new device starts in whatever the phone or computer is set to (light or
// dark); the first screen has a sun / moon switch beside the language; light mode is blue unless green or lilac is picked (light mode from before blue, with no color
// picked, stays green); and Today has the same sun / moon switch, which asks for a color the first time it
// turns light mode on, and never again.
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

  // ---- Today's sun and moon ----
  const today = async store=>{
    const dom = open({store: {altiro_lang: 'en', altiro_tour_done: '1', ...store}, light: true, backend: signedIn()}); await wait(400);
    const w = dom.window, doc = w.document, el = id=> doc.getElementById(id);
    const go = async id=>{ [...doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId===id).click(); await wait(30); };
    await go('home');
    return {dom, w, doc, el, go, look: ()=> el('device').getAttribute('data-theme')+' '+el('device').getAttribute('data-accent'),
      tap: async id=>{ el(id).click(); await wait(20); }, label: ()=> el('homeTheme').getAttribute('aria-label'), pick: async c=>{ doc.querySelector(`#colorOverlay [data-accent-pick="${c}"]`).click(); await wait(10); }};
  };
  const text = e=> e.textContent.replace(/\s+/g, ' ').trim();
  let kept = {};
  {
    const a = await today();
    check('Today, dark: a sun beside the wrench, and no card about light mode', a.label()==='Light mode' && a.look().startsWith('dark') && !!a.el('homeTheme').closest('#screen-home .head-btns').querySelector('[data-open-adjust]') && !/lighter look/.test(a.el('screen-home').textContent));
    await a.tap('homeTheme');
    check('The first tap: light mode, and the three colors open', a.look()==='light blue' && !a.el('colorOverlay').hidden && [...a.doc.querySelectorAll('#colorOverlay .color-pick')].map(text).join()==='Blue,Green,Lilac', a.look()+' '+a.el('colorOverlay').hidden);
    check('...blue marked, and where to change it later', a.doc.querySelector('#colorOverlay .color-pick.on').dataset.accentPick==='blue' && /You can always change it in Settings\./.test(text(a.el('colorOverlay'))));
    await a.pick('green');
    check('A color tapped: the app turns it, still open to try another', a.look()==='light green' && !a.el('colorOverlay').hidden);
    await a.pick('lilac'); await a.tap('setColorBtn');
    check('Set color: closed, the color kept', a.el('colorOverlay').hidden && a.look()==='light lilac' && a.w.localStorage.getItem('altiro_accent')==='lilac');
    check('...a moon now', a.label()==='Dark mode');
    await a.tap('homeTheme');
    check('The moon: dark again, nothing asked', a.look().startsWith('dark') && a.el('colorOverlay').hidden && a.w.localStorage.getItem('altiro_theme')==='dark');
    await a.tap('homeTheme');
    check('The sun again: light, in the same color, and it isn\'t asked again', a.look()==='light lilac' && a.el('colorOverlay').hidden, a.look());
    await a.tap('homeTheme');
    await a.go('settings');
    check('Settings follows it (its switch is off)', !a.el('themeToggle').classList.contains('on'));
    for(let i=0; i<a.w.localStorage.length; i++){ const k = a.w.localStorage.key(i); kept[k] = a.w.localStorage.getItem(k); }
    a.dom.window.close();
  }
  {
    const a = await today(kept);
    await a.tap('homeTheme');
    check('Opening the app again: only switches', a.look()==='light lilac' && a.el('colorOverlay').hidden, a.look());
    a.dom.window.close();
  }
  {
    const a = await today();
    await a.tap('homeTheme'); a.el('colorOverlay').click(); await wait(10);
    check('A tap outside: closed, stays light in blue', a.el('colorOverlay').hidden && a.look()==='light blue');
    await a.tap('homeTheme'); await a.tap('homeTheme');
    check('...not set yet, so it asks the next time', !a.el('colorOverlay').hidden);
    await a.tap('setColorBtn'); await a.tap('homeTheme'); await a.tap('homeTheme');
    check('...set as it is (blue): not asked again', a.el('colorOverlay').hidden && a.look()==='light blue');
    a.dom.window.close();
  }
  {
    const a = await today({altiro_lang: 'es'});
    await a.go('settings'); await a.tap('themeToggle');
    check('Settings\' own switch opens no sheet (its colors are right there)', a.el('colorOverlay').hidden && !a.el('accentRow').hidden);
    a.doc.querySelector('#accentRow [data-accent-pick="green"]').click(); await a.tap('themeToggle'); await a.go('home'); await a.tap('homeTheme');
    check('A color picked there: Today doesn\'t ask', a.look()==='light green' && a.el('colorOverlay').hidden);
    check('Spanish', a.label()==='Modo oscuro' && /Elige tu color.*Azul ?Verde ?Lila ?Usar este color ?Puedes cambiarlo cuando quieras en Ajustes\./.test(text(a.el('colorOverlay'))), text(a.el('colorOverlay')));
    a.dom.window.close();
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
