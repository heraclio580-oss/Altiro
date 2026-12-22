// A plan's first week eases in, whatever day it starts: no long run or fast run in it (an easy run instead,
// the long run from the next week), and the streak asks only for what that week has left.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));
const ok = (label, cond, extra) => console.log(label + ':', cond ? 'OK' : `FAIL${extra!==undefined ? ` (${extra})` : ''}`);

async function startPlan(today){
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/', beforeParse(w){
    w.__ALTIRO_TEST_TODAY__ = today; w.HTMLElement.prototype.scrollIntoView = function(){};
    w.localStorage.setItem('altiro_tour_done', '1');
  } });
  await wait(60);
  const doc = dom.window.document;
  const pill = id => [...doc.querySelectorAll('.proto-pill')].find(p => p.dataset.navId === id).click();
  pill('loading');
  await wait(7000);
  const hero = doc.getElementById('todayHero').textContent.replace(/\s+/g, ' ');
  pill('week');
  await wait(30);
  const rows = [...doc.querySelectorAll('#weekList .plan-row')].slice(0, 14).map(r => r.textContent.replace(/\s+/g, ' ').trim());
  return { doc, hero, rows };
}
const miles = row => { const m = / ([\d.]+) mi/.exec(row || ''); return m ? Number(m[1]) : NaN; };

(async () => {
  // Friday Dec 18, with the default Mon / Wed / Fri: only Friday is left in the first week.
  {
    const { hero, rows } = await startPlan('2026-12-18');
    ok('Friday start: 14 days on Plan', rows.length===14, rows.length);
    ok('The first workout (today) is an easy run, not the long run', /^FRI 18 Easy Run/.test(rows[4]), rows[4]);
    ok('...about half of next week\'s long run', miles(rows[4]) < miles(rows[11]) && miles(rows[4]) >= 1, `${miles(rows[4])} vs ${miles(rows[11])}`);
    ok('The long run starts next week', /^FRI 25 Long Run/.test(rows[11]), rows[11]);
    ok('...and next week has its fast run', /Interval|Tempo|Hill|Fartlek/.test(rows.slice(7).join('|')));
    ok('The streak asks for the 1 workout this week has', hero.includes('1 workout this week starts your streak.') && !hero.includes('1 more'), hero);
    ok('...matching the week ring (0/1)', hero.includes('0/1this week'), hero);
  }
  // Monday Dec 28: a whole first week, and a lighter one too.
  {
    const { hero, rows } = await startPlan('2026-12-28');
    const wk = rows.slice(0, 7).join('|');
    ok('Monday start: no fast run or long run in the first week', /^MON 28 /.test(rows[0]) && /Easy Run/.test(wk) && !/Tempo|Interval|Hill|Fartlek|Long Run/.test(wk), wk);
    ok('...both start the next week', /Tempo|Interval|Hill|Fartlek/.test(rows.slice(7).join('|')) && /Long Run/.test(rows.slice(7).join('|')), rows.slice(7).join(' | '));
    ok('...and the streak asks for 2', hero.includes('2 workouts this week start your streak'), hero);
  }
  // Monday Dec 21, before this: that plan keeps the first week it was given.
  {
    const { hero, rows } = await startPlan('2026-12-21');
    ok('A Monday start from before keeps its fast run and long run', /^MON 21 (Tempo|Interval|Hill|Fartlek)/.test(rows[0]) && /^FRI 25 Long Run/.test(rows[4]), `${rows[0]} / ${rows[4]}`);
    ok('...and the streak asks for 2', hero.includes('2 workouts this week start your streak'), hero);
  }
  // A plan started before this existed keeps the first week it had.
  {
    const { rows } = await startPlan('2026-09-18');
    ok('A plan from before keeps its first week', /^FRI 18 Long Run/.test(rows[4]), rows[4]);
  }
  console.log('ALL DONE');
  process.exit(0);
})().catch(e => { console.log('TEST THREW:', e.stack || e); process.exit(1); });
