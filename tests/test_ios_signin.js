const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const nodeCrypto = require('crypto');

// Signing in inside the iPhone app, never sent out to Safari (Apple turns such apps away): Sign in with Apple
// is Apple's own sheet (the AppleSignIn plugin), its token signing in to Supabase with a one-time value (nonce)
// whose SHA-256 Apple got; the name Apple gives (first time only) is kept on the account. Google opens in a
// browser window inside the app (the Browser plugin), which closes once it hands back. On Android, and without
// the plugins, as before (the phone's browser). And a brand-new account with no plan yet -- Google or Apple
// from "I have an account" -- gets the plan questions (signed in already, they end in building the plan), or,
// with answers given before signing in, its plan straight away; an older account is never sent back to them.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const sha256 = t => nodeCrypto.createHash('sha256').update(t).digest('hex');

function backend(opts){
  const log = {oauth: [], idToken: [], updateUser: [], exchanged: [], profileUpdates: []};
  const now = new Date().toISOString(), old = '2025-01-10T10:00:00Z';
  const user = {id:'u1', email:'sam@example.com', created_at: opts.newAccount ? now : old, user_metadata:{}, app_metadata:{provider:'apple'}};
  const profile = opts.profile!==undefined ? opts.profile
    : {id:'u1', full_name:'Sam', goal:'mix', level:'intermediate', training_days:[0,2,4], focus_ratio:2, intensity_idx:1, plan_start:'2026-09-14', created_at: user.created_at};
  let session = null;
  function from(table){
    let upd = null;
    const api = { select(){return api;}, eq(){ if(upd && table==='profiles'){ log.profileUpdates.push(upd); upd = null; } return api; }, order(){return api;}, in(){return api;}, is(){return api;}, gte(){return api;}, lte(){return api;}, limit(){return api;}, not(){return api;},
      upsert(){return api;}, update(p){ upd = p; return api; }, insert(){return api;}, delete(){return api;},
      maybeSingle(){ return Promise.resolve({data: table==='profiles' && session ? profile : null, error:null}); },
      single(){ return api.maybeSingle(); }, then(res, rej){ return Promise.resolve({data:[], error:null}).then(res, rej); } };
    return api;
  }
  const client = settings => {
    const pkce = !!(settings && settings.auth && settings.auth.flowType==='pkce');
    return {
      auth: {
        async getSession(){ return {data:{session: pkce ? null : session}}; },
        onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; },
        async signOut(){ session = null; return {}; },
        async signInWithOAuth(o){ log.oauth.push({...o, pkce}); return {data:{url: 'https://example.supabase.co/auth/v1/authorize?provider=' + o.provider}, error:null}; },
        async signInWithIdToken(o){ log.idToken.push({...o, pkce}); if(opts.idTokenError) return {data:{}, error:{message:'bad token'}}; session = {user}; return {data:{user, session}, error:null}; },
        async updateUser(o){ log.updateUser.push(o); user.user_metadata = {...user.user_metadata, ...(o.data||{})}; return {data:{user}, error:null}; },
        async exchangeCodeForSession(code){ log.exchanged.push({code, pkce}); return {data:{session:{access_token:'A', refresh_token:'R', user}}, error:null}; },
        async setSession(t){ session = {user, ...t}; return {data:{session}, error:null}; },
      },
      from,
      functions: { async invoke(){ return {data:{connected:false}, error:null}; } },
    };
  };
  return {log, createClient: (url, key, settings) => client(settings)};
}
async function open(opts){
  const be = backend(opts);
  const listeners = {}, plugins = {apple: [], browserOpen: [], browserClose: 0};
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://localhost/',
    beforeParse(w){
      Object.defineProperty(w, 'crypto', {value: nodeCrypto.webcrypto, configurable: true});
      w.TextEncoder = TextEncoder;
      const P = { App: { addListener(n, fn){ listeners[n] = fn; return Promise.resolve({remove(){}}); }, getLaunchUrl: async () => undefined } };
      if(opts.plugins!==false){
        P.AppleSignIn = { async signIn(o){ plugins.apple.push(o); if(opts.cancel) throw Object.assign(new Error('Sign in was canceled.'), {code:'SIGN_IN_CANCELED'}); return {idToken:'APPLE.JWT', authorizationCode:'c', user:'001.abc', email:'sam@example.com', givenName: opts.noName ? null : 'Sam', familyName: opts.noName ? null : 'Rivers'}; } };
        P.Browser = { async open(o){ plugins.browserOpen.push(o); }, async close(){ plugins.browserClose++; }, addListener(){ return Promise.resolve({remove(){}}); } };
      }
      w.Capacitor = { isNativePlatform: () => true, getPlatform: () => opts.platform || 'ios', Plugins: P };
      w.supabase = { createClient: be.createClient };
      w.__ALTIRO_TEST_TODAY__ = '2026-09-18';
      w.localStorage.setItem('altiro_auth_providers', JSON.stringify({google:true, apple:true}));
      w.fetch = async () => ({ok:true, json: async () => ({external: {google:true, apple:true}})});
    } });
  await wait(300);
  const doc = dom.window.document;
  const toAccount = async () => { doc.getElementById('welcomeSignInBtn').click(); await wait(20); };
  const screen = () => [...doc.querySelectorAll('.screen')].filter(x=>!x.hidden).map(x=>x.id).join(',');
  return {w: dom.window, doc, log: be.log, listeners, plugins, toAccount, screen};
}

