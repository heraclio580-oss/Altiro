const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Gym cardio machines -- a stair climber, an elliptical, a rowing machine -- as cardio, besides runs, walks,
// hikes and rides (a user asked for the stair climber):
// - Add workout: under Cardio, after Bike ride. Done: its time and its own number (floors; the elliptical's
//   distance, in km where the app is set to km; the rower's metres, with its pace per 500 m). Planned: done
//   later with the workout clock, like a lift, and its number on the save screen.
// - Its Summary shows those; none of it counts as running miles, or another activity's miles.
// - From Strava (StairStepper, Elliptical, VirtualRow) and Health Connect: filed as that machine.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
function makeBackend(opts){
  const db = {
    profiles: {u1: {id:'u1'}},
    workout_logs: {},
    manual_entries: {},
    strava_activities: {},
  };
  const invokes = [];
  let connected = !!opts.connected;
  let nextId = 1;
  const newId = () => 'id' + (nextId++);
  const addLog = (log_date, fields) => { const id = newId(); db.workout_logs[id] = {id, user_id:'u1', log_date, completed_override:null, ...fields}; return id; };
  const addStrava = (id, local_date, name, distance_m, moving_time_s, more) => {
    db.strava_activities[id] = {id, user_id:'u1', name, local_date, start_date: local_date+'T12:00:00Z', distance_m, moving_time_s, applied_at:null, ...(more || {})};
  };
  function from(table){
    let filters = [], op = 'select', payload = null, wantRows = false, cols = '';
    const matches = row => filters.every(([c,v,kind]) => kind==='is' ? row[c]==null : kind==='notnull' ? row[c]!=null : kind==='gte' ? row[c]>=v : row[c]===v);
    async function run(single){
      const rows = db[table];
      // (A database from before the best_efforts column: asking for it is an error.)
      if(opts.noBestsCol && table==='strava_activities' && /best_efforts/.test(cols)) return {data:null, error:{code:'42703', message:'column strava_activities.best_efforts does not exist'}};
      if(!rows) return {data: [], error:null}; // planned_workouts, progression_targets, personal_records, ...
      if(op==='insert'){
        const id = newId(); rows[id] = {id, ...payload};
        return {data: rows[id], error:null};
      }
      if(op==='delete'){ Object.values(rows).filter(matches).forEach(r=> delete rows[r.id]); return {data:null, error:null}; }
      if(op==='update'){
        const hit = Object.values(rows).filter(matches);
        hit.forEach(r => Object.assign(r, payload));
        return {data: wantRows ? hit.map(r=>({id:r.id})) : null, error:null};
      }
      const hit = Object.values(rows).filter(matches);
      if(single) return {data: hit[0] || null, error:null};
      if(table==='workout_logs'){
        return {data: hit.map(r => ({...r, manual_entries: Object.values(db.manual_entries).filter(e=>e.workout_log_id===r.id)})), error:null};
      }
      return {data: hit, error:null};
    }
    const api = {
      select(c){ wantRows = true; cols = String(c || ''); return api; },
      eq(c,v){ filters.push([c,v,'eq']); return api; },
      is(c){ filters.push([c,null,'is']); return api; },
      not(c){ filters.push([c,null,'notnull']); return api; },
      gte(c,v){ filters.push([c,v,'gte']); return api; },
      order(){ return api; },
      insert(p){ op='insert'; payload=p; return api; },
      update(p){ op='update'; payload=p; wantRows=false; return api; },
      upsert(){ op='noop'; return api; }, delete(){ op='delete'; return api; },
      maybeSingle(){ return run(true); },
      then(res, rej){ return run(false).then(res, rej); },
    };
    return api;
  }
  function createClient(){
    const user = {id:'u1', email:'runner@example.com'};
    return {
      auth: {
        async getSession(){ return {data:{session:{user}}}; },
        onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; },
        async signOut(){ return {error:null}; },
      },
      from,
      functions: {
        async invoke(name, {body}){
          invokes.push(body);
          if(opts.notDeployed){
            return {data:null, error:{message:'Edge Function returned a non-2xx status code', context:{status:404, json: async()=>({})}}};
          }
          if(body.action==='connect'){ connected = true; return {data:{connected:true, athlete_name:'Sam Runner', fetched:0}, error:null}; }
          if(body.action==='sync') return {data: connected ? {connected:true, athlete_name:'Sam Runner', fetched:0} : {connected:false}, error:null};
          if(body.action==='disconnect'){ connected = false; return {data:{connected:false}, error:null}; }
          if(body.action==='authorize_url') return {data:{url:'https://www.strava.com/oauth/authorize?x=1'}, error:null};
          return {data:null, error:{message:'?', context:{status:400, json: async()=>({error:'unknown_action'})}}};
        },
      },
    };
  }
  return { db, invokes, addLog, addStrava, createClient };
}



