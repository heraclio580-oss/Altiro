const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Any exercise, by its name alone, in one of the plan's workouts -- and kept in the plan if they want:
// - a name the app doesn't have is offered as it is ("Add “Wrist Cupping” · Your own exercise"), with no made-up weight;
// - "Keep Wrist Cupping in your plan?": every Upper Body day (A and B, from that day on, saved to the account),
//   or just today; and it can be taken out again;
// - every set ticked: the add box lights up, once.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const wait = ms=> new Promise(r=> setTimeout(r, ms));
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const flat = el=> el ? el.textContent.replace(/\s+/g, ' ').trim() : '';

async function openApp(o){
  o = o || {};
  const saved = {profile: [], targets: []}, logs = o.logs || [];
  const profile = {id:'u1', goal:'strength', training_days:[0,1,3,4], focus_ratio:4, intensity_idx:2, level:'intermediate', equipment:'gym', plan_start:'2026-11-30', plan_start_date:'2026-11-30', ...o.profile};
  const from = table=>{
    let op = 'select', payload = null; const filters = {}, api = {};
    for(const k of ['select','is','order','gte','lte','not','in','limit']) api[k] = ()=> api;
    api.eq = (c, v)=>{ filters[c] = v; return api; };
    for(const k of ['insert','delete','update','upsert']) api[k] = p=>{ op = k; payload = p; return api; };
    api.maybeSingle = ()=>{
      if(table==='workout_logs'){
        const d = filters.log_date || (payload && payload.log_date); let row = logs.find(r=> r.log_date===d);
        if(!row && op!=='select' && d){ row = {id:'n'+d, user_id:'u1', manual_entries:[], ...payload}; logs.push(row); }
        return Promise.resolve({data: row || null, error:null});
      }
      return Promise.resolve({data: table==='profiles' ? profile : null, error:null});
    };
    api.single = api.maybeSingle;
    api.then = (r, j)=>{
      if(table==='profiles' && (op==='update' || op==='upsert')) saved.profile.push(JSON.parse(JSON.stringify(payload)));
      if(table==='workout_logs' && op==='update'){ const row = logs.find(x=> x.id===filters.id); if(row) Object.assign(row, payload); }
      return Promise.resolve({data: op!=='select' ? null : table==='workout_logs' ? logs : [], error:null}).then(r, j);
    };
    return api;
  };
  const client = {auth:{onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async getSession(){ return {data:{session:{user:{id:'u1', email:'lifter@example.com'}}}}; }, async signOut(){ return {error:null}; }}, from};
  const dom = new JSDOM(html, {runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/', beforeParse(w){
    w.supabase = {createClient: ()=> client}; w.__ALTIRO_TEST_TODAY__ = o.day || '2026-12-28'; w.HTMLElement.prototype.scrollIntoView = function(){};
    w.localStorage.setItem('altiro_walk_seen', 'u1'); w.localStorage.setItem('altiro_tour_done', '1'); if(o.lang) w.localStorage.setItem('altiro_lang', o.lang);
    Object.entries(o.ls || {}).forEach(([k, v])=> w.localStorage.setItem(k, v));
  }});
  await wait(400);
  const w = dom.window, doc = w.document, el = id=> doc.getElementById(id);
  const a = {w, doc, el, saved, logs,
    start: async()=>{ el('recordBtn').click(); for(let i=0; i<150 && el('logPerfOverlay').hidden; i++) await wait(20); await wait(30); },
    keys: ()=> [...doc.querySelectorAll('#logPerfExercisesList .exercise-log-row')].map(r=> r.getAttribute('data-exercise-key')),
    row: k=> [...doc.querySelectorAll('#logPerfExercisesList .exercise-log-row')].find(r=> r.getAttribute('data-exercise-key')===k),
    vals: (k, f)=> [...a.row(k).querySelectorAll(`[data-field="${f}"]`)].map(i=> i.value).join(),
    type: (id, t)=>{ const i = el(id); i.focus(); i.value = t; i.dispatchEvent(new w.Event('input', {bubbles:true})); },
    add: async t=>{ a.type('logPerfAddExerciseInput', t); el('logPerfAddExerciseBtn').click(); await wait(20); },
    // The plan's workout on the nth row of the Plan page, as its preview lists it.
    preview: async n=>{ if(!el('workoutPreviewOverlay').hidden) el('closeWorkoutPreview').click();
      doc.querySelector('.nav-tab[data-go="week"]').click(); await wait(20);
      const row = doc.querySelector(`#weekList .plan-row[data-flat-idx="${n}"]`);
      for(const t of ['pointerdown', 'pointerup']) row.dispatchEvent(new w.PointerEvent(t, {bubbles:true, clientX:10, clientY:10, pointerId:1, button:0}));
      await wait(30);
      return {title: flat(el('wpTitle')), keys: [...doc.querySelectorAll('#wpExerciseList .wp-ex')].map(r=> r.getAttribute('data-key')), text: flat(el('wpExerciseList'))}; },
    swaps: ()=> { const p = saved.profile.filter(x=> x.exercise_swaps).pop(); return p ? p.exercise_swaps : null; }};
  return a;
}
const X = 'Wrist Cupping', GROUP = '__add:Upper Body Strength';

