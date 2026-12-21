const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Founding members (docs/founding-members.md): the first 100 accounts get Altiro Pro free for life. Switched off
// until launch day; then a new account sees "X of 100 spots left" and three steps on Home (verify the email,
// build a plan, log a first workout), and claims a spot when all three are done: the founding badge opens
// ("Founding Member #64", with Share), Settings says "Free for life · Founding member #64 of 100", and the
// badge sits in the trophy case. Accounts numbered on launch day get the same welcome, once. Someone already
// paying is told to cancel the store subscription.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const text = el => (el ? el.textContent : '').replace(/\s+/g,' ').trim();
const DAY = 86400000, ago = d => new Date(Date.now() - d*DAY).toISOString();

function backend(o){
  const b = {claims: 0, sub: o.sub || null, status: o.status === undefined ? {open: true, spots: 100, taken: 63, left: 37, number: null} : o.status};
  const from = table => {
    let op = 'select';
    const api = { select(){ return api; }, eq(){ return api; }, is(){ return api; }, order(){ return api; }, gte(){ return api; }, lte(){ return api; }, not(){ return api; }, in(){ return api; },
      limit(){ return api; }, insert(){ op = 'insert'; return api; }, update(){ op = 'update'; return api; }, upsert(){ op = 'upsert'; return api; }, delete(){ op = 'delete'; return api; },
      maybeSingle(){
        if(table==='subscriptions') return Promise.resolve({data: b.sub, error:null});
        if(table==='profiles') return Promise.resolve({data: {id:'u1', goal:'both', training_days:[0,2,4], focus_ratio:2, intensity_idx:1, level:'beginner', equipment:'gym', plan_start:'2026-09-14', created_at: o.user && o.user.created_at}, error:null});
        if(op!=='select') return Promise.resolve({data: {id: 'x'+Math.random()}, error:null});
        return Promise.resolve({data:null, error:null});
      },
      single(){ return api.maybeSingle(); },
      then(r, j){ return Promise.resolve({data: op==='select' ? [] : null, error:null}).then(r, j); } };
    return api;
  };
  const rpc = async (name) => {
    if(o.notSetUp) return {data:null, error:{code:'PGRST202', message:'Could not find the function'}};
    if(name==='founding_status') return {data: b.status ? {...b.status} : null, error:null};
    if(name==='claim_founding_spot'){
      b.claims++;
      if(b.status.number) return {data:{ok:true, number:b.status.number, already:true}, error:null};
      if(!b.status.open) return {data:{ok:false, reason:'closed'}, error:null};
      if(b.status.left<=0) return {data:{ok:false, reason:'full'}, error:null};
      const n = b.status.taken + 1;
      b.status = {...b.status, taken: n, left: b.status.left - 1, number: n};
      b.sub = {status:'lifetime', expires_at:null, product_id:null, store:null};
      return {data:{ok:true, number:n}, error:null};
    }
    if(name==='promo_code_check' || name==='redeem_promo_code') return {data:null, error:{message:'?'}};
    return {data:null, error:{message:'?'}};
  };
  b.client = { auth: { async getSession(){ return {data:{session: o.user ? {user: o.user} : null}}; }, onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async signOut(){ return {error:null}; } },
    from, rpc, functions:{ async invoke(){ return {data:{connected:false}, error:null}; } } };
  return b;
}
async function app(o = {}){
  const b = backend(o);
  const dom = new JSDOM(html, {runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/',
    beforeParse(w){
      w.supabase = {createClient: ()=> b.client};
      w.__ALTIRO_TEST_TODAY__ = '2026-09-18';
      w.__ALTIRO_TEST_PRO_LAUNCH__ = '2026-01-01';
      w.__ALTIRO_TEST_IPHONE_WEB__ = false;
      if(o.lang) w.localStorage.setItem('altiro_lang', o.lang);
      if(o.seen) w.localStorage.setItem('altiro_founding_seen_u1', '1');
      if(o.firstWorkoutDone) w.localStorage.setItem('altiro_badges', JSON.stringify({uid:'u1', badges:{day_one:'2026-09-16', first_workout:'2026-09-17'}}));
      if(o.canvas){
        // A drawing surface that does nothing, a PNG that takes o.canvas ms to make, and the browser's share
        // sheet -- each counted.
        const ctx = new Proxy({}, {get: (t, k)=> k==='measureText' ? ()=>({width: 10}) : (k==='createRadialGradient' || k==='createLinearGradient') ? ()=>({addColorStop(){}}) : (k in t ? t[k] : ()=>{}), set: (t, k, v)=>{ t[k] = v; return true; }});
        w.HTMLCanvasElement.prototype.getContext = ()=> ctx;
        w.HTMLCanvasElement.prototype.toBlob = function(cb){ b.pngs = (b.pngs||0) + 1; setTimeout(()=> cb(new w.Blob(['png'], {type:'image/png'})), o.canvas); };
        w.Image = class { set src(v){ setTimeout(()=> this.onload && this.onload(), 5); } };
        b.shares = [];
        w.navigator.canShare = ()=> true;
        w.navigator.share = d=> new Promise(r=>{ b.shares.push(d); setTimeout(r, 200); });
      }
    }});
  await wait(o.user ? 1000 : 200);
  const doc = dom.window.document, go = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
  return {dom, doc, go, b, w: dom.window};
}
// (An older account is made a fixed day before the test's "today" (Sep 18, 2026), not 90 days before the real
// date: from Dec 18, 2026 that's after the test's today, so it would be joining in the future.)
const user = (days) => { const at = days > 30 ? '2026-08-01T12:00:00.000Z' : ago(days); return {id:'u1', email:'new@example.com', created_at: at, email_confirmed_at: at, user_metadata: {}, app_metadata: {provider:'email'}}; };
const badgeOpen = d => !d.getElementById('badgeOverlay').hidden && /Founding Member #/.test(text(d.getElementById('badgeBody')));

