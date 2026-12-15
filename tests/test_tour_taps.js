const fs = require('fs');
const path = require('path');

// The guided tour in a real browser, with real taps: on the stops that say "Try it", a tap on the
// spotlighted choice reaches it (jsdom's .click() skips hit-testing, so only a real browser can tell);
// on the others, a tap on the app is stopped. Skipped where Playwright/Chromium isn't installed.
let chromium;
for(const p of ['playwright', '/opt/node22/lib/node_modules/playwright']){ try{ ({ chromium } = require(p)); break; }catch(e){} }
const exe = ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome'].find(f=> fs.existsSync(f));
if(!chromium){ console.log('(Playwright not installed -- skipped)'); process.exit(0); }
let failures = 0;
function check(label, ok, detail){
  if(!ok) failures++;
  console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`);
}
const sleep = ms => new Promise(r=>setTimeout(r,ms));

(async () => {
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  const page = await (await browser.newContext({ viewport: {width:390, height:844}, isMobile:true, hasTouch:true })).newPage();
  const errors = [];
  page.on('pageerror', e=> errors.push(e.message));
  await page.route(/^https?:\/\//, r=> r.abort());
  await page.addInitScript(()=>{ window.__ALTIRO_TEST_TODAY__ = '2026-09-18'; });
  await page.goto('file://' + path.join(__dirname, '..', 'www', 'index.html') + '?proto');
  await sleep(500);
  const title = () => page.evaluate(()=> document.getElementById('tourTitle').textContent);
  const nextUntil = async t => { for(let i=0; i<20 && await title()!==t; i++){ await page.tap('#tourNext'); await sleep(350); } };
  await page.evaluate(()=> [...document.querySelectorAll('.proto-pill')].find(p=>p.dataset.navId==='settings').click());
  await sleep(300);
  await page.evaluate(()=> document.documentElement.classList.remove('proto-on'));
  await page.tap('#settingsTourBtn');
  await sleep(600);
  check('(set-up) the tour is on', await title()==="Today's workout");

  // A stop that only explains: a tap on the app doesn't reach it.
  await nextUntil('Start Workout');
  const box = await page.locator('#recordBtn').boundingBox();
  await page.touchscreen.tap(box.x + box.width/2, box.y + box.height/2);
  await sleep(300);
  check('On an explaining stop, tapping the spotlighted button does nothing', await page.evaluate(()=> document.getElementById('logPerfOverlay').hidden && !document.getElementById('tourOverlay').hidden));

  // "Make it yours" points at the wrench without opening Adjust: a tap on it does nothing either.
  await nextUntil('Make it yours');
  const wrench = await page.locator('#screen-week [data-open-adjust]').boundingBox();
  await page.touchscreen.tap(wrench.x + wrench.width/2, wrench.y + wrench.height/2);
  await sleep(300);
  check('"Make it yours": tapping the wrench doesn\'t open Adjust mid-tour', await page.evaluate(()=> document.getElementById('adjustOverlay').hidden && !document.getElementById('tourOverlay').hidden));
  // Every stop's Next is a real tap away, to the end.
  await nextUntil("You're all set");
  check('Real taps on Next reach the last stop', await title()==="You're all set");
  await page.tap('#tourNext'); await sleep(300);
  check('...and "Let\'s go" ends it', await page.evaluate(()=> document.getElementById('tourOverlay').hidden));
  // Skip, from a stop partway through.
  await page.evaluate(()=> [...document.querySelectorAll('.proto-pill')].find(p=>p.dataset.navId==='settings').click());
  await sleep(300);
  await page.tap('#settingsTourBtn'); await sleep(600);
  await nextUntil('Your plan');
  await page.tap('#tourSkip');
  await sleep(300);
  check('Skip still works', await page.evaluate(()=> document.getElementById('tourOverlay').hidden));
  check('No errors', !errors.length, errors.join('; '));
  await browser.close();
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