// The two sign-in plugins are for the iPhone app only, and Google's sign-in sheet (SocialLogin) for the Android
// app only: each build lists the plugins it takes, which must be every other native plugin (one added later and
// left off would be missing from that app).
{
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const cap = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'capacitor.config.json'), 'utf8'));
  const IOS_ONLY = ['@capacitor/browser', '@capawesome/capacitor-apple-sign-in'], ANDROID_ONLY = ['@capgo/capacitor-social-login'];
  const native = Object.keys(pkg.dependencies).filter(d=> { try{ return !!JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'node_modules', d, 'package.json'), 'utf8')).capacitor; }catch(e){ return false; } });
  const android = (cap.android && cap.android.includePlugins) || [], ios = (cap.ios && cap.ios.includePlugins) || [];
  check('The iPhone-only sign-in plugins are installed', IOS_ONLY.every(d=> pkg.dependencies[d]));
  check('...and the Android-only one', ANDROID_ONLY.every(d=> pkg.dependencies[d]));
  check('Android takes every native plugin but the iPhone-only two', native.filter(d=> !IOS_ONLY.includes(d)).sort().join()===[...android].sort().join(), `${native.join()} / ${android.join()}`);
  check('The iPhone takes every native plugin but the Android-only one', native.filter(d=> !ANDROID_ONLY.includes(d)).sort().join()===[...ios].sort().join(), `${native.join()} / ${ios.join()}`);
  check('Google\'s sheet plugin brings only Google (no Facebook, Apple or X code)', JSON.stringify(cap.plugins && cap.plugins.SocialLogin && cap.plugins.SocialLogin.providers)==='{"google":true,"facebook":false,"apple":false,"twitter":false}');
}

