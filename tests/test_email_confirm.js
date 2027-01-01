const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// The link in the "confirm your email" message brings the new user back to the app, signed in, with the
// plan they set up: sign-up tells Supabase where to send them (this site), the setup answers wait on the
// device until the link is tapped, and an expired link leads to sign-in with a way to get a new one.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
let failures = 0;
function check(label, ok, detail){
  if(!ok) failures++;
  console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`);
}

function makeBackend(opts = {}){
  const db = { profiles: opts.profiles || {}, calls: [] };
  function from(table){
    let filters = [], op = 'select', payload = null;
    const api = {
      select(){ return api; }, order(){ return api; }, in(){ return api; }, is(){ return api; }, gte(){ return api; }, lte(){ return api; },
      eq(c,v){ filters.push([c,v]); return api; },
      update(p){ op='update'; payload=p; return api; }, upsert(){ op='noop'; return api; }, insert(){ op='noop'; return api; }, delete(){ op='noop'; return api; },
      maybeSingle(){ return run(true); }, single(){ return run(true); },
      then(res, rej){ return run(false).then(res, rej); },
    };
    async function run(single){
      if(table==='profiles'){
        const row = db.profiles[(filters.find(f=>f[0]==='id')||[])[1]];
        if(op==='update'){ if(row) Object.assign(row, payload); return {data:null, error:null}; }
        return {data: single ? (row||null) : (row ? [row] : []), error:null};
      }
      return {data: single ? null : [], error:null};
    }
    return api;
  }
  return {
    db,
    createClient: () => ({
      auth: {
        async getSession(){ return {data:{session: opts.sessionUser ? {user: opts.sessionUser} : null}}; },
        onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; },
        async signUp(args){ db.calls.push(['signUp', args]); if(opts.rateLimited) return {data:{user:null, session:null}, error:{message:'email rate limit exceeded', status:429, code:'over_email_send_rate_limit'}}; return {data:{user:{id:'u9', email:args.email}, session:null}, error:null}; },
        async signInWithPassword(args){ db.calls.push(['signIn', args]);
          // (confirmAfter: unconfirmed for that many tries, then the confirmed account signs in.)
          if(opts.confirmAfter!=null){ if(opts.confirmAfter-- > 0) return {data:null, error:{message:'Email not confirmed', code:'email_not_confirmed'}}; return {data:{user: opts.signInUser}, error:null}; }
          return {data:null, error: opts.unconfirmed ? {message:'Email not confirmed', code:'email_not_confirmed'} : {message:'Invalid login credentials'}}; },
        async resend(args){ db.calls.push(['resend', args]); return {error:null}; },
        async resetPasswordForEmail(email, o){ db.calls.push(['reset', {email, ...o}]); return {error:null}; },
        async updateUser(args){ db.calls.push(['updateUser', args]); return {data:{user:{}}, error:null}; },
        async signOut(){ return {}; },
      },
      from, functions: { async invoke(){ return {data:{connected:false}, error:null}; } },
    }),
  };
}
function open(backend, url, pending){
  return new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url,
    beforeParse(w){
      w.supabase = { createClient: () => backend.createClient() };
      w.__ALTIRO_TEST_TODAY__ = '2026-09-18';
      if(pending) w.localStorage.setItem('altiro_pending_signup', JSON.stringify(pending));
    },
  });
}
const PENDING = {email:'new@example.com', at: Date.now()-5*60*1000, fields:{goal:'cardio', level:'beginner', trainingDays:[1,3,5], focusRatio:0, intensityIdx:0, weeklyMiles:10, lang:'en'}};

(async () => {
  // ---- signing up when the email has to be confirmed ----
  const b1 = makeBackend({unconfirmed:true});
  const dom1 = open(b1, 'https://example.com/Altiro/');
  await wait(250);
  const d1 = dom1.window.document;
  [...d1.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === 'onb-account').click(); await wait(20);
  const type = (id, v) => { const el = d1.getElementById(id); el.value = v; el.dispatchEvent(new dom1.window.Event('input', {bubbles:true})); };
  type('emailInput', 'Runner@Example.com'); type('passwordInput', 'secret123');
  d1.getElementById('emailSignupBtn').click(); await wait(50);
  const signUp = b1.db.calls.find(c=>c[0]==='signUp');
  check('Sign-up tells Supabase to send the link back to this site', signUp && signUp[1].options && signUp[1].options.emailRedirectTo==='https://example.com/Altiro/', signUp && JSON.stringify(signUp[1].options));
  check('...and the answers go with the account (so the link can open anywhere)', signUp && signUp[1].options.data.altiro_answers && Array.isArray(signUp[1].options.data.altiro_answers.trainingDays), signUp && JSON.stringify(signUp[1].options.data));
  check('...then a "Check your email" step in place of the form, with their address', !d1.getElementById('checkEmailPanel').hidden && d1.getElementById('authForm').hidden
    && /We sent a link to runner@example\.com\. Tap it to confirm your account\. Your plan comes with you/i.test(d1.getElementById('checkEmailText').textContent), d1.getElementById('checkEmailText').textContent);
  const stash = JSON.parse(dom1.window.localStorage.getItem('altiro_pending_signup') || 'null');
  check('The plan answers wait on this device until the link is tapped', stash && stash.email==='runner@example.com' && Array.isArray(stash.fields.trainingDays) && 'focusRatio' in stash.fields, JSON.stringify(stash));
  check('...with a way to get a new link, and to fix a wrong address', !d1.getElementById('checkEmailResendBtn').hidden && !d1.getElementById('checkEmailChangeBtn').hidden);
  d1.getElementById('checkEmailDoneBtn').click(); await wait(50);
  check('"I confirmed it" before confirming: says to tap the link first', d1.getElementById('checkEmailMsg').textContent==='Not confirmed yet. Tap the link in the email first, then come back here.', d1.getElementById('checkEmailMsg').textContent);
  d1.getElementById('checkEmailResendBtn').click(); await wait(40);
  check('...a new link is sent on request', b1.db.calls.some(c=> c[0]==='resend' && c[1].email.toLowerCase()==='runner@example.com') && /a new link is on its way.*already be confirmed: tap “I confirmed it, continue”/.test(d1.getElementById('checkEmailMsg').textContent), JSON.stringify(b1.db.calls.filter(c=>c[0]==='resend')) + ' / ' + d1.getElementById('checkEmailMsg').textContent);
  d1.getElementById('checkEmailChangeBtn').click(); await wait(20);
  check('"Wrong email? Change it": back to the form, to create the account again', d1.getElementById('checkEmailPanel').hidden && !d1.getElementById('authForm').hidden && d1.getElementById('emailSignupBtn').textContent==='Create Account');

  // ---- coming back after tapping the link (in another tab or app): signed in, with the plan ----
  {
    const b6 = makeBackend({profiles:{u6:{id:'u6'}}, confirmAfter: 0, signInUser: {id:'u6', email:'back@example.com', created_at: new Date().toISOString()}});
    const dom6 = open(b6, 'https://example.com/Altiro/');
    await wait(250);
    const d6 = dom6.window.document;
    [...d6.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === 'onb-account').click(); await wait(20);
    const t6 = (id, v) => { const el = d6.getElementById(id); el.value = v; el.dispatchEvent(new dom6.window.Event('input', {bubbles:true})); };
    t6('emailInput', 'back@example.com'); t6('passwordInput', 'secret123');
    d6.getElementById('emailSignupBtn').click(); await wait(50);
    Object.defineProperty(d6, 'visibilityState', {value:'visible', configurable:true});
    d6.dispatchEvent(new dom6.window.Event('visibilitychange')); await wait(400);
    const si = b6.db.calls.filter(c=> c[0]==='signIn');
    check('Back on the page after confirming: signed in by itself (password kept in memory only)', si.length===1 && si[0][1].email==='back@example.com' && !d6.getElementById('screen-home').hidden
      && !/secret123/.test(JSON.stringify({...dom6.window.localStorage})), [...d6.querySelectorAll('.screen')].find(x=>!x.hidden)?.id);
    check('...with the plan they set up, built and saved', !!b6.db.profiles.u6.plan_start_date && JSON.stringify(b6.db.profiles.u6.training_days)==='[0,2,4]', JSON.stringify(b6.db.profiles.u6));
  }

  // ---- the link opened in another browser (Instagram's, then Safari): no answers there, they come with the account ----
  {
    const b7 = makeBackend({profiles:{u7:{id:'u7'}}, sessionUser:{id:'u7', email:'ig@example.com', created_at: new Date().toISOString(),
      user_metadata:{signup_source:'web', altiro_answers:{goal:'strength', level:'beginner', trainingDays:[0,2,4], focusRatio:3, intensityIdx:1, weeklyMiles:5, lang:'en'}}}});
    const dom7 = open(b7, 'https://example.com/Altiro/#access_token=abc&refresh_token=def&expires_in=3600&token_type=bearer&type=signup');
    await wait(400);
    const d7 = dom7.window.document;
    check('Link opened in another browser: signed in, on Today', !d7.getElementById('screen-home').hidden, [...d7.querySelectorAll('.screen')].find(x=>!x.hidden)?.id);
    check('...with the plan from the answers saved with the account', b7.db.profiles.u7.goal==='strength' && JSON.stringify(b7.db.profiles.u7.training_days)==='[0,2,4]', JSON.stringify(b7.db.profiles.u7));
    check('...and those answers are cleared from the account', b7.db.calls.some(c=> c[0]==='updateUser' && c[1].data && c[1].data.altiro_answers===null));
  }

  // ---- tapping the link ----
  const b2 = makeBackend({profiles:{u2:{id:'u2'}}, sessionUser:{id:'u2', email:'New@Example.com'}});
  const dom2 = open(b2, 'https://example.com/Altiro/#access_token=abc&refresh_token=def&expires_in=3600&token_type=bearer&type=signup', PENDING);
  await wait(400);
  const d2 = dom2.window.document;
  check('The link opens the app signed in, on Today', !d2.getElementById('screen-home').hidden, [...d2.querySelectorAll('.screen')].find(x=>!x.hidden)?.id);
  check('...welcomes them', d2.getElementById('toastMsg').textContent==='Email confirmed. Welcome to Altiro!', d2.getElementById('toastMsg').textContent);
  const prof = b2.db.profiles.u2;
  check('...with the plan they set up, saved to the account', prof.goal==='cardio' && JSON.stringify(prof.training_days)==='[1,3,5]' && prof.focus_ratio===0 && prof.weekly_miles===10 && !!prof.plan_start_date, JSON.stringify({g:prof.goal, d:prof.training_days, f:prof.focus_ratio, m:prof.weekly_miles, s:prof.plan_start_date}));
  check('...and the waiting answers are cleared', dom2.window.localStorage.getItem('altiro_pending_signup')===null);
  check('...and the address is tidied up', dom2.window.location.hash==='');

  // An account that already has a plan keeps it.
  const b3 = makeBackend({profiles:{u3:{id:'u3', goal:'strength', training_days:[0,2,4], focus_ratio:4, plan_start:'2026-09-07'}}, sessionUser:{id:'u3', email:'new@example.com'}});
  open(b3, 'https://example.com/Altiro/#access_token=abc&type=signup', PENDING);
  await wait(400);
  check('An account that already has a plan keeps it', b3.db.profiles.u3.goal==='strength' && JSON.stringify(b3.db.profiles.u3.training_days)==='[0,2,4]', JSON.stringify(b3.db.profiles.u3));

  // ---- an expired link ----
  const b4 = makeBackend();
  const dom4 = open(b4, 'https://example.com/Altiro/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', PENDING);
  await wait(400);
  const d4 = dom4.window.document;
  check('An expired link goes to sign-in and explains', !d4.getElementById('screen-onb-account').hidden && /expired or was already used/.test(d4.getElementById('authError').textContent) && d4.getElementById('emailSignupBtn').textContent==='Sign In', d4.getElementById('authError').textContent);
  check('...with their email filled in, and a new-link button', d4.getElementById('emailInput').value==='new@example.com' && !d4.getElementById('resendConfirmBtn').hidden);
  d4.getElementById('resendConfirmBtn').click(); await wait(40);
  const resend = b4.db.calls.find(c=>c[0]==='resend');
  check('...which sends a fresh link back to this site', resend && resend[1].type==='signup' && resend[1].email==='new@example.com' && resend[1].options.emailRedirectTo==='https://example.com/Altiro/', resend && JSON.stringify(resend[1]));
  check('...with no empty button under it', dom4.window.getComputedStyle(d4.getElementById('authMsgFix')).display==='none');
  check('...and says so', /a new link is on its way.*already be confirmed: sign in with your password/.test(d4.getElementById('authError').textContent), d4.getElementById('authError').textContent);

  // ---- signing in before confirming ----
  const b5 = makeBackend({unconfirmed:true});
  const dom5 = open(b5, 'https://example.com/Altiro/');
  await wait(250);
  const d5 = dom5.window.document;
  d5.getElementById('welcomeSignInBtn').click(); await wait(10);
  const t5 = (id, v) => { const el = d5.getElementById(id); el.value = v; el.dispatchEvent(new dom5.window.Event('input', {bubbles:true})); };
  t5('emailInput', 'late@example.com'); t5('passwordInput', 'secret123');
  d5.getElementById('emailSignupBtn').click(); await wait(50);
  check('Signing in before confirming: the Check your email step, saying to tap the link, with a new-link button', d5.getElementById('checkEmailMsg').textContent==='Confirm your email first: tap the link we sent you.' && !d5.getElementById('checkEmailPanel').hidden && !d5.getElementById('checkEmailResendBtn').hidden, d5.getElementById('authError').textContent);

  // ---- forgot password ----
  const fp = d5.getElementById('forgotPasswordBtn');
  check('Sign-in offers "Forgot password?"', !fp.hidden && fp.textContent==='Forgot password?');
  t5('emailInput', '');
  fp.click(); await wait(20);
  check('...asks for the email first', d5.getElementById('authError').textContent==='Type your email above, then tap Forgot password.' && !b5.db.calls.some(c=>c[0]==='reset'));
  t5('emailInput', 'late@example.com');
  fp.click(); await wait(40);
  const reset = b5.db.calls.find(c=>c[0]==='reset');
  check('...then emails a reset link that comes back to this site', reset && reset[1].email==='late@example.com' && reset[1].redirectTo==='https://example.com/Altiro/' && d5.getElementById('authError').textContent==='Check your email for a link to set a new password.', reset && JSON.stringify(reset[1]));
  d5.getElementById('toggleAuthMode').click(); await wait(5);
  check('...and isn\'t shown when creating an account', fp.hidden);

  // ---- tapping the reset link ----
  const b6 = makeBackend({profiles:{u6:{id:'u6', goal:'cardio', training_days:[0,2,4], plan_start:'2026-09-07'}}, sessionUser:{id:'u6', email:'late@example.com'}});
  const dom6 = open(b6, 'https://example.com/Altiro/#access_token=abc&refresh_token=def&type=recovery');
  await wait(400);
  const d6 = dom6.window.document;
  check('The reset link opens the app signed in, asking for a new password', !d6.getElementById('screen-home').hidden && !d6.getElementById('newPasswordOverlay').hidden);
  const t6 = (id, v) => { d6.getElementById(id).value = v; };
  t6('newPasswordInput', 'abc'); t6('newPasswordConfirm', 'abc');
  d6.getElementById('saveNewPassword').click(); await wait(20);
  check('...too short: says so', d6.getElementById('newPasswordError').textContent==='Use at least 6 characters.');
  t6('newPasswordInput', 'newsecret1'); t6('newPasswordConfirm', 'newsecret2');
  d6.getElementById('saveNewPassword').click(); await wait(20);
  check('...not matching: says so', d6.getElementById('newPasswordError').textContent==="The two passwords don't match.");
  t6('newPasswordConfirm', 'newsecret1');
  d6.getElementById('saveNewPassword').click(); await wait(40);
  const upd = b6.db.calls.find(c=>c[0]==='updateUser');
  check('...saves the new password', upd && upd[1].password==='newsecret1' && d6.getElementById('newPasswordOverlay').hidden && d6.getElementById('toastMsg').textContent==='Password updated');

  // ---- Supabase's email limit ----
  const b7 = makeBackend({rateLimited:true});
  const dom7 = open(b7, 'https://example.com/Altiro/');
  await wait(250);
  const d7 = dom7.window.document;
  [...d7.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === 'onb-account').click(); await wait(20);
  const t7 = (id, v) => { const el = d7.getElementById(id); el.value = v; el.dispatchEvent(new dom7.window.Event('input', {bubbles:true})); };
  t7('emailInput', 'busy@example.com'); t7('passwordInput', 'secret123');
  d7.getElementById('emailSignupBtn').click(); await wait(50);
  check('Email limit reached: explained in plain words', d7.getElementById('authError').textContent==='Too many emails have been sent in the last hour. Please wait a little while and try again.', d7.getElementById('authError').textContent);

  console.log(failures ? `${failures} FAILED` : 'ALL DONE');
  process.exit(0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
