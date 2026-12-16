const fs = require('fs');
const path = require('path');
const http = require('http');

// A round workout's share card, in a real browser: with several sets of rounds (speed bag, heavy bag, jump
// rope), the card lists each set like a lifting card lists its exercises -- "Heavy bag  3 rounds · 0:03 work
// · 0:01 rest" -- under Rounds and Time, in every style. Set SHARE_CARD_OUT=<folder> to keep the pictures.
// Skipped where Playwright/Chromium isn't installed.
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
const www = path.join(__dirname, '..', 'www');
const outDir = process.env.SHARE_CARD_OUT;

(async () => {
  const types = {'.html':'text/html', '.js':'text/javascript', '.wav':'audio/wav', '.png':'image/png', '.webmanifest':'application/manifest+json'};
  const server = http.createServer((req, res)=>{
    const f = path.join(www, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
    if(!f.startsWith(www) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ res.writeHead(404); return res.end(); }
    res.writeHead(200, {'Content-Type': types[path.extname(f)] || 'application/octet-stream'});
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r=> server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--autoplay-policy=no-user-gesture-required'] });

  // native: 'android' or 'ios' pretends to be the store app, with stand-ins for its plugins.
  async function openApp(lang, native){
    const ctx = await browser.newContext({ viewport: {width:390, height:844}, isMobile:true, hasTouch:true, acceptDownloads:true });
    const page = await ctx.newPage();
    await page.clock.install({time: new Date('2026-09-19T09:00:00')});
    const errors = [];
    page.on('pageerror', e=> errors.push(e.message));
    await page.route(u=> !u.href.startsWith(base), r=> r.abort());
    if(native) await page.addInitScript(platform=>{
      window.__native = [];
      const rec = (name, ret)=> async (o)=>{ window.__native.push({name, o: JSON.parse(JSON.stringify(o||{}, (k,v)=> typeof v==='string' && v.length>200 ? v.slice(0,40)+'…'+v.length : v))}); return typeof ret==='function' ? ret(o) : ret; };
      window.Capacitor = { isNativePlatform: ()=> true, getPlatform: ()=> platform, Plugins: {
        Media: { getAlbumsPath: rec('getAlbumsPath', {path:'/storage/emulated/0/Android/media/com.altiro.app'}), createAlbum: rec('createAlbum', {}), savePhoto: rec('savePhoto', {}) },
        Filesystem: { writeFile: rec('writeFile', o=> ({uri:'file:///cache/'+o.path})) },
        Share: { share: rec('share', {}) },
      } };
    }, native);
    // (The Full card, and only the slide on screen drawn: these checks read every word drawn on it -- see test_share_styles.)
    await page.addInitScript(()=> { try{ localStorage.setItem('altiro_share_style', 'full'); }catch(e){} window.__ALTIRO_SHARE_ONE_SLIDE__ = true; });
    await page.addInitScript(l=>{
      window.__ALTIRO_TEST_TODAY__ = '2026-09-19'; // a Saturday: a rest day on the default plan
      if(l) try{ localStorage.setItem('altiro_lang', l); }catch(e){}
      window.__shared = [];
      navigator.canShare = d=> !!(d && d.files && d.files.length);
      navigator.share = async d=>{ const f = d.files[0]; window.__shared.push({name:f.name, type:f.type, size:f.size, text:d.text}); };
      window.__copied = [];
      Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{ write: async items=>{ for(const it of items){ for(const t of it.types){ const b = await it.getType(t); window.__copied.push({type:t, size:b.size}); } } } }});
    }, lang || null);
    await page.goto(base + 'index.html?proto');
    await sleep(500);
    if(lang==='es') await page.evaluate(()=>{ const b = [...document.querySelectorAll('.lang-btn')].find(b=>b.getAttribute('data-lang')==='es'); if(b) b.click(); });
    await page.evaluate(()=>{ [...document.querySelectorAll('.proto-pill')].find(p=>p.dataset.navId==='home').click(); document.documentElement.classList.remove('proto-on'); });
    await sleep(200);
    return {page, errors};
  }
  const recordText = page => page.evaluate(()=>{
    window.__drawn = [];
    const f = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text, x, y){ window.__drawn.push(String(text)); return f.apply(this, arguments); };
  });
  const drawnText = page => page.evaluate(()=> window.__drawn.splice(0).join(' | '));
  const preview = page => page.evaluate(()=>{ const i = document.getElementById('shareCardPreview'); return {h:i.naturalHeight, alt:i.alt, complete:i.complete, src:!!i.getAttribute('src')}; });
  const waitPreview = async (page, h) => { for(let i=0; i<200; i++){ const p = await preview(page); if(p.complete && p.src && (!h || p.h===h)) return p; await page.clock.runFor(100); await sleep(30); } return preview(page); };
  async function keep(page, name){
    if(!outDir) return;
    fs.mkdirSync(outDir, {recursive:true});
    const b64 = await page.evaluate(async ()=>{ const r = await fetch(document.getElementById('shareCardPreview').src); const b = await r.blob(); return await new Promise(res=>{ const fr = new FileReader(); fr.onload = ()=> res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
    fs.writeFileSync(path.join(outDir, name), Buffer.from(b64, 'base64'));
  }
  // Create Workout -> Round timer, three sets of short rounds, then the timer run to the end.
  async function doRounds(page, sets){
    await page.evaluate(sets=>{
      const doc = document, type = (el, v)=>{ el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); };
      doc.getElementById('addTodayWorkoutBtn').click();
      type(doc.getElementById('manualNameInput'), 'Speed');
      [...doc.querySelectorAll('#manualTypeRow .type-btn')].find(b=> b.dataset.type==='interval').click();
      const first = sets[0];
      type(doc.getElementById('createRoundSetName0'), first[0]); type(doc.getElementById('createRoundsInput'), String(first[1]));
      type(doc.getElementById('createWorkDurationInput'), first[2]); type(doc.getElementById('createRestDurationInput'), first[3]);
      sets.slice(1).forEach(st=>{
        doc.getElementById('addRoundSetBtn').click();
        const all = doc.querySelectorAll('#createMoreRoundSets .round-set'), el = all[all.length-1], f = k=> el.querySelector(`[data-rs="${k}"]`);
        type(f('name'), st[0]); type(f('rounds'), String(st[1])); type(f('work'), st[2]); type(f('rest'), st[3]);
      });
      doc.getElementById('saveManualEntry').click();
    }, sets);
    await page.clock.runFor(300); await sleep(100);
    await page.evaluate(()=> document.getElementById('recordBtn').click());
    await page.clock.runFor(300); await sleep(100);
    await page.evaluate(()=> document.getElementById('timerStartPauseBtn').click());
    for(let i=0; i<120; i++){
      await page.clock.runFor(1000); await sleep(15);
      if(await page.evaluate(()=> !document.getElementById('timerFinishBtn').hidden)) break;
    }
    await page.evaluate(()=> document.getElementById('timerFinishBtn').click());
    await page.clock.runFor(500); await sleep(100);
    await page.evaluate(()=>{ const r = document.getElementById('reviewOverlay'); if(r && !r.hidden) document.getElementById('submitReviewBtn').click(); });
    await page.clock.runFor(500); await sleep(150);
  }
  const SETS = [['Speed bag', 3, '3', '1'], ['Heavy bag', 3, '3', '1'], ['Jump rope', 3, '2', '0']];

  {
    const {page, errors} = await openApp();
    await doRounds(page, SETS);
    check('(set-up) the round workout is done and its Summary is showing', await page.evaluate(()=> !document.getElementById('screen-summary').hidden && !document.getElementById('shareWorkoutBtn').hidden));
    await recordText(page);
    await page.evaluate(()=> document.getElementById('shareWorkoutBtn').click());
    const post = await waitPreview(page, 1350);
    const words = await drawnText(page);
    check('The card still has Rounds (9) and Time', /Rounds: 9/.test(post.alt) && /Time: /.test(post.alt), post.alt);
    check('...and now each set, with its rounds and times', /Speed bag: 3 rounds · 0:03 work · 0:01 rest/.test(post.alt) && /Heavy bag: 3 rounds · 0:03 work · 0:01 rest/.test(post.alt), post.alt);
    check('...a set with no rest just says its work', /Jump rope: 3 rounds · 0:02 work(\.|$)/.test(post.alt), post.alt);
    check('...drawn on the card itself, not just described', /Speed bag/.test(words) && /Heavy bag/.test(words) && /Jump rope/.test(words), words.slice(0, 300));
    check('...under "SETS", not "EXERCISES"', /(^| \| )SETS( \| |$)/.test(words) && !/EXERCISES/.test(words), words.slice(0, 300));
    await keep(page, 'rounds-post-full.png');
    for(const st of ['clean', 'minimal', 'photo']){
      await page.evaluate(st=>{ const b = document.querySelector(`#shareStyleDots [data-style="${st}"], [data-share-style="${st}"]`); if(b) b.click(); }, st);
      await page.clock.runFor(400); await sleep(200);
      await keep(page, `rounds-post-${st}.png`);
    }
    await page.evaluate(()=>{ const b = [...document.querySelectorAll('#shareFormatRow button, .share-format button, [data-share-format]')].find(x=> /story/i.test(x.textContent) || x.getAttribute('data-share-format')==='story'); if(b) b.click(); });
    const story = await waitPreview(page, 1920);
    check('As a story too', story.h===1920 && /Jump rope: 3 rounds/.test(story.alt), `${story.h} ${story.alt}`);
    await keep(page, 'rounds-story.png');
    check('No errors on the page', !errors.length, errors.join(' | '));
    await page.context().close();
  }
  {
    const {page} = await openApp('es');
    await doRounds(page, SETS);
    await page.evaluate(()=> document.getElementById('shareWorkoutBtn').click());
    const post = await waitPreview(page, 1350);
    check('In Spanish: "Heavy bag: 3 rondas · 0:03 de trabajo · 0:01 de descanso"', /Heavy bag: 3 rondas · 0:03 de trabajo · 0:01 de descanso/.test(post.alt), post.alt);
    await keep(page, 'rounds-post-es.png');
    await page.context().close();
  }

  await browser.close();
  server.close();
  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