(async () => {
  // ---- Sign in with Apple: Apple's own sheet ----
  {
    const {doc, log, plugins, toAccount, screen} = await open({});
    await toAccount();
    doc.getElementById('appleSignInBtn').click(); await wait(400);
    const a = plugins.apple[0], t = log.idToken[0];
    check('iPhone app: Sign in with Apple opens Apple\'s own sheet (no browser, no Supabase web page)', !!a && log.oauth.length===0 && plugins.browserOpen.length===0, JSON.stringify(log.oauth));
    check('...asking for the email and name', a && a.scopes.includes('EMAIL') && a.scopes.includes('FULL_NAME'));
    check('...its token signs in to Supabase (as Apple), with the one-time value whose SHA-256 Apple got', t && t.provider==='apple' && t.token==='APPLE.JWT' && /^[0-9a-f]{64}$/.test(t.nonce) && a.nonce===sha256(t.nonce) && !t.pkce, JSON.stringify({a, t}));
    check('...the name Apple gave is kept on the account', log.updateUser.length===1 && log.updateUser[0].data.full_name==='Sam Rivers');
    check('...signed in, on Today', screen()==='screen-home', screen());
  }
  {
    const {doc, log, plugins, toAccount} = await open({noName: true});
    await toAccount();
    doc.getElementById('appleSignInBtn').click(); await wait(400);
    check('No name from Apple (only given the first time): the account\'s name is left alone', plugins.apple.length===1 && log.idToken.length===1 && log.updateUser.length===0);
  }
  {
    const {doc, log, toAccount, screen} = await open({cancel: true});
    await toAccount();
    doc.getElementById('appleSignInBtn').click(); await wait(200);
    check('Closing Apple\'s sheet: no error, the button is back, still on the sign-in screen', doc.getElementById('authError').textContent==='' && !doc.getElementById('appleSignInBtn').disabled && /Sign in with Apple/.test(doc.getElementById('appleSignInBtn').textContent) && log.idToken.length===0 && screen()==='screen-onb-account', screen());
  }
  {
    const {doc, toAccount, screen} = await open({idTokenError: true});
    await toAccount();
    doc.getElementById('appleSignInBtn').click(); await wait(300);
    check('Supabase turns the token away: "Couldn\'t finish signing in", the button is back', /Couldn't finish signing in/.test(doc.getElementById('authError').textContent) && !doc.getElementById('appleSignInBtn').disabled && screen()==='screen-onb-account');
  }
  // ---- Google: a browser window inside the app ----
  {
    const {doc, log, plugins, listeners, toAccount, screen, w} = await open({});
    await toAccount();
    doc.getElementById('googleSignInBtn').click(); await wait(100);
    const o = log.oauth[0], b = plugins.browserOpen[0];
    check('iPhone app: Google opens in a browser window inside the app (not Safari)', o && o.provider==='google' && o.pkce && o.options.skipBrowserRedirect===true && b && b.url===`https://example.supabase.co/auth/v1/authorize?provider=google`, JSON.stringify({o, b}));
    check('...handing back through the website\'s hand-back page', o && o.options.redirectTo==='https://getaltiro.app/auth-callback.html');
    check('...the button is back meanwhile (closing the window without signing in leaves it usable)', !doc.getElementById('googleSignInBtn').disabled);
    w.localStorage.setItem('altiro-oauth-code-verifier', 'v');
    listeners.appUrlOpen({url:'altiro://auth-callback?code=good'}); await wait(300);
    check('Back with the code: the window closes, and it\'s signed in, on Today', plugins.browserClose>=1 && log.exchanged.length===1 && screen()==='screen-home', `${plugins.browserClose} ${screen()}`);
  }
  // ---- Android, and an app without the plugins: as before ----
  for(const [label, o] of [['Android', {platform:'android'}], ['Without the plugins', {plugins:false}]]){
    const {doc, log, plugins, toAccount} = await open(o);
    await toAccount();
    doc.getElementById('appleSignInBtn').click(); await wait(100);
    doc.getElementById('googleSignInBtn').click(); await wait(100);
    check(`${label}: Apple and Google sign in through the phone's browser, as before`, plugins.apple.length===0 && plugins.browserOpen.length===0 && log.oauth.length===2
      && log.oauth.every(x=> x.pkce && !x.options.skipBrowserRedirect && x.options.redirectTo==='https://getaltiro.app/auth-callback.html'), JSON.stringify(log.oauth));
  }
  // ---- A brand-new account with no plan yet ----
  {
    const {doc, log, toAccount, screen} = await open({newAccount: true, profile: {id:'u1'}});
    await toAccount();
    doc.getElementById('appleSignInBtn').click(); await wait(500);
    check('New account from "I have an account" (no plan yet): the plan questions, not an empty Today', screen()==='screen-onb-goal', screen());
    check('...with no way back to Welcome (signed in already)', doc.querySelector('#screen-onb-goal .topbar [data-go="welcome"]').style.visibility==='hidden');
    // "Create my own workouts" goes straight to the last step -- signed in, that's building the plan.
    doc.getElementById('onbOwnToggle').click(); await wait(20);
    doc.getElementById('goalNext').click(); await wait(100);
    check('...the questions end in building the plan (no account step: signed in already)', screen()==='screen-loading', screen());
    await wait(6500);
    check('...then Today', screen()==='screen-home', screen());
    check('...and the plan is saved to the account', log.profileUpdates.some(p=> p.own_since) && log.profileUpdates.some(p=> p.plan_start), JSON.stringify(log.profileUpdates.map(p=>({own:p.own_since, start:p.plan_start}))));
  }
  {
    // Answers first (Create my own workouts), then Sign in with Apple on the account step.
    const {doc, log, screen, w} = await open({newAccount: true, profile: {id:'u1'}});
    doc.querySelector('#screen-welcome [data-go="onb-goal"]').click(); await wait(20);
    doc.getElementById('onbOwnToggle').click(); await wait(20);
    doc.getElementById('goalNext').click(); await wait(50);
    check('(set-up) answered, on the account step, not signed in', screen()==='screen-onb-account', screen());
    doc.getElementById('appleSignInBtn').click(); await wait(400);
    check('New account with its answers given first: its plan is built straight away (no questions again)', screen()==='screen-loading', screen());
    await wait(6500);
    check('...then Today, the plan saved', screen()==='screen-home' && log.profileUpdates.some(p=> p.own_since), screen());
    check('...(the answers kept for the way back are cleared)', w.localStorage.getItem('altiro_pending_oauth')===null);
  }
  {
    const {doc, toAccount, screen} = await open({profile: {id:'u1'}});
    await toAccount();
    doc.getElementById('appleSignInBtn').click(); await wait(500);
    check('An older account whose profile has no plan: never sent back to the questions (Today, as before)', screen()==='screen-home', screen());
  }
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
