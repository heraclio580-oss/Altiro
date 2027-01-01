const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// The profile picture: chosen in Settings, moved and zoomed in a circle, saved, changed, removed (with Undo); in the
// corner of Today once there is one; gone from the phone after signing out. Nothing shows until the database has it.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const wait = ms => new Promise(r=>setTimeout(r,ms));
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }

// Tuesday Sep 15 2026 unless told otherwise. days: {date: [type, title, detail, more]}
function makeBackend(days, extras = [], noStorage = false, noColumn = false){
  let n = 1;
  const db = { profiles: [{id:'u1', full_name:'Sam', goal:'mix', level:'intermediate', training_days:[0,2,4], focus_ratio:2, intensity_idx:1, plan_start:'2026-08-31', plan_start_date:'2026-08-31', weight_unit:'lb', equipment:'gym', weekly_miles:12, ...(noColumn ? {} : {picture:null})}],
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
      if(table==='profiles' && be.down && (op==='update' || be.reading)) return {data:null, error:{message:'Failed to fetch'}, status:0};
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
      if(bucket!=='profile-pictures' || !path.startsWith('u1/') || Object.keys(files).length>=4) return {data:null, error:{message:'new row violates row-level security policy'}};
      files[path] = {blob, type: o.contentType}; return {data:{path}, error:null}; },
    async download(path){ be.calls.push('download'); return files[path] && !be.down ? {data: files[path].blob, error:null} : {data:null, error:{message:'Object not found'}}; },
    async list(folder){ return be.down ? {data:null, error:{message:'Failed to fetch'}} : {data: Object.keys(files).filter(p=> p.startsWith(folder+'/')).map(p=> ({name: p.split('/')[1]})), error:null}; },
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
    w.HTMLCanvasElement.prototype.getContext = function(){ const c = this; return new Proxy({}, {get: (_, k)=> k==='drawImage' ? (...x)=>{ c.drawn = x.slice(1).map(Math.round).join(); } : k==='measureText' ? ()=>({width:10}) : ()=>({addColorStop(){}}), set: ()=> true}); };
    w.HTMLCanvasElement.prototype.toBlob = function(cb, type, q){ cb({size: 1000, type, w: this.width, h: this.height, drawn: this.drawn, name:'small'}); };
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

const file = b=> Object.keys(b.files);
const pic = b=> b.db.profiles[0].picture;
const pick = async (a, name)=>{ const f = a.$('ppFile'); Object.defineProperty(f, 'files', {value: [{name}], configurable: true}); f.dispatchEvent(new a.w.Event('change')); await wait(60); };
const shown = el=> /blob:/.test(el.style.backgroundImage) && el.classList.contains('has-pic');
const zoom = (a, v)=>{ a.$('ppZoom').value = v; a.$('ppZoom').dispatchEvent(new a.w.Event('input')); };
const ptr = (a, t, id, x, y)=>{ const e = new a.w.MouseEvent(t, {bubbles:true, clientX:x, clientY:y}); Object.defineProperty(e, 'pointerId', {value:id}); a.$('ppStage').dispatchEvent(e); };
const save = async a=>{ a.$('ppSave').click(); await wait(100); };

(async () => {
  let b = makeBackend({});
  let a = await open(b);
  check('None yet: Today is as it was', a.$('homeAvatar').hidden);
  await a.go('settings');
  check('Settings: the letter, which can be tapped', a.text('profileAvatar')==='S' && !shown(a.$('profileAvatar')) && !a.$('profilePicBtn').disabled && a.$('profilePicBtn').getAttribute('aria-label')==='Change your profile picture');
  a.$('profilePicBtn').click();
  check('Tapped: take or choose one, and who sees it; nothing to remove yet', !a.$('profilePicOverlay').hidden && /Only you can see it\./.test(a.text('profilePicOverlay')) && a.$('ppRemove').hidden);

  await pick(a, 'bad.txt');
  check('Not a picture: says so', a.$('profileCropOverlay').hidden && !a.$('ppNote').hidden && /couldn't be opened/.test(a.text('ppNote')));
  await pick(a, 'me.jpg');
  check('A picture: move and zoom', !a.$('profileCropOverlay').hidden && a.text('ppMoveTitle')==='Move and zoom' && a.$('ppZoom').value==='1');
  a.$('closeProfileCrop').click();
  check('Cancel: nothing saved', a.$('profileCropOverlay').hidden && !file(b).length && !pic(b));

  // (4000 x 3000, in a circle of 300: 0.1 of the screen for each of the picture's.)
  await pick(a, 'me.jpg'); await save(a);
  check('Saved as it was: the middle of it, 512 square, a JPEG in the user\'s own folder', file(b).length===1 && /^u1\/[0-9a-f-]{36}\.jpg$/.test(pic(b)) && file(b)[0]===pic(b) && b.files[pic(b)].type==='image/jpeg' && b.files[pic(b)].blob.w===512 && b.files[pic(b)].blob.drawn==='500,0,3000,3000,0,0,512,512', JSON.stringify(b.files));
  check('...and shown in Settings', a.$('profileCropOverlay').hidden && a.$('profilePicOverlay').hidden && shown(a.$('profileAvatar')) && /saved/.test(a.text('toastMsg')));
  await a.go('home');
  check('...and in the corner of Today, which opens Settings', !a.$('homeAvatar').hidden && shown(a.$('homeAvatar')) && a.$('homeAvatar').previousElementSibling.hasAttribute('data-open-adjust'));
  a.$('homeAvatar').click(); await wait(40);
  check('...(it does)', !a.$('screen-settings').hidden);

  // ---- changed: zoomed and moved ----
  const first = pic(b);
  a.$('profilePicBtn').click(); await pick(a, 'other.jpg'); zoom(a, 2); ptr(a, 'pointerdown', 1, 100, 100); ptr(a, 'pointermove', 1, 140, 80); ptr(a, 'pointerup', 1, 140, 80); await save(a);
  check('Zoomed in twice and dragged: that part of it', b.files[pic(b)].blob.drawn==='1050,850,1500,1500,0,0,512,512', b.files[pic(b)].blob.drawn);
  check('...in place of the old one, whose file is gone', pic(b)!==first && file(b).join()===pic(b));
  await pick(a, 'pinch.jpg'); ptr(a, 'pointerdown', 1, 100, 100); ptr(a, 'pointerdown', 2, 200, 100); ptr(a, 'pointermove', 2, 300, 100);
  check('Two fingers apart: zoomed', Math.abs(a.$('ppZoom').value-2)<0.02, a.$('ppZoom').value);
  ptr(a, 'pointerup', 1, 0, 0); ptr(a, 'pointerdown', 2, 0, 0); ptr(a, 'pointermove', 2, 9000, 9000);
  await save(a);
  check('Dragged too far: the circle stays full', /^0,0,/.test(b.files[pic(b)].blob.drawn), b.files[pic(b)].blob.drawn);

  // ---- no connection ----
  const kept = pic(b); b.down = true;
  await pick(a, 'later.jpg'); await save(a);
  check('No connection: it says so, and stays open to try again; the old one is still there', !a.$('profileCropOverlay').hidden && /Couldn't save it/.test(a.text('ppHint')) && !a.$('ppSave').disabled && pic(b)===kept && shown(a.$('profileAvatar')));
  b.down = false; await save(a);
  check('...and it saves then', a.$('profileCropOverlay').hidden && pic(b)!==kept && file(b).join()===pic(b));
  const store = {altiro_profile_pic: a.w.localStorage.getItem('altiro_profile_pic')};

  // ---- opened again, and removed ----
  a = await open(b);
  check('Opened again: still there', shown(a.$('homeAvatar')));
  b.down = b.reading = true; a = await open(b, null, {store});
  check('The database not reached: what this phone had is kept', JSON.parse(a.w.localStorage.getItem('altiro_profile_pic') || '{}').path===pic(b));
  b.down = b.reading = false; a = await open(b); await a.go('settings');
  a.$('profilePicBtn').click(); b.down = true; a.$('ppRemove').click(); await wait(60);
  check('Removed with no connection: it stays, and says so', shown(a.$('profileAvatar')) && /Couldn't remove it/.test(a.text('toastMsg')), a.text('toastMsg'));
  b.down = false; a.$('ppRemove').click(); await wait(60);
  check('Removed: the letter again, and no file left', !pic(b) && !file(b).length && !shown(a.$('profileAvatar')) && a.text('profileAvatar')==='S' && a.$('homeAvatar').hidden && a.$('profilePicOverlay').hidden);
  a.$('toastUndo').click(); await wait(100);
  check('Undo: back', !!pic(b) && file(b).join()===pic(b) && shown(a.$('profileAvatar')));

  // ---- another person, signing out, Spanish, a database without it ----
  a = await open(b, null, {store: {altiro_profile_pic: '{"user":"someone","path":"someone/x.jpg"}'}});
  check('Another person\'s is never shown', JSON.parse(a.w.localStorage.getItem('altiro_profile_pic')).path===pic(b));
  a.$('signOutBtn').click(); await wait(300);
  check('Signed out: nothing left on the phone', !a.w.localStorage.getItem('altiro_profile_pic') && a.$('homeAvatar').hidden);
  a = await open(b, null, {store: {altiro_lang:'es'}}); await a.go('settings'); a.$('profilePicBtn').click(); await pick(a, 'yo.jpg');
  check('Spanish', /Foto de perfil.*Solo tú la ves\..*Elegir una foto ?Quitar foto/.test(a.text('profilePicOverlay')) && /Mueve y acerca.*Cancelar ?Guardar/.test(a.text('profileCropOverlay')), a.text('profilePicOverlay')+a.text('profileCropOverlay'));
  for(const [what, be] of [['without the column', makeBackend({}, [], false, true)], ['without storage', makeBackend({}, [], true)]]){
    a = await open(be); await a.go('settings'); a.$('profilePicBtn').click();
    check(`A database ${what}: the letter, as before`, a.$('profilePicBtn').disabled && a.$('profilePicOverlay').hidden && a.$('homeAvatar').hidden);
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})();
