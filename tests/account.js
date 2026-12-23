const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// An account's database, kept in memory and shared by as many devices as a test opens -- with a connection
// that can be cut (net.down), slowed (net.delay()), turned away (net.status) or lose the answer to a change
// that did land (net.loseAnswers). It keeps rows as the real one does: ids, one row per user and day, only the
// columns sent are changed.
const html = fs.readFileSync(process.env.ALTIRO_HTML || path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const wait = ms=> new Promise(r=> setTimeout(r, ms));
const copy = x=> x===undefined ? undefined : JSON.parse(JSON.stringify(x));
const UNIQUE = {workout_logs: ['user_id', 'log_date'], progression_targets: ['user_id', 'session_key'], body_weights: ['user_id', 'log_date'], profiles: ['id']};
let nextId = 1;

function makeAccount(profile){
  const t = {workout_logs: [], planned_workouts: [], manual_entries: [], recorded_sessions: [], progression_targets: [], personal_records: [], body_weights: [],
    profiles: [{id: 'u1', goal: 'strength', training_days: [0,2,4], focus_ratio: 4, intensity_idx: 2, level: 'intermediate', equipment: 'gym', plan_start: '2026-11-30', plan_start_date: '2026-11-30',
      exercise_swaps: null, badges: null, hidden_lifts: null, streak: 0, total_workouts: 0, updated_at: '2026-12-20T10:00:00.000000+00:00', created_at: '2026-11-30T10:00:00+00:00', ...profile}]};
  return {t, get profile(){ return t.profiles[0]; }, writes: []};
}
function clientFor(acc, net){
  const from = table=>{
    const rows = acc.t[table] || (acc.t[table] = []);
    let op = 'select', payload = null, conflict = null, one = false;
    const where = [], api = {};
    for(const k of ['select','is','order','gte','lte','not','in','limit']) api[k] = ()=> api;
    api.eq = (c, v)=>{ where.push([c, v]); return api; };
    for(const k of ['insert','delete','update','upsert']) api[k] = (p, o)=>{ op = k; payload = copy(p); conflict = o && o.onConflict; return api; };
    api.maybeSingle = ()=>{ one = true; return api; }; api.single = api.maybeSingle;
    const run = async ()=>{
      const d = net.delay ? net.delay(table, op) : 0;
      if(d) await wait(d);
      if(net.down) return {data: null, error: {message: 'TypeError: Failed to fetch'}, status: 0};
      if(net.status) return {data: null, error: {message: 'turned away'}, status: net.status};
      const res = act();
      if(op!=='select') acc.writes.push({table, op, payload: copy(payload), where: copy(where), device: net.name});
      if(net.loseAnswers && op!=='select') return {data: null, error: {message: 'TypeError: Failed to fetch'}, status: 0};
      return res;
    };
    const act = ()=>{
      const hit = r=> where.every(([c, v])=> r[c]===v);
      if(op==='select'){
        let out = rows.filter(hit);
        if(table==='workout_logs') out = out.map(r=> ({...r, manual_entries: acc.t.manual_entries.filter(e=> e.workout_log_id===r.id)}));
        return {data: copy(one ? out[0] || null : out), error: null, status: 200};
      }
      if(op==='update'){ rows.filter(hit).forEach(r=> Object.assign(r, copy(payload))); return {data: null, error: null, status: 204}; }
      if(op==='delete'){ acc.t[table] = rows.filter(r=> !hit(r)); return {data: null, error: null, status: 204}; }
      const same = r=> (payload.id && r.id===payload.id) || (UNIQUE[table] && UNIQUE[table].every(c=> r[c]===payload[c]));
      const had = rows.find(same);
      if(had && op==='insert') return {data: null, error: {code: '23505', message: 'duplicate key value violates unique constraint'}, status: 409};
      if(had && op==='upsert') Object.assign(had, copy(payload));
      if(!had) rows.push({id: 'db' + nextId++, ...copy(payload)});
      return {data: copy(had || rows[rows.length-1]), error: null, status: 201};
    };
    api.then = (r, j)=> run().then(r, j);
    return api;
  };
  return {auth: {onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async getSession(){ return {data:{session:{user:{id:'u1', email:'lifter@example.com'}}}}; }, async signOut(){ return {error:null}; }}, from};
}
// One device (a phone, a browser) signed in to it. storage: what an earlier visit left on the device.
async function openDevice(acc, o){
  o = o || {};
  const net = o.net || {}; net.name = net.name || o.name || 'phone';
  let visible = 'visible', ahead = 0;
  const dom = new JSDOM(html, {runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/', beforeParse(w){
    w.supabase = {createClient: ()=> clientFor(acc, net)}; w.__ALTIRO_TEST_TODAY__ = o.day || '2026-12-28'; w.HTMLElement.prototype.scrollIntoView = function(){};
    const now = w.Date.now.bind(w.Date); w.Date.now = ()=> now() + ahead;
    Object.defineProperty(w.document, 'visibilityState', {get: ()=> visible}); Object.defineProperty(w.document, 'hidden', {get: ()=> visible==='hidden'});
    w.localStorage.setItem('altiro_walk_seen', 'u1'); w.localStorage.setItem('altiro_tour_done', '1'); if(o.lang) w.localStorage.setItem('altiro_lang', o.lang);
    Object.entries(o.storage || {}).forEach(([k, v])=> w.localStorage.setItem(k, v));
  }});
  const w = dom.window, doc = w.document, el = id=> doc.getElementById(id);
  await wait(o.settle || 400);
  el('badgeOverlay').hidden = true; // (a first trophy)
  const a = {w, doc, el, net, acc,
    flat: x=>{ const e = typeof x==='string' ? el(x) : x; return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; },
    closeAll: ()=> [...doc.querySelectorAll('[id$="Overlay"]')].forEach(x=>{ x.hidden = true; }),
    start: async()=>{ el('recordBtn').click(); for(let i=0; i<150 && el('logPerfOverlay').hidden; i++) await wait(20); await wait(30); },
    keys: ()=> [...doc.querySelectorAll('#logPerfExercisesList .exercise-log-row')].map(r=> r.getAttribute('data-exercise-key')),
    row: k=> [...doc.querySelectorAll('#logPerfExercisesList .exercise-log-row')].find(r=> r.getAttribute('data-exercise-key')===k),
    set: (k, f, v, i)=>{ const x = a.row(k).querySelectorAll(`[data-field="${f}"]`)[i||0]; x.value = v; x.dispatchEvent(new w.Event('input', {bubbles:true})); },
    tick: async(k, i)=>{ a.row(k).querySelectorAll('.set-check-dot')[i||0].click(); await wait(15); },
    add: async t=>{ const i = el('logPerfAddExerciseInput'); i.focus(); i.value = t; i.dispatchEvent(new w.Event('input', {bubbles:true})); el('logPerfAddExerciseBtn').click(); await wait(30); },
    keep: async t=>{ await a.add(t); el('logPerfKeepEx').querySelector('[data-keep-every]').click(); await wait(30); },
    // Deletes exercises from the workout being done ("Delete exercises" -> tap each -> Delete).
    del: async ks=>{ el('logPerfDelStart').click(); await wait(10); for(const k of ks){ a.row(k).click(); await wait(10); } el('logPerfDelGo').click(); await wait(30); },
    go: async id=>{ doc.querySelector(`.nav-tab[data-go="${id}"]`).click(); await wait(20); },
    // The workout on the nth row of the Plan page, in its preview.
    preview: async n=>{ if(!el('workoutPreviewOverlay').hidden) el('closeWorkoutPreview').click();
      await a.go('week');
      const row = doc.querySelector(`#weekList .plan-row[data-flat-idx="${n}"]`);
      if(!row) return null;
      for(const t of ['pointerdown', 'pointerup']) row.dispatchEvent(new w.PointerEvent(t, {bubbles:true, clientX:10, clientY:10, pointerId:1, button:0}));
      await wait(30);
      if(el('workoutPreviewOverlay').hidden){ a.closeAll(); return null; }
      return {title: a.flat('wpTitle'), keys: a.wpKeys()}; },
    wpKeys: ()=> [...doc.querySelectorAll('#wpExerciseList .wp-ex')].map(r=> r.getAttribute('data-key')),
    hide: ()=>{ visible = 'hidden'; doc.dispatchEvent(new w.Event('visibilitychange')); },
    show: async min=>{ ahead += (min||0)*60000; visible = 'visible'; doc.dispatchEvent(new w.Event('visibilitychange')); await wait(250); },
    online: async()=>{ net.down = false; net.status = 0; w.dispatchEvent(new w.Event('online')); await wait(250); },
    storage: ()=>{ const out = {}; for(let i=0; i<w.localStorage.length; i++){ const k = w.localStorage.key(i); out[k] = w.localStorage.getItem(k); } return out; },
    close: ()=> w.close()};
  return a;
}
function checker(){
  const c = (label, ok, detail)=>{ if(!ok) c.failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+(typeof detail==='string' ? detail : JSON.stringify(detail))+')' : ''}`); };
  c.failures = 0;
  c.done = ()=>{ console.log(c.failures ? `${c.failures} FAILED` : 'ALL DONE'); process.exit(c.failures ? 1 : 0); };
  return c;
}
module.exports = {makeAccount, openDevice, checker, wait};
