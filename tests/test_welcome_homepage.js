const fs = require('fs');
const path = require('path');
const http = require('http');

// The welcome screen is also the website's homepage (after the website audit): it says what Altiro is and
// who it's for (hybrid running + strength), shows a sample week, has the start buttons up top (the bottom
// ones only once those scroll away), prices under the free week (before Pro launches: free for life; in an
// iPhone's browser: Pro free there), common questions, links to the other pages, and a list for the iPhone
// app. The Prototype Navigator is hidden and wordless for visitors (shown, labeled, only with ?proto). Why Altiro exists
// block shows; the count stays hidden until it's real; two real App Store reviews show (stars, title, the reviewer's own
// words, no names), with a link to all the reviews. The head has a real title, description,
// share tags and structured data; robots.txt, sitemap.xml, llms.txt, the hybrid-training guide and the
// changelog exist. Skipped without Playwright.
let chromium;
for(const p of ['playwright', '/opt/node22/lib/node_modules/playwright']){ try{ ({ chromium } = require(p)); break; }catch(e){} }
if(!chromium){ console.log('(Playwright not installed -- skipped)'); process.exit(0); }
let failures = 0;
function check(label, ok, detail){
  if(!ok) failures++;
  console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`);
}
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const www = path.join(__dirname, '..', 'www');
const UA = {
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
};

// ---- The files themselves ----
const html = fs.readFileSync(path.join(www, 'index.html'), 'utf8');
const head = html.slice(0, html.indexOf('</head>'));
const title = (head.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
check('Title names the category, under 60 characters', /Hybrid Running \+ Strength/.test(title) && title.length < 60, title);
const desc = (head.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
check('A meta description of about 155 characters', desc.length >= 120 && desc.length <= 160, desc.length);
for(const t of ['og:title', 'og:description', 'og:image', 'og:url']) check(`Share tag ${t}`, new RegExp(`property="${t}" content="[^"]+"`).test(head));
check('Twitter card', /name="twitter:card" content="summary_large_image"/.test(head));
check('The share image exists', fs.existsSync(path.join(www, 'img', 'og-image.png')));
let ld = null;
try{ ld = JSON.parse(head.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]); }catch(e){}
const types = ld ? ld['@graph'].map(n=> n['@type']) : [];
check('Structured data: organization, app with both prices, FAQ', ['Organization', 'SoftwareApplication', 'FAQPage'].every(t=> types.includes(t))
  && JSON.stringify(ld).includes('"7.99"') && JSON.stringify(ld).includes('"49.99"'), types.join(','));
const faqLd = ld && ld['@graph'].find(n=> n['@type']==='FAQPage');
check('...the FAQ schema has the same 6 questions as the page', faqLd && faqLd.mainEntity.length===6 && faqLd.mainEntity.every(q=> html.includes(`>${q.name.replace(/'/g, '&#x27;')}</summary>`) || html.includes(`>${q.name}</summary>`)));
// (Served with the app -- not from Google -- each with font-display: swap, so text shows at once.)
const faces = head.match(/@font-face\{[^}]*\}/g) || [];
check('Fonts don\'t block the first paint, and come with the app', faces.length>=9 && faces.every(f=> /font-display:swap/.test(f) && /url\(fonts\/[a-z0-9-]+\.woff2\)/.test(f)) && !/fonts\.googleapis\.com/.test(head)
  && faces.every(f=> fs.existsSync(path.join(__dirname, '..', 'www', f.match(/url\((fonts\/[^)]+)\)/)[1]))), faces.length);
