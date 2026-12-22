const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Today's workout when the plan changes: Today, Plan, Calendar and the week's count all say the same.
// - Saved, then marked not done, then a plan with today off: it used to stay on Plan, Calendar and in the
//   count ("0/6") while Today said Rest Day. Now it's gone from all of them; its numbers stay saved.
// - Done: it used to vanish from Today ("Rest Day") and show only on the others. Now it stays, done.
// - Marked done with nothing logged: saved as that day's workout, so it's still there after a reload.
// - "Not done" switched on by mistake can be switched straight back. Days before Dec 21 stay as they were.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }

function makeBackend(o){
  const sent = [];
  function from(table){
    let op = 'select', payload = null;
    const filters = {};
    const api = {
      select(){ return api; }, eq(c, v){ filters[c] = v; return api; }, is(){ return api; }, order(){ return api; }, gte(){ return api; }, not(){ return api; }, in(){ return api; }, limit(){ return api; },
      insert(p){ op = 'insert'; payload = p; return api; }, delete(){ op = 'delete'; return api; }, update(p){ op = 'update'; payload = p; return api; }, upsert(p){ op = 'upsert'; payload = p; return api; },
      single(){ return api.maybeSingle(); },
      maybeSingle(){
        if(op!=='select') sent.push({table, op, payload, filters: {...filters}});
        if(table==='workout_logs'){
          const row = o.logs.find(r=> r.log_date===filters.log_date) || (filters.id && o.logs.find(r=> r.id===filters.id));
          return Promise.resolve({data: row || (op!=='select' ? {id: 'new-'+(filters.log_date || (payload && payload.log_date) || ''), log_date: filters.log_date || (payload && payload.log_date)} : null), error:null});
        }
        return Promise.resolve({data: table==='profiles' ? o.profile : null, error:null});
      },
      then(res, rej){
        if(op!=='select') sent.push({table, op, payload, filters: {...filters}});
        const data = op!=='select' ? null : table==='workout_logs' ? o.logs : [];
        return Promise.resolve({data, error:null}).then(res, rej);
      },
    };
    return api;
  }
  return { sent, createClient: () => ({
    auth: { onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async getSession(){ return {data:{session:{user:{id:'u1', email:'runner@example.com'}}}}; }, async signOut(){ return {error:null}; } },
    from,
  })};
}
// A stand-in for the canvas jsdom doesn't have: draws nothing, measures text, and makes a picture.
function fakeCanvas(w){
  const ctx = new Proxy({}, { get(t, k){
    if(k in t) return t[k];
    if(k==='measureText') return s=> ({width: String(s).length*8});
    if(k==='getImageData') return (x, y, ww, hh)=> ({data: new Uint8ClampedArray(4*ww*hh), width: ww, height: hh});
    if(k==='createImageData') return (ww, hh)=> ({data: new Uint8ClampedArray(4*ww*hh), width: ww, height: hh});
    return function(){ return ctx; };
  }, set(t, k, v){ t[k] = v; return true; } });
  w.HTMLCanvasElement.prototype.getContext = function(){ return ctx; };
  w.HTMLCanvasElement.prototype.toBlob = function(cb){ cb(new w.Blob(['x'], {type:'image/jpeg'})); };
  w.URL.createObjectURL = ()=> 'blob:fake'; w.URL.revokeObjectURL = ()=>{};
}
async function openApp(o){
  const backend = makeBackend(o);
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/',
    beforeParse(w){ w.supabase = { createClient: () => backend.createClient() }; w.__ALTIRO_TEST_TODAY__ = o.today; fakeCanvas(w); } });
  await wait(300);
  const w = dom.window, doc = w.document;
  for(const id of ['badgeOverlay', 'locPromptOverlay']) doc.getElementById(id).hidden = true;
  const go = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
  return {w, doc, go, backend};
}

const LIFT = {t:'strength', en:{title:'Full Body Strength', detail:'35 min · Legs focus'}, es:{title:'Fuerza de cuerpo completo', detail:'35 min'}};
const PERF = {time:35, exercises:[{key:'Goblet Squat', name:'Goblet Squat', sets:[{weight:40, reps:10}]}], session: LIFT};
const row = (date, over, perf, x)=> ({id:'w'+date, user_id:'u1', log_date:date, completed_override:over, performance:perf, manual_entries:[], ...x});
const prof = (days, x)=> ({id:'u1', goal:'mix', training_days:days, focus_ratio:1, intensity_idx:1, level:'intermediate', equipment:'gym', weekly_miles:20, plan_start:'2026-11-30', plan_start_date:'2026-11-30', ...x});
const OFF = [1,2,3,5,6], ON = [0,1,2,3,5,6], T = '2026-12-21';
const txt = e => e ? e.textContent.replace(/\s+/g, ' ').trim() : '';
function look({doc, go}, key, wk, day){
  go('week'); const plan = txt(doc.querySelector(`.plan-row[data-week-idx="${wk||0}"][data-day="${day||0}"]`));
  go('calendar'); const cell = doc.querySelector(`#screen-calendar .mo-cell[data-date="${key||T}"]`);
  go('home'); return {today: txt(doc.querySelector('#sessionCard .title')), plan, cal: txt(cell), cls: cell ? cell.className : '', count: txt(doc.getElementById('ovWorkoutsVal'))};
}
const J = JSON.stringify;
async function adjust(app, change){
  app.go('adjust'); await wait(20); change(app.doc); await wait(10);
  app.doc.getElementById('applyAdjust').click(); await wait(40);
}
const pickDate = date => doc => { [...doc.querySelectorAll('#adjStartChips .chip')].find(c=> c.textContent==='Pick a date').click(); doc.querySelector(`#adjStartCal [data-date="${date}"]`).click(); };

