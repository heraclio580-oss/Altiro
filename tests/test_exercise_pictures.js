const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// The user's own pictures of an exercise: added from its menu while logging, kept with the exercise (the next workout
// shows them too), named, removed (with Undo), and gone from the phone after signing out. Nothing shows until the
// database has them.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const wait = ms => new Promise(r=>setTimeout(r,ms));
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }

// Tuesday Sep 15 2026 unless told otherwise. days: {date: [type, title, detail, more]}
function makeBackend(days, extras = [], noStorage = false){
  let n = 1;
  const db = { profiles: [{id:'u1', full_name:'Sam', goal:'mix', level:'intermediate', training_days:[0,2,4], focus_ratio:2, intensity_idx:1, plan_start:'2026-08-31', plan_start_date:'2026-08-31', weight_unit:'lb', equipment:'gym', weekly_miles:12}],
    workout_logs: Object.entries(days).map(([log_date, [t, title, detail, more]])=> ({id:'l'+(n++), user_id:'u1', log_date, completed_override:null, planned_type:t, planned_title:title, planned_detail:detail||'', ...more})),
    progression_targets: [], exercise_pictures: [], planned_workouts: extras.map(x=> ({id:'x'+(n++), user_id:'u1', completed:false, performance:null, ...x})) };
  function from(table){
    const f = []; let op = 'select', payload = null;
    const api = {};
    ['select','order','in','is','not','gte','lte','limit'].forEach(k=> api[k] = ()=> api);
    api.eq = (c, v)=>{ f.push([c, v]); return api; };
    api.update = p=>{ op = 'update'; payload = p; return api; };
    api.insert = p=>{ op = 'insert'; payload = p; return api; };
    api.upsert = p=>{ op = 'upsert'; payload = p; return api; };
    api.delete = ()=>{ op = 'delete'; return api; };
    async function run(single){
      const rows = db[table];
      if(table==='exercise_pictures' && be.down) return {data:null, error:{message:'Failed to fetch'}, status:0};
      if(table==='exercise_pictures' && !rows) return {data:null, error:{code:'PGRST205', message:'Could not find the table'}, status:404};
      if(!rows) return {data: single ? null : [], error: null};
      const hit = ()=> rows.filter(r=> f.every(([c, v])=> r[c]===v));
      let out;
      if(op==='update'){ out = hit(); out.forEach(r=> Object.assign(r, payload)); }
      else if(op==='delete'){ out = hit(); db[table] = rows.filter(r=> !out.includes(r)); }
      else if(op==='insert' || op==='upsert'){
        const old = table==='workout_logs' && rows.find(r=> r.log_date===payload.log_date) || (table==='profiles' && rows[0]);
        const row = old ? Object.assign(old, payload) : {id:'n'+(n++), completed_override:null, performance:null, ...payload};
        if(!old) rows.push(row);
        out = [row];
      } else out = hit();
      out = JSON.parse(JSON.stringify(out)).map(r=> table==='workout_logs' ? {manual_entries: [], ...r} : r);
      return {data: single ? out[0]||null : out, error: null};
    }
    api.maybeSingle = api.single = ()=> run(true);
    api.then = (a, b)=> run(false).then(a, b);
    return api;
  }
  const user = {id:'u1', email:'sam@example.com'};
  const files = {}, be = {files, down: false, calls: []};
  const storage = {from: bucket=> ({
    async upload(path, blob, o){ be.calls.push('upload'); if(be.down) return {data:null, error:{message:'Failed to fetch'}};
      if(bucket!=='exercise-pictures' || !db.exercise_pictures.some(r=> r.path===path)) return {data:null, error:{message:'new row violates row-level security policy'}};
      files[path] = {blob, type: o.contentType}; return {data:{path}, error:null}; },
    async download(path){ be.calls.push('download'); return files[path] && !be.down ? {data: files[path].blob, error:null} : {data:null, error:{message:'Object not found'}}; },
    async remove(paths){ if(be.down) return {data:null, error:{message:'Failed to fetch'}}; paths.forEach(p=> delete files[p]); return {data:[], error:null}; } })};
  return Object.assign(be, {db, day: d=> db.workout_logs.find(r=> r.log_date===d), createClient: ()=> ({
    auth: { async getSession(){ return {data:{session:{user}}}; }, onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async signOut(){ return {}; } },
    from, async rpc(){ return {data:null, error:null}; }, functions: { async invoke(){ return {data:{connected:false}, error:null}; } }, ...(noStorage ? {} : {storage}) })});
}
async function open(backend, today, opts = {}){
  const dom = new JSDOM(html, { runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/', beforeParse(w){
    w.supabase = {createClient: ()=> backend.createClient()};
    // (No real pictures here: a file's name says what it is, and its size once made small.)
    let u = 0; w.URL.createObjectURL = b=> 'blob:x/'+(++u)+'/'+(b && b.name || 'kept'); w.URL.revokeObjectURL = ()=>{};
    w.HTMLCanvasElement.prototype.getContext = function(){ return new Proxy({}, {get: (_, k)=> k==='measureText' ? ()=>({width:10}) : ()=>({addColorStop(){}}), set: ()=> true}); };
    w.HTMLCanvasElement.prototype.toBlob = function(cb, type, q){ cb({size: 1000, type, w: this.width, h: this.height, name:'small'}); };
    w.Image = class { set src(v){ this._s = v; setTimeout(()=>{ if(/bad/.test(v)) this.onerror && this.onerror(); else { this.naturalWidth = this.width = 4000; this.naturalHeight = this.height = 3000; this.onload && this.onload(); } }, 1); } get src(){ return this._s; } };
    w.__ALTIRO_TEST_TODAY__ = today || '2026-09-15';
    w.localStorage.setItem('altiro_tour_done', '1');
    Object.entries(opts.store || {}).forEach(([k, v])=> w.localStorage.setItem(k, v));
    if(opts.push){ // a browser that can do reminders, not asked yet
      Object.defineProperty(w.navigator, 'serviceWorker', {value: {register: async()=>({}), ready: new Promise(()=>{}), addEventListener(){}}, configurable: true});
      w.PushManager = function(){}; w.Notification = {permission:'default', async requestPermission(){ w.asked = (w.asked||0)+1; return 'denied'; }};
    }
  }});
  await wait(500);
  const doc = dom.window.document, $ = id=> doc.getElementById(id);
  const go = async id=>{ [...doc.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId===id).click(); await wait(40); };
  await go('home');
  return {dom, w: dom.window, doc, $, go, text: id=> $(id).textContent.replace(/\s+/g, ' ').trim()};
}
const row = (a, key)=> a.doc.querySelector(`#logPerfExercisesList .exercise-log-row[data-exercise-key="${key}"]`);
const boxes = (r, f)=> [...r.querySelectorAll(`.set-log-row [data-field="${f}"]`)];
const shownW = r=> boxes(r, 'weight').filter(x=> x.type!=='hidden').length;
const vals = (r, f)=> boxes(r, f).map(x=> x.value).join();
const type = (a, r, f, list)=> boxes(r, f).forEach((x, i)=>{ if(list[i]==null) return; x.value = String(list[i]); x.dispatchEvent(new a.w.Event('input', {bubbles:true})); });
const step = (r, n)=> r.querySelector(`[data-step="${n}"]`).click();
const rx = r=> r.querySelector('.ex-rx').textContent;
const start = async a=>{ a.$('recordBtn').click(); await wait(420); };