async function logWorkout(a){
  const doc = a.doc;
  a.go('home'); await wait(20);
  // (A new account's "first workout" card opens on Home about 1.5 seconds in. A person can't reach the add
  // button behind it, so wait for it and close it with "Later", as they would -- otherwise the card could open
  // mid-way, under the add sheet, and hold back the badge that follows.)
  await wait(1600);
  if(!doc.getElementById('firstWorkoutOverlay').hidden){ doc.getElementById('fwLaterBtn').click(); await wait(20); }
  doc.getElementById('addTodayWorkoutBtn').click(); await wait(20);
  doc.getElementById('manualNameInput').value = 'First Walk';
  doc.getElementById('manualNameInput').dispatchEvent(new a.w.Event('input', {bubbles:true}));
  [...doc.querySelectorAll('#manualTypeRow .type-btn')].find(b=>b.dataset.type==='run').click();
  doc.getElementById('createCompletedToggle').click();
  doc.getElementById('manualDistanceInput').value = '1';
  doc.getElementById('saveManualEntry').click();
  await wait(100);
  if(!doc.getElementById('dayDetailOverlay').hidden) doc.getElementById('closeDayDetail').click();
  for(let i=0; i<4; i++){
    if(!doc.getElementById('badgeOverlay').hidden && !badgeOpen(doc)) doc.getElementById('badgeDoneBtn').click();
    await wait(60);
  }
  a.go('home'); await wait(60);
}

