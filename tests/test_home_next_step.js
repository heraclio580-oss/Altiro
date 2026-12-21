const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Home always offers a next step: a rest day has a 10-minute stretch (saved, but never counted), a walk or
// something else to log; after a missed workout it asks what to do with it -- today, another day, or skip --
// and what's chosen is saved to the account. The finish screen compares each lift with last time and wraps up
// in one box: recover, the next workout, the streak and the next badge.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const wait = ms => new Promise(r=>setTimeout(r,ms));
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }

const ex = (name, sets, more)=> ({key:name, name, weight: Math.max(...sets.map(s=>s[0])), reps: sets[0][1], sets: sets.map(([weight, reps])=>({weight, reps})), ...more});
// Tuesday Sep 15 2026 unless told otherwise. days: {date: [type, title, detail, more]}
function makeBackend(days, extras = []){
  let n = 1;
  const db = { profiles: [{id:'u1', full_name:'Sam', goal:'mix', level:'intermediate', training_days:[0,2,4], focus_ratio:2, intensity_idx:1, plan_start:'2026-08-31', plan_start_date:'2026-08-31', weight_unit:'lb', equipment:'gym', weekly_miles:12}],
    workout_logs: Object.entries(days).map(([log_date, [t, title, detail, more]])=> ({id:'l'+(n++), user_id:'u1', log_date, completed_override:null, planned_type:t, planned_title:title, planned_detail:detail||'', ...more})),
    planned_workouts: extras.map(x=> ({id:'x'+(n++), user_id:'u1', completed:false, performance:null, ...x})) };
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
  return {db, day: d=> db.workout_logs.find(r=> r.log_date===d), createClient: ()=> ({
    auth: { async getSession(){ return {data:{session:{user}}}; }, onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async signOut(){ return {}; } },
    from, async rpc(){ return {data:null, error:null}; }, functions: { async invoke(){ return {data:{connected:false}, error:null}; } } })};
}
async function open(backend, today, opts = {}){
  const dom = new JSDOM(html, { runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/', beforeParse(w){
    w.supabase = {createClient: ()=> backend.createClient()};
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
const rest = ['rest', 'Rest Day', ''], ran = ['run', 'Easy Run', '3 mi', {actual_run_distance:3, completed_override:true}];

(async () => {
  // ---- a rest day ----
  const b1 = makeBackend({'2026-09-07': ran, '2026-09-09': ran, '2026-09-14': ran, '2026-09-15': rest, '2026-09-16': ['strength', 'Leg Day', '45 min · Heavy']});
  let a = await open(b1);
  check('Rest day: a 10-minute stretch to start, a walk, or something else', a.text('recordBtn')==='Start a 10-min stretch' && a.$('recordBtn').classList.contains('calm') && !a.$('thRow').hidden && a.text('thAltA')==='Go for a walk' && a.text('thAltB')==='Log something else', a.text('todayHero'));
  check('...and tomorrow\'s workout, by name and length', a.text('thNext')==='Next up · TomorrowLeg Day · 45 min', a.text('thNext'));
  a.$('thNext').querySelector('button').click(); await wait(40);
  check('...tapped, it opens that day', !a.$('dayDetailOverlay').hidden && /Wednesday/.test(a.text('dayDetailTitle')), a.text('dayDetailTitle'));
  a.$('closeDayDetail').click(); await wait(20);
  a.$('thAltB').click(); await wait(40);
  check('Log something else: the add-workout sheet, for today', !a.$('manualEntryOverlay').hidden);
  a.$('manualEntryOverlay').hidden = true;
  const ringBefore = a.text('thRing'), streakBefore = a.text('streakChip');
  a.$('recordBtn').click(); await wait(80);
  check('The stretch opens to follow', !a.$('logPerfOverlay').hidden && a.$('logPerfExercisesList').children.length>=3);
  a.$('closeLogPerf').click(); await wait(40);
  check('...closed part-way: Resume, by its name', /^Resume Workout/i.test(a.text('recordBtn')) && a.text('thTitle')==='Mobility & Stretch', a.text('todayHero'));
  a.$('recordBtn').click(); await wait(260);
  a.$('saveLogPerf').click(); await wait(80);
  check('Finished: says it\'s saved but not counted, with nothing to rate', /doesn't count toward your weekly workouts or streak/.test(a.text('summaryStreakSub')) && a.$('summaryReviewCard').hidden && a.$('summaryRecovery').hidden, a.text('summaryWrap'));
  await a.go('home');
  check('...Home: still a rest day, the stretch noted, no button for another', a.$('todayHero').classList.contains('rest') && /stretch done/.test(a.text('thSub')) && a.$('recordBtn').classList.contains('disabled') && a.text('thAltA')==='Go for a walk', a.text('todayHero'));
  check('...the week and the streak haven\'t moved', a.text('thRing')===ringBefore && a.text('streakChip')===streakBefore, `${ringBefore} -> ${a.text('thRing')} | ${streakBefore} -> ${a.text('streakChip')}`);
  check('...but it\'s listed today, done', /Mobility & Stretch/.test(a.text('homeAlsoToday')) && /Completed/.test(a.text('homeAlsoToday')), a.text('homeAlsoToday'));
  await wait(80);
  check('...and saved to the account', b1.db.planned_workouts.length===1 && b1.db.planned_workouts[0].completed===true && b1.db.planned_workouts[0].title==='Mobility & Stretch', JSON.stringify(b1.db.planned_workouts));
  await a.go('settings'); [...a.doc.querySelectorAll('.lang-btn')].find(b=> b.dataset.lang==='es').click(); await wait(20);
  a = await open(b1, '2026-09-15', {store: {altiro_lang: 'es'}});
  check('Signed in again, in Spanish: the same, translated', /Movilidad y estiramiento/.test(a.text('homeAlsoToday')) && a.$('todayHero').classList.contains('rest') && a.text('thRing')===ringBefore.replace('this week', 'esta semana') && a.text('thAltA')==='Salir a caminar', a.text('todayHero')+' | '+a.text('homeAlsoToday'));
  // Let go: nothing left behind.
  const b1b = makeBackend({'2026-09-14': ran, '2026-09-15': rest});
  a = await open(b1b);
  a.$('recordBtn').click(); await wait(80);
  a.$('discardWorkoutBtn').click(); await wait(20); a.$('discardWorkoutYes').click(); await wait(80);
  check('A stretch discarded leaves nothing on the day', b1b.db.planned_workouts.length===0 && a.text('recordBtn')==='Start a 10-min stretch' && a.$('homeAlsoToday').hidden, JSON.stringify(b1b.db.planned_workouts));

  // ---- yesterday's workout missed, a rest day today ----
  const missedDays = ()=> ({'2026-09-07': ran, '2026-09-09': ran, '2026-09-11': ran, '2026-09-14': ['run', 'Easy Run', '3 mi'], '2026-09-15': rest, '2026-09-16': ['strength', 'Leg Day', '45 min'], '2026-09-17': rest, '2026-09-18': ['run', 'Tempo Run', '4 mi'], '2026-09-19': rest, '2026-09-20': rest});
  const b2 = makeBackend(missedDays());
  a = await open(b2);
  check('Missed yesterday: Home asks about it, kindly', a.text('thEyebrow')==="Yesterday's workout" && a.text('thTitle')==='Still want your Easy Run?' && a.text('homeGreeting')==='Pick up where you left off.' && a.text('recordBtn')==='Do it today' && a.text('thAltA')==='Pick another day' && a.text('thAltB')==='Skip it', a.text('todayHero'));
  a.$('recordBtn').click(); await wait(120);
  check('Do it today: it\'s today\'s workout, ready to start', a.text('recordBtn')==='Start Workout' && a.text('thTitle')==='Time to run.' && a.text('toastMsg')==='Easy Run is on for today' && !a.$('toastUndo').hidden, a.text('todayHero')+' | '+a.text('toast'));
  check('...saved: today has it, yesterday is a rest day', b2.day('2026-09-15').planned_title==='Easy Run' && b2.day('2026-09-14').planned_type==='rest', JSON.stringify([b2.day('2026-09-15'), b2.day('2026-09-14')]));
  const again = await open(b2);
  check('...still so after signing in again (it used to come undone)', again.text('thTitle')==='Time to run.' && again.text('recordBtn')==='Start Workout' && again.$('thMissed').hidden, again.text('todayHero'));
  a.$('toastUndo').click(); await wait(120);
  check('Undo puts it back, and asks again', a.text('thTitle')==='Still want your Easy Run?' && b2.day('2026-09-14').planned_title==='Easy Run' && b2.day('2026-09-15').planned_type==='rest', a.text('todayHero'));
  a.$('thAltA').click(); await wait(20);
  const chips = [...a.$('thPick').querySelectorAll('[data-move-target]')];
  check('Pick another day: the open days ahead only', !a.$('thPick').hidden && chips.slice(0, 3).map(c=> c.dataset.moveTarget).join()==='2026-09-17,2026-09-19,2026-09-20' && !chips.some(c=> ['2026-09-16','2026-09-18'].includes(c.dataset.moveTarget)), a.text('thPick'));
  chips[0].click(); await wait(120);
  check('...moved there and saved; today is a rest day again', b2.day('2026-09-17').planned_title==='Easy Run' && a.text('toastMsg')==='Easy Run moved to Thursday' && a.text('recordBtn')==='Start a 10-min stretch', a.text('toast')+' | '+a.text('todayHero'));
  const b3 = makeBackend({...missedDays(), '2026-09-13': ['run', 'Long Run', '6 mi', {completed_override:false}]});
  a = await open(b3);
  a.$('thAltB').click(); await wait(120);
  check('Skip it: a rest day again, saved as skipped -- and an older miss isn\'t asked about next', a.text('recordBtn')==='Start a 10-min stretch' && b3.day('2026-09-14').missed_reason==='skipped', a.text('todayHero'));
  await a.go('week');
  check('...the Plan says Skipped', /Skipped/.test(a.$('screen-week').textContent));
  a = await open(b3);
  check('...and it isn\'t asked again after signing in', a.text('recordBtn')==='Start a 10-min stretch', a.text('todayHero'));

  // ---- today has a workout of its own ----
  const b4 = makeBackend({...missedDays(), '2026-09-15': ['strength', 'Push Day', '40 min']});
  a = await open(b4);
  check('A workout today: that stays the button, the missed one is a line under it', a.text('recordBtn')==='Start Workout' && a.text('thTitle')==='Time to lift.' && /^Monday's Easy Run is still open\. Move or skip it$/.test(a.text('thMissed')) && a.$('thRow').hidden, a.text('todayHero'));
  a.$('thMissed').click(); await wait(20);
  check('...tapped: the open days, or skip', a.$('thPick').querySelectorAll('[data-move-target]').length>=2 && !!a.$('thPick').querySelector('[data-skip-missed]'), a.text('thPick'));
  a.$('thPick').querySelector('[data-skip-missed]').click(); await wait(80);
  check('...skipped: the line goes, today\'s workout stays', a.$('thMissed').hidden && a.text('thTitle')==='Time to lift.' && b4.day('2026-09-14').missed_reason==='skipped');
  // Done something since, or it was days ago: nothing asked.
  a = await open(makeBackend({'2026-09-11': ['run', 'Easy Run', '3 mi'], '2026-09-12': rest, '2026-09-13': rest, '2026-09-14': ran, '2026-09-15': rest}));
  check('A workout done since: the older miss isn\'t brought up', a.text('recordBtn')==='Start a 10-min stretch', a.text('todayHero'));

  // ---- Day Detail: Shift Rest of Week, from a day missed last week (it used to do nothing but fail) ----
  const b5 = makeBackend({...missedDays(), '2026-09-14': rest, '2026-09-13': ['run', 'Long Run', '6 mi', {completed_override:false}]});
  a = await open(b5);
  await a.go('calendar'); a.doc.querySelector('.mo-cell[data-date="2026-09-13"]').click(); await wait(40);
  a.$('ddShiftBtn').click(); await wait(200);
  check('Shift Rest of Week works from last week too, and is saved', b5.day('2026-09-15').planned_title==='Long Run' && b5.day('2026-09-13').planned_type==='rest' && b5.day('2026-09-17').planned_title==='Leg Day', JSON.stringify(b5.db.workout_logs.filter(r=> r.log_date>='2026-09-13').map(r=> r.log_date+' '+r.planned_title)));

  // ---- the finish screen ----
  const LIFTS = [['Bench Press', 140, 8], ['Goblet Squat', 50, 12], ['Bent-Over Row', 95, 10], ['Bicep Curl', 25, 10], ['Pull-Up', 0, 8]];
  const perf = list=> ({time: 40, exercises: list});
  const before = perf([ex('Bench Press', [[135,8],[135,8],[135,8]]), ex('Goblet Squat', [[50,10],[50,12],[50,12]]), ex('Bent-Over Row', [[95,10],[95,10],[95,10]]), ex('Bicep Curl', [[30,10],[30,10],[30,10]])]);
  const now = perf([ex('Bench Press', [[140,8],[140,8],[140,8]]), ex('Goblet Squat', [[50,12],[50,12],[50,12]]), ex('Bent-Over Row', [[95,10],[95,10],[95,10]]), ex('Bicep Curl', [[25,10],[25,10],[25,10]]), {key:'Pull-Up', name:'Pull-Up', bodyweight:true, setCount:3, reps:8, prescription:'3 x 8'}]);
  const own = LIFTS.map(([name, , reps])=> ({key:name, name, sets:3, reps}));
  const b6 = makeBackend({'2026-09-08': ['strength', 'My Lift', '40 min', {completed_override:true, planned_exercises: own, performance: before}], '2026-09-10': ran,
    '2026-09-15': ['strength', 'My Lift', '40 min', {completed_override:true, planned_exercises: own, performance: now}], '2026-09-16': rest, '2026-09-17': ['run', 'Long Run', '6 mi · Easy pace']});
  a = await open(b6, null, {push: true});
  a.$('sessionDescTap').click(); await wait(80);
  const chg = ()=> [...a.doc.querySelectorAll('#summaryExercisesList .se-row')].map(r=>{ const c = r.querySelector('.chg'); return r.querySelector('.se-name').textContent+': '+(c ? c.textContent+(c.classList.contains('up') ? ' (up)' : '') : '-'); }).join(' | ');
  check('Compared with last time, lift by lift', chg()==='Bench Press: ↑ 5 lb (up) | Goblet Squat: ↑ 2 reps (up) | Bent-Over Row: Same | Bicep Curl: ↓ 5 lb | Pull-Up: -', chg());
  check('...with the day it was, and the sets in words', /^Compared with last timeTuesday, Sep 8/.test(a.text('summaryExercisesList')) && /3 × 8 at 140 lb/.test(a.text('summaryExercisesList')), a.text('summaryExercisesList'));
  check('...and the change in total volume', /↓ 50 lb|↑ \d+ lb/.test(a.text('summaryStats')), a.text('summaryStats'));
  check('Looking back at a done workout: no "what\'s next"', a.$('summaryNext').hidden && a.text('summaryWrapTitle')==='');
  // Finished just now: the wrap-up, in one box.
  const b7 = makeBackend({'2026-09-08': ['strength', 'My Lift', '40 min', {completed_override:true, planned_exercises: own, performance: before}], '2026-09-10': ran, '2026-09-14': ran,
    '2026-09-15': ['strength', 'My Lift', '40 min', {planned_exercises: own}], '2026-09-16': rest, '2026-09-17': ['run', 'Long Run', '6 mi · Easy pace']});
  a = await open(b7, null, {push: true});
  a.$('recordBtn').click(); await wait(420); a.$('saveLogPerf').click(); await wait(120);
  check('Finished: one box -- well done, recover, what\'s next, the streak', a.text('summaryWrapTitle')==="Great job. Here's what's next." && a.text('summaryRecoveryTitle')==='Rest and recover' && /Long Run · 6 mi ?Next up · Thursday/.test(a.text('summaryNext')) && a.text('summaryStreakVal')==='2-week streak. Keep it up!', a.text('summaryWrap'));
  check('...how far the next badge is', a.text('summaryStreakSub')==='6 more workouts to your 10-workout badge.' && a.$('summaryBadgeBar').firstElementChild.style.width==='40%', a.text('summaryStreakSub')+' '+a.$('summaryBadgeBar').firstElementChild.style.width);
  check('...all of it inside the one box', ['summaryRecovery','summaryNext','summaryStreak'].every(id=> a.$(id).parentElement===a.$('summaryWrap')));
  a.$('summaryRecoveryHead').click(); await wait(20);
  check('Recovery tips open with a tap', !a.$('summaryRecoveryList').hidden && a.$('summaryRecoveryHead').getAttribute('aria-expanded')==='true' && a.$('summaryRecoveryList').children.length===3);
  check('Reminders off: Remind me is offered', !!a.$('summaryRemindBtn') && a.text('summaryRemindBtn')==='Remind me');
  a.$('summaryRemindBtn').click(); await wait(80);
  check('...tapped, it asks the browser', a.w.asked===1);
  a = await open(makeBackend({'2026-09-14': ran, '2026-09-15': ['strength', 'My Lift', '40 min', {planned_exercises: own}]}));
  a.$('recordBtn').click(); await wait(420); a.$('saveLogPerf').click(); await wait(120);
  check('The first time a workout is done: the plain list, nothing to compare', !/Compared/.test(a.text('summaryExercisesList')) && a.$('summaryExercisesList').querySelectorAll('.se-row').length===5 && !a.doc.querySelector('.chg'), a.text('summaryExercisesList'));
  check('...and no Remind me where reminders can\'t be turned on', !a.$('summaryRemindBtn'));

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