(async ()=>{
  let a = await openApp();
  await a.start();
  check('The workout has + Add exercise at the top, beside Change exercises', !a.el('logPerfAddTop').hidden && !a.el('logPerfChangeExercisesBtn').hidden && flat(a.el('logPerfAddTop'))==='Add exercise', flat(a.el('logPerfTopRow')));
  a.el('logPerfAddTop').click();
  check('...it goes to the add box, ready to type', a.doc.activeElement===a.el('logPerfAddExerciseInput'));
  check('...which says any exercise works', /Want to do more\?.*Not in our list\? Just type its name/.test(flat(a.el('logPerfAddHead'))), flat(a.el('logPerfAddHead')));
  const sugg = ()=> [...a.doc.querySelectorAll('#logPerfAddSuggest [data-name]')].map(b=> flat(b)).join('|');
  a.type('logPerfAddExerciseInput', X);
  check('A name the app doesn\'t have is offered as it is', /Add “Wrist Cupping”\s?Your own exercise/.test(sugg()), sugg());
  a.type('logPerfAddExerciseInput', 'dumbbell bench press');
  check('...one it has is only suggested, not as their own', !/Your own/.test(sugg()) && /Bench Press/.test(sugg()), sugg());
  a.type('logPerfAddExerciseInput', '<b>x</b> $& {name}');
  check('...whatever is typed is shown as typed', a.doc.querySelector('#logPerfAddSuggest .own-ex b').textContent==='Add “<b>x</b> $& {name}”', sugg());
  a.type('logPerfAddExerciseInput', X);
  a.doc.querySelector('#logPerfAddSuggest .own-ex').click(); await wait(20);
  check('Tapped: it\'s in the workout, with no weight guessed', a.keys().pop()===X && a.vals(X, 'weight')==='' && a.vals(X, 'reps')==='10', a.keys()+' '+a.vals(X, 'weight'));
  const ask = a.el('logPerfKeepEx');
  check('"Keep Wrist Cupping in your plan?": every Upper Body day, or just today', !ask.hidden && /^Keep Wrist Cupping in your plan\? ?Every Upper Body day ?Just today$/.test(flat(ask)), flat(ask));
  const typed = a.row(X).querySelector('[data-field="weight"]'); typed.value = '25'; typed.dispatchEvent(new a.w.Event('input', {bubbles:true})); await wait(10);
  ask.querySelector('[data-keep-every]').click(); await wait(30);
  check('Every: what was typed stays', a.vals(X, 'weight')==='25' && ask.hidden && /in every Upper Body day/.test(flat(a.el('toast'))), a.vals(X, 'weight')+' '+flat(a.el('toast')));
  const kept = a.swaps() && a.swaps()[GROUP];
  check('...saved to the account, from today', kept && kept.length===1 && kept[0].key===X && kept[0].from==='2026-12-28' && kept[0].sets===3, JSON.stringify(a.swaps()));
  a.row(X).querySelector('.set-check-dot').click();
  a.el('saveLogPerf').click(); await wait(120);
  [...a.doc.querySelectorAll('[id$="Overlay"]')].forEach(o=>{ o.hidden = true; });
  let p = await a.preview(3);
  check('Thursday\'s Upper Body B has it last, with today\'s weight', /^Upper Body Strength B$/.test(p.title) && p.keys[p.keys.length-1]===X && p.keys.filter(k=> k===X).length===1 && /25 lb/.test(p.text), p.title+' '+p.keys+' '+p.text.slice(-120));
  check('...and says so', /In every Upper Body day\. ?Take out of plan/.test(p.text), p.text.slice(-120));
  p = await a.preview(1);
  check('Lower Body days don\'t', /Lower/.test(p.title) && !p.keys.includes(X), p.title+' '+p.keys);

  // ---- Opened again another day, from what was saved ----
  const swaps = a.swaps(), past = [{id:'p1', user_id:'u1', log_date:'2026-12-24', completed_override:true, manual_entries:[]}];
  a.w.close();
  a = await openApp({day:'2026-12-31', profile:{exercise_swaps: swaps}, logs: past});
  await a.start();
  check('The next Upper Body day, on another device: there by itself, 3 sets, no weight yet', a.keys().filter(k=> k===X).length===1 && a.vals(X, 'weight')===',,', a.keys()+' '+a.vals(X, 'weight'));
  a.row(X).querySelectorAll('.set-check-dot').forEach(d=> d.click());
  a.el('saveLogPerf').click(); await wait(120);
  const done = (a.logs.find(r=> r.log_date==='2026-12-31') || {}).performance, own = done && done.exercises.find(e=> e.key===X);
  for(let i=0; i<150 && !/Wrist Cupping/.test(flat(a.el('summaryExercisesList'))); i++) await wait(20);
  check('...its summary says the reps, not 0 lb', /Wrist Cupping\s*10, 10, 10 reps/.test(flat(a.el('summaryExercisesList'))), flat(a.el('summaryExercisesList')));
  check('...done with no weight: saved without one', own && own.sets.length===3 && own.sets.every(s=> s.weight===0 && s.reps===10), JSON.stringify(own));
  a.w.close();
  a = await openApp({day:'2027-01-04', profile:{exercise_swaps: swaps}, logs: [{id:'d1', user_id:'u1', log_date:'2026-12-31', completed_override:true, performance:{exercises:[{key:X, name:X, weight:0, reps:12, own:true, sets:[{weight:0,reps:12},{weight:0,reps:11}]}]}, manual_entries:[]}]});
  await a.start();
  check('...and the time after starts from its reps, the weight still empty', a.vals(X, 'weight')===',' && a.vals(X, 'reps')==='12,11', a.vals(X, 'weight')+' '+a.vals(X, 'reps'));
  a.w.close();

  // ---- A day changed on its own, and taking it out again ----
  a = await openApp({day:'2026-12-28', profile:{exercise_swaps: swaps}});
  p = await a.preview(3);
  a.type('wpAddExerciseInput', 'Band Pronation');
  check('Changing a coming workout offers it too', /Add “Band Pronation”/.test(flat(a.el('wpAddSuggest'))), flat(a.el('wpAddSuggest')));
  a.el('wpAddExerciseBtn').click(); await wait(30);
  check('...every one, or just this one', /Every Upper Body day ?Just this one$/.test(flat(a.el('wpKeepEx'))), flat(a.el('wpKeepEx')));
  a.el('wpKeepEx').querySelector('[data-keep-just]').click();
  const now = ()=> [...a.doc.querySelectorAll('#wpExerciseList .wp-ex')].map(r=> r.getAttribute('data-key'));
  check('Just this one: here and not kept', now().includes('Band Pronation') && now().includes(X) && !(a.swaps() && a.swaps()[GROUP].some(e=> e.key==='Band Pronation')), now().join());
  a.doc.querySelector('[data-stop-keep]').click(); await wait(30);
  check('Take out of plan: gone here, though the day was changed', !now().includes(X) && now().includes('Band Pronation'), now().join());
  check('...and from the account', a.swaps() && !(GROUP in a.swaps()), JSON.stringify(a.swaps()));
  p = await a.preview(7);
  check('...and from next week', /Upper/.test(p.title) && !p.keys.includes(X), p.title+' '+p.keys);
  // Kept from next week's: Thursday's before it stays as it is, and a day already changed gets it.
  p = await a.preview(7); a.type('wpAddExerciseInput', 'Band Pronation'); a.el('wpAddExerciseBtn').click(); await wait(30);
  a.el('wpKeepEx').querySelector('[data-keep-every]').click(); await wait(30);
  check('Kept from a coming workout: once in it', now().filter(k=> k==='Band Pronation').length===1 && a.swaps()[GROUP][0].from==='2027-01-04', now().join()+JSON.stringify(a.swaps()));
  p = await a.preview(3);
  check('...the one before it doesn\'t change', p.keys.filter(k=> k==='Band Pronation').length===1 && !/In every/.test(p.text), p.keys+'');
  a.w.close();

  // ---- One of the app's own lifts keeps the plan's numbers apart ----
  a = await openApp({day:'2026-12-28'});
  await a.start(); await a.add('Cable Fly');
  check('One of the app\'s lifts added by hand starts with no guessed weight either', a.vals('Cable Fly', 'weight')==='', a.vals('Cable Fly', 'weight'));
  a.el('logPerfKeepEx').querySelector('[data-keep-just]').click();
  check('Just today: nothing kept', a.el('logPerfKeepEx').hidden && !(a.swaps() && a.swaps()[GROUP]));
  a.w.close();

  // ---- Lights up once ----
  a = await openApp({day:'2026-12-28'});
  await a.start();
  const box = a.el('logPerfAddExercise'), tick = ()=>{ for(let k=0; k<3; k++) a.doc.querySelectorAll('#logPerfExercisesList .set-check-dot').forEach(d=>{ if(!d.classList.contains('checked')) d.click(); }); };
  check('Not lit while there are sets left', !box.classList.contains('lit'));
  tick();
  check('Every set done: "Feeling good?"', box.classList.contains('lit') && /^Feeling good\?/.test(flat(a.el('logPerfAddTitle'))), flat(a.el('logPerfAddTitle')));
  const ls = {altiro_add_ex_seen: a.w.localStorage.getItem('altiro_add_ex_seen')};
  a.w.close();
  a = await openApp({day:'2026-12-28', ls}); await a.start();
  for(let k=0; k<3; k++) a.doc.querySelectorAll('#logPerfExercisesList .set-check-dot').forEach(d=>{ if(!d.classList.contains('checked')) d.click(); });
  check('...and not a second time', !a.el('logPerfAddExercise').classList.contains('lit'));
  a.w.close();

  // ---- Spanish, and the homepage ----
  a = await openApp({day:'2026-12-28', lang:'es'});
  await a.start(); await a.add('Cupping de muñeca');
  check('In Spanish', /¿Dejar Cupping de muñeca en tu plan\? ?En cada «Fuerza de tren superior» ?Solo hoy/.test(flat(a.el('logPerfKeepEx'))), flat(a.el('logPerfKeepEx')));
  const sec = a.doc.querySelector('.own-sec');
  check('The homepage says it, in Spanish too', /Tu plan, con tus propios ejercicios/.test(flat(sec)) && /Remo en T/.test(flat(sec)), flat(sec));
  a.w.close();
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e=>{ console.log('TEST THREW:', e.stack || e); process.exit(1); });