const BELT = 'Belt Pronation (Double Vector)';
const own = (key = BELT)=> [{key, name:key, en:key, es:key, sets:4, reps:10}, {key:'Cable Hammer Curl', name:'Cable Hammer Curl', sets:3, reps:12}];
const DAY = '2026-09-15', NEXT = '2026-09-16';
const day = (key)=> ['strength', 'Table Strength', '', {planned_exercises: own(key)}];
// Beside its name, where the app's demonstration goes: the first picture, with how many there are.
const strip = (a, key = BELT)=> row(a, key).querySelector('.exercise-log-name .ex-spot');
const thumbs = (a, key)=>{ const t = strip(a, key).querySelector('[data-pic-open]'); return !t ? 0 : Number((t.querySelector('b') || {}).textContent) || 1; };
const menu = async (a, key = BELT)=>{ row(a, key).querySelector('[data-ex-more]').click(); await wait(20); return row(a, key).querySelector('.ex-menu'); };
const openSheet = async a=>{ (await menu(a)).querySelector('[data-ex-act="pics"]').click(); await wait(20); };
const pick = async (a, names)=>{ const f = a.$('picFile'); Object.defineProperty(f, 'files', {value: names.map(name=> ({name})), configurable: true}); f.dispatchEvent(new a.w.Event('change')); await wait(150); };
const labels = a=> [...a.doc.querySelectorAll('#picsBody [data-pic-label]')];
const label = async (a, i, v)=>{ const x = labels(a)[i]; x.value = v; x.dispatchEvent(new a.w.Event('change', {bubbles:true})); await wait(40); };
const rows = b=> b.db.exercise_pictures;

