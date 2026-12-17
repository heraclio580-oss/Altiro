const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Promo codes: a friend's code (MARCUS) gives a new account an extra free month of Pro on top of the free week,
// and stays on the account so the friend can be paid for each follower who subscribes (docs/promo-codes.md).
// Typed on the sign-up screen or filled in from a ?promo= link, it's put on the account at the first sign-in;
// in the free week it can also be added in Settings. Only once, only in the first week, only a real code.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const text = el => (el ? el.textContent : '').replace(/\s+/g,' ').trim();
const DAY = 86400000, ago = d => new Date(Date.now() - d*DAY).toISOString();
const CODES = {MARCUS: 30};

function backend(o){
  const b = {redemption: null, rpcCalls: []};
  const from = table => {
    const api = { select(){ return api; }, eq(){ return api; }, is(){ return api; }, order(){ return api; }, gte(){ return api; }, lte(){ return api; }, not(){ return api; }, in(){ return api; },
      limit(){ return api; }, insert(){ return api; }, update(){ return api; }, upsert(){ return api; }, delete(){ return api; },
      maybeSingle(){
        if(table==='promo_redemptions') return Promise.resolve(o.noTables ? {data:null, error:{code:'42P01', message:'relation "promo_redemptions" does not exist'}} : {data: b.redemption, error:null});
        if(table==='profiles') return Promise.resolve({data: {id:'u1', goal:'both', training_days:[0,2,4], focus_ratio:2, intensity_idx:1, level:'beginner', equipment:'gym', plan_start:'2026-09-14'}, error:null});
        return Promise.resolve({data:null, error:null});
      },
      single(){ return api.maybeSingle(); },
      then(r, j){ return Promise.resolve({data: [], error:null}).then(r, j); } };
    return api;
  };
  const rpc = async (name, args) => {
    b.rpcCalls.push([name, args.p_code]);
    if(o.noTables) return {data:null, error:{code:'PGRST202', message:'Could not find the function'}};
    const code = String(args.p_code || '').trim().toUpperCase();
    if(name==='promo_code_check') return {data: CODES[code] ? {free_days: CODES[code]} : null, error:null};
    if(name==='redeem_promo_code'){
      if(!o.user) return {data:{ok:false, reason:'signed_out'}, error:null};
      if(b.redemption) return {data:{ok:false, reason:'already', code:b.redemption.code, free_days:b.redemption.free_days}, error:null};
      if(!CODES[code]) return {data:{ok:false, reason:'invalid'}, error:null};
      if(Date.parse(o.user.created_at) < Date.now() - 7*DAY) return {data:{ok:false, reason:'too_late'}, error:null};
      b.redemption = {code, free_days: CODES[code]};
      return {data:{ok:true, code, free_days: CODES[code]}, error:null};
    }
    return {data:null, error:{message:'?'}};
  };
  b.client = { auth: { async getSession(){ return {data:{session: o.user ? {user: o.user} : null}}; }, onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async signOut(){ return {error:null}; } },
    from, rpc, functions:{ async invoke(){ return {data:{connected:false}, error:null}; } } };
  return b;
}
async function app(o = {}){
  const b = backend(o);
  const dom = new JSDOM(html, {runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/' + (o.query || ''),
    beforeParse(w){
      w.supabase = {createClient: ()=> b.client};
      w.__ALTIRO_TEST_TODAY__ = '2026-09-16';
      w.__ALTIRO_TEST_PRO_LAUNCH__ = '2026-01-01';
      w.__ALTIRO_TEST_IPHONE_WEB__ = false;
      if(o.pending) w.localStorage.setItem('altiro_promo_pending', o.pending);
      if(o.lang) w.localStorage.setItem('altiro_lang', o.lang);
    }});
  await wait(o.user ? 700 : 120);
  const doc = dom.window.document, go = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
  const pending = () => dom.window.localStorage.getItem('altiro_promo_pending');
  return {dom, doc, go, b, pending};
}
const user = (days, md) => ({id:'u1', email:'new@example.com', created_at: ago(days), user_metadata: md || {}});

