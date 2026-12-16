const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Zooming. Two quick taps on a pop-up sheet (the round timer's +, say) zoomed the iPhone app in, with no
// way back out (the screens behind block pinching). Now: no double-tap zoom anywhere, the sheets block
// it like the screens do, and in the phone apps zooming is off altogether. The website keeps the
// browser's own zoom for people who need it.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }

(async () => {
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m=> m[1]).join('\n');
  check('Pop-up sheets block double-tap zoom, like the screens', /\.sheet-overlay\{[^}]*touch-action:pan-y/.test(css));
  check('...and so does the page itself', /html\{touch-action:manipulation;?\}/.test(css));

  const web = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/' });
  await wait(100);
  const webVp = web.window.document.querySelector('meta[name="viewport"]').getAttribute('content');
  check('The website keeps the browser\'s zoom', !/user-scalable=no|maximum-scale/.test(webVp), webVp);
  web.window.close();

  const app = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'capacitor://localhost/',
    beforeParse(w){ w.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: {} }; } });
  await wait(100);
  const appVp = app.window.document.querySelector('meta[name="viewport"]').getAttribute('content');
  check('In the phone apps, zooming is off altogether', /user-scalable=no/.test(appVp) && /maximum-scale=1/.test(appVp) && /viewport-fit=cover/.test(appVp), appVp);
  app.window.close();

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
