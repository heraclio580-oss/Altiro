// Readies www/index.html for the website (run by .github/workflows/deploy-pages.yml after minify-inline.js; the
// source and the store apps keep it as it is):
//   - The Prototype Navigator (the team's screen picker, between the proto-nav:start/end comments) is taken
//     out: visitors never get it, not even hidden.
//   - The app's code (the page's one big inline script) moves to its own file, app.<hash>.js, loaded in the
//     same place: the page itself becomes small and fast to fetch, and the code is cached between visits
//     (a new version gets a new name).
//   - The public numbers (from the altiro_public_stats function in Supabase, fetched by the deploy) go into the
//     welcome screen's count, so it's in the page itself; the app keeps it current after that.
//
//   node scripts/publish-web.js www [stats.json]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const dir = process.argv[2] || 'www';
const statsFile = process.argv[3];
const file = path.join(dir, 'index.html');
let html = fs.readFileSync(file, 'utf8');
const before = html.length;

// 1. The team-only navigator.
const navStart = html.indexOf('<!-- proto-nav:start'), navEnd = html.indexOf('<!-- proto-nav:end -->');
if(navStart < 0 || navEnd < navStart) throw new Error('publish-web: the proto-nav:start/end comments are missing');
html = html.slice(0, navStart) + html.slice(navEnd + '<!-- proto-nav:end -->'.length);

// 2. The app's code, to its own file.
let biggest = null;
html.replace(/<script>([\s\S]*?)<\/script>/g, (m, code, at)=>{ if(!biggest || code.length > biggest.code.length) biggest = {m, code, at}; return m; });
if(!biggest || biggest.code.length < 100000) throw new Error('publish-web: the app script was not found');
const name = 'app.' + crypto.createHash('sha256').update(biggest.code).digest('hex').slice(0, 12) + '.js';
fs.writeFileSync(path.join(dir, name), biggest.code);
html = html.slice(0, biggest.at) + `<script src="${name}"></script>` + html.slice(biggest.at + biggest.m.length);

// 3. The welcome screen's count (only a real number, and only from PROOF_MIN up -- the same rule as the app).
let stats = {};
try{ if(statsFile) stats = JSON.parse(fs.readFileSync(statsFile, 'utf8')) || {}; }catch(e){ stats = {}; }
const min = Number((biggest.code.match(/PROOF_MIN\s*=\s*(\d+)/) || [])[1]) || 10;
const plans = Number(stats.plans);
if(Number.isInteger(plans) && plans >= min){
  html = html.replace('<div class="proof-count" id="proofCount" hidden>', '<div class="proof-count" id="proofCount">')
    .replace('<span id="proofCountText"></span>', `<span id="proofCountText">${plans.toLocaleString('en-US')} people have built a training plan with Altiro</span>`);
}

fs.writeFileSync(file, html);
console.log(`${file}: ${before} -> ${html.length} bytes; the app's code in ${name} (${biggest.code.length} bytes)` +
  (Number.isInteger(plans) && plans >= min ? `; count: ${plans}` : '; no count'));
