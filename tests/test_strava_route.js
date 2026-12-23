const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Strava's route, for a workout tracked here only part of the way: GPS lost signal 4.6 mi up Cucamonga
// Peak, and the watch recorded all 13 miles. Strava's copy now brings its route (the strava function keeps
// it), and:
// - the hike already filed from it takes Strava's whole route on the next sync -- and the phone's partial
//   splits, height line and descent go (only of the first 4.6 mi); its distance, time and climb stay;
// - a hike from Strava filed fresh has its route on the map;
// - a run tracked here all the way keeps its own route and splits (Strava's isn't needed);
// - with Strava's route comes the watch's height along the way (its barometer, from Strava's altitude
//   stream) and its descent -- also for one whose route came before its height line did.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const txt = el => (el ? el.textContent : '').replace(/\s+/g, ' ').trim();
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

// Google's encoded polyline (as Strava sends): points [lat, lng].
function encode(pts){
  let out = '', pl = 0, pg = 0;
  const enc = v=>{ v = v<0 ? ~(v<<1) : v<<1; let s = ''; while(v>=0x20){ s += String.fromCharCode((0x20|(v&0x1f))+63); v >>= 5; } return s + String.fromCharCode(v+63); };
  pts.forEach(([la, lg])=>{ const a = Math.round(la*1e5), b = Math.round(lg*1e5); out += enc(a-pl) + enc(b-pg); pl = a; pg = b; });
  return out;
}
// A line north-east from the trailhead, about `mi` miles long.
const line = (mi, n)=> Array.from({length: n+1}, (_, i)=> [34.20 + i/n*mi*0.0145*0.7, -117.60 + i/n*mi*0.0145*0.7*1.2]);

