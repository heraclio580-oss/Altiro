const fs = require('fs');
const path = require('path');

// Light mode: no text that can't be read. Every screen, in the light theme, with the text a signed-in
// founding member sees (Settings -> Altiro Pro) filled in: each piece of visible text against what's behind
// it must reach 2.5:1 -- clearly readable. (Light mode's green accent text on the welcome page sits at
// about 2.7:1: faint but readable.) (It once didn't: text that set no colour of its own kept dark mode's
// near-white -- "Free for life", "Running intensity", "Also today", "Discard this workout?".)
// Disabled buttons are left out (they're meant to look faded). Skipped without Playwright.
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
  const page = await (await browser.newContext({ viewport: {width:390, height:844} })).newPage();
  await page.route(/^https?:\/\//, r=> r.abort());
  await page.addInitScript(()=>{ window.__ALTIRO_TEST_TODAY__ = '2026-09-18'; localStorage.setItem('altiro_theme', 'light'); });
  await page.goto('file://' + path.join(__dirname, '..', 'www', 'index.html') + '?proto');
  await sleep(600);
  check('(set-up) the light theme is on', await page.evaluate(()=> document.getElementById('device').getAttribute('data-theme'))==='light');

  // What can't be read on the screen showing now: [text, its colour, what's behind it, the ratio].
  const unreadable = ()=> page.evaluate(()=>{
    const rgb = s=>{ const m = s.match(/rgba?\(([^)]+)\)/); if(!m) return null; const p = m[1].split(',').map(Number); return {r:p[0], g:p[1], b:p[2], a: p.length>3 ? p[3] : 1}; };
    const lum = c=> [c.r, c.g, c.b].map(v=>{ v/=255; return v<=0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); }).reduce((t, v, i)=> t + v*[0.2126, 0.7152, 0.0722][i], 0);
    const mix = (top, bot)=> ({r: top.r*top.a + bot.r*(1-top.a), g: top.g*top.a + bot.g*(1-top.a), b: top.b*top.a + bot.b*(1-top.a), a: 1});
    // What's behind: the backgrounds from the element up, blended; null where a picture or gradient is.
    const behind = e=>{
      const layers = [];
      for(let n = e; n && n.nodeType===1; n = n.parentElement){
        const cs = getComputedStyle(n);
        if(cs.backgroundImage && cs.backgroundImage!=='none') return null;
        const c = rgb(cs.backgroundColor); if(c && c.a>0){ layers.push(c); if(c.a>=1) break; }
      }
      let out = {r:255, g:255, b:255, a:1};
      for(let i = layers.length-1; i>=0; i--) out = mix(layers[i], out);
      return out;
    };
    const bad = [];
    document.querySelectorAll('#device *').forEach(e=>{
      if(e.tagName==='SCRIPT' || e.tagName==='STYLE') return;
      if(![...e.childNodes].some(n=> n.nodeType===3 && n.textContent.trim())) return;
      if(e.closest('[hidden]') || e.closest(':disabled') || e.closest('.proto-pills, .proto-bar')) return;
      const r = e.getBoundingClientRect(); if(!r.width || !r.height) return;
      const cs = getComputedStyle(e); if(cs.visibility==='hidden' || cs.display==='none' || +cs.opacity===0) return;
      let col = rgb(cs.color), bg = behind(e); if(!col || !bg) return;
      col = mix(col, bg);
      const L1 = lum(col), L2 = lum(bg), ratio = (Math.max(L1, L2)+0.05)/(Math.min(L1, L2)+0.05);
      if(ratio < 2.5) bad.push(`"${e.textContent.trim().slice(0, 28)}" ${cs.color} on ${JSON.stringify(bg)} = ${ratio.toFixed(2)}`);
    });
    return bad;
  });
  const go = id=> page.evaluate(id=>{ [...document.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId===id).click(); document.documentElement.classList.remove('proto-on'); }, id);

  for(const id of ['welcome', 'onb-goal', 'onb-level', 'onb-days', 'onb-focus', 'onb-intensity', 'onb-lifting', 'onb-info', 'onb-account', 'home', 'week', 'calendar', 'progress', 'settings']){
    await go(id); await sleep(250);
    if(id==='settings') await page.evaluate(()=>{
      // A founding member's Altiro Pro line, as the app fills it in.
      document.getElementById('proSection').hidden = false;
      document.getElementById('proStatusTitle').textContent = 'Free for life';
      document.getElementById('proStatusSub').textContent = 'Founding member #1 of 100';
    });
    if(id==='onb-intensity') await page.evaluate(()=>{ document.getElementById('onbRunDaySection').hidden = false; });
    const bad = await unreadable();
    check(`Light mode, ${id}: all text readable`, !bad.length, bad.slice(0, 6).join(' | '));
  }
  // The confirmation for discarding a workout.
  await go('home'); await sleep(200);
  await page.evaluate(()=>{ const a = document.getElementById('discardWorkoutAsk'); if(a){ a.hidden = false; a.closest('[hidden]') && (a.closest('[hidden]').hidden = false); } });
  const ask = await page.evaluate(()=>{ const a = document.getElementById('discardWorkoutAsk'); return a ? getComputedStyle(a).color : null; });
  check('"Discard this workout?" is dark text in light mode', ask && ask!=='rgb(245, 245, 245)', ask);
  // Dark mode unchanged: the same near-white it always had.
  await page.evaluate(()=> document.getElementById('device').setAttribute('data-theme', 'dark'));
  check('Dark mode: the Altiro Pro line still near-white', await page.evaluate(()=> getComputedStyle(document.getElementById('proStatusTitle')).color)==='rgb(245, 245, 245)');
  await browser.close();
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