check('The navigator isn\'t in the served page outside its script (made only by script)', !/<div class="proto-nav"/.test(html.replace(/<script>[\s\S]*?<\/script>/g, '')));
check('No "Supabase" staging note on the account screen', !/created with Supabase/.test(html) && /saved to your account automatically/.test(html));
check('No real-looking demo person', !/Jordan Rivera|jordan\.rivera/.test(html));
check('The paywall\'s prices are in the page before any script runs', /id="paywallYearlyPrice">\$49\.99</.test(html) && /id="paywallMonthlyPrice">\$7\.99</.test(html));
const robots = fs.existsSync(path.join(www, 'robots.txt')) ? fs.readFileSync(path.join(www, 'robots.txt'), 'utf8') : '';
check('robots.txt allows everything and points to the sitemap', /Allow: \//.test(robots) && /Sitemap: https:\/\/getaltiro\.app\/sitemap\.xml/.test(robots));
const sitemap = fs.existsSync(path.join(www, 'sitemap.xml')) ? fs.readFileSync(path.join(www, 'sitemap.xml'), 'utf8') : '';
const locs = [...sitemap.matchAll(/<loc>https:\/\/getaltiro\.app\/([^<]*)<\/loc>/g)].map(m=> m[1]);
check('sitemap.xml lists the pages, and each exists', locs.length >= 6 && locs.every(l=> fs.existsSync(path.join(www, l || 'index.html'))), locs.join(','));
const llms = fs.existsSync(path.join(www, 'llms.txt')) ? fs.readFileSync(path.join(www, 'llms.txt'), 'utf8') : '';
check('llms.txt says what it is, the prices and the key pages', /^# Altiro/.test(llms) && /\$7\.99/.test(llms) && /\$49\.99/.test(llms) && /hybrid-training\.html/.test(llms) && /changelog\.html/.test(llms));
const guide = fs.readFileSync(path.join(www, 'hybrid-training.html'), 'utf8');
const words = guide.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
check('Hybrid training guide: about 600 words, the plan\'s real sessions', words >= 550 && ['Long Run', 'Tempo Run', 'Easy Run', 'Leg Day', 'deload'].every(w=> guide.includes(w)), words);
const changelog = fs.readFileSync(path.join(www, 'changelog.html'), 'utf8');
check('Changelog: dated entries', (changelog.match(/<time datetime="2026-\d\d-\d\d">/g) || []).length >= 10);
for(const f of ['altiro-vs-runna.html', 'altiro-vs-edge.html']){
  const p = fs.readFileSync(path.join(www, f), 'utf8');
  const fl = p.match(/"@type": "FAQPage"/);
  check(`${f}: a side-by-side table with prices, an FAQ (with its schema), dated, linked from the homepage and sitemap`, /<table class="week">[\s\S]*\$7\.99[\s\S]*<\/table>/.test(p) && /<details>/.test(p) && !!fl && /Checked December 2026/.test(p)
    && html.includes(`href="${f}"`) && sitemap.includes(f));
}
for(const f of ['hybrid-training.html', 'changelog.html']){
  const p = fs.readFileSync(path.join(www, f), 'utf8');
  check(`${f}: title, description, canonical, back bar`, /<title>[^<]+<\/title>/.test(p) && /name="description"/.test(p) && /rel="canonical"/.test(p) && /id="appBack"/.test(p));
}

(async () => {
  const mime = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.webmanifest':'application/manifest+json'};
  const server = http.createServer((req, res)=>{
    let f = path.join(www, decodeURIComponent(req.url.split('?')[0].split('#')[0]).replace(/^\/+/, ''));
    if(fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if(!f.startsWith(www) || !fs.existsSync(f)){ res.writeHead(404); return res.end(); }
    res.writeHead(200, {'Content-Type': mime[path.extname(f)] || 'application/octet-stream'});
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r=> server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  async function open(kind, opts){
    opts = opts || {};
    const ctx = await browser.newContext({ viewport: {width:390, height:844}, isMobile: kind!=='desktop', hasTouch: kind!=='desktop', userAgent: UA[kind] });
    const page = await ctx.newPage();
    const errors = [], joined = [];
    page.on('pageerror', e=> errors.push(e.message));
    await page.route(u=> !u.href.startsWith(base), r=> r.abort());
    // (The iPhone list's insert, answered here instead of by Supabase.)
    await page.route(u=> /\/rest\/v1\/ios_waitlist/.test(u.href), r=>{
      if(r.request().method()==='OPTIONS') return r.fulfill({status: 204, headers: {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}});
      joined.push(JSON.parse(r.request().postData() || 'null'));
      return opts.waitlistFails ? r.fulfill({status: 500, body: '{}', headers: {'access-control-allow-origin': '*'}}) : r.fulfill({status: 201, body: '', headers: {'access-control-allow-origin': '*'}});
    });
    // (The welcome screen's count, answered here instead of by Supabase.)
    await page.route(u=> /\/rest\/v1\/rpc\/altiro_public_stats/.test(u.href), r=> opts.plans==null ? r.abort()
      : r.fulfill({status: 200, body: JSON.stringify({plans: opts.plans}), headers: {'content-type': 'application/json', 'access-control-allow-origin': '*'}}));
    await page.addInitScript(o=>{
      if(o.lang) localStorage.setItem('altiro_lang', o.lang);
      if(o.launch) window.__ALTIRO_TEST_PRO_LAUNCH__ = o.launch;
    }, opts);
    await page.goto(base + 'index.html' + (opts.proto ? '?proto' : ''));
    await sleep(800);
    return {ctx, page, errors, joined};
  }
  const shown = (page, sel)=> page.evaluate(s=>{ const e = document.querySelector(s); if(!e || e.hidden || e.closest('[hidden]')) return false; return getComputedStyle(e).display!=='none'; }, sel);
  const txt = (page, sel)=> page.evaluate(s=>{ const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g,' ').trim() : null; }, sel);

  // ---- A visitor on a computer, after Pro launched ----
  {
    const {ctx, page, errors, joined} = await open('desktop', {launch: '2026-01-01T00:00:00Z'});
    check('No Prototype Navigator for a visitor: hidden, and not a word of it in the page', await page.evaluate(()=>{
      const nav = document.querySelector('.proto-nav');
      return (!nav || (nav.hidden && getComputedStyle(nav).display==='none' && nav.textContent.trim()===''))
        && !document.body.innerText.includes('Prototype Navigator') && !document.body.innerText.includes('Reset');
    }));
    check('One h1, naming the category', await page.evaluate(()=> document.querySelectorAll('h1').length===1 && /hybrid running \+ strength planner/.test(document.querySelector('h1').textContent)));
    check('The pain line is the eyebrow above it, the tagline beneath', await page.evaluate(()=>{
      const e = document.querySelector('.welcome-eyebrow'), h = document.querySelector('#screen-welcome h1'), t = document.querySelector('#screen-welcome .tagline');
      return /Finding time to work out is hard/.test(e.textContent) && (e.compareDocumentPosition(h) & 4) && (h.compareDocumentPosition(t) & 4) && t.textContent==='Your pace, your plan.';
    }));
    check('A sample week shows on the first screen, with day names', await page.evaluate(()=>{
      const w = document.querySelector('.hero-week'), r = w.getBoundingClientRect();
      return r.top < 844 && w.querySelectorAll('.tm-row').length===6 && w.querySelector('[data-hero-dow="0"]').textContent==='MON' && /Long Run/.test(w.textContent);
    }));
    check('The start buttons are up top, and the bottom ones are hidden meanwhile', await shown(page, '#heroCta [data-go="onb-goal"]') && await shown(page, '#welcomeSignInBtn') && !(await shown(page, '.welcome-footer')));
    await page.evaluate(()=> document.getElementById('screen-welcome').scrollTop = 99999); await sleep(300);
    check('...scrolled past them, the bottom ones stick to the screen', await shown(page, '.welcome-footer') && await page.evaluate(()=>{ const r = document.querySelector('.welcome-footer').getBoundingClientRect(); return r.bottom <= 844 + 1 && r.top < 844; }));
    check('Bullets: runs and lifts in one plan, hard days apart, Strava, GPS, sets, progress', await page.evaluate(()=>{
      const t = document.querySelector('.welcome-bullets').textContent;
      return /two plans that ignore each other/.test(t) && /Hard days are spaced apart/.test(t) && /Strava/.test(t) && /GPS/.test(t) && /every set/.test(t) && /progress/.test(t);
    }));
    check('Who it\'s for, and who it isn\'t', /run and lift in the same week/.test(await txt(page, '.welcome-fit')) && /Not for:/.test(await txt(page, '.welcome-fit')));
    check('Pricing on the page: the free week, then Yearly $49.99 (save 48%) and Monthly $7.99', await shown(page, '#pricing') && await page.evaluate(()=>{
      const cards = [...document.querySelectorAll('#pricing .price-card')].map(c=> c.textContent.replace(/\s+/g,' '));
      return /FIRST WEEK FREE/.test(document.querySelector('#pricing .trial-box').textContent) && cards.length===2
        && /Yearly.*Save 48%.*\$49\.99\/year.*\$4\.17 a month/.test(cards[0]) && /Monthly.*\$7\.99\/month.*Cancel anytime/.test(cards[1]);
    }));
    // (No "accounts made before December 1, 2026" note any more: that date has passed, and to a new visitor it
    // read like a deal they'd missed.)
    check('...after the free week: where to subscribe; what stays free; no past-date lifetime note', /subscribe in the Altiro app on your phone/.test(await txt(page, '#trialPrice')) && /logging, GPS runs and your own workouts stay free/.test(await txt(page, '#pricing')) && !/December 1/.test(await txt(page, '#pricing')), await txt(page, '#trialPrice'));
    check('Inside the app: four real screens, each described', await page.evaluate(()=>{
      const imgs = [...document.querySelectorAll('.app-shots img')];
      return imgs.length===4 && imgs.every(i=> /^img\/screens\/.+-en\.webp$/.test(i.getAttribute('src')) && i.alt.length > 10 && i.loading==='lazy');
    }));
    check('No made-up proof: no count (Supabase didn\'t answer)', !(await shown(page, '#proofCount')));
    check('Real users: two 5-star App Store reviews, in their own words, no names, and a link to all of them', await shown(page, '#testerQuotes') && await page.evaluate(()=>{
      const cards = [...document.querySelectorAll('#testerQuoteRow .quote-card')], a = document.getElementById('reviewsAllLink');
      const t = cards.map(c=> c.textContent);
      return document.getElementById('testerQuotesTitle').textContent==='What real Altiro users have to say' && cards.length===2
        && cards.every(c=> c.querySelector('.quote-stars').textContent==='★★★★★' && c.querySelector('figcaption').textContent==='App Store review · December 2026')
        && /I used to juggle two separate apps/.test(t[0]) && /built-in timer/.test(t[1])
        && !a.hidden && /^https:\/\/apps\.apple\.com\/app\/altiro-run-strength-plans\/id6840811282/.test(a.href) && a.target==='_blank';
    }));
    // Why Altiro exists: the story, signed by the team -- no one's name, photo or personal profiles (the founder's call).
    check('Why Altiro exists: the story, signed by the Altiro team', await shown(page, '#founderBlock') && await page.evaluate(()=>{
      const links = [...document.querySelectorAll('#founderLinks a')];
      return document.getElementById('founderTitle').textContent==='Why Altiro exists'
        && document.getElementById('founderName').textContent==='– The Altiro team'
        && /^Altiro started because we couldn't find one app/.test(document.getElementById('founderStory').textContent)
        && links.length===1 && links[0].href==='https://www.instagram.com/getaltiro/' && links[0].target==='_blank'
        && !document.querySelector('#founderBlock img') && !/Heraclio|heraclio580/.test(document.getElementById('screen-welcome').innerHTML + [...document.querySelectorAll('script[type="application/ld+json"]')].map(x=> x.textContent).join(''));
    }));
    check('A computer: "Get the app" with the App Store and Google Play badges', await shown(page, '#welcomePlayLink') && await shown(page, '#welcomeAppStore') && await txt(page, '.play-get-t')==='Get the app');
    check('No iPhone waiting list any more (the app is out)', !(await page.evaluate(()=> !!document.getElementById('iphoneList'))) && !/iPhone version coming/.test(await page.evaluate(()=> document.body.innerHTML)));
    check('"Which phones": iPhone on the App Store, Android on Google Play', await page.evaluate(()=> /iPhone, with the app on the App Store; Android, with the app on Google Play/.test(document.querySelector('[data-i18n="faqA2"]').textContent)));
    check('6 questions, the first one opens', await page.evaluate(()=>{
      const d = document.querySelectorAll('.welcome-faq details'); d[0].querySelector('summary').click();
      return d.length===6 && d[0].open && /\$7\.99 a month or \$49\.99 a year/.test(d[0].textContent);
    }));
    check('Links to the guide, changelog, support, privacy and terms', await page.evaluate(()=> ['hybrid-training.html', 'changelog.html', 'support.html', 'privacy.html', 'terms.html'].every(h=> document.querySelector(`.welcome-links a[href="${h}"]`))));
    await page.evaluate(()=> document.getElementById('screen-welcome').scrollTop = 0); await sleep(200);
    await page.click('#heroCta [data-go="onb-goal"]'); await sleep(300);
    check('Start Free Week (up top) offers the app first', await page.evaluate(()=> !document.getElementById('storeSheetOverlay').hidden));
    await page.click('#storeSheetWeb'); await sleep(300);
    check('...and "Continue on the web instead" starts the questions', await page.evaluate(()=> !document.getElementById('screen-onb-goal').hidden));
    check('No page errors', errors.length===0, errors.join(' | '));
    await ctx.close();
  }
  // ---- Before Pro launches ----
  {
    const {ctx, page} = await open('android', {launch: '2099-01-01T00:00:00Z'});
    check('Before launch (the old line): Pro\'s prices from December 1, free for life before then', /from December 1\. Make your account before then and Pro is free for life\./.test(await txt(page, '#trialPrice')) && /\$7\.99/.test(await txt(page, '#trialPrice')));
    await ctx.close();
  }
  // ---- iPhone, in the browser, after launch ----
  {
    const {ctx, page} = await open('iphone', {launch: '2026-01-01T00:00:00Z'});
    check('iPhone: subscribe in the app on your phone (no more "free in the browser")', /subscribe in the Altiro app on your phone/.test(await txt(page, '#trialPrice')) && !/free in the browser/.test(await txt(page, '#trialPrice')));
    check('iPhone: both store badges, "Now on iPhone and Android"', await shown(page, '#welcomeAppStore') && await shown(page, '#welcomePlayLink') && await txt(page, '#welcomeStoreNews')==='Now on iPhone and Android');
    await ctx.close();
  }
  // ---- In Spanish ----
  {
    const {ctx, page} = await open('desktop', {lang: 'es', launch: '2026-01-01T00:00:00Z'});
    check('Spanish: the h1, the price line, the questions, the day names and the reviews (translated, and says so)', /planificador híbrido/.test(await txt(page, '#screen-welcome h1')) && /suscríbete en la app de Altiro/.test(await txt(page, '#trialPrice'))
      && /Anual.*\$49\.99\/año/.test(await txt(page, '#pricing')) && await page.evaluate(()=> document.querySelector('.app-shots img').getAttribute('src')==='img/screens/1-today-es.webp')
      && await txt(page, '#faqTitle')==='Preguntas frecuentes' && await txt(page, '[data-hero-dow="0"]')==='LUN'
      && /^Altiro nació porque/.test(await txt(page, '#founderStory')) && await txt(page, '#founderName')==='– El equipo de Altiro'
      && await txt(page, '#founderTitle')==='Por qué existe Altiro'
      && await txt(page, '#testerQuotesTitle')==='Lo que opinan los usuarios reales de Altiro' && /^“Corro y levanto pesas/.test(await txt(page, '#testerQuoteRow blockquote'))
      && /traducida del inglés/.test(await txt(page, '#testerQuoteRow figcaption')) && await txt(page, '#reviewsAllLink')==='Ver todas las reseñas en el App Store', await txt(page, '#trialPrice'));
    await ctx.close();
  }
  // ---- The count: a real number from Supabase, from 10 up ----
  {
    const {ctx, page} = await open('desktop', {plans: 42});
    check('The count: Supabase\'s number of plans, shown ("42 people have built a training plan with Altiro")', await shown(page, '#proofCount') && await txt(page, '#proofCountText')==='42 people have built a training plan with Altiro');
    await ctx.close();
  }
  {
    const {ctx, page} = await open('desktop', {plans: 3});
    check('...under 10: no count', !(await shown(page, '#proofCount')));
    await ctx.close();
  }
  {
    const {ctx, page} = await open('desktop', {});
    const save = await page.evaluate(()=> [...document.querySelectorAll('body *')].some(e=> e.offsetParent && /didn't save/.test(e.textContent) && e.children.length===0));
    check('...Supabase not answering doesn\'t warn a visitor about a save', !save);
    await ctx.close();
  }
  // ---- A phone, 375px wide: the first screen and the tap targets ----
  {
    const ctx = await browser.newContext({ viewport: {width:375, height:812}, isMobile: true, hasTouch: true, userAgent: UA.android });
    const page = await ctx.newPage();
    await page.route(u=> !u.href.startsWith(base), r=> r.abort());
    await page.goto(base + 'index.html'); await sleep(800);
    const m = await page.evaluate(()=>{
      const scr = document.getElementById('screen-welcome');
      const small = [];
      scr.querySelectorAll('button, a, summary, input').forEach(el=>{
        if(el.closest('[hidden]') || getComputedStyle(el).display==='none') return;
        const rc = el.getBoundingClientRect(); if(rc.width && (rc.height < 44 || rc.width < 44)) small.push((el.textContent || el.placeholder || el.tagName).trim().slice(0, 20));
      });
      return {overflow: scr.scrollWidth - scr.clientWidth, cta: scr.querySelector('#heroCta [data-go="onb-goal"]').getBoundingClientRect().bottom, small};
    });
    check('375px: nothing wider than the screen, Start Free Week on the first screen', m.overflow===0 && m.cta <= 812, JSON.stringify(m));
    check('...every button and link on the welcome screen at least 44px', m.small.length===0, m.small.join(' | '));
    await ctx.close();
  }
  // ---- Not signed in: no made-up person in Settings; the exercise note says what exists ----
  {
    const {ctx, page} = await open('desktop', {proto: true});
    await page.evaluate(()=> [...document.querySelectorAll('.proto-pill')].find(p=> p.dataset.navId==='settings').click()); await sleep(200);
    check('Settings, not signed in: "Your account", "Not signed in" (no sample person)', await txt(page, '#profileName')==='Your account' && await txt(page, '#profileEmail')==='Not signed in');
    check('The exercise screen\'s note points at what exists (photo demos and form cues), not "coming soon"', !/coming soon|Placeholder/i.test(html.match(/demoPlaceholderNote: "([^"]*)"/)[1]) && /photo demos/.test(html.match(/demoPlaceholderNote: "([^"]*)"/)[1]));
    await ctx.close();
  }
  // ---- The team's navigator, with ?proto ----
  {
    const {ctx, page} = await open('desktop', {proto: true});
    check('With ?proto the navigator shows, with its labeled pills', await page.evaluate(()=> getComputedStyle(document.querySelector('.proto-nav')).display!=='none' && document.querySelectorAll('.proto-pill').length > 10 && document.querySelector('.proto-pill').textContent.length > 0));
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
