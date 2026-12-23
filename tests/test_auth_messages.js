const { JSDOM } = require('jsdom');
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(process.env.ALTIRO_HTML || path.join(__dirname, '..', 'www', 'index.html'), 'utf8');

// Signing in or up goes wrong: said in plain words, in both languages, next to what it's about, with a button on.
let failed = 0;
const check = (label, ok, detail)=>{ console.log(label+':', ok ? 'OK' : 'FAIL ' + JSON.stringify(detail)); if(!ok) failed++; };
const wait = ms=> new Promise(r=> setTimeout(r, ms));
async function open(answers, lang, providers){
  const calls = [];
  const auth = {onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async getSession(){ return {data:{session:null}}; }};
  ['signUp', 'signInWithPassword', 'resetPasswordForEmail', 'resend', 'signInWithOAuth'].forEach(k=>{ auth[k] = async x=>{ calls.push([k, x]); return answers[k] || {data:{}, error:null}; }; });
  const dom = new JSDOM(html, {runScripts:'dangerously', pretendToBeVisual:true, url:'https://example.com/', beforeParse(w){
    w.supabase = {createClient: ()=> ({auth, from: ()=> ({})})}; w.HTMLElement.prototype.scrollIntoView = function(){};
    if(lang) w.localStorage.setItem('altiro_lang', lang);
    if(providers) w.localStorage.setItem('altiro_auth_providers', JSON.stringify(providers));
  }});
  await wait(250);
  const w = dom.window, doc = w.document, el = id=> doc.getElementById(id);
  const a = {w, doc, el, calls, answers, msg: ()=> el('authMsg').hidden ? '' : el('authError').textContent, fix: ()=> el('authMsgFix').hidden ? '' : el('authMsgFix').textContent,
    under: ()=> el('authMsg').previousElementSibling && el('authMsg').previousElementSibling.id,
    type: (id, v)=>{ el(id).value = v; el(id).dispatchEvent(new w.Event('input', {bubbles:true})); },
    send: async()=>{ a.type('emailInput', 'me@example.com'); a.type('passwordInput', 'secret'); el('emailSignupBtn').click(); await wait(30); }};
  return a;
}
const no = (message, more)=> ({data: {}, error: {message, ...more}});
(async()=>{
  let a = await open({signInWithPassword: no('Invalid login credentials', {status: 400, code: 'invalid_credentials'})}, 'en', {google: true, apple: true});
  a.el('welcomeSignInBtn').click(); await a.send();
  check('Wrong password: says so, under the password', /don't match/.test(a.msg()) && a.under()==='passwordInput', [a.msg(), a.under()]);
  check('...both boxes outlined, and Google or Apple mentioned', a.el('emailInput').classList.contains('bad') && a.el('passwordInput').classList.contains('bad') && /Google or Apple/.test(a.el('authMsgTip').textContent));
  check('...one way to reset, not two', a.fix()==='Reset password' && a.w.getComputedStyle(a.el('forgotPasswordBtn')).display==='none');
  a.el('authMsgFix').click(); await wait(30);
  check('Reset password: the email is sent, and it says so', a.calls.some(c=> c[0]==='resetPasswordForEmail' && c[1]==='me@example.com') && /Check your email for a link/.test(a.msg()) && a.el('authMsg').classList.contains('ok') && !a.fix(), [a.calls, a.msg()]);
  a.type('passwordInput', 'secret2');
  check('Typing again: the message goes, Forgot password is back', !a.msg() && a.w.getComputedStyle(a.el('forgotPasswordBtn')).display!=='none');
  a.answers.signInWithPassword = no('Failed to fetch', {name: 'AuthRetryableFetchError', status: 0});
  a.el('emailSignupBtn').click(); await wait(30);
  check('No connection: says so, nothing outlined', /Can't reach Altiro/.test(a.msg()) && a.fix()==='Try again' && !a.el('passwordInput').classList.contains('bad'), a.msg());
  const n = a.calls.length; a.el('authMsgFix').click(); await wait(30);
  check('...Try again tries again', a.calls.length===n+1 && a.calls[n][0]==='signInWithPassword', a.calls.slice(n));
  a.answers.signInWithPassword = no('Request rate limit reached', {status: 429, code: 'over_request_rate_limit'}); a.el('emailSignupBtn').click(); await wait(30);
  check('Too many tries: not blamed on emails', /Too many tries/.test(a.msg()), a.msg());

  // Signing up.
  a = await open({signUp: {data: {user: {id: 'x', identities: []}, session: null}, error: null}});
  a.doc.querySelector('#toggleAuthMode').click(); a.doc.querySelector('#toggleAuthMode').click(); await a.send();
  check('An email that has an account: says so, not "Check your email"', /already have an account/.test(a.msg()) && a.under()==='emailInput' && a.el('checkEmailPanel').hidden, [a.msg(), a.el('checkEmailPanel').hidden]);
  a.el('authMsgFix').click();
  check('...Sign in instead: signs in, email and password still there', a.el('emailSignupBtn').textContent==='Sign In' && a.el('emailInput').value==='me@example.com' && a.el('passwordInput').value==='secret' && !a.el('emailSignupBtn').disabled && !a.msg(), a.el('emailSignupBtn').textContent);
  a = await open({signUp: no('User already registered', {status: 422, code: 'user_already_exists'})}); await a.send();
  check('...also when Supabase says it as an error', /already have an account/.test(a.msg()), a.msg());
  a = await open({signUp: {data: {user: {id: 'x', identities: [{id: 'i'}]}, session: null}, error: null}}); await a.send();
  check('A new email: Check your email, as before', !a.el('checkEmailPanel').hidden && !a.msg());
  a = await open({signUp: no('Password should be at least 6 characters.', {status: 422, code: 'weak_password'})}); await a.send();
  check('A short password: how long it has to be, under it', a.msg()==='Use at least 6 characters for your password.' && a.under()==='passwordInput', a.msg());
  a = await open({signUp: no('Unable to validate email address: invalid format', {status: 400, code: 'validation_failed'})}); await a.send();
  check('A mistyped email', /doesn't look right/.test(a.msg()) && a.under()==='emailInput', a.msg());
  a = await open({signUp: no('Something odd', {status: 400})}); await a.send();
  check('Anything else: plain words, with what was said', /Something went wrong.*Something odd/.test(a.msg()), a.msg());

  for(const [label, ans, want] of [
    ['wrong password', no('Invalid login credentials', {code: 'invalid_credentials'}), /no coinciden/],
    ['no connection', no('Failed to fetch', {name: 'AuthRetryableFetchError'}), /No se puede conectar/]]){
    a = await open({signInWithPassword: ans}, 'es'); a.el('welcomeSignInBtn').click(); await a.send();
    check('In Spanish: ' + label, want.test(a.msg()) && !/undefined/.test(a.el('authMsg').textContent), a.el('authMsg').textContent);
  }
  console.log(failed ? `${failed} FAILED` : 'ALL DONE');
  process.exit(failed ? 1 : 0);
})().catch(e=>{ console.log('THREW', e); process.exit(1); });