(async () => {
  // ---- Not set up yet, or set up but not launched: nothing shows ----
  {
    const a = await app({user: user(2), notSetUp: true});
    a.go('home'); await wait(30);
    check('Before the SQL is set up: no founding card, no claim', a.doc.getElementById('foundingCard').hidden && a.b.claims===0);
    a.dom.window.close();
    const c = await app({user: user(2), status: {open: false, spots: 100, taken: 0, left: 100, number: null}});
    c.go('home'); await wait(30);
    check('Set up but not launched (closed): no founding card', c.doc.getElementById('foundingCard').hidden && c.b.claims===0);
    c.dom.window.close();
  }
  // ---- Share on the founding badge: the card is made while the badge shows, so Share is instant ----
  {
    // (A slow card -- 1.5 s -- so the tap comes before it's ready.)
    const a = await app({user: user(2), canvas: 1500});
    await logWorkout(a);
    await wait(100);
    const btn = a.doc.getElementById('founderShareBtn');
    btn.click();
    check('Tapped before the card is ready: "Preparing…" on the button', btn.textContent==='Preparing…' && btn.classList.contains('busy'), btn.textContent);
    btn.click(); btn.click(); await wait(2000);
    check('...more taps do nothing: one card made, one share sheet', a.b.pngs===1 && a.b.shares.length===1 && a.b.shares[0].files[0].name==='altiro-founding-member-64.png', JSON.stringify({pngs: a.b.pngs, shares: a.b.shares.length}));
    check('...and the button says "Share" again', btn.textContent==='Share' && !btn.classList.contains('busy'));
    btn.click(); await wait(20);
    check('Shared again: the card already made is reused, the share sheet opens straight away', a.b.pngs===1 && a.b.shares.length===2 && btn.textContent==='Share');
    a.dom.window.close();
  }
  {
    const a = await app({user: user(2), canvas: 120});
    await logWorkout(a);
    await wait(1200);
    check('The card is made while the badge is on screen, before any tap', a.b.pngs===1 && a.b.shares.length===0);
    const btn = a.doc.getElementById('founderShareBtn');
    btn.click(); await wait(20);
    check('...so Share opens the share sheet straight away (no "Preparing…")', a.b.shares.length===1 && btn.textContent==='Share');
    a.dom.window.close();
  }
  // ---- Signed out: the Welcome page says how many spots are left ----
  {
    const a = await app();
    const ban = a.doc.getElementById('welcomeFounding');
    check('Welcome page: "FOUNDING MEMBERS: 37 OF 100 SPOTS LEFT"', !ban.hidden && /FOUNDING MEMBERS: 37 OF 100 SPOTS LEFT/.test(text(ban)) && /free for life/.test(text(ban)), text(ban));
    // ...and big, right above Start Free Week.
    const hero = a.doc.getElementById('welcomeFoundingHero');
    check('Above Start Free Week: a big "37 / 100 spots left"', !hero.hidden && hero.nextElementSibling.id==='heroCta' && hero.querySelector('.fh-num').textContent==='37' && /\/ 100/.test(text(hero)) && /spots left/i.test(text(hero)), text(hero));
    check('...a bar of the ones claimed (63 of 100)', hero.querySelector('.fh-bar i').style.width==='63%' && /63 claimed/.test(text(hero)) && /37 left/.test(text(hero)), text(hero));
    check('...and what a spot gets you', /free for life/.test(text(hero)) && hero.getAttribute('aria-label')==='Founding members: 37 of 100 spots left');
    a.doc.querySelector('.welcome-lang .lang-btn[data-lang="es"]').click(); await wait(20);
    check('...in Spanish too', /Miembros fundadores/i.test(text(hero)) && /lugares libres/i.test(text(hero)) && /63 ocupados/.test(text(hero)) && /gratis de por vida/.test(text(hero)), text(hero));
    a.dom.window.close();
    const one = await app({status: {open: true, spots: 100, taken: 99, left: 1, number: null}});
    check('One left: "1 / 100 spot left"', /spot left/i.test(text(one.doc.getElementById('welcomeFoundingHero'))) && !/spots left/i.test(text(one.doc.getElementById('welcomeFoundingHero'))), text(one.doc.getElementById('welcomeFoundingHero')));
    one.dom.window.close();
    const full = await app({status: {open: true, spots: 100, taken: 100, left: 0, number: null}});
    check('...gone once all 100 are taken', full.doc.getElementById('welcomeFounding').hidden && full.doc.getElementById('welcomeFoundingHero').hidden);
    full.dom.window.close();
  }
  // ---- A new account after launch ----
  {
    const a = await app({user: user(2)});
    a.go('home'); await wait(30);
    const card = a.doc.getElementById('foundingCard');
    check('Home: "37 of 100 spots left", the three steps', !card.hidden && /37 of 100 spots left/.test(text(card))
      && card.querySelectorAll('.ck-item').length===3, text(card).slice(0, 120));
    // (The count is in the card's title already: "37 of 100 spots left" -- not said twice.)
    check('...email and plan done, the workout to go: "Log your first workout to claim your spot."',
      card.querySelectorAll('.ck-item.done').length===2 && /Log your first workout to claim your spot\./.test(text(card)) && !/spot\. 37 left/.test(text(card)) && a.b.claims===0, text(card));
    check('...and it says plainly what happens if the 100 fill first', /If all 100 spots fill first, you still get the free week/.test(text(card)));
    check('...the only checklist on Home: Getting started waits (no second "do your first workout")', a.doc.getElementById('homeChecklist').hidden);
    await logWorkout(a);
    await wait(300);
    check('Logging the first workout claims the spot', a.b.claims===1);
    const body = text(a.doc.getElementById('badgeBody'));
    check('...the founding badge opens: "Founding Member #64", the thank-you, signed by the team, with Share',
      badgeOpen(a.doc) && /Founding Member #64/.test(body) && /Altiro Pro is yours for life/.test(body) && /The Altiro team/.test(body) && !!a.doc.getElementById('founderShareBtn'), body);
    check('...no note about cancelling (they weren\'t paying)', !a.doc.querySelector('#badgeBody .founder-paying'));
    a.doc.getElementById('badgeDoneBtn').click(); await wait(400);
    a.go('home'); await wait(30);
    check('...the card on Home is gone', a.doc.getElementById('foundingCard').hidden);
    check('...and Getting started takes its place, the first workout ticked', !a.doc.getElementById('homeChecklist').hidden && !!a.doc.querySelector('#homeChecklist [data-ck="workout"].done'), text(a.doc.getElementById('homeChecklist')).slice(0, 120));
    a.go('settings'); await wait(60);
    check('Settings: "Free for life · Founding member #64 of 100"', /Free for life/.test(text(a.doc.getElementById('proStatusTitle'))) && text(a.doc.getElementById('proStatusSub'))==='Founding member #64 of 100',
      text(a.doc.getElementById('proStatusTitle')) + ' | ' + text(a.doc.getElementById('proStatusSub')));
    a.go('progress'); await wait(40);
    check('Trophy case: the founding badge, in its own group', !!a.doc.querySelector('#trophyCase [data-founder]') && /Founding member #64/.test(text(a.doc.getElementById('trophyCase'))));
    a.dom.window.close();
  }
  // ---- Launch day: an account numbered then, opening the app ----
  {
    const a = await app({user: user(90), status: {open: true, spots: 100, taken: 40, left: 60, number: 12}, sub: {status:'lifetime'}});
    a.go('home'); await wait(1600);
    // (A brand-new test account gets its Day One welcome first; the founding one comes right after it --
    // waited for, not timed: on a busy machine either can take a little longer.)
    for(let i=0; i<30 && a.doc.getElementById('badgeOverlay').hidden; i++) await wait(100);
    if(!badgeOpen(a.doc) && !a.doc.getElementById('badgeOverlay').hidden){ a.doc.getElementById('badgeDoneBtn').click(); await wait(300); }
    for(let i=0; i<30 && !badgeOpen(a.doc); i++) await wait(100);
    check('Numbered on launch day: the welcome opens once ("Founding Member #12")', badgeOpen(a.doc) && /#12/.test(text(a.doc.getElementById('badgeBody'))), text(a.doc.getElementById('badgeBody')).slice(0, 80));
    check('...no claim needed, and no "spots left" card for them', a.b.claims===0 && a.doc.getElementById('foundingCard').hidden);
    a.dom.window.close();
    const again = await app({user: user(90), status: {open: true, spots: 100, taken: 40, left: 60, number: 12}, sub: {status:'lifetime'}, seen: true});
    again.go('home'); await wait(1600);
    if(!badgeOpen(again.doc) && !again.doc.getElementById('badgeOverlay').hidden){ again.doc.getElementById('badgeDoneBtn').click(); await wait(800); }
    check('...and not again the next time', !badgeOpen(again.doc));
    again.dom.window.close();
  }
  // ---- Someone already paying claims a spot ----
  {
    const future = new Date(Date.now() + 300*DAY).toISOString();
    const a = await app({user: user(3), firstWorkoutDone: true, sub: {status:'active', expires_at: future, product_id:'altiro_pro_yearly', store:'play_store'}});
    a.go('home'); await wait(1600);
    const pay = a.doc.querySelector('#badgeBody .founder-paying');
    check('Already subscribed: the badge says to cancel it in Google Play, with the link', a.b.claims===1 && badgeOpen(a.doc) && !!pay && /Google Play/.test(text(pay)) && /Manage subscription/.test(text(pay)), pay ? text(pay) : text(a.doc.getElementById('badgeBody')).slice(0, 80));
    a.dom.window.close();
  }
  // ---- All 100 taken ----
  {
    const a = await app({user: user(2), status: {open: true, spots: 100, taken: 100, left: 0, number: null}});
    a.go('home'); await wait(30);
    check('All 100 taken: no founding card', a.doc.getElementById('foundingCard').hidden);
    a.dom.window.close();
  }
  // ---- Spanish ----
  {
    const a = await app({user: user(2), lang: 'es'});
    a.go('home'); await wait(30);
    check('Spanish: "Quedan 37 de 100 lugares"', /Quedan 37 de 100 lugares/.test(text(a.doc.getElementById('foundingCard'))), text(a.doc.getElementById('foundingCard')).slice(0, 80));
    a.dom.window.close();
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