(async () => {
  let app = await openApp({today: T, logs: [row(T, false, PERF)], profile: prof(OFF)});
  let v = look(app);
  check('Not done, and today is off in the plan now: Today is a rest day', /^Rest Day/.test(v.today), J(v));
  check('...on Plan too', /Rest Day/.test(v.plan) && !/Full Body/.test(v.plan), J(v));
  check('...and on Calendar', !/Full Body/.test(v.cal), J(v));
  check('...and not in the count', v.count==='0/5', v.count);
  check('...its numbers are left on the account', !app.backend.sent.some(x=> x.payload && 'performance' in x.payload && x.payload.performance===null), J(app.backend.sent));

  for(const [name, over] of [['Done', true], ['Logged, no done mark', null]]){
    app = await openApp({today: T, logs: [row(T, over, PERF)], profile: prof(OFF)});
    v = look(app);
    check(`${name}: Today shows the workout`, /Full Body Strength/.test(v.today), J(v));
    check('...as Plan and Calendar do, done', /Full Body Strength/.test(v.plan) && /Full Body/.test(v.cal) && /done/.test(v.cls), J(v));
    check('...counted', v.count==='1/6', v.count);
  }
  // switched to not done by mistake, and back
  const tog = () => { app.doc.getElementById('homeMoreBtn').click(); app.doc.getElementById('homeCompleteToggle').click(); };
  tog(); await wait(20); v = look(app);
  check('Marked not done: still there to switch back', /Full Body/.test(v.today) && /Full Body/.test(v.plan) && v.count==='0/6', J(v));
  tog(); await wait(20); v = look(app);
  check('...and back to done', /Full Body/.test(v.today) && v.count==='1/6', J(v));

  // the whole way: a workout today, marked not done, then the plan starts over tomorrow
  app = await openApp({today: T, logs: [row(T, true, PERF, {})], profile: prof(ON)});
  tog(); await wait(20);
  await adjust(app, pickDate('2026-12-22')); v = look(app);
  check('Marked not done, then the plan starts over tomorrow: a rest day everywhere', /^Rest Day/.test(v.today) && /Rest Day/.test(v.plan) && !/Full Body|Run|Strides/.test(v.cal) && /^0\//.test(v.count), J(v));
  app = await openApp({today: T, logs: [row(T, true, PERF, {})], profile: prof(ON)});
  await adjust(app, pickDate('2026-12-22')); v = look(app);
  check('Done, then the plan starts over tomorrow: still there everywhere', /Full Body/.test(v.today) && /Full Body/.test(v.plan) && /Full Body/.test(v.cal) && /^1\//.test(v.count), J(v));

  // marked done, nothing logged
  app = await openApp({today: T, logs: [], profile: prof(ON)});
  const was = look(app).today.split(',')[0]; tog(); await wait(20);
  await adjust(app, pickDate('2026-12-22')); v = look(app);
  check('Marked done only, then the plan starts over: still there', v.today.startsWith(was) && v.plan.includes(was), J([was, v]));
  const up = app.backend.sent.filter(x=> x.table==='workout_logs' && x.payload && 'planned_title' in x.payload).pop();
  check('...and saved as the day\'s workout', up && up.payload.planned_title===was, J(up));
  app = await openApp({today: T, logs: [row(T, true, null, up ? up.payload : {})], profile: prof(ON, {plan_start:'2026-12-21', plan_start_date:'2026-12-22'})});
  v = look(app);
  check('...so it is there, done, the next time the app opens', v.today.startsWith(was) && v.plan.includes(was) && /^1\//.test(v.count), J(v));

  // another workout there now: the old one's numbers aren't offered as its own
  const RUN = {time:30, distance:3, session:{t:'run', en:{title:'Club Run', detail:'3 mi'}, es:{title:'Club Run', detail:'3 mi'}}};
  app = await openApp({today: T, logs: [row(T, false, RUN)], profile: prof(ON)});
  v = look(app);
  check('Not done, a different workout planned now: that one shows everywhere', !/Club Run/.test(J(v)) && !/Rest Day/.test(v.today), J(v));

  // the day after, and days before the change
  app = await openApp({today: '2026-12-22', logs: [row(T, false, PERF)], profile: prof(OFF)});
  v = look(app, T, 0, 0);
  check('The next day it is not a missed workout', !/Full Body/.test(v.cal) && !/miss/.test(v.cls), J(v));
  app = await openApp({today: T, logs: [row('2026-12-14', false, PERF)], profile: prof(OFF)});
  v = look(app, '2026-12-14');
  check('Days gone by before Dec 21 stay as they were', /Full Body/.test(v.cal), J(v));

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
