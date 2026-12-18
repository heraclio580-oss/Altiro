const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// The rest timer's alert in the store app: an exact alarm only when Android already allows it, otherwise a
// normal one -- the app never sends someone to Android's "Alarms & reminders" settings mid-workout.
// (On an iPhone there's no such setting: always on the dot.)
// (The app's script is one closure: a test hook starts a 90-second rest alert.)
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8')
  .replace('function scheduleRestNotification(){', 'window.__testRestAlert = ()=>{ rest = {endAt: Date.now() + 90000}; scheduleRestNotification(); };\nfunction scheduleRestNotification(){');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){
  if(!ok) failures++;
  console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`);
}

async function app(platform, exact){
  const scheduled = [];
  const LN = {
    async checkPermissions(){ return {display: 'granted'}; },
    async requestPermissions(){ return {display: 'granted'}; },
    async checkExactNotificationSetting(){ return {exact_alarm: exact}; },
    async getPending(){ return {notifications: []}; },
    async cancel(){},
    async schedule({notifications}){ scheduled.push(...notifications); return {notifications: notifications.map(n=>({id:n.id}))}; },
    addListener(){ return Promise.resolve({remove(){}}); },
  };
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'capacitor://localhost/',
    beforeParse(w){
      w.Capacitor = { isNativePlatform: () => true, getPlatform: () => platform, Plugins: { LocalNotifications: LN } };
      w.__ALTIRO_TEST_TODAY__ = '2026-09-18';
      w.supabase = { createClient: () => ({ auth: { async getSession(){ return {data:{session:null}}; }, onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; } }, from(){ const a = new Proxy({}, {get: (t, k)=> k==='then' ? (r)=> r({data:null, error:null}) : ()=> a}); return a; }, functions: { async invoke(){ return {data:null, error:null}; } } }) };
    } });
  await wait(300);
  const w = dom.window;
  w.__testRestAlert();
  await wait(50);
  return scheduled.filter(n=> n.id===7100);
}

(async () => {
  {
    const s = await app('android', 'denied');
    check('Android, exact alarms not allowed: the rest alert is a normal one (no trip to "Alarms & reminders")', s.length===1 && s[0].isExactNotification===false, JSON.stringify(s));
  }
  {
    const s = await app('android', 'granted');
    check('Android, exact alarms allowed: the rest alert is on the dot', s.length===1 && s[0].isExactNotification===true, JSON.stringify(s));
  }
  {
    const s = await app('ios', 'denied');
    check('iPhone: on the dot as before', s.length===1 && s[0].isExactNotification===true, JSON.stringify(s));
  }
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
