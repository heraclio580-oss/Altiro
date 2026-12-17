const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Swims from a watch: Strava's Swim activities, and Apple Health / Health Connect's pool, open-water and other
// swims, come in as swims (under the same Settings switch as walks, hikes, rides and gym cardio). A watch
// gives metres: shown in yards where the app is in miles (1650 yd stays 1650), metres where it's in km. They
// aren't running miles. Timed swims are for adding on the swim (a watch doesn't say which lengths were raced).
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
  // ---- From Strava ----
  {
    const backend = makeBackend({connected:true});
    backend.addStrava(501, '2026-11-14', 'Morning Swim', 1508.76, 1930, {sport_type:'Swim'});
    const dom = open(backend, '2026-11-14');
    await wait(2500);
    const doc = dom.window.document;
    const sync = backend.invokes.find(b=> b.action==='sync');
    check('Strava is asked for swims', !!sync && sync.kinds.includes('swim'), JSON.stringify(sync && sync.kinds));
    const e = Object.values(backend.db.manual_entries).find(x=> x.name==='Morning Swim');
    check('A Strava Swim: a swim, 1,650 yd (the app in miles), 32:10', !!e && e.type==='swim' && e.performance.swimDist===1650 && e.performance.swimUnit==='yd' && e.performance.stravaId===501 && e.distance==null && e.volume==='1,650 yd · 32:10', JSON.stringify(e));
    check('...no timed swims made up, and no running miles', !!e && !e.performance.swims && /^0\.0\//.test(doc.getElementById('ovDistanceVal').textContent), doc.getElementById('ovDistanceVal').textContent);
    dom.window.close();
  }
  {
    const backend = makeBackend({connected:true});
    backend.addStrava(502, '2026-11-14', 'Pool', 1500, 1800, {sport_type:'Swim'});
    const dom = open(backend, '2026-11-14', w=> w.localStorage.setItem('altiro_dist_unit', 'km'));
    await wait(2500);
    const e = Object.values(backend.db.manual_entries).find(x=> x.name==='Pool');
    check('The app in km: 1,500 m', !!e && e.performance.swimDist===1500 && e.performance.swimUnit==='m' && e.volume==='1,500 m · 30:00', JSON.stringify(e));
    dom.window.close();
  }

  // ---- From Apple Health / Health Connect ----
  for(const platform of ['ios', 'android']){
    const h = {workouts: [
      hcWorkout('hc-pool', '2026-11-13', 7, 1000/1609.344, 30, 'swimmingPool'),
      hcWorkout('hc-open', '2026-11-12', 8, 2000/1609.344, 45, 'swimmingOpenWater'),
      hcWorkout('hc-swim', '2026-11-11', 18, 500/1609.344, 15, 'swimming'),
    ]};
    const plugin = {
      isAvailable: async()=> ({available: true, platform}),
      requestAuthorization: async(o)=> ({readAuthorized: o.read, readDenied: [], writeAuthorized: [], writeDenied: []}),
      queryWorkouts: async()=> ({workouts: h.workouts.slice()}),
      queryAggregated: async()=> ({samples: []}),
    };
    const dom = open(null, '2026-11-14', w=>{ w.Capacitor = {isNativePlatform: ()=> true, getPlatform: ()=> platform, Plugins: {Health: plugin}}; });
    await wait(80);
    const w = dom.window, doc = w.document;
    const go = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
    go('settings'); await wait(20);
    check(`(${platform}) Settings: "Walks, hikes, rides, gym cardio and swims"`, /Walks, hikes, rides, gym cardio and swims/.test(doc.body.textContent));
    doc.getElementById('healthConnectBtn').click(); await wait(150);
    const day = async key=>{ go('calendar'); await wait(10); doc.querySelector(`.mo-cell[data-date="${key}"]`).click(); await wait(20);
      const t = doc.getElementById('dayDetailOverlay').textContent.replace(/\s+/g,' '); doc.getElementById('closeDayDetail').click(); await wait(10); return t; };
    const fri = await day('2026-11-13'), thu = await day('2026-11-12'), wed = await day('2026-11-11');
    const name = platform==='ios' ? 'Apple Health' : 'Health Connect';
    check(`${name}: a pool swim, 1,094 yd · 30:00`, /Swim/.test(fri) && /1,094 yd · 30:00/.test(fri), fri);
    check('...an open-water swim, 2,187 yd · 45:00', /2,187 yd · 45:00/.test(thu), thu);
    check('...and a swim of no particular kind, 547 yd · 15:00', /547 yd · 15:00/.test(wed), wed);
    go('home'); await wait(20);
    check('...none of it running miles', /^0\.0\//.test(doc.getElementById('ovDistanceVal').textContent), doc.getElementById('ovDistanceVal').textContent);
    w.close();
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
