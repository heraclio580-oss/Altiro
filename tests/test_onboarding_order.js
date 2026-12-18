const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function wait(ms){ return new Promise(r=>setTimeout(r,ms)); }
function app(){
  const events = [];
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/', beforeParse(window){
    window.__ALTIRO_TEST_TODAY__ = '2026-09-18';
    window.heycatch = { trackEvent: (name, props)=> events.push({name, props}) };
    window.HTMLElement.prototype.scrollIntoView = function(){};
  } });
  const doc = dom.window.document;
  return {
    dom, doc, events,
    goPill: id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click(),
    visible: id => doc.getElementById(`screen-${id}`).hidden===false,
    stepTagText: () => doc.querySelector('#device .screen:not([hidden]) .step-tag')?.textContent,
    bars: () => { const b = doc.querySelectorAll('#device .screen:not([hidden]) .progress i'); return `${[...b].filter(i=>i.classList.contains('on')).length}/${b.length}`; },
    slide: (key, n) => { const t = doc.getElementById('onbSliderThumb'); for(let i=0;i<n;i++) t.dispatchEvent(new dom.window.KeyboardEvent('keydown', {key, bubbles:true})); },
  };
}
const ok = (label, cond, extra) => console.log(label + ':', cond ? 'OK' : `FAIL${extra!==undefined ? ` (${extra})` : ''}`);

