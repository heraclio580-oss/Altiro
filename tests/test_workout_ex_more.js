const fs = require('fs');
const path = require('path');
const http = require('http');

// During a workout, each of the plan's exercises has a ⋯: Swap exercise (its choices right there -- for this
// workout, with Undo -- or "every workout", which opens Change exercises at that exercise) and Remove from
// today (this workout only, with Undo). What was already typed stays. Skipped without Playwright.
let chromium, devices;
for(const p of ['playwright', '/opt/node22/lib/node_modules/playwright']){ try{ ({ chromium, devices } = require(p)); break; }catch(e){} }
if(!chromium){ console.log('(Playwright not installed -- skipped)'); process.exit(0); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const sleep = ms => new Promise(r=> setTimeout(r, ms));
const www = path.join(__dirname, '..', 'www');

(async () => {
  const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml', '.json':'application/json', '.jpg':'image/jpeg', '.mp4':'video/mp4'};
  const server = http.createServer((req, res)=>{
    let f = path.join(www, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, ''));
    if(fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if(!f.startsWith(www) || !fs.existsSync(f)){ res.writeHead(404); return res.end(); }
    res.writeHead(200, {'Content-Type': types[path.extname(f)] || 'application/octet-stream'});
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r=> server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({...devices['Pixel 7']});
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e=> errors.push(e.message));
  await page.route(u=> !u.href.startsWith(base), r=> r.abort());
  await page.addInitScript(()=>{ window.__ALTIRO_TEST_TODAY__ = '2026-12-09'; try{ localStorage.setItem('altiro_tour_done','1'); localStorage.setItem('altiro_install_nudge_dismissed','1'); localStorage.setItem('altiro_tip_reorder','1'); }catch(e){} });
  await page.goto(base + '?proto'); await sleep(1200);
  await page.evaluate(()=> [...document.querySelectorAll('.proto-pill')].find(x=> x.dataset.navId==='home').click()); await sleep(300);
  await page.evaluate(()=> document.documentElement.classList.remove('proto-on'));
  await page.tap('#recordBtn'); await sleep(900);
  const keys = ()=> page.evaluate(()=> [...document.querySelectorAll('#logPerfExercisesList .exercise-log-row')].map(r=> r.dataset.exerciseKey));
  const row = k=> `#logPerfExercisesList .exercise-log-row[data-exercise-key="${k}"]`;
  const start = await keys();
  check('In the workout: a ⋯ on each of the plan\'s exercises', start.length>=3 && await page.evaluate(n=> document.querySelectorAll('#logPerfExercisesList [data-ex-more]').length===n, start.length), start.join(', '));
  await page.fill(`${row(start[0])} input[data-field="weight"][data-set-idx="0"]`, '99');

  // Swap, just this workout.
  const second = start[1];
  await page.tap(`${row(second)} [data-ex-more]`); await sleep(250);
  check('⋯ opens Swap exercise and Remove from today', await page.evaluate(r=> [...document.querySelectorAll(`${r} [data-ex-act]`)].map(b=> b.textContent.trim()).join('|'), row(second))==='Swap exercise|Remove from today');
  await page.tap(`${row(second)} [data-ex-act="swap"]`); await sleep(250);
  const choices = await page.evaluate(r=> [...document.querySelectorAll(`${r} [data-ex-act="pick"]`)].map(b=> b.dataset.exAlt), row(second));
  check('Swap: its choices right there, and "every workout"', choices.length>=1 && await page.evaluate(r=> !!document.querySelector(`${r} [data-ex-act="every"]`), row(second)), choices.join(', '));
  await page.tap(`${row(second)} [data-ex-act="pick"]`); await sleep(500);
  let now = await keys();
  check('...picking one swaps it, in the same place', now[1]===choices[0] && now.length===start.length, now.join(', '));
  check('...said so ("just today"), with Undo', await page.evaluate(()=> /just today/.test(document.getElementById('toastMsg').textContent) && !document.getElementById('toastUndo').hidden));
  check('...and what was typed stays', await page.inputValue(`${row(start[0])} input[data-field="weight"][data-set-idx="0"]`)==='99');
  await page.evaluate(()=> document.getElementById('toastUndo').click()); await sleep(400);
  check('Undo: back as it was', JSON.stringify(await keys())===JSON.stringify(start), (await keys()).join(', '));

  // Remove from today.
  const third = start[2];
  await page.tap(`${row(third)} [data-ex-more]`); await sleep(250);
  await page.tap(`${row(third)} [data-ex-act="remove"]`); await sleep(500);
  now = await keys();
  check('Remove from today: gone from this workout', !now.includes(third) && now.length===start.length-1, now.join(', '));
  // (By its shown name -- a barbell lift's says so: "Barbell Bench Press" for Bench Press.)
  check('...said so, with Undo', await page.evaluate(n=> [n, 'Barbell ' + n].some(x=> document.getElementById('toastMsg').textContent===`${x} removed from today's workout`) && !document.getElementById('toastUndo').hidden, third));
  await page.evaluate(()=> document.getElementById('toastUndo').click()); await sleep(400);
  check('...and Undo brings it back', JSON.stringify(await keys())===JSON.stringify(start));

  // "Every workout": on to Change exercises, at that exercise's choices.
  await page.tap(`${row(second)} [data-ex-more]`); await sleep(250);
  await page.tap(`${row(second)} [data-ex-act="swap"]`); await sleep(250);
  await page.tap(`${row(second)} [data-ex-act="every"]`); await sleep(500);
  check('"Change it for every workout instead": Change exercises, at that exercise, with its Every workout choice', await page.evaluate(k=>{
    const ov = document.getElementById('workoutPreviewOverlay'), chooser = document.querySelector('#wpExerciseList .wp-chooser');
    return !ov.hidden && !!chooser && chooser.previousElementSibling && chooser.previousElementSibling.getAttribute('data-key')===k;
  }, second));
  check('No page errors', !errors.length, errors.join(' | '));
  await browser.close(); server.close();
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