(async () => {
  // ---- adding them while logging ----
  let b = makeBackend({[DAY]: day(), [NEXT]: day()});
  let a = await open(b); await start(a);
  check('None yet, and no demonstration: a place to add one, beside its name', strip(a).children.length===1 && !!strip(a).querySelector('button.add[data-pics-edit]') && /Add picture/.test(strip(a).innerHTML));
  check('...an exercise with a demonstration keeps it there', !!strip(a, 'Cable Hammer Curl').querySelector('[data-demo]') || !!strip(a, 'Cable Hammer Curl').querySelector('[data-pics-edit]'), strip(a, 'Cable Hammer Curl').innerHTML.slice(0, 120));
  strip(a).querySelector('[data-pics-edit]').click(); await wait(20);
  check('...one tap opens its pictures', !a.$('picsOverlay').hidden && /Belt Pronation/.test(a.text('picsBody'))); a.$('closePics').click();
  type(a, row(a, BELT), 'weight', [55]);
  await openSheet(a);
  check('Its ⋯ has Pictures: a sheet with its name, and who sees them', !a.$('picsOverlay').hidden && /Belt Pronation.*Only you can see them.*0 of 3 pictures/.test(a.text('picsBody')), a.text('picsBody'));
  await pick(a, ['setup.jpg', 'finish.jpg']);
  check('Two picked: two rows and two files, small JPEGs in the user\'s own folder', rows(b).length===2 && Object.keys(b.files).length===2 && Object.entries(b.files).every(([p, f])=> /^u1\/[0-9a-f-]{36}\.jpg$/.test(p) && f.type==='image/jpeg' && f.blob.w===1280 && f.blob.h===960), JSON.stringify(b.files));
  check('...kept with the exercise\'s name', rows(b).every(r=> r.exercises.join()===BELT.toLowerCase() && r.user_id==='u1'));
  await label(a, 0, '  Setup,  right arm '); await label(a, 1, 'Finish');
  check('Labels are saved', rows(b).map(r=> r.label).join('|')==='Setup, right arm|Finish', rows(b).map(r=> r.label).join('|'));
  check('...and count', /2 of 3 pictures/.test(a.text('picsBody')));
  a.doc.querySelector('[data-pics-done]').click(); await wait(20);
  check('Done: the first one is beside its name, saying there are 2', a.$('picsOverlay').hidden && thumbs(a)===2 && strip(a).children.length===1 && [...strip(a).querySelectorAll('img')].every(i=> /^blob:/.test(i.src)));
  check('...only on that one, and what was typed is still there', thumbs(a, 'Cable Hammer Curl')===0 && vals(row(a, BELT), 'weight').startsWith('55'), vals(row(a, BELT), 'weight'));

  // ---- every set done: still there ----
  row(a, BELT).querySelectorAll('.set-check-dot').forEach(d=> d.click()); await wait(20);
  const th = strip(a).querySelector('[data-pic-open]');
  check('With every set done it still shows', row(a, BELT).classList.contains('set-complete') && a.w.getComputedStyle(th).display!=='none' && a.w.getComputedStyle(strip(a)).display!=='none');
  row(a, BELT).querySelectorAll('.set-check-dot').forEach(d=> d.click()); await wait(20);

  // ---- as big as the screen ----
  strip(a).querySelector('[data-pic-open]').click(); await wait(20);
  check('A tap: as big as the screen, with its label', !a.$('picViewOverlay').hidden && a.text('pvCount')==='1 of 2' && a.text('pvLabel')==='Setup, right arm');
  a.doc.querySelectorAll('#pvThumbs [data-pv-go]')[1].click();
  check('...the other one', a.text('pvCount')==='2 of 2' && a.text('pvLabel')==='Finish');
  a.$('closePicView').click();
  check('...closed, back to logging', a.$('picViewOverlay').hidden && !a.$('logPerfOverlay').hidden);

  // ---- the limit, a file that isn't a picture, one that doesn't get through ----
  await openSheet(a);
  await pick(a, ['bad.txt']);
  check('Not a picture: says so, nothing saved', /couldn't be opened/.test(a.text('picsBody')) && rows(b).length===2, a.text('picsBody'));
  b.down = true;
  await pick(a, ['third.jpg', 'fourth.jpg']);
  check('No connection: the picture stays, not saved yet, with Try again', rows(b).length===2 && /Not saved yet\. ?Try again/.test(a.text('picsBody')) && labels(a).length===3, a.text('picsBody'));
  check('...only three fit', /up to 3 pictures/.test(a.text('picsBody')) && !a.doc.querySelector('[data-pic-from]'));
  await label(a, 2, 'Strap');
  check('...and it\'s remembered as not saved yet, if the app is closed', JSON.parse(a.w.localStorage.getItem('altiro_ex_pics')).rows.filter(x=> x.unsaved).map(x=> x.label).join()==='Strap');
  b.down = false;
  a.doc.querySelector('[data-pic-retry]').click(); await wait(80);
  check('Try again: saved, with its label', rows(b).length===3 && rows(b)[2].label==='Strap' && Object.keys(b.files).length===3 && !a.doc.querySelector('.pic-state'), a.text('picsBody'));

  // ---- removing ----
  a.doc.querySelectorAll('[data-pic-remove]')[0].click(); await wait(80);
  check('Removed: its row and its file', rows(b).length===2 && Object.keys(b.files).length===2 && labels(a).map(x=> x.value).join()==='Finish,Strap', labels(a).map(x=> x.value).join());
  a.$('toastUndo').click(); await wait(80);
  check('Undo: back, in its place, with its label', rows(b).length===3 && Object.keys(b.files).length===3 && labels(a).map(x=> x.value).join('|')==='Setup, right arm|Finish|Strap', labels(a).map(x=> x.value).join('|'));
  b.down = true;
  a.doc.querySelectorAll('[data-pic-remove]')[2].click(); await wait(80);
  check('No connection: it stays, and says so', labels(a).length===3 && /Couldn't remove it/.test(a.text('toastMsg')), a.text('toastMsg'));
  b.down = false;
  a.doc.querySelectorAll('[data-pic-remove]')[2].click(); await wait(80);
  a.$('closePics').click();

  // ---- the next time, and another name ----
  a = await open(b, DAY);
  [...a.doc.querySelectorAll('#weekStrip .day-cell')][a.doc.querySelectorAll('#weekStrip .day-cell.today')[0] ? [...a.doc.querySelectorAll('#weekStrip .day-cell')].findIndex(x=> x.classList.contains('today'))+1 : 0].click(); await wait(80);
  if(a.$('workoutPreviewOverlay').hidden){ const o = a.doc.querySelector('#dayDetailPlanRow .plan-row, #dayDetailPlanRow [role="button"], #dayDetailPlanRow button, #dayDetailPlanRow > *'); if(o) o.click(); await wait(80); }
  const wp = a.doc.querySelector('#wpExerciseList [data-pic-open]');
  check('A coming workout opened: the first picture is beside its name', !a.$('workoutPreviewOverlay').hidden && !!wp && /^blob:/.test(wp.querySelector('img').src), [...a.doc.querySelectorAll('[id$="Overlay"]')].filter(o=> !o.hidden).map(o=> o.id).join());
  if(wp){ wp.click(); await wait(20); check('...a tap opens it', !a.$('picViewOverlay').hidden && a.text('pvCount')==='1 of 2'); a.$('closePicView').click(); }
  a = await open(b, NEXT);
  a.$('changeExercisesBtn').click(); await wait(120);
  const pc = [...a.doc.querySelectorAll('#createExercisesList [data-ex-act="pics"]')][0];
  check('Changing the workout: Pictures is in an exercise\'s menu there too', !a.$('manualEntryOverlay').hidden && !!pc);
  if(pc){ pc.click(); await wait(30); check('...with its pictures', !a.$('picsOverlay').hidden && labels(a).length===2, a.text('picsBody')); a.$('closePics').click(); check('...and back to the workout', !a.$('manualEntryOverlay').hidden); }
  a = await open(b, NEXT);
  await start(a);
  check('The next time it\'s done they\'re there', thumbs(a)===2);
  (await menu(a)).querySelector('[data-ex-act="swap"]');
  check('Kept on the phone for a weak connection', JSON.parse(a.w.localStorage.getItem('altiro_ex_pics')).rows.length===2);
  const kept = {altiro_ex_pics: a.w.localStorage.getItem('altiro_ex_pics')};
  b.down = true;
  a = await open(b, NEXT, {store: kept}); await start(a);
  check('...so they\'re still listed when the database can\'t be reached', thumbs(a)===2);
  b.down = false;
  a = await open(b, NEXT, {store: {altiro_ex_pics: kept.altiro_ex_pics.replace('"u1"', '"someone"')}});
  check('Another person\'s are never shown', JSON.parse(a.w.localStorage.getItem('altiro_ex_pics')).user==='u1');
  a.$('signOutBtn').click(); await wait(300);
  check('Signed out: nothing left on the phone', !a.w.localStorage.getItem('altiro_ex_pics'));

  // ---- renamed ----
  b.db.workout_logs.push({id:'l9', user_id:'u1', log_date:'2026-09-17', completed_override:null, planned_type:'strength', planned_title:'Table Strength', planned_detail:'', planned_exercises: own()});
  a = await open(b, '2026-09-17'); await start(a);
  const rn = (await menu(a)).querySelector('[data-ex-act="rename"]');
  check('Its ⋯ can rename it', !!rn);
  if(rn){
    const box = row(a, BELT).querySelector('[data-rename-input]'); box.value = 'Double Vector'; box.dispatchEvent(new a.w.Event('change', {bubbles:true})); await wait(120);
    check('Renamed: its pictures come along, and the old name keeps them', thumbs(a, 'Double Vector')===2 && rows(b).every(r=> r.exercises.join()===BELT.toLowerCase()+',double vector'), JSON.stringify(rows(b).map(r=> r.exercises)));
  }

  // ---- an exercise of the plan's own (its ⋯ is another kind) ----
  { const e = makeBackend({}); let plan = null, seen = [];
    for(const d of ['2026-09-14', '2026-09-15', '2026-09-16', '2026-09-17', '2026-09-18', '2026-09-19']){
      a = await open(e, d); if(!a.$('recordBtn')) continue; await start(a);
      plan = a.doc.querySelector('#logPerfExercisesList .exercise-log-row [data-ex-more]'); seen.push(d); if(plan) break; }
    check('The plan\'s own exercises have a ⋯', !!plan, seen.join());
    if(plan){ const key = plan.closest('.exercise-log-row').dataset.exerciseKey; plan.click(); await wait(20);
      row(a, key).querySelector('[data-ex-act="pics"]').click(); await wait(20); await pick(a, ['setup.jpg']); a.$('closePics').click();
      const how = !!a.doc.querySelector(`#logPerfExercisesList .ex-spot [data-demo]`);
      strip(a, key).querySelector('[data-pic-open]').click(); await wait(20);
      check('...in its demonstration\'s place, which the picture leads to', a.$('pvDemo').hidden===false && how); a.$('pvDemo').click(); await wait(20);
      check('...a tap', a.$('picViewOverlay').hidden && !a.$('moveDemoOverlay').hidden); a.$('closeMoveDemo').click();
      check('...with Pictures: added to it', thumbs(a, key)===1 && rows(e)[0].exercises.join()===key.toLowerCase(), JSON.stringify(rows(e))); } }

  // ---- Spanish; and a database without them ----
  a = await open(b, DAY, {store: {altiro_lang:'es'}}); await start(a); await openSheet(a);
  check('Spanish', /Solo tú las ves.*Etiqueta.*2 de 3 fotos ?Listo/.test(a.text('picsBody')) && a.text('picsOverlay').startsWith('Tus fotos'), a.text('picsOverlay'));
  for(const [what, be] of [['without the table', (()=>{ const x = makeBackend({[DAY]: day()}); delete x.db.exercise_pictures; return x; })()], ['without storage', makeBackend({[DAY]: day()}, [], true)]]){
    a = await open(be); await start(a);
    check(`A database ${what}: nothing about pictures`, !(await menu(a)).querySelector('[data-ex-act="pics"]') && strip(a).innerHTML==='');
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})();