(async () => {
  // ================= A balanced plan: both "Your running" and "Your lifting" (8 steps) =================
  {
    const { doc, goPill, visible, stepTagText, bars, events } = app();
    await wait(50);
    goPill('onb-days');
    await wait(20);
    ok('Start on Days', visible('onb-days'));
    ok('Days step tag reads "Step 3 of 8"', stepTagText()==='Step 3 of 8', stepTagText());
    doc.querySelector('#screen-onb-days .footer-cta .btn-primary').click();
    await wait(10);
    ok('Days -> Continue lands on Focus (not Info)', visible('onb-focus'));
    ok('Focus step tag reads "Step 4 of 8"', stepTagText()==='Step 4 of 8', stepTagText());
    ok('...with 4 of 8 bars lit', bars()==='4/8', bars());

    doc.querySelector('#screen-onb-focus .footer-cta .btn-primary').click();
    await wait(10);
    ok('Focus -> Continue lands on "Your running"', visible('onb-intensity'));
    ok('"Your running" step tag reads "Step 5 of 8"', stepTagText()==='Step 5 of 8', stepTagText());
    ok('...headline "How hard do you want to run?"', doc.querySelector('#screen-onb-intensity .hl').textContent==='How hard do you want to run?');
    ok('...asks current miles and mile time, and no equipment or lifting here',
      !doc.getElementById('onbMilesSection').hidden && !!doc.querySelector('#screen-onb-intensity #onbMileSection')
      && !doc.querySelector('#screen-onb-intensity #onbEquipSection') && !doc.querySelector('#screen-onb-intensity #liftIntensityList'));

    // A tap on the greyed Continue isn't lost: "Pick one to continue", and the tiers pulse.
    doc.querySelector('.cta-catch[data-for="intensityNext"]').click();
    await wait(10);
    ok('Greyed Continue tapped: "Pick one to continue" shows and the choices pulse',
      !doc.getElementById('intensityNextHint').hidden && doc.getElementById('intensityNextHint').textContent==='Pick one to continue'
      && doc.getElementById('intensityList').classList.contains('needs-pick'));
    doc.querySelector('#intensityList .option-card[data-idx="0"]').click();
    await wait(10);
    ok('Continue stays disabled until current miles are answered', doc.getElementById('intensityNext').disabled);
    doc.querySelector('.cta-catch[data-for="intensityNext"]').click();
    await wait(10);
    ok('...tapped again with a tier picked: it points at current miles next', doc.getElementById('onbMilesSection').classList.contains('needs-pick'));
    doc.querySelector('#onbMilesChips .chip[data-key="15"]').click();
    await wait(10);
    ok('...enabled once miles are answered', !doc.getElementById('intensityNext').disabled);
    ok('...and the hint goes away once Continue can be used', doc.getElementById('intensityNextHint').hidden);

    // Long run day / faster run day: Auto plus the training days (Mon, Wed, Fri by default).
    const chips = id => [...doc.querySelectorAll(`#${id} .chip`)].map(c=>c.textContent).join(',');
    const sel = id => doc.querySelector(`#${id} .chip.sel`)?.textContent;
    ok('Long run day and faster run day are asked here', !doc.getElementById('onbRunDaySection').hidden);
    ok('...with Auto and only the training days', chips('onbLongRunChips')==='Auto,MON,WED,FRI' && chips('onbHardRunChips')==='Auto,MON,WED,FRI', chips('onbLongRunChips'));
    ok('...both on Auto to start', sel('onbLongRunChips')==='Auto' && sel('onbHardRunChips')==='Auto');
    doc.querySelector('#onbLongRunChips [data-long-day="4"]').click();
    await wait(5);
    ok('Picking Friday for the long run', sel('onbLongRunChips')==='FRI' && doc.getElementById('onbLongRunNote').textContent==='Your long run goes on Friday each week.', doc.getElementById('onbLongRunNote').textContent);
    doc.querySelector('#onbHardRunChips [data-hard-day="4"]').click();
    await wait(5);
    ok('...then Friday for the faster run moves the long run back to Auto (one day can\'t be both)', sel('onbHardRunChips')==='FRI' && sel('onbLongRunChips')==='Auto');
    doc.querySelector('#onbLongRunChips [data-long-day="0"]').click();
    doc.querySelector('#onbHardRunChips [data-hard-day="2"]').click();
    await wait(5);
    ok('Long run Monday, faster run Wednesday', sel('onbLongRunChips')==='MON' && sel('onbHardRunChips')==='WED');

    doc.getElementById('intensityNext').click();
    await wait(10);
    ok('"Your running" -> Continue lands on "Your lifting"', visible('onb-lifting'));
    ok('"Your lifting" step tag reads "Step 6 of 8"', stepTagText()==='Step 6 of 8', stepTagText());
    ok('...headline "How hard do you want to lift?"', doc.querySelector('#screen-onb-lifting .hl').textContent==='How hard do you want to lift?');
    ok('...lifting intensity as the same cards as running, following running (Light) until picked',
      doc.querySelectorAll('#liftIntensityList .option-card').length===3 && doc.querySelector('#liftIntensityList .option-card.sel .t')?.textContent==='Light');
    ok('...explains it is set apart from running', doc.getElementById('liftingSub').textContent.startsWith('Set separately from your running'));
    ok('...asks equipment and split', !doc.getElementById('onbEquipSection').hidden && !!doc.querySelector('#screen-onb-lifting #onbLiftSplitChips'));
    ok('Continue stays disabled until equipment is answered', doc.getElementById('liftingNext').disabled);
    doc.querySelector('.cta-catch[data-for="liftingNext"]').click();
    await wait(10);
    ok('...tapped: it points at equipment', !doc.getElementById('liftingNextHint').hidden && doc.getElementById('onbEquipSection').classList.contains('needs-pick'));
    doc.querySelector('#liftIntensityList .option-card[data-idx="2"]').click();
    doc.querySelector('#onbEquipChips .chip[data-key="dumbbells"]').click();
    await wait(10);
    ok('...enabled once equipment is answered', !doc.getElementById('liftingNext').disabled);
    ok('Lifting set apart (High) while running stays Light',
      doc.querySelector('#liftIntensityList .option-card.sel .t')?.textContent==='High' && doc.querySelector('#intensityList .option-card.sel')?.getAttribute('data-idx')==='0');

    doc.getElementById('liftingNext').click();
    await wait(10);
    ok('"Your lifting" -> Continue lands on Info', visible('onb-info'));
    ok('Info step tag reads "Step 7 of 8"', stepTagText()==='Step 7 of 8', stepTagText());
    doc.querySelector('#screen-onb-info .footer-cta .btn-primary').click();
    await wait(10);
    ok('Info -> Continue lands on Account', visible('onb-account'));
    ok('Account step tag reads "Step 8 of 8"', stepTagText()==='Step 8 of 8', stepTagText());
    ok('...with every bar lit', bars()==='8/8', bars());

    // --- Backward walk ---
    doc.querySelector('#screen-onb-account .topbar .iconbtn').click(); await wait(10);
    ok('Account -> Back returns to Info', visible('onb-info'));
    doc.querySelector('#screen-onb-info .topbar .iconbtn').click(); await wait(10);
    ok('Info -> Back returns to "Your lifting"', visible('onb-lifting'));
    doc.querySelector('#screen-onb-lifting .topbar .iconbtn').click(); await wait(10);
    ok('"Your lifting" -> Back returns to "Your running"', visible('onb-intensity'));
    ok('...with the run days still picked', sel('onbLongRunChips')==='MON' && sel('onbHardRunChips')==='WED');
    doc.querySelector('#screen-onb-intensity .topbar .iconbtn').click(); await wait(10);
    ok('"Your running" -> Back returns to Focus', visible('onb-focus'));
    doc.querySelector('#screen-onb-focus .topbar .iconbtn').click(); await wait(10);
    ok('Focus -> Back returns to Days', visible('onb-days'));

    // --- Each setup step is counted once as it's shown (for the funnel) ---
    const steps = events.filter(e=>e.name==='onboarding_step').map(e=>e.props.step);
    ok('Each setup step is tracked as it shows', ['onb-days','onb-focus','onb-intensity','onb-lifting','onb-info','onb-account'].every(s=>steps.includes(s)), steps.join(','));
    ok('...with the language and whether signed in', events.find(e=>e.name==='onboarding_step')?.props.lang==='en' && events.find(e=>e.name==='onboarding_step')?.props.signed_in===false);
    ok('...and not twice in a row for the same step', steps.every((s,i)=> i===0 || steps[i-1]!==s));

    // --- The "Skip for now" shortcut on Info must also land on Account, matching the Continue button ---
    goPill('onb-info'); await wait(10);
    doc.getElementById('skipInfoBtn').click(); await wait(10);
    ok('Info "Skip for now" also lands on Account', visible('onb-account'));
  }

  // ================= Running only: "Your lifting" is skipped (7 steps) =================
  {
    const { doc, goPill, visible, stepTagText, slide } = app();
    await wait(50);
    goPill('onb-focus'); await wait(10);
    slide('ArrowLeft', 4); await wait(10);
    ok('Running only: Focus step tag reads "Step 4 of 7"', stepTagText()==='Step 4 of 7', stepTagText());
    doc.querySelector('#screen-onb-focus .footer-cta .btn-primary').click(); await wait(10);
    ok('...Continue lands on "Your running"', visible('onb-intensity') && stepTagText()==='Step 5 of 7');
    doc.querySelector('#intensityList .option-card[data-idx="1"]').click();
    doc.querySelector('#onbMilesChips .chip[data-key="8"]').click();
    await wait(10);
    ok('...Continue is ready without equipment', !doc.getElementById('intensityNext').disabled);
    doc.getElementById('intensityNext').click(); await wait(10);
    ok('...and goes straight to Info ("Step 6 of 7")', visible('onb-info') && stepTagText()==='Step 6 of 7', stepTagText());
    doc.querySelector('#screen-onb-info .topbar .iconbtn').click(); await wait(10);
    ok('...Info -> Back returns to "Your running"', visible('onb-intensity'));
  }

  // ================= Weights only: "Your running" is skipped (7 steps) =================
  {
    const { doc, goPill, visible, stepTagText, slide } = app();
    await wait(50);
    goPill('onb-focus'); await wait(10);
    slide('ArrowRight', 4); await wait(10);
    doc.querySelector('#screen-onb-focus .footer-cta .btn-primary').click(); await wait(10);
    ok('Weights only: Focus -> Continue lands on "Your lifting" ("Step 5 of 7")', visible('onb-lifting') && stepTagText()==='Step 5 of 7', stepTagText());
    ok('...no intensity picked yet', !doc.querySelector('#liftIntensityList .option-card.sel'));
    ok('...and the usual "adjust anytime" line', doc.getElementById('liftingSub').textContent==='Adjust this anytime from your plan.');
    doc.querySelector('#onbEquipChips .chip[data-key="gym"]').click(); await wait(10);
    ok('...Continue waits for an intensity too', doc.getElementById('liftingNext').disabled);
    doc.querySelector('.cta-catch[data-for="liftingNext"]').click(); await wait(10);
    ok('...tapped: it points at the intensity cards', doc.getElementById('liftIntensityList').classList.contains('needs-pick'));
    doc.querySelector('#liftIntensityList .option-card[data-idx="1"]').click(); await wait(10);
    ok('...ready once picked', !doc.getElementById('liftingNext').disabled);
    doc.querySelector('#screen-onb-lifting .topbar .iconbtn').click(); await wait(10);
    ok('...Back returns to Focus', visible('onb-focus'));
    doc.querySelector('#screen-onb-focus .footer-cta .btn-primary').click(); await wait(10);
    doc.getElementById('liftingNext').click(); await wait(10);
    ok('...Continue lands on Info ("Step 6 of 7")', visible('onb-info') && stepTagText()==='Step 6 of 7', stepTagText());
  }

  // ================= Spanish =================
  {
    const { doc, goPill, stepTagText } = app();
    await wait(50);
    doc.querySelector('.lang-btn[data-lang="es"]').click(); await wait(10);
    goPill('onb-intensity'); await wait(10);
    ok('Spanish: "Paso 5 de 8" and its own headline', stepTagText()==='Paso 5 de 8' && doc.querySelector('#screen-onb-intensity .hl').textContent==='¿Cuánto quieres exigirte al correr?', stepTagText());
    goPill('onb-lifting'); await wait(10);
    ok('...lifting step "Paso 6 de 8"', stepTagText()==='Paso 6 de 8' && doc.querySelector('#screen-onb-lifting .hl').textContent==='¿Cuánto quieres exigirte en pesas?', stepTagText());
  }

  console.log('ALL DONE');
  process.exit(0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
