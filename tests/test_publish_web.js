const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

// Readying the page for the website (scripts/publish-web.js, run by the website's deploy): the team's
// Prototype Navigator is taken out (not even hidden, not with ?proto); the app's code moves to its own file,
// app.<hash>.js, so the page itself is small; the count from Supabase goes in when it's 10 or more. The page
// still works: Welcome shows, Start Free Week starts the questions, no errors. Skipped without Playwright.
let chromium;
for(const p of ['playwright', '/opt/node22/lib/node_modules/playwright']){ try{ ({ chromium } = require(p)); break; }catch(e){} }
if(!chromium){ console.log('(Playwright not installed -- skipped)'); process.exit(0); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const src = path.join(__dirname, '..', 'www');
function publish(stats){
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'altiro-pub-'));
  fs.cpSync(src, dir, {recursive: true});
  const statsFile = path.join(dir, '..', path.basename(dir) + '-stats.json');
  if(stats!==undefined) fs.writeFileSync(statsFile, typeof stats==='string' ? stats : JSON.stringify(stats));
  const out = execFileSync('node', [path.join(__dirname, '..', 'scripts', 'publish-web.js'), dir].concat(stats!==undefined ? [statsFile] : []), {encoding: 'utf8'});
  return {dir, out, html: fs.readFileSync(path.join(dir, 'index.html'), 'utf8')};
}

(async () => {
  const before = fs.readFileSync(path.join(src, 'index.html'), 'utf8');
  const a = publish({plans: 57});
  const js = fs.readdirSync(a.dir).filter(f=> /^app\.[0-9a-f]{12}\.js$/.test(f));
  check('The app\'s code is in its own file, app.<hash>.js, loaded from the page', js.length===1 && a.html.includes(`<script src="${js[0]}"></script>`));
  check('...the page is a fraction of what it was', a.html.length < before.length / 3, `${a.html.length} vs ${before.length}`);
  check('The navigator is gone from the page (not just hidden)', !/class=\"proto-nav|id=\"protoPills|Prototype Navigator/.test(a.html));
  check('The count went in (57)', /<div class="proof-count" id="proofCount">/.test(a.html) && a.html.includes('57 people have built a training plan with Altiro'));
  check('The source page is untouched', fs.readFileSync(path.join(src, 'index.html'), 'utf8')===before);
  for(const [label, stats] of [['under 10', {plans: 4}], ['no answer', '{}'], ['not given', undefined]]){
    const b = publish(stats);
    check(`Count ${label}: none in the page`, /<div class="proof-count" id="proofCount" hidden>/.test(b.html));
    fs.rmSync(b.dir, {recursive: true, force: true});
  }

  const mime = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml', '.json':'application/json'};
  const server = http.createServer((req, res)=>{
    let f = path.join(a.dir, decodeURIComponent(req.url.split('?')[0]));
    if(fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if(!f.startsWith(a.dir) || !fs.existsSync(f)){ res.writeHead(404); return res.end(); }
    res.writeHead(200, {'Content-Type': mime[path.extname(f)] || 'application/octet-stream'});
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r=> server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  const errors = [];
  page.on('pageerror', e=> errors.push(e.message));
  await page.route(u=> !u.href.startsWith(base), r=> r.abort());
  await page.goto(base); await page.waitForTimeout(1200);
  check('The published page works: Welcome, with the count', await page.evaluate(()=> !document.getElementById('screen-welcome').hidden && !document.getElementById('proofCount').hidden && !document.querySelector('.proto-nav')));
  await page.click('#heroCta [data-go="onb-goal"]'); await page.waitForTimeout(300);
  { const st = await page.evaluate(()=> ({open: !document.getElementById('storeSheetOverlay').hidden, desk: !document.getElementById('storeSheetDesk').hidden, qr: document.getElementById('storeSheetQr').naturalWidth, done: document.getElementById('storeSheetQr').complete})); check('...Start Free Week offers the app first (a computer: the code to scan and both stores)', st.open && st.desk && st.qr>0, JSON.stringify(st)); }
  await page.click('#storeSheetWeb'); await page.waitForTimeout(300);
  check('...and "Continue on the web instead" starts the questions', await page.evaluate(()=> !document.getElementById('screen-onb-goal').hidden && document.getElementById('storeSheetOverlay').hidden));
  await page.goto(base + '?proto'); await page.waitForTimeout(800);
  check('...?proto brings no navigator back', await page.evaluate(()=> !document.querySelector('.proto-pill')));
  check('...no page errors', errors.length===0, errors.join(' | '));
  await browser.close(); server.close();
  fs.rmSync(a.dir, {recursive: true, force: true});
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