(async () => {
  // ---- Signed out: the sign-up screen ----
  {
    const a = await app();
    a.go('onb-account'); await new Promise(r=> setTimeout(r, 20));
    const box = a.doc.getElementById('promoBox');
    check('Sign-up screen: "Have a promo code? (optional)"', !box.hidden && !a.doc.getElementById('promoToggleBtn').hidden && text(a.doc.getElementById('promoToggleBtn'))==='Have a promo code? (optional)');
    a.doc.getElementById('promoToggleBtn').click();
    check('...tapping it opens a code box', !a.doc.getElementById('promoEntry').hidden);
    a.doc.getElementById('promoInput').value = 'nope';
    a.doc.getElementById('promoApplyBtn').click(); await wait(20);
    check('A code that isn\'t real: "That code isn\'t valid"', /isn't valid/.test(text(a.doc.getElementById('promoNote'))) && !a.pending(), text(a.doc.getElementById('promoNote')));
    a.doc.getElementById('promoInput').value = ' marcus ';
    a.doc.getElementById('promoApplyBtn').click(); await wait(20);
    check('A real one (any case, spaces): "Code MARCUS: an extra free month of Pro, on top of the free week. Create your account above to get it."',
      text(a.doc.getElementById('promoNote'))==='Code MARCUS: an extra free month of Pro, on top of the free week. Create your account above to get it.' && a.pending()==='MARCUS' && a.doc.getElementById('promoEntry').hidden, text(a.doc.getElementById('promoNote')));
    a.doc.getElementById('toggleAuthMode').click();
    check('Signing in to an existing account: no code box', box.hidden);
    a.dom.window.close();
  }
  {
    const a = await app({query: '?promo=marcus'});
    a.go('onb-account'); await wait(20);
    check('From a friend\'s link (?promo=marcus): the code is already there', a.pending()==='MARCUS' && a.doc.getElementById('promoToggleBtn').hidden
      && /^Code MARCUS: an extra free month/.test(text(a.doc.getElementById('promoNote'))), text(a.doc.getElementById('promoNote')));
    a.dom.window.close();
    const bad = await app({query: '?promo=typo123'});
    check('...a link with a code that isn\'t real is dropped', !bad.pending());
    bad.dom.window.close();
  }
  {
    const a = await app({query: '?promo=marcus', lang: 'es'});
    a.go('onb-account'); await wait(20);
    check('Spanish: "Código MARCUS: un mes extra gratis de Pro, además de la semana gratis"', /^Código MARCUS: un mes extra gratis de Pro, además de la semana gratis/.test(text(a.doc.getElementById('promoNote'))), text(a.doc.getElementById('promoNote')));
    a.dom.window.close();
  }

  // ---- Signed in ----
  {
    const a = await app({user: user(2), pending: 'MARCUS'});
    check('First sign-in with a code waiting: it goes on the account', a.b.redemption && a.b.redemption.code==='MARCUS' && !a.pending());
    a.go('settings'); await wait(30);
    const title = text(a.doc.getElementById('proStatusTitle'));
    check('...the free trial is the week plus a month (35 days left, 2 days in)', title==='Free trial: 35 days left', title);
    check('...and Settings shows the code', !a.doc.getElementById('promoSettings').hidden && text(a.doc.getElementById('promoSettingsText'))==='Promo code MARCUS: an extra free month, included in your free trial.' && a.doc.getElementById('promoSettingsEntry').hidden, text(a.doc.getElementById('promoSettingsText')));
    a.dom.window.close();
  }
  {
    const a = await app({user: user(1, {promo_code: 'marcus'})});
    check('An email sign-up confirmed on another device: the code it carried goes on the account', a.b.redemption && a.b.redemption.code==='MARCUS');
    a.dom.window.close();
  }
  {
    const a = await app({user: user(3)});
    a.go('settings'); await wait(30);
    check('In the free week with no code: Settings offers to add one', !a.doc.getElementById('promoSettings').hidden && !a.doc.getElementById('promoSettingsEntry').hidden
      && /Add it during your free week/.test(text(a.doc.getElementById('promoSettingsText'))));
    a.doc.getElementById('promoSettingsInput').value = 'marcus';
    a.doc.getElementById('promoSettingsApply').click(); await wait(40);
    check('...adding MARCUS there: 34 days left, and the code shown', text(a.doc.getElementById('proStatusTitle'))==='Free trial: 34 days left'
      && /^Promo code MARCUS/.test(text(a.doc.getElementById('promoSettingsText'))) && a.doc.getElementById('promoSettingsEntry').hidden, text(a.doc.getElementById('proStatusTitle')));
    a.dom.window.close();
  }
  {
    const a = await app({user: user(10), pending: 'MARCUS'});
    check('An account past its first week: a waiting code isn\'t put on (and is let go)', !a.b.redemption && !a.pending());
    a.go('settings'); await wait(30);
    check('...and Settings has no promo code line', a.doc.getElementById('promoSettings').hidden);
    a.dom.window.close();
  }
  {
    const a = await app({user: user(2), pending: 'MARCUS', noTables: true});
    a.go('settings'); await wait(30);
    check('Before the promo code tables are set up: nothing breaks, the free week as before', text(a.doc.getElementById('proStatusTitle'))==='Free trial: 5 days left' && a.pending()==='MARCUS', text(a.doc.getElementById('proStatusTitle')));
    a.dom.window.close();
  }

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
