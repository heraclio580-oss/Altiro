const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// The round timer's named sets of rounds (2 rounds of shadow boxing, then the heavy bag...) and boxing's
// cues:
// - Create Workout -> Round timer: the first set's fields plus "+ Add another set of rounds"; each set a
//   name, rounds, round and rest; the session's total; saved with the sets as its description.
// - The timer: the set's name as the phase, "Round 1 of 2 · 1 of 3 overall", "Next: ..." before a new set
//   (and said in the phone's voice); "Go" and the bell to start a round, the clapper 10 seconds before
//   the end, "Stop" and the double bell at the end -- the last round's ends the workout, no rest after.
// - Finished: the sets in the review; "Use my last setup" brings the sets back.
// - Saved to the cloud with the sets (interval_sets), and without them on a database that hasn't the column
//   yet; loaded back with them.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
let failures = 0;
function check(label, ok, detail){
  if(!ok) failures++;
  console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`);
}
const wait = ms => new Promise(r=>setTimeout(r,ms));
const text = el => el ? el.textContent.replace(/\s+/g,' ').trim() : '';

// The app, with sounds and speech recorded and a clock that can be moved on (window.__warp(ms)).
function app(o = {}){
  const tones = [], spoken = [], inserts = [], updates = [];
  const dom = new JSDOM(html, {runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/', beforeParse(w){
    w.__ALTIRO_TEST_TODAY__ = '2026-09-18';
    if(o.lang) w.localStorage.setItem('altiro_lang', o.lang);
    const realNow = w.Date.now.bind(w.Date); let off = 0;
    w.Date.now = ()=> realNow() + off;
    w.__warp = ms=> { off += ms; };
    w.AudioContext = class {
      constructor(){ this.currentTime = 0; this.destination = {}; this.state = 'running'; }
      createOscillator(){ const osc = {type:'sine', frequency:{value:0}, connect(){}, stop(){}, start(){ tones.push({f: osc.frequency.value, type: osc.type, at: w.Date.now()}); }}; return osc; }
      createGain(){ return {gain:{setValueAtTime(){}, exponentialRampToValueAtTime(){}}, connect(){}}; }
      resume(){}
    };
    w.SpeechSynthesisUtterance = class { constructor(t){ this.text = t; } };
    w.speechSynthesis = {cancel(){}, getVoices(){ return []; }, speak(u){ spoken.push({text: u.text, lang: u.lang}); }};
    if(o.cloud){
      // Signed in; the database records saves, and (o.noSetsColumn) refuses the new columns.
      const user = {id:'u1', email:'a@example.com', created_at:'2025-01-01T00:00:00Z', email_confirmed_at:'2025-01-01T00:00:00Z', user_metadata:{}, app_metadata:{provider:'email'}};
      const missing = row => o.noSetsColumn && row && ('interval_sets' in row || 'planned_interval_sets' in row);
      const from = table => {
        let op = 'select', payload = null, cols = '';
        const res = ()=>{
          if(op==='insert'){
            if(table==='planned_workouts'){ inserts.push(JSON.parse(JSON.stringify(payload))); return missing(payload) ? {data:null, error:{message:'column "interval_sets" does not exist'}} : {data:{id:'pw'+inserts.length}, error:null}; }
            return {data:{id:'r1', log_date:'2026-09-18'}, error:null};
          }
          if(op==='update'){ if(table==='workout_logs') updates.push(JSON.parse(JSON.stringify(payload))); return missing(payload) ? {data:null, error:{message:'missing column'}} : {data:null, error:null}; }
          if(table==='planned_workouts' && o.loadRows){
            if(/interval_sets/.test(cols) && o.noSetsColumn) return {data:null, error:{message:'column does not exist'}};
            return {data: o.loadRows, error:null};
          }
          if(table==='workout_logs' && op==='select' && o.loadLogs && /planned_type/.test(cols)){
            if(/planned_interval_sets/.test(cols) && o.noSetsColumn) return {data:null, error:{message:'column does not exist'}};
            return {data: o.loadLogs, error:null};
          }
          if(table==='workout_logs' && op==='select') return {data: [], error:null};
          return {data: null, error:null};
        };
        const chain = new Proxy({}, {get:(t, k)=>{
          if(k==='then') return (ok, bad)=> Promise.resolve(res()).then(ok, bad);
          if(k==='insert') return p=>{ op = 'insert'; payload = p; return chain; };
          if(k==='update') return p=>{ op = 'update'; payload = p; return chain; };
          if(k==='upsert') return p=>{ op = 'upsert'; payload = p; return chain; };
          if(k==='delete') return ()=>{ op = 'delete'; return chain; };
          if(k==='select') return c=>{ if(op==='select') cols = c || ''; return chain; };
          return ()=> chain;
        }});
        return chain;
      };
      w.supabase = {createClient: ()=>({
        auth: {async getSession(){ return {data:{session:{user}}}; }, onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async signOut(){ return {error:null}; }},
        from, async rpc(){ return {data:null, error:{message:"?"}}; }, functions:{async invoke(){ return {data:{connected:false}, error:null}; }},
      })};
    }
  }});
  const w = dom.window, doc = w.document;
  const go = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
  return {dom, w, doc, go, tones, spoken, inserts, updates};
}
const bells = (tones, from) => tones.filter(t=> t.f===1200 && t.at>=from).length;
const clacks = (tones, from) => tones.filter(t=> t.f===1900 && t.type==='triangle' && t.at>=from).length;
// Create Workout -> Round timer: Shadow boxing 2 x 0:20 (rest 0:05), then Heavy bag 1 x 0:20 (rest 0:05).
async function planRounds(a, name){
  const {doc, w} = a;
  a.go('home'); await wait(30);
  doc.getElementById('addTodayWorkoutBtn').click(); await wait(30);
  doc.getElementById('manualNameInput').value = name || 'Boxing';
  [...doc.querySelectorAll('#manualTypeRow .type-btn')].find(b=> b.dataset.type==='interval').click(); await wait(20);
  doc.getElementById('createRoundSetName0').value = 'Shadow boxing';
  doc.getElementById('createRoundsInput').value = '2';
  doc.getElementById('createWorkDurationInput').value = '0:20';
  doc.getElementById('createRestDurationInput').value = '0:05';
  doc.getElementById('addRoundSetBtn').click(); await wait(20);
  const set2 = doc.querySelector('#createMoreRoundSets .round-set');
  set2.querySelector('[data-rs="name"]').value = 'Heavy bag';
  set2.querySelector('[data-rs="rounds"]').value = '1';
  set2.querySelector('[data-rs="work"]').value = '0:20';
  set2.querySelector('[data-rs="rest"]').value = '0:05';
  set2.querySelector('[data-rs="rounds"]').dispatchEvent(new w.Event('input', {bubbles:true}));
  await wait(20);
}

(async () => {
  // ---- Typing the times on the number keypad: the colon goes in by itself, and adding a set keeps them ----
  {
    const a = await (async()=>{ const x = app(); await wait(900); return x; })();
    const {doc, w} = a;
    a.go('home'); await wait(30);
    doc.getElementById('addTodayWorkoutBtn').click(); await wait(30);
    [...doc.querySelectorAll('#manualTypeRow .type-btn')].find(b=> b.dataset.type==='interval').click(); await wait(20);
    const work = doc.getElementById('createWorkDurationInput'), rest = doc.getElementById('createRestDurationInput');
    const typeKeys = (el, keys) => { for(const k of keys){ el.value = el.value + k; el.dispatchEvent(new w.Event('input', {bubbles:true})); } };
    check('The time boxes open the number keypad', work.getAttribute('inputmode')==='numeric' && rest.getAttribute('inputmode')==='numeric');
    typeKeys(work, '230');
    check('Typing 2, 3, 0 shows "2:30"', work.value==='2:30', work.value);
    typeKeys(rest, '45');
    check('Typing 4, 5 shows "0:45"', rest.value==='0:45', rest.value);
    work.value = work.value.slice(0, -1); work.dispatchEvent(new w.Event('input', {bubbles:true}));
    check('Deleting goes back a digit ("2:30" -> "0:23")', work.value==='0:23', work.value);
    typeKeys(work, '0');
    const rounds = doc.getElementById('createRoundsInput');
    rounds.value = '2'; rounds.dispatchEvent(new w.Event('input', {bubbles:true}));
    doc.getElementById('addRoundSetBtn').click(); await wait(20);
    check('Adding a set keeps what was typed (2 rounds, 2:30 work, 0:45 rest)', rounds.value==='2' && work.value==='2:30' && rest.value==='0:45', [rounds.value, work.value, rest.value].join(' '));
    const set2 = doc.querySelector('#createMoreRoundSets .round-set');
    check('...and the new set starts from the last one\'s times', set2.querySelector('[data-rs="work"]').value==='2:30' && set2.querySelector('[data-rs="rest"]').value==='0:45');
    typeKeys((()=>{ const el = set2.querySelector('[data-rs="work"]'); el.value = ''; return el; })(), '300');
    doc.getElementById('addRoundSetBtn').click(); await wait(20);
    const sets = [...doc.querySelectorAll('#createMoreRoundSets .round-set')];
    check('Adding another keeps the second set\'s typed time too (3:00)', sets.length===2 && sets[0].querySelector('[data-rs="work"]').value==='3:00' && work.value==='2:30', sets.map(x=> x.querySelector('[data-rs="work"]').value).join(','));
    // Typed the old way, or with too many seconds: still read, never swapped for 3:00 / 1:00.
    rest.value = '1:30'; rest.dispatchEvent(new w.Event('input', {bubbles:true}));
    check('"1:30" typed with the colon still works', rest.value==='1:30', rest.value);
    rest.value = '90'; rest.dispatchEvent(new w.Event('change', {bubbles:true}));
    check('"90" (seconds) is tidied to "1:30" when the box is left', rest.value==='1:30', rest.value);
    rest.value = ''; typeKeys(rest, '0');
    check('Typing 0 means no rest: "0:00"', rest.value==='0:00', rest.value);
    rest.value = '0:0'; rest.dispatchEvent(new w.InputEvent('input', {bubbles:true, inputType:'deleteContentBackward'}));
    check('...and deleting from "0:00" empties the box', rest.value==='', rest.value);
    rest.value = '1:30';
    doc.querySelector('[data-rs-up="1"]').click(); await wait(20);
    check('Moving a set keeps every time as typed', doc.getElementById('createWorkDurationInput').value==='3:00' && doc.querySelector('#createMoreRoundSets [data-rs="work"]').value==='2:30', doc.getElementById('createWorkDurationInput').value);
    a.dom.window.close();
  }
  // ---- Setting it up ----
  {
    const a = await (async()=>{ const x = app(); await wait(900); return x; })();
    const {doc} = a;
    await planRounds(a);
    check('Round timer: the first set has a name, "+ Add another set of rounds" adds "Set 2"', /Set 2/.test(text(doc.getElementById('createMoreRoundSets')))
      && text(doc.getElementById('addRoundSetBtn'))==='+ Add another set of rounds' && /Set 1/.test(text(doc.getElementById('roundSet1Label'))));
    check('...and the session\'s total: "3 rounds · about 1 min in all"', /^3 rounds · about .*in all$/.test(text(doc.getElementById('roundSetsTotal'))), text(doc.getElementById('roundSetsTotal')));
    // Move the heavy bag up, then back down.
    doc.querySelector('[data-rs-up="1"]').click(); await wait(20);
    check('"Move up" swaps it with the set before', doc.getElementById('createRoundSetName0').value==='Heavy bag' && doc.querySelector('#createMoreRoundSets [data-rs="name"]').value==='Shadow boxing');
    doc.querySelector('[data-rs-up="1"]').click(); await wait(20);
    doc.getElementById('saveManualEntry').click(); await wait(60);
    a.go('home'); await wait(40);
    check('Saved: described by its sets, "Shadow boxing 2 · Heavy bag 1"', /Shadow boxing 2 · Heavy bag 1/.test(text(doc.getElementById('screen-home'))), text(doc.getElementById('sessionCard')).slice(0, 200));

    // ---- The timer ----
    doc.getElementById('recordBtn').click(); await wait(40);
    check('Timer: no steppers for several sets, "Next: Shadow boxing", and no "Say the next set\'s name" button', doc.getElementById('timerConfigRow').style.display==='none'
      && text(doc.getElementById('timerNextLabel'))==='Next: Shadow boxing' && !doc.getElementById('timerAnnounceRow') && !doc.getElementById('timerAnnounceToggle'), text(doc.getElementById('timerNextLabel')));
    doc.getElementById('timerStartPauseBtn').click(); await wait(60);
    a.w.__warp(5000); await wait(300);
    const go1 = a.w.Date.now() - 400;
    check('Round 1: "Shadow boxing", "Round 1 of 2 · 1 of 3 overall", with "Go" and the bell', text(doc.getElementById('timerPhaseLabel'))==='Shadow boxing'
      && text(doc.getElementById('timerRoundLabel'))==='Round 1 of 2 · 1 of 3 overall' && a.spoken.some(s=> s.text==='Go') && bells(a.tones, go1)>=1,
      `${text(doc.getElementById('timerPhaseLabel'))} | ${text(doc.getElementById('timerRoundLabel'))} | ${JSON.stringify(a.spoken.map(s=>s.text))}`);
    const t10 = a.w.Date.now();
    a.w.__warp(10200); await wait(300);
    // (Its three taps are 130 ms apart in real time: on a busy machine the last can come a little later.)
    for(let i=0; i<12 && clacks(a.tones, t10)<3; i++) await wait(100);
    check('10 seconds left: the clapper (three quick taps)', clacks(a.tones, t10)===3, clacks(a.tones, t10));
    const tEnd = a.w.Date.now();
    a.w.__warp(10000); await wait(600);
    check('End of the round: "Stop" and the double bell, then rest', a.spoken.filter(s=> s.text==='Stop').length===1 && bells(a.tones, tEnd)===2 && text(doc.getElementById('timerPhaseLabel'))==='Rest',
      `${JSON.stringify(a.spoken.map(s=>s.text))} bells:${bells(a.tones, tEnd)} ${text(doc.getElementById('timerPhaseLabel'))}`);
    check('...the same set next: no "Next" line', text(doc.getElementById('timerNextLabel'))==='');
    a.w.__warp(5000); await wait(300);
    check('Round 2 of the set: "Round 2 of 2 · 2 of 3 overall"', text(doc.getElementById('timerRoundLabel'))==='Round 2 of 2 · 2 of 3 overall', text(doc.getElementById('timerRoundLabel')));
    a.w.__warp(20000); await wait(300);
    check('Before the heavy bag: "Next: Heavy bag" on screen', text(doc.getElementById('timerNextLabel'))==='Next: Heavy bag', text(doc.getElementById('timerNextLabel')));
    await wait(1600);
    check('...shown only: the next set\'s name isn\'t spoken (no "Say the next set\'s name" any more)', !a.spoken.some(s=> /Heavy bag/.test(s.text)), JSON.stringify(a.spoken));
    a.w.__warp(5000); await wait(300);
    check('The heavy bag: "Heavy bag", "Round 1 of 1 · 3 of 3 overall"', text(doc.getElementById('timerPhaseLabel'))==='Heavy bag' && text(doc.getElementById('timerRoundLabel'))==='Round 1 of 1 · 3 of 3 overall');
    const tLast = a.w.Date.now();
    a.w.__warp(20000); await wait(600);
    check('The last round\'s bell ends it (no rest after): complete, with Finish', !doc.getElementById('timerFinishBtn').hidden && bells(a.tones, tLast)===2, `${text(doc.getElementById('timerPhaseLabel'))} bells:${bells(a.tones, tLast)}`);
    doc.getElementById('timerFinishBtn').click(); await wait(300);
    const review = text(doc.getElementById('screen-review') || doc.body);
    check('The review: 3 rounds and the sets, "Shadow boxing 2 · Heavy bag 1"', /Shadow boxing 2 · Heavy bag 1/.test(review), review.slice(0, 300));

    // ---- Use my last setup ----
    a.go('home'); await wait(30);
    doc.getElementById('addTodayWorkoutBtn').click(); await wait(30);
    [...doc.querySelectorAll('#manualTypeRow .type-btn')].find(b=> b.dataset.type==='interval').click(); await wait(20);
    check('Next time: "Use my last setup" is offered, and the form starts empty', !doc.getElementById('useLastRoundsBtn').hidden && doc.getElementById('createRoundSetName0').value==='' && !doc.querySelector('#createMoreRoundSets .round-set'));
    doc.getElementById('useLastRoundsBtn').click(); await wait(20);
    check('...tapped: the sets are back', doc.getElementById('createRoundSetName0').value==='Shadow boxing' && doc.querySelector('#createMoreRoundSets [data-rs="name"]').value==='Heavy bag'
      && doc.getElementById('createWorkDurationInput').value==='0:20');
    a.dom.window.close();
  }

  // ---- Spanish ----
  {
    const a = app({lang:'es'}); await wait(900);
    await planRounds(a, 'Boxeo');
    check('In Spanish: "+ Añadir otro bloque de rondas", "Bloque 2"', /Añadir otro bloque de rondas/.test(text(a.doc.getElementById('addRoundSetBtn'))) && /Bloque 2/.test(text(a.doc.getElementById('createMoreRoundSets'))));
    a.doc.getElementById('saveManualEntry').click(); await wait(60);
    a.go('home'); await wait(40);
    a.doc.getElementById('recordBtn').click(); await wait(40);
    check('...the timer: "Sigue: Shadow boxing"', text(a.doc.getElementById('timerNextLabel'))==='Sigue: Shadow boxing', text(a.doc.getElementById('timerNextLabel')));
    a.dom.window.close();
  }

  // ---- Saved to the cloud, and loaded back ----
  for(const noSetsColumn of [false, true]){
    const a = app({cloud:true, noSetsColumn}); await wait(1500);
    await planRounds(a, 'Boxing');
    a.doc.getElementById('saveManualEntry').click(); await wait(400);
    const withSets = a.inserts.find(r=> Array.isArray(r.interval_sets)), plain = a.inserts.find(r=> r.session_type==='interval' && !('interval_sets' in r));
    const logSets = a.updates.find(u=> Array.isArray(u.planned_interval_sets));
    const saved = withSets || logSets;
    if(!noSetsColumn){
      check('Saved with its sets, and the total rounds and first set\'s times for older app versions', !!saved
        && JSON.stringify((saved.interval_sets || saved.planned_interval_sets).map(st=> st.name))==='["Shadow boxing","Heavy bag"]'
        && (saved.interval_rounds===3 || saved.planned_interval_rounds===3), JSON.stringify(a.inserts.concat(a.updates)).slice(0, 400));
    } else {
      check('A database without the new column: saved again without the sets (nothing lost)', (!!withSets && !!plain) || (!!logSets && a.updates.some(u=> u.planned_type==='interval' && !('planned_interval_sets' in u))),
        JSON.stringify(a.inserts.concat(a.updates)).slice(0, 400));
    }
    a.dom.window.close();
  }
  {
    const sets = [{name:'Shadow boxing', rounds:2, workSec:180, restSec:60}, {name:'Jump rope', rounds:3, workSec:120, restSec:30}];
    // (Today's own workout, kept on workout_logs.)
    const a = app({cloud:true, loadLogs:[{id:'r1', log_date:'2026-09-18', completed_override:null, planned_type:'interval', planned_title:'Boxing', planned_detail:'',
      planned_interval_rounds:5, planned_interval_work_sec:180, planned_interval_rest_sec:60, planned_interval_sets: sets, manual_entries:[]}]});
    await wait(1800);
    a.go('home'); await wait(40);
    const home = text(a.doc.getElementById('screen-home'));
    a.doc.getElementById('recordBtn').click(); await wait(80);
    const timerOpen = !a.doc.getElementById('intervalTimerOverlay').hidden;
    check('Loaded back from the cloud: the workout keeps its sets (its timer says "Next: Shadow boxing")', /Boxing/.test(home) && timerOpen
      && text(a.doc.getElementById('timerNextLabel'))==='Next: Shadow boxing', `${timerOpen} | ${text(a.doc.getElementById('timerNextLabel'))} | ${home.slice(0, 160)}`);
    a.dom.window.close();
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
