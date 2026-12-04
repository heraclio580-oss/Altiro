const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// The SEO basics on every page in the sitemap (from the SEO audit): a title of 30-60 characters that carries
// the page's H1, a description of 110-160, a canonical to itself, social cards, exactly one H1, no skipped
// heading levels, the Organization markup (with its company profiles), a size on every image, and no paragraph
// over 6 sentences. Read from the page files as written (no scripts run), as a crawler first sees them.
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const www = path.join(__dirname, '..', 'www');
const sitemap = fs.readFileSync(path.join(www, 'sitemap.xml'), 'utf8');
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=> m[1]);
check('The sitemap lists the pages', urls.length>=9, urls.length);
const words = t=> t.toLowerCase().match(/[a-záéíóúñ0-9+]{4,}/g) || [];

for(const url of urls){
  const file = url.replace('https://getaltiro.app/', '') || 'index.html';
  const html = fs.readFileSync(path.join(www, file), 'utf8');
  const doc = new JSDOM(html).window.document;
  const name = file;
  const title = (doc.querySelector('title') || {}).textContent || '';
  check(`${name}: title is 30-60 characters`, title.length>=30 && title.length<=60, `${title.length}: ${title}`);
  const desc = (doc.querySelector('meta[name="description"]') || {}).content || '';
  check(`${name}: description is 110-160 characters`, desc.length>=110 && desc.length<=160, desc.length);
  const canon = doc.querySelector('link[rel="canonical"]');
  check(`${name}: canonical is the page itself`, !!canon && canon.href===url, canon && canon.href);
  check(`${name}: social cards (og:title, og:description, og:image, twitter:card)`,
    ['og:title','og:description','og:image'].every(p=> doc.querySelector(`meta[property="${p}"]`)) && !!doc.querySelector('meta[name="twitter:card"]'));
  const h1s = doc.querySelectorAll('h1');
  check(`${name}: exactly one H1`, h1s.length===1, h1s.length);
  if(h1s.length){
    const shared = words(h1s[0].textContent).filter(w=> words(title).includes(w));
    check(`${name}: the title carries the H1's words`, shared.length>=1, `${title} | ${h1s[0].textContent.trim()}`);
  }
  // (The app's screens on the homepage are only in its markup; the welcome screen is the page.)
  const scope = name==='index.html' ? doc.getElementById('screen-welcome') : doc.body;
  let prev = 1, skipped = [];
  scope.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(h=>{ const n = +h.tagName[1]; if(n>prev+1) skipped.push(`${h.tagName} ${h.textContent.trim().slice(0,30)}`); prev = n; });
  check(`${name}: no heading level skipped`, !skipped.length, skipped.join('; '));
  const ld = [...doc.querySelectorAll('script[type="application/ld+json"]')].map(s=> JSON.parse(s.textContent));
  const nodes = ld.flatMap(x=> x['@graph'] || [x]);
  const org = nodes.find(n=> n['@type']==='Organization');
  if(['index.html','terms.html','privacy.html','support.html','delete-account.html'].includes(name)){
    check(`${name}: Organization markup with its company profiles`, !!org && org.name==='Altiro' && (org.sameAs||[]).length>=2, org && JSON.stringify(org.sameAs));
  }
  const noSize = [...doc.querySelectorAll('img')].filter(i=> !i.getAttribute('width') || !i.getAttribute('height')).map(i=> i.getAttribute('src') || i.id);
  check(`${name}: every image has a width and height`, !noSize.length, noSize.join(', '));
  if(name!=='index.html'){
    const long = [...doc.querySelectorAll('p')].map(p=> p.textContent.replace(/\s+/g,' ').trim())
      .filter(t=> t.split(/(?<=[.!?])\s+/).filter(Boolean).length>6);
    check(`${name}: no paragraph over 6 sentences`, !long.length, long.map(t=> t.slice(0,60)).join(' | '));
  }
}
// The small pages have a real picture of the app, with alt text that says what it shows.
for(const f of ['terms.html','privacy.html','support.html']){
  const doc = new JSDOM(fs.readFileSync(path.join(www, f), 'utf8')).window.document;
  const imgs = [...doc.querySelectorAll('figure.shot img')];
  check(`${f}: a screenshot with alt text`, imgs.length>=1 && imgs.every(i=> i.alt.length>=30 && fs.existsSync(path.join(www, i.getAttribute('src')))), imgs.length);
}
// The pages that were missing one open with a definition ("Altiro is ...", "Deleting your Altiro account is ...").
const del = new JSDOM(fs.readFileSync(path.join(www, 'delete-account.html'), 'utf8')).window.document;
check('delete-account.html: opens with "Deleting your Altiro account is ..."', /^Deleting your Altiro account is permanent/.test(del.querySelector('main > p:not(.updated)').textContent.trim()));
const home = new JSDOM(fs.readFileSync(path.join(www, 'index.html'), 'utf8')).window.document;
check('index.html: the first point says what Altiro is', /^Altiro is one plan for your runs and your lifts/.test(home.querySelector('[data-i18n="bullet1"]').textContent));
// IndexNow: the key file the deploy names is on the site.
const keys = fs.readdirSync(www).filter(f=> /^[0-9a-f]{32}\.txt$/.test(f));
check('IndexNow key file on the site (its name is its content)', keys.length===1 && fs.readFileSync(path.join(www, keys[0]), 'utf8')===keys[0].slice(0, 32), keys.join(','));
console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
