const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const nodeCrypto = require('crypto');

// Google in the Android app: Google's own account sheet (the SocialLogin plugin), right in the app -- no trip
// out to Chrome, no sign-in server's web address, no "Continue to Altiro?" -- its ID token signing in to
// Supabase with a one-time value (nonce) whose SHA-256 Google got. Closing the sheet leaves the button usable;
// anything else going wrong (not set up in Google Cloud yet, say) falls back to the browser way, so signing up
// never breaks. Without the web client ID filled in, or on the iPhone, it's as before.
const raw = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const CLIENT = /const GOOGLE_WEB_CLIENT_ID = '[^']*';/;
const configured = raw.replace(CLIENT, "const GOOGLE_WEB_CLIENT_ID = 'test-web.apps.googleusercontent.com';");
const unconfigured = raw.replace(CLIENT, "const GOOGLE_WEB_CLIENT_ID = '';");
let html = configured;
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
check('The app has the real web client ID filled in', /const GOOGLE_WEB_CLIENT_ID = '\d+-[a-z0-9]+\.apps\.googleusercontent\.com';/.test(raw));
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
  const listeners = {}, plugins = {apple: [], browserOpen: [], browserClose: 0, gInit: [], gLogin: []}, events = [];
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://localhost/',
    beforeParse(w){
      Object.defineProperty(w, 'crypto', {value: nodeCrypto.webcrypto, configurable: true});
      w.TextEncoder = TextEncoder;
      w.heycatch = { trackEvent: (name, props)=> events.push({name, props}), setPersonProperties(){}, identify(){}, reset(){} };
      const P = { App: { addListener(n, fn){ listeners[n] = fn; return Promise.resolve({remove(){}}); }, getLaunchUrl: async () => undefined } };
      if(opts.plugins!==false){
        P.AppleSignIn = { async signIn(o){ plugins.apple.push(o); if(opts.cancel) throw Object.assign(new Error('Sign in was canceled.'), {code:'SIGN_IN_CANCELED'}); return {idToken:'APPLE.JWT', authorizationCode:'c', user:'001.abc', email:'sam@example.com', givenName: opts.noName ? null : 'Sam', familyName: opts.noName ? null : 'Rivers'}; } };
        P.Browser = { async open(o){ plugins.browserOpen.push(o); }, async close(){ plugins.browserClose++; }, addListener(){ return Promise.resolve({remove(){}}); } };
        P.SocialLogin = {
          async initialize(o){ plugins.gInit.push(o); },
          async login(o){ plugins.gLogin.push(o);
            if(opts.gCancel) throw Object.assign(new Error('Google Sign-In cancelled by user'), {code:'USER_CANCELLED'});
            if(opts.gFail) throw Object.assign(new Error('[16] Account reauth failed.'), {code:'UNKNOWN'});
            return {provider:'google', result:{idToken:'GOOGLE.JWT', accessToken:null, profile:{email:'sam@example.com', name:'Sam Rivers'}, responseType:'online'}}; } };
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
  return {w: dom.window, doc, log: be.log, listeners, plugins, events, toAccount, screen};
}

(async () => {
  {
    const {doc, log, plugins, toAccount, screen} = await open({platform:'android'});
    await toAccount();
    doc.getElementById('googleSignInBtn').click(); await wait(400);
    const g = plugins.gLogin[0], t = log.idToken[0];
    check('Android app: Google opens Google\'s own account sheet (no browser, no sign-in server web page)', !!g && g.provider==='google' && log.oauth.length===0 && plugins.browserOpen.length===0, JSON.stringify(log.oauth));
    check('...set up with the web client ID (only Google\'s ID token needed)', plugins.gInit.length===1 && plugins.gInit[0].google.webClientId==='test-web.apps.googleusercontent.com' && plugins.gInit[0].google.skipAuthOnlyAuthorizationAfterSignIn===true);
    check('...its token signs in to Supabase (as Google), with the one-time value whose SHA-256 Google got', t && t.provider==='google' && t.token==='GOOGLE.JWT' && /^[0-9a-f]{64}$/.test(t.nonce) && g.options.nonce===sha256(t.nonce) && !t.pkce, JSON.stringify({g, t}));
    check('...signed in, on Today', screen()==='screen-home', screen());
  }
  {
    const {doc, log, plugins, toAccount, screen} = await open({platform:'android', gCancel: true});
    await toAccount();
    doc.getElementById('googleSignInBtn').click(); await wait(300);
    check('Closing Google\'s sheet: no error, no browser, the button is back, still on the sign-in screen', plugins.gLogin.length===1 && log.oauth.length===0 && doc.getElementById('authError').textContent==='' && !doc.getElementById('googleSignInBtn').disabled && /Google/.test(doc.getElementById('googleSignInBtn').textContent) && screen()==='screen-onb-account', screen());
    doc.getElementById('googleSignInBtn').click(); await wait(300);
    check('...and tapping it again opens the sheet again', plugins.gLogin.length===2);
  }
  {
    const {doc, log, plugins, events, toAccount} = await open({platform:'android', gFail: true});
    await toAccount();
    doc.getElementById('googleSignInBtn').click(); await wait(300);
    check('The sheet fails (say, not set up in Google Cloud yet): the browser way, as before -- signing up never breaks', plugins.gLogin.length===1 && log.oauth.length===1 && log.oauth[0].provider==='google' && log.oauth[0].options.redirectTo==='https://getaltiro.app/auth-callback.html' && log.idToken.length===0, JSON.stringify(log.oauth));
    const ev = events.filter(e=> e.name==='google_sheet_error');
    check('...and Google\'s reason goes to analytics (google_sheet_error, step "sheet")', ev.length===1 && ev[0].props.step==='sheet' && /Account reauth failed/.test(ev[0].props.message) && ev[0].props.code==='UNKNOWN', JSON.stringify(ev));
  }
  {
    const {doc, events, toAccount, screen} = await open({platform:'android', idTokenError: true});
    await toAccount();
    doc.getElementById('googleSignInBtn').click(); await wait(300);
    check('Supabase turns the token away: "Couldn\'t finish signing in", the button is back', /Couldn't finish signing in/.test(doc.getElementById('authError').textContent) && !doc.getElementById('googleSignInBtn').disabled && screen()==='screen-onb-account');
    const ev = events.filter(e=> e.name==='google_sheet_error');
    check('...tracked as google_sheet_error, step "supabase"', ev.length===1 && ev[0].props.step==='supabase' && /bad token/.test(ev[0].props.message), JSON.stringify(ev));
  }
  {
    const {doc, events, toAccount} = await open({platform:'android', gCancel: true});
    await toAccount();
    doc.getElementById('googleSignInBtn').click(); await wait(300);
    check('Closing the sheet isn\'t tracked as an error', !events.some(e=> e.name==='google_sheet_error'));
  }
  {
    const {doc, log, plugins, toAccount} = await open({platform:'android'});
    await toAccount();
    doc.getElementById('appleSignInBtn').click(); await wait(200);
    check('Android: Apple still signs in through the browser (the sheet is Google only)', plugins.gLogin.length===0 && log.oauth.length===1 && log.oauth[0].provider==='apple');
  }
  {
    const {doc, log, plugins, toAccount} = await open({});
    await toAccount();
    doc.getElementById('googleSignInBtn').click(); await wait(200);
    check('iPhone app: Google as before (the browser window inside the app), not the Android sheet', plugins.gLogin.length===0 && plugins.browserOpen.length===1 && log.oauth.length===1);
  }
  html = unconfigured;
  {
    const {doc, log, plugins, toAccount} = await open({platform:'android'});
    await toAccount();
    doc.getElementById('googleSignInBtn').click(); await wait(200);
    check('No web client ID filled in yet: Android signs in to Google through the browser, as before', plugins.gLogin.length===0 && log.oauth.length===1);
  }
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
