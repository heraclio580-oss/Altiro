const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Opening the app for the first time never brings up the phone's own location prompt: in the store app,
// the weather doesn't ask the web view about location (that can trigger the prompt on the welcome screen,
// before anyone knows why) -- only once Altiro's own sheet was answered does it fetch the weather quietly.
// The website, where asking is silent, still picks up a location already allowed.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const wait = ms => new Promise(r=> setTimeout(r, ms));
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }

async function open({native, stored = {}}){
  const calls = {query: 0, position: 0};
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://localhost/',
    beforeParse(w){
      for(const [k, v] of Object.entries(stored)) w.localStorage.setItem(k, v);
      Object.defineProperty(w.navigator, 'permissions', {value: {query: async () => { calls.query++; return {state: 'granted'}; }}, configurable: true});
      Object.defineProperty(w.navigator, 'geolocation', {value: {
        getCurrentPosition(ok){ calls.position++; ok({coords: {latitude: 32.6, longitude: -115.4}}); },
        watchPosition(){ return 1; }, clearWatch(){} }, configurable: true});
      if(native) w.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { App: { addListener(){ return Promise.resolve({remove(){}}); }, getLaunchUrl: async () => undefined } } };
      w.fetch = async () => ({ok: true, json: async () => ({})});
    } });
  await wait(600);
  const screen = [...dom.window.document.querySelectorAll('.screen')].filter(x=>!x.hidden).map(x=>x.id).join(',');
  return {calls, screen};
}

(async () => {
  {
    const {calls, screen} = await open({native: true});
    check('(set-up) the store app opens on the welcome screen', screen==='screen-welcome', screen);
    check('Store app, first open: no location asked for -- not even "is it allowed?"', calls.query===0 && calls.position===0, JSON.stringify(calls));
  }
  {
    const {calls} = await open({native: true, stored: {altiro_loc_asked: 'granted'}});
    check('Store app, location allowed through Altiro\'s own sheet before: the weather is fetched quietly', calls.position===1, JSON.stringify(calls));
  }
  {
    const {calls} = await open({native: true, stored: {altiro_weather_ok: '1'}});
    check('...or the weather was turned on before: fetched quietly too', calls.position===1, JSON.stringify(calls));
  }
  {
    const {calls} = await open({native: true, stored: {altiro_loc_asked: 'later'}});
    check('Store app, "Not now" on Altiro\'s sheet: still nothing asked', calls.query===0 && calls.position===0, JSON.stringify(calls));
  }
  {
    const {calls} = await open({native: false});
    check('Website, location already allowed in the browser: the weather picks it up quietly, as before', calls.query===1 && calls.position===1, JSON.stringify(calls));
  }
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