(async () => {
  // ---- Cucamonga: filed already (phone's 4.6 mi + the watch's numbers); Strava's route arrives ----
  {
    const backend = makeBackend({connected:true});
    const logId = backend.addLog('2026-11-22', {});
    const phone = {distance: 13.01, time: 655, source: 'gps', stravaId: 501, healthId: 'hc-1', elevGain: 1278, elevLoss: 213.7,
      route: [line(4.64, 40)], splits: [1880, 2735, 3353, 3277], splitUnit: 'mi', lastSplit: {dist: 0.64, sec: 6040}, activity: 'hike',
      elevProfile: {d: [0, 2000, 4000, 7400], a: [1494, 1700, 2000, 2559]}};
    backend.db.manual_entries.e1 = {id:'e1', workout_log_id: logId, name:'Cucamonga peak hike', type:'hike', volume:'13.01 mi', notes:'', distance: 13.01, duration_min: 655, performance: phone};
    const full = encode(line(13.0, 120));
    // (The watch's height: up to 2,696 m and back down, 1,276 m descended.)
    const prof = {d: Array.from({length: 121}, (_, i)=> Math.round(i*20937/120)), a: Array.from({length: 121}, (_, i)=> Math.round((1494 + 1202*(1 - Math.abs(60 - i)/60))*10)/10), loss: 1276};
    backend.addStrava(501, '2026-11-22', 'Morning Hike', 20937, 29840, {sport_type:'Hike', elev_gain_m: 1278, applied_at:'2026-11-22T20:00:00Z', route_polyline: full, elev_profile: prof});
    const dom = open(backend, '2026-11-23');
    await wait(2500);
    const w = dom.window, doc = w.document;
    for(const id of ['badgeOverlay', 'locPromptOverlay']){ const e = doc.getElementById(id); if(e) e.hidden = true; }
    const p = backend.db.manual_entries.e1.performance;
    check('The hike filed already takes Strava\'s whole route', Array.isArray(p.route) && p.route.length===1 && p.route[0]===full && p.routeFrom==='strava', JSON.stringify(p.route).slice(0, 60));
    check('...and the phone\'s partial splits go', !p.splits && !p.lastSplit, JSON.stringify({s: p.splits}));
    check('...its height line is the watch\'s (to 2,696 m = 8,845 ft, all 13 miles), and its descent too (1,276 m)', p.elevFrom==='strava' && p.elevProfile && Math.max(...p.elevProfile.a)===2696 && p.elevProfile.d[p.elevProfile.d.length-1]===20937 && p.elevLoss===1276, JSON.stringify({f: p.elevFrom, l: p.elevLoss}));
    check('...its distance, time and climb stay', p.distance===13.01 && p.time===655 && p.elevGain===1278);
    const go = id => [...doc.querySelectorAll('.proto-pill')].find(x => x.dataset.navId === id).click();
    go('calendar'); await wait(20);
    doc.querySelector('.mo-cell[data-date="2026-11-22"]').click(); await wait(20);
    (doc.querySelector('#dayDetailEntries [data-entry-id]') || doc.getElementById('dayDetailPlanRow')).click(); await wait(60);
    const stats = txt(doc.getElementById('summaryStats'));
    check('Its Summary: the route, no splits, no partial note', !doc.getElementById('summaryRouteCard').hidden && !/Mile 1/.test(txt(doc.getElementById('summarySplits'))) && doc.getElementById('summaryGpsNote').hidden, txt(doc.getElementById('summarySplits')) + ' / ' + txt(doc.getElementById('summaryGpsNote')));
    check('...13.01 mi, the climb, and the watch\'s descent (4,186 ft)', /13\.01 mi/.test(stats) && /Elevation Gain\s*4,193 ft/i.test(stats) && /Elevation Loss\s*4,186 ft/i.test(stats), stats);
    const elev = doc.getElementById('summaryElevProfile');
    check('...and the height line: the watch\'s, High 8,845 ft', !elev.hidden && /High 8,845 ft/.test(txt(elev)), txt(elev));
    dom.window.close();
  }

  // ---- Its route came before its height line did (the function's first update): the height line now ----
  {
    const backend = makeBackend({connected:true});
    const logId = backend.addLog('2026-11-22', {});
    const full = encode(line(13.0, 120));
    backend.db.manual_entries.e1 = {id:'e1', workout_log_id: logId, name:'Cucamonga peak hike', type:'hike', volume:'13.01 mi', notes:'', distance: 13.01, duration_min: 655,
      performance: {distance: 13.01, time: 655, stravaId: 501, elevGain: 1278, route: [full], routeFrom: 'strava', activity: 'hike'}};
    const prof = {d: [0, 10000, 20937], a: [1494, 2696, 1494], loss: 1276};
    backend.addStrava(501, '2026-11-22', 'Morning Hike', 20937, 29840, {sport_type:'Hike', elev_gain_m: 1278, applied_at:'2026-11-22T20:00:00Z', route_polyline: full, elev_profile: prof});
    const dom = open(backend, '2026-11-23');
    await wait(2500);
    const p = backend.db.manual_entries.e1.performance;
    check('Strava\'s route already in, the height line comes next: taken', p.elevFrom==='strava' && JSON.stringify(p.elevProfile.a)==='[1494,2696,1494]' && p.elevLoss===1276, JSON.stringify(p).slice(0, 160));
    dom.window.close();
  }

  // ---- A hike from Strava, filed fresh: its route ----
  {
    const backend = makeBackend({connected:true});
    const r = encode(line(6, 50));
    backend.addStrava(601, '2026-11-21', 'Saturday Hike', 9656, 9000, {sport_type:'Hike', route_polyline: r, elev_profile: {d: [0, 4800, 9656], a: [400, 700, 400], loss: 300}});
    const dom = open(backend, '2026-11-23');
    await wait(2500);
    const e = Object.values(backend.db.manual_entries).find(x=> x.name==='Saturday Hike');
    check('A hike from Strava: filed with its route', !!e && e.performance && e.performance.route && e.performance.route[0]===r && e.performance.routeFrom==='strava', JSON.stringify(e && e.performance).slice(0, 120));
    check('...and the watch\'s height line and descent', !!e && e.performance.elevFrom==='strava' && e.performance.elevProfile && e.performance.elevLoss===300);
    dom.window.close();
  }

  // ---- A run tracked here all the way: keeps its own ----
  {
    const backend = makeBackend({connected:true});
    const logId = backend.addLog('2026-11-20', {});
    const own = [line(3.1, 30)];
    backend.db.manual_entries.e2 = {id:'e2', workout_log_id: logId, name:'Run', type:'run', volume:'3.1 mi', notes:'', distance: 3.1, duration_min: 28,
      performance: {distance: 3.1, time: 28, source: 'gps', stravaId: 701, route: own, splits: [540, 545, 548], lastSplit: {dist: 0.1, sec: 50}, splitUnit: 'mi'}};
    backend.addStrava(701, '2026-11-20', 'Morning Run', 4989, 1680, {sport_type:'Run', applied_at:'2026-11-20T20:00:00Z', route_polyline: encode(line(3.1, 30))});
    const dom = open(backend, '2026-11-23');
    await wait(2500);
    const p = backend.db.manual_entries.e2.performance;
    check('A run tracked here all the way keeps its own route and splits', Array.isArray(p.route) && typeof p.route[0]!=='string' && p.splits && p.splits.length===3 && p.routeFrom!=='strava', JSON.stringify({rf: p.routeFrom, s: p.splits}));
    dom.window.close();
  }

  // ---- A run paused in a pocket part-way: the phone tracked 2.4 mi, the watch all 3.92 mi. Strava's numbers
  // already replaced the phone's -- and its splits were stretched to 3.92 mi then, so they looked whole.
  // The next sync: Strava's whole route, and the stretched splits go. ----
  {
    const backend = makeBackend({connected:true});
    const logId = backend.addLog('2026-12-19', {});
    backend.db.manual_entries.e3 = {id:'e3', workout_log_id: logId, name:'Easy Run', type:'run', volume:'3.92 mi', notes:'', distance: 3.92, duration_min: 56.65,
      performance: {distance: 3.92, time: 56.65, source: 'gps', stravaId: 801, fromWatch: true, numbersFrom: 'strava', phoneDistance: 2.4, phoneTime: 30,
        route: [line(2.4, 24)], splits: [647, 726, 760], lastSplit: {dist: 0.92, sec: 700}, splitUnit: 'mi',
        elevProfile: {d: [0, 2000, 3860], a: [524, 560, 600]}}};
    const full = encode(line(3.92, 40));
    backend.addStrava(801, '2026-12-19', 'Morning Run', 6309, 3399, {sport_type:'Run', applied_at:'2026-12-19T16:30:00Z', route_polyline: full, elev_profile: {d: [0, 3000, 6309], a: [524, 600, 607], loss: 129}});
    const dom = open(backend, '2026-12-19');
    await wait(2500);
    const p = backend.db.manual_entries.e3.performance;
    check('A run paused part-way (phone 2.4 of 3.92 mi), its splits stretched to look whole: takes Strava\'s whole route', Array.isArray(p.route) && p.route[0]===full && p.routeFrom==='strava', JSON.stringify({rf: p.routeFrom, r: String(p.route && p.route[0]).slice(0, 20)}));
    check('...the stretched splits go, the height line is Strava\'s', !p.splits && !p.lastSplit && p.elevFrom==='strava', JSON.stringify({s: p.splits, ef: p.elevFrom}));
    check('...its distance and time stay (3.92 mi, 56:39)', p.distance===3.92 && p.time===56.65);
    dom.window.close();
  }

  // ---- Out, a loop, and back the same way (3.9 mi). Paused in a pocket for only the last 0.6 mi: the phone's
  // 3.3 mi is close enough to the watch's 3.92 that the lengths alone don't show it, and the stretch missed
  // lies right on the way out. Compared in order, the routes do show it: Strava's whole route. ----
  const MI_LAT = 1/69.05, MI_LNG = 1/(69.05*Math.cos(34.2*Math.PI/180));
  const path = (from, dLatMi, dLngMi, n)=> Array.from({length: n+1}, (_, i)=> [from[0] + dLatMi*MI_LAT*i/n, from[1] + dLngMi*MI_LNG*i/n]);
  const start = [34.20, -117.60], out = path(start, 1.4, 0, 28), top = out[out.length-1];
  const R = 1.1/(2*Math.PI);
  const loop = Array.from({length: 41}, (_, i)=>{ const a = -Math.PI/2 + i/40*2*Math.PI; return [top[0] + (R + R*Math.sin(a))*MI_LAT, top[1] + R*Math.cos(a)*MI_LNG]; });
  const back = out.slice().reverse();
  const wholeRun = [...out, ...loop.slice(1), ...back.slice(1)];
  const partRun = [...out, ...loop.slice(1), ...back.slice(1, 17)]; // (back 0.8 of its 1.4 mi)
  {
    const backend = makeBackend({connected:true});
    const logId = backend.addLog('2026-12-19', {});
    backend.db.manual_entries.e4 = {id:'e4', workout_log_id: logId, name:'Easy Run', type:'run', volume:'3.92 mi', notes:'', distance: 3.92, duration_min: 56.65,
      performance: {distance: 3.92, time: 56.65, source: 'gps', stravaId: 802, fromWatch: true, numbersFrom: 'strava', phoneDistance: 3.3, phoneTime: 47,
        route: [partRun], splits: [647, 726, 760], lastSplit: {dist: 0.92, sec: 700}, splitUnit: 'mi', elevProfile: {d: [0, 2000, 5300], a: [524, 560, 600]}}};
    const full = encode(wholeRun);
    backend.addStrava(802, '2026-12-19', 'Morning Run', 6309, 3399, {sport_type:'Run', applied_at:'2026-12-19T16:30:00Z', route_polyline: full, elev_profile: {d: [0, 3000, 6309], a: [524, 600, 524], loss: 129}});
    const dom = open(backend, '2026-12-20');
    await wait(2500);
    const p = backend.db.manual_entries.e4.performance;
    check('Out, a loop and back, the phone missing the last 0.6 mi of the way back (3.3 of 3.92 mi): takes Strava\'s whole route', Array.isArray(p.route) && p.route[0]===full && p.routeFrom==='strava', JSON.stringify({rf: p.routeFrom}));
    check('...the stretched splits go, the height line is Strava\'s, about 3.3 mi noted as the phone\'s', !p.splits && !p.lastSplit && p.elevFrom==='strava' && Math.abs(p.phoneMiles - 3.3) < 0.15, JSON.stringify({s: p.splits, ef: p.elevFrom, pm: p.phoneMiles}));
    dom.window.close();
  }
  // ---- The same run tracked the whole way, GPS wobbling 10 m or so and a bit short (3.8 mi): keeps its own ----
  {
    const backend = makeBackend({connected:true});
    const logId = backend.addLog('2026-12-19', {});
    let seed = 7; const rnd = ()=> ((seed = (seed*16807) % 2147483647) / 2147483647 - 0.5);
    const wobbly = wholeRun.map(([a, b])=> [a + rnd()*0.0002, b + rnd()*0.0002]);
    backend.db.manual_entries.e5 = {id:'e5', workout_log_id: logId, name:'Easy Run', type:'run', volume:'3.92 mi', notes:'', distance: 3.92, duration_min: 56.65,
      performance: {distance: 3.92, time: 56.65, source: 'gps', stravaId: 803, fromWatch: true, numbersFrom: 'strava', phoneDistance: 3.8, phoneTime: 55,
        route: [wobbly], splits: [860, 870, 880], lastSplit: {dist: 0.92, sec: 800}, splitUnit: 'mi'}};
    backend.addStrava(803, '2026-12-19', 'Morning Run', 6309, 3399, {sport_type:'Run', applied_at:'2026-12-19T16:30:00Z', route_polyline: encode(wholeRun)});
    const dom = open(backend, '2026-12-20');
    await wait(2500);
    const p = backend.db.manual_entries.e5.performance;
    check('The same run tracked the whole way, GPS wobbling: keeps its own route and splits', Array.isArray(p.route) && typeof p.route[0]!=='string' && p.routeFrom!=='strava' && p.splits && p.splits.length===3, JSON.stringify({rf: p.routeFrom}));
    dom.window.close();
  }

  // ---- The phone closed Altiro when the camera opened: a loop of 3.9 mi with 0.31 mi missing, 0.28 mi across
  // (too short a stretch to tell from the routes alone). The line has a hole in it: Strava's whole route. ----
  const ring = (from, to, n)=> Array.from({length: n+1}, (_, i)=>{ const a = (from + (to-from)*i/n)*2*Math.PI, r = 3.9/(2*Math.PI); return [34.2 + r*Math.sin(a)*MI_LAT, -117.6 + r*Math.cos(a)*MI_LNG]; });
  const ringRun = ring(0, 1, 200), holed = [ring(0, 0.7, 140), ring(0.78, 1, 44)], bend = [...ring(0, 0.66, 132), ...ring(0.78, 1, 44)];
  for(const c of [
    {id:'e6', sid:804, name:'A short hole in the phone\'s line (0.31 of 3.9 mi)', route: holed, dist: 3.9, take: true},
    {id:'e7', sid:805, name:'GPS dropped out for 3 minutes, a straight line across a bend', route: [bend], stats: {fixes: 2000, weak: 0, gaps: 1, gapS: 190, maxGapS: 190, hiddenS: 0}, dist: 3.9, take: true},
    {id:'e8', sid:806, name:'Watch and phone both paused there (3.6 mi each)', route: holed, dist: 3.6, take: false},
    {id:'e9', sid:807, name:'A pause at a light, picked up where it stopped', route: [ring(0, 0.7, 140), ring(0.705, 1, 59)], dist: 3.9, take: false},
  ]){
    const backend = makeBackend({connected:true});
    const logId = backend.addLog('2026-12-19', {});
    backend.db.manual_entries[c.id] = {id: c.id, workout_log_id: logId, name:'Easy Run', type:'run', volume:`${c.dist} mi`, notes:'', distance: c.dist, duration_min: 50.37,
      performance: {distance: c.dist, time: 50.37, source: 'gps', stravaId: c.sid, fromWatch: true, numbersFrom: 'strava', phoneDistance: 3.59, phoneTime: 46,
        route: c.route, splits: [860, 857, 702], lastSplit: {dist: 0.9, sec: 603}, splitUnit: 'mi', ...(c.stats ? {gpsStats: c.stats} : {})}};
    const full = encode(ringRun);
    backend.addStrava(c.sid, '2026-12-19', 'Afternoon Run', Math.round(c.dist*1609.344), 3022, {sport_type:'Run', applied_at:'2026-12-19T16:30:00Z', route_polyline: full});
    const dom = open(backend, '2026-12-20');
    await wait(2500);
    const p = backend.db.manual_entries[c.id].performance, took = p.routeFrom==='strava' && p.route[0]===full;
    check(`${c.name}: ${c.take ? 'takes Strava\'s whole route, the stretched splits go' : 'keeps its own route and splits'}`, c.take ? took && !p.splits : !took && p.splits && p.splits.length===3, JSON.stringify({rf: p.routeFrom, s: p.splits}));
    dom.window.close();
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