function open(backend, today, before){
  return new JSDOM(html, {runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/Altiro/',
    beforeParse(w){ if(backend) w.supabase = {createClient: ()=> backend.createClient()}; w.__ALTIRO_TEST_TODAY__ = today; if(before) before(w); }});
}
const at = (day, h, m)=> new Date(`${day}T${String(h).padStart(2,'0')}:${String(m||0).padStart(2,'0')}:00`).toISOString();
function hcWorkout(id, day, hour, miles, mins, type){
  return {platformId: id, workoutType: type, startDate: at(day, hour), endDate: new Date(Date.parse(at(day, hour)) + mins*60000).toISOString(),
    duration: mins*60, totalDistance: miles*1609.344, totalEnergyBurned: mins*6, sourceName: 'com.garmin.android.apps.connectmobile'};
}


(async () => {
  // ---- Add workout: each machine, already done ----
  {
    const dom = open(null, '2026-11-14', w=> w.localStorage.setItem('altiro_dist_unit', 'km'));
    await wait(80);
    const w = dom.window, doc = w.document;
    const go = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
    const txt = id => doc.getElementById(id).textContent.replace(/\s+/g,' ').trim();
    const cardio = ()=> doc.querySelector('#manualTypeRow .type-pick .type-btn');
    const add = async (kind, name, h, m, s, extra)=>{
      go('home'); await wait(20);
      doc.getElementById('addTodayWorkoutBtn') ? doc.getElementById('addTodayWorkoutBtn').click() : doc.getElementById('addWorkoutBtn').click();
      await wait(20);
      cardio().click(); await wait(10);
      doc.querySelector(`#manualTypeRow [data-cardio="${kind}"]`).click(); await wait(10);
      if(doc.getElementById('cardioLogSection').hidden){ doc.getElementById('createCompletedToggle').click(); await wait(10); }
      doc.getElementById('manualNameInput').value = name;
      doc.getElementById('manualDurationHInput').value = h; doc.getElementById('manualDurationMInput').value = m; doc.getElementById('manualDurationSInput').value = s;
      doc.getElementById('manualDistanceInput').value = extra;
      doc.getElementById('manualDistanceInput').dispatchEvent(new w.Event('input', {bubbles:true}));
      await wait(10);
    };
    go('home'); await wait(20);
    doc.getElementById('addTodayWorkoutBtn') ? doc.getElementById('addTodayWorkoutBtn').click() : doc.getElementById('addWorkoutBtn').click();
    await wait(20);
    cardio().click(); await wait(10);
    const opts = [...doc.querySelectorAll('#manualTypeRow .type-menu [data-cardio]')].map(b=> b.textContent.trim());
    check('Cardio: Run, Walk, Hike, Bike ride, then Stair climber, Elliptical, Rowing machine, Swim', opts.join('|')==='Run|Walk|Hike|Bike ride|Stair climber|Elliptical|Rowing machine|Swim', opts.join('|'));
    check('...each with its own icon', [...doc.querySelectorAll('#manualTypeRow .type-menu [data-cardio]')].every(b=> b.querySelector('svg')));
    doc.getElementById('closeManualEntry') && doc.getElementById('closeManualEntry').click(); await wait(10);

    await add('stairs', 'Stair climber', '0', '25', '0', '42');
    check('Stair climber, done: its time, and Floors (no pace)', txt('manualDistanceLabel')==='Floors' && doc.getElementById('manualPaceDisplay').closest('.stat-row').hidden);
    doc.getElementById('saveManualEntry').click(); await wait(40);
    await add('rower', 'Morning row', '0', '21', '0', '5000');
    check('Rowing machine: Distance (m), and its pace per 500 m (2:06/500m)', txt('manualDistanceLabel')==='Distance (m)' && txt('manualPaceDisplay')==='2:06/500m', txt('manualPaceDisplay'));
    doc.getElementById('saveManualEntry').click(); await wait(40);
    await add('elliptical', 'Elliptical', '0', '30', '0', '5');
    check('Elliptical (the app in km): Distance (km), no pace', txt('manualDistanceLabel')==='Distance (km)' && doc.getElementById('manualPaceDisplay').closest('.stat-row').hidden, txt('manualDistanceLabel'));
    doc.getElementById('saveManualEntry').click(); await wait(40);

    go('calendar'); await wait(20);
    doc.querySelector('.mo-cell[data-date="2026-11-14"]').click(); await wait(30);
    const day = txt('dayDetailOverlay');
    check('The day lists them: "42 floors · 25:00", "5,000 m · 21:00", "5.00 km · 30:00"', /42 floors · 25:00/.test(day) && /5,000 m · 21:00/.test(day) && /5\.00 km · 30:00/.test(day), day);
    // Each one's numbers, opened from the day.
    const open1 = async name=>{
      if(doc.getElementById('dayDetailOverlay').hidden){ doc.querySelector('.mo-cell[data-date="2026-11-14"]').click(); await wait(30); }
      const row = [...doc.querySelectorAll('#dayDetailOverlay [data-entry-id], #dayDetailPlanRow')].find(r=> r.textContent.includes(name));
      row.click(); await wait(40);
    };
    await open1('Morning row');
    // (Logged with its numbers: its Summary, and Edit for the numbers.)
    if(doc.getElementById('logPerfOverlay').hidden && !doc.getElementById('summaryEditBtn').hidden){ doc.getElementById('summaryEditBtn').click(); await wait(60); }
    let lp = !doc.getElementById('logPerfOverlay').hidden;
    check('Opening the row: its metres (5000) and time, no miles or GPS', lp && !doc.getElementById('logPerfMachineSection').hidden && doc.getElementById('logPerfMachineInput').value==='5000'
      && txt('logPerfMachineLabel')==='Distance (m)' && doc.getElementById('logPerfDistanceSection').hidden && doc.getElementById('logPerfGpsBtn').hidden, lp && doc.getElementById('logPerfMachineInput').value);
    doc.getElementById('logPerfMachineInput').value = '5200';
    doc.getElementById('saveLogPerf').click(); await wait(60);
    if(!doc.getElementById('dayDetailOverlay').hidden) doc.getElementById('closeDayDetail').click();
    await open1('Morning row');
    const rs = doc.getElementById('summaryStats') ? txt('summaryStats') : '';
    check('Its Summary: 21:00, 5,200 m, pace 2:01 /500m', /21:00/.test(rs) && /5,200 m/.test(rs) && /Pace \/500m\s*2:01/.test(rs), rs);
    if(!doc.getElementById('dayDetailOverlay').hidden) doc.getElementById('closeDayDetail').click();
    go('calendar'); await wait(20);
    await open1('Stair climber');
    if(!doc.getElementById('logPerfOverlay').hidden){ doc.getElementById('saveLogPerf').click(); await wait(60); if(!doc.getElementById('dayDetailOverlay').hidden) doc.getElementById('closeDayDetail').click(); go('calendar'); await wait(20); await open1('Stair climber'); }
    const ss = doc.getElementById('summaryStats') ? txt('summaryStats') : '';
    check('The stair climber\'s Summary: 25:00 and 42 floors', /25:00/.test(ss) && /Floors\s*42/.test(ss), ss);

    go('home'); await wait(20);
    const dist = txt('ovDistanceVal');
    check('Running this week: none of it (0.0 km)', /^0\.0\//.test(dist), dist);
    go('progress'); await wait(30);
    check('Progress: no walk/hike/ride miles from it either', doc.getElementById('otherActSection').hidden);
    w.close();
  }

  // ---- Planned, then done with the workout clock ----
  {
    const dom = open(null, '2026-11-14');
    await wait(80);
    const w = dom.window, doc = w.document;
    const go = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
    go('home'); await wait(20);
    doc.getElementById('addTodayWorkoutBtn') ? doc.getElementById('addTodayWorkoutBtn').click() : doc.getElementById('addWorkoutBtn').click();
    await wait(20);
    doc.querySelector('#manualTypeRow .type-pick .type-btn').click(); await wait(10);
    doc.querySelector('#manualTypeRow [data-cardio="stairs"]').click(); await wait(10);
    if(!doc.getElementById('cardioLogSection').hidden){ doc.getElementById('createCompletedToggle').click(); await wait(10); }
    check('Planned: one field, "Time"', doc.getElementById('manualVolumeLabel').textContent==='Time' && doc.getElementById('manualVolumeInput').placeholder==='e.g. 20 min');
    doc.getElementById('manualNameInput').value = 'Stair climber';
    doc.getElementById('manualVolumeInput').value = '20 min';
    doc.getElementById('saveManualEntry').click(); await wait(40);
    // Done now: Record.
    doc.getElementById('recordBtn').click(); await wait(600);
    let lp = !doc.getElementById('logPerfOverlay').hidden;
    if(!lp){
      // (Today has its own workout too: the stair climber is under the day's other workouts.)
      const row = [...doc.querySelectorAll('[data-extra-id], [data-log-extra]')].find(r=> /Stair climber/.test(r.textContent));
      if(row){ row.click(); await wait(600); lp = !doc.getElementById('logPerfOverlay').hidden; }
    }
    check('Recording it: the save screen, with Floors and the workout clock (no miles, no GPS)', lp && !doc.getElementById('logPerfMachineSection').hidden
      && doc.getElementById('logPerfMachineLabel').textContent==='Floors' && doc.getElementById('logPerfDistanceSection').hidden && !doc.getElementById('logPerfTimeSection').hidden && !doc.getElementById('logPerfTimeNote').hidden, lp);
    if(lp){
      doc.getElementById('logPerfTimeHInput').value = '0'; doc.getElementById('logPerfTimeMInput').value = '22'; doc.getElementById('logPerfTimeSInput').value = '0';
      doc.getElementById('logPerfTimeMInput').dispatchEvent(new w.Event('input', {bubbles:true}));
      doc.getElementById('logPerfMachineInput').value = '60';
      doc.getElementById('saveLogPerf').click(); await wait(80);
      const st = doc.getElementById('summaryStats').textContent.replace(/\s+/g,' ');
      check('Saved: its Summary, 22:00 and 60 floors', /22:00/.test(st) && /Floors\s*60/.test(st), st);
    }
    w.close();
  }

  // ---- From Strava ----
  {
    const backend = makeBackend({connected:true});
    backend.addStrava(401, '2026-11-14', 'Stairs', 0, 1500, {sport_type:'StairStepper'});
    backend.addStrava(402, '2026-11-13', 'Indoor Row', 5000, 1260, {sport_type:'VirtualRow'});
    backend.addStrava(403, '2026-11-12', 'Elliptical', 4828, 1800, {sport_type:'Elliptical'});
    const dom = open(backend, '2026-11-14');
    await wait(2500);
    const doc = dom.window.document;
    const sync = backend.invokes.find(b=> b.action==='sync');
    check('Strava is asked for the machines (and swims) too', !!sync && JSON.stringify(sync.kinds)==='["run","walk","hike","ride","stairs","elliptical","rower","swim"]', JSON.stringify(sync));
    const e = name=> Object.values(backend.db.manual_entries).find(x=> x.name===name);
    const st = e('Stairs'), row = e('Indoor Row'), el = e('Elliptical');
    check('A StairStepper: a stair climber, 25 minutes', !!st && st.type==='stairs' && st.duration_min===25 && st.performance.stravaId===401 && st.distance==null, JSON.stringify(st));
    check('A VirtualRow: a rowing machine, 5,000 m (no miles)', !!row && row.type==='rower' && row.performance.meters===5000 && row.distance==null && row.volume==='5,000 m · 21:00', JSON.stringify(row));
    check('An Elliptical: an elliptical, 3 mi', !!el && el.type==='elliptical' && el.distance===3 && el.performance.distance===3, JSON.stringify(el));
    check('...not indoor runs or routes', [st, row, el].every(x=> x && !x.performance.indoor && !x.performance.route));
    [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === 'home').click(); await wait(20);
    check('Running this week: none of it', /^0\.0\//.test(doc.getElementById('ovDistanceVal').textContent), doc.getElementById('ovDistanceVal').textContent);
    dom.window.close();
  }

  // ---- From Health Connect ----
  {
    const h = {workouts: [
      hcWorkout('hc-stairs', '2026-11-13', 9, 0, 20, 'stairClimbingMachine'),
      hcWorkout('hc-row', '2026-11-12', 7, 5000/1609.344, 21, 'rowingMachine'),
      hcWorkout('hc-ell', '2026-11-12', 18, 2.5, 30, 'elliptical'),
    ]};
    const plugin = {
      isAvailable: async()=> ({available: true, platform: 'android'}),
      requestAuthorization: async(o)=> ({readAuthorized: o.read, readDenied: [], writeAuthorized: [], writeDenied: []}),
      queryWorkouts: async()=> ({workouts: h.workouts.slice()}),
      queryAggregated: async()=> ({samples: []}),
    };
    const dom = open(null, '2026-11-14', w=>{ w.Capacitor = {isNativePlatform: ()=> true, getPlatform: ()=> 'android', Plugins: {Health: plugin}}; });
    await wait(80);
    const w = dom.window, doc = w.document;
    const go = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
    go('settings'); await wait(20);
    doc.getElementById('healthConnectBtn').click(); await wait(150);
    const day = async key=>{ go('calendar'); await wait(10); doc.querySelector(`.mo-cell[data-date="${key}"]`).click(); await wait(20);
      const t = doc.getElementById('dayDetailOverlay').textContent.replace(/\s+/g,' '); doc.getElementById('closeDayDetail').click(); await wait(10); return t; };
    const fri = await day('2026-11-13'), thu = await day('2026-11-12');
    check('Health Connect: a 20-minute stair climber comes in (not held to the 15-minute walk rule\'s distance)', /Stair climber/.test(fri) && /20:00/.test(fri), fri);
    check('...a rowing machine (5,000 m) and an elliptical (2.5 mi)', /Rowing machine/.test(thu) && /5,000 m/.test(thu) && /Elliptical/.test(thu) && /2\.50 mi/.test(thu), thu);
    w.close();
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
