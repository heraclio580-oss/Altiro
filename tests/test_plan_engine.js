const fs = require('fs');
const path = require('path');

// The plan engine's own rules, checked directly across many setups: the engine section of the app is
// pure (it only reads `state`), so it's lifted out of index.html and run on its own here.
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const src = html.slice(html.indexOf('/* ---------------- plan engine ---------------- */'), html.indexOf('function fmtExercisePrescription(ex){'));
const E = new Function(`
  function ses(type, enT, enD, esT, esD){return {t:type, en:{title:enT, detail:enD}, es:{title:esT, detail:esD}};}
  function dateKey(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  function parseDateKey(key){ const [y,m,d] = key.split('-').map(Number); return new Date(y,m-1,d); }
  const WEEK_MONDAY = new Date(2026,8,28), TODAY_DATE = WEEK_MONDAY;
  let state = {};
  // Lift targets live outside the engine; none set here, so every lift shows its plan numbers.
  function exerciseProgressionKey(key){ return 'strength:'+key; }
  function getExerciseTarget(){ return null; }
  ${src}
  return {setState: s => { state = s; }, generatePlanWeek, planConfig, exercisesForSession, exerciseAlternatives, weeklyRunMiles, planWeekIndex, longRunCap,
          LEVEL_PLAN, MOVEMENTS, EXERCISES, isRecoveryWeek};
`)();

let failures = 0;
function check(label, ok, detail){
  if(!ok) failures++;
  console.log(label+':', ok ? 'OK' : `FAIL${detail ? ' ('+detail+')' : ''}`);
}
function setup(o){
  E.setState({trainingDays:o.days, focusRatio:o.focus ?? 0, goal:o.goal ?? null, level:o.level ?? 'intermediate', intensityIdx:o.int ?? 1,
    weeklyMiles:o.miles ?? null, equipment:o.eq ?? 'gym', jogBaseline:o.jog ?? null, planStart:o.planStart ?? '2026-09-28', lang:'en', progression:{}, classes:o.classes ?? [], hardRunDay:o.hardRunDay ?? null, longRunDay:o.longRunDay ?? null, liftSplit:o.split ?? 'auto', exerciseCount:o.exercises ?? null});
  return n => E.generatePlanWeek(E.planConfig(), n);
}
const miles = d => d.p.t==='run' ? parseFloat(d.p.en.detail) : 0;
const total = w => w.reduce((s,d)=>s+miles(d), 0);
const HARD = /Long Run|Tempo Run|Interval Run|Fartlek Run|Hill Repeats/;

// ---- every setup: right number of sessions, well-formed runs ----
const DAY_SETS = [[0],[1,4],[0,2,4],[1,3,5],[0,1,3,4],[1,2,3,5,6],[0,1,2,3,4],[0,1,2,3,4,5],[0,1,2,3,4,5,6]];
let sessionsOk = true, detailOk = true, longestOk = true, capOk = true, sessionsBad = '', detailBad = '', longestBad = '', capBad = '';
for(const days of DAY_SETS) for(const focus of [0,1,2,3,4]) for(const level of ['beginner','intermediate','advanced'])
for(const int of [0,1,2]) for(const mi of [0,8,25,45]) for(const n of [0,1,2,3,4,9,15]){
  const w = setup({days, focus, level, int, miles:mi})(n);
  const trained = w.filter(d=>d.p.t!=='rest').length;
  if(trained!==days.length){ sessionsOk = false; sessionsBad = `${days} f${focus} ${level}: ${trained}`; }
  // Timed sessions (a new runner's walks and run/walks) start with their minutes; every other run with its miles.
  const timed = d => /^(Run\/Walk|Brisk Walk|Walk \+ Jog)$/.test(d.p.en.title);
  const runs = w.filter(d=>d.p.t==='run' && !timed(d));
  w.filter(d=>d.p.t==='run').forEach(d=>{
    const lead = timed(d) ? /^\d+ min\b/ : /^\d+(\.5)?\s*mi\b/;
    if(!lead.test(d.p.en.detail) || !lead.test(d.p.es.detail)){ detailOk = false; detailBad = d.p.en.detail; }
  });
  const top = Math.max(0, ...runs.map(miles));
  const long = runs.find(d=>d.p.en.title==='Long Run');
  if(long && miles(long) < top){ longestOk = false; longestBad = `${days} ${level} n${n}`; }
  const target = E.weeklyRunMiles(E.planConfig(), w.filter(d=>d.p.t==='run').length, n);
  if(top > Math.min(22, E.longRunCap(E.planConfig(), target)) + 0.5){ capOk = false; capBad = `${days} ${level} ${mi}mi n${n}: ${top}`; }
}
check('Every setup schedules exactly one session per training day', sessionsOk, sessionsBad);
check('Every run\'s detail starts with its distance (or a timed session\'s minutes), in both languages', detailOk, detailBad);
check('The long run is always the week\'s longest run', longestOk, longestBad);
check('No run is ever longer than the week\'s longest long run (the level\'s, or ~40% of a bigger week; 22 mi at most)', capOk, capBad);

// ---- someone who already runs a lot: the plan starts where they are, whatever level they picked ----
for(const level of ['beginner','intermediate']){
  const wk = mi => setup({days:[0,2,4,6], level, miles:mi});
  const first35 = total(wk(35)(0)), first45 = total(wk(45)(0));
  check(`${level}: 35 and 45 miles a week start the plan at about those miles (${first35} / ${first45})`, Math.abs(first35-35)<=3 && Math.abs(first45-45)<=3);
  const later = n => [total(wk(35)(n)), total(wk(45)(n))];
  check(`${level}: ...and stay apart as it builds (week 8: ${later(8).join(' / ')})`, later(8)[1] - later(8)[0] >= 6 && later(8)[0] >= 35);
  const longOf = w => miles(w.find(d=>d.p.en.title==='Long Run'));
  check(`${level}: ...with long runs to match (${longOf(wk(35)(8))} / ${longOf(wk(45)(8))} mi)`, longOf(wk(35)(8)) > 10 && longOf(wk(45)(8)) > longOf(wk(35)(8)) && longOf(wk(45)(8)) <= 22);
}

// ---- mileage builds, with a recovery week every 4th ----
const runner = setup({days:[1,2,3,5,6], focus:0, level:'advanced', miles:30});
const wk = [0,1,2,3,4,5,6,7,8].map(n=>total(runner(n)));
check('Week 0 starts at the miles the runner does now', Math.abs(wk[0]-30) <= 1, wk[0]);
check('Build weeks grow (0 < 1 < 2)', wk[0]<wk[1] && wk[1]<wk[2], wk.slice(0,3).join(' < '));
check('No build week grows more than ~10% (+ rounding)', [1,2,4,5,6].every(i=> wk[i] <= wk[i-1===3 ? 2 : i-1]*1.10 + 1.5), wk.join(', '));
check('Week 3 is a recovery week, clearly easier', wk[3] < wk[2]*0.9, `${wk[2]} -> ${wk[3]}`);
check('...and week 4 picks back up past week 2', wk[4] > wk[2], `${wk[2]} -> ${wk[4]}`);
check('Recovery week has no hard sessions besides the long run', runner(3).every(d=> !/Tempo|Interval|Fartlek|Hill/.test(d.p.en.title)));
const far = total(runner(40));
check('Mileage levels off at a ceiling instead of growing forever', far <= 30*1.5*1.02 + 1, far);

const lightVsHigh = [0,2].map(int=> total(setup({days:[1,2,3,5,6], focus:0, level:'intermediate', int, miles:20})(8)));
check('Light intensity builds to fewer miles than High', lightVsHigh[0] < lightVsHigh[1], lightVsHigh.join(' vs '));

// ---- mileage climbs gradually, in even steps, from the middle of the range picked ----
// ("21-30" a week on High, 4 runs -- once planned as 22, 28, 30.5.)
for(const int of [0,1,2]) for(const [level, mi, days] of [['intermediate',25,[0,2,4,6]], ['beginner',15,[1,3,5,6]], ['advanced',35,[0,1,2,4,5,6]]]){
  const plan = setup({days, focus:0, level, int, miles:mi});
  const t = [0,1,2,4,5,6].map(n=>total(plan(n)));
  const steps = [t[1]-t[0], t[2]-t[1], t[4]-t[3], t[5]-t[4]];
  const label = `${level} ${mi} mi, intensity ${int}: ${t.join(', ')}`;
  const startMi = int===0 ? Math.round(mi*0.9*2)/2 : mi; // Light starts at 90%
  check(`${label} -- starts at ${startMi}`, Math.abs(t[0]-startMi)<=0.5);
  check(`...each build week adds the same small step (at most ~10% of the start, 3 mi)`, steps.every(s=> s===steps[0] && s>0 && s<=Math.min(3, mi*0.1+0.5)), steps.join(' / '));
}
// The recovery run stays a short shake-out, 3-4 miles, however big or small the week.
const recoveryMiles = new Set();
for(const level of ['beginner','intermediate','advanced']) for(const mi of [8,15,25,35,45]) for(const days of [[1,3,5,6],[0,1,3,5,6],[0,1,2,4,5,6],[0,1,2,3,4,5,6]])
for(const int of [0,1,2]) for(let n=0; n<12; n++) setup({days, focus:0, level, int, miles:mi})(n).forEach(d=>{ if(d.p.en.title==='Recovery Jog') recoveryMiles.add(miles(d)); });
check('The recovery run is always 3-4 miles', recoveryMiles.size && [...recoveryMiles].every(m=> m>=3 && m<=4), [...recoveryMiles].sort((a,b)=>a-b).join(', '));
setup({days:[1,2,3,5,6], focus:0, level:'advanced', miles:30}); // back to the runner the checks below use

// ---- placement ----
const wk0 = runner(0);
check('Long run lands on Saturday when Saturday is a training day', wk0[5].p.en.title==='Long Run', wk0[5].p.en.title);
check('...with a short recovery run the day after', wk0[6].p.en.title==='Recovery Jog' && miles(wk0[6]) < miles(wk0[5])/2, wk0[6].p.en.title+' '+wk0[6].p.en.detail);
check('...and the week\'s one fast session early (Tuesday)', /Tempo Run|Interval Run/.test(wk0[1].p.en.title), wk0.map(d=>d.p.en.title+' '+d.p.en.detail).join(' | '));
check('One quality run a week, even for an advanced runner on High', [0,1,2,4,5].every(n=> setup({days:[1,2,3,5,6], focus:0, level:'advanced', int:2, miles:30})(n).filter(d=>HARD.test(d.p.en.title) && d.p.en.title!=='Long Run').length===1));
// The building block, shaped like a real week: 4 runs of ~30 mi -> tempo 4.5, longer easy 6.5, long 16, recovery 3.5.
const block = setup({days:[1,3,5,6], focus:0, level:'intermediate', miles:30})(0);
const bl = [1,3,5,6].map(d=>block[d].p.en.title+' '+block[d].p.en.detail);
check('4 runs a week: fast Tuesday, longer easy Thursday, long Saturday, recovery Sunday',
  /^(Tempo Run|Interval Run)/.test(bl[0]) && /^Easy Run .*longer easy/.test(bl[1]) && /^Long Run/.test(bl[2]) && /^Recovery Jog/.test(bl[3]), bl.join(' | '));
check('...the long run about half the week, the longer easy run next, the recovery run shortest',
  miles(block[5]) >= total(block)*0.42 && miles(block[3]) > miles(block[1]) && miles(block[6]) <= miles(block[1]), bl.join(' | '));
let adjacentHard = null;
for(const n of [0,1,2,4,5,6]){
  const w = runner(n);
  for(let d=0; d<6; d++) if(HARD.test(w[d].p.en.title) && HARD.test(w[d+1].p.en.title)) adjacentHard = `week ${n} day ${d}`;
}
check('Hard days are never back to back', !adjacentHard, adjacentHard);
const noWeekend = setup({days:[0,2,4], focus:0, level:'intermediate', miles:15})(0);
check('No weekend training day: long run goes on the last one (Friday)', noWeekend[4].p.en.title==='Long Run', noWeekend[4].p.en.title);
const lifter4 = setup({days:[0,1,3,4], focus:4, level:'intermediate'})(0);
check('4 lifting days: Upper / Lower / Upper B / Lower B, same group never on consecutive days',
  ['Upper Body Strength','Lower Body Strength','Upper Body Strength B','Lower Body Strength B'].join()===[0,1,3,4].map(d=>lifter4[d].p.en.title).join(),
  [0,1,3,4].map(d=>lifter4[d].p.en.title).join(', '));
const mix = setup({days:[0,2,4], focus:2, level:'intermediate', miles:12})(0);
check('Balanced 3-day plan: 2 runs + 1 lift', mix.filter(d=>d.p.t==='run').length===2 && mix.filter(d=>d.p.t==='strength').length===1);
const mixStrength = setup({days:[0,2,4], focus:2, goal:'strength', level:'intermediate', miles:12})(0);
check('...a strength goal tips an even split toward lifting', mixStrength.filter(d=>d.p.t==='strength').length===2);

// ---- mostly lifting: a runner's weekly miles aren't dumped onto one run ----
const fewRuns = setup({days:[0,1,2,3,4,5], focus:3, level:'advanced', miles:20})(0);
const oneRun = fewRuns.filter(d=>d.p.t==='run');
check('Mostly lifting with 1 run day: that run is a normal length, not the whole week\'s miles', oneRun.length===1 && miles(oneRun[0]) <= 8, oneRun.map(d=>d.p.en.detail));

// ---- beginners ----
// New to running: timed walks and run/walks by feel, building step by step.
const runsOf = w => w.filter(d=>d.p.t==='run');
const newbie = setup({days:[1,3,5], focus:0, level:'beginner', miles:0}); // Moderate
const det = (w, d) => w[d].p.en.title+' '+w[d].p.en.detail;
check('Week 1 for a brand-new runner: a 20-min walk, then walks ending in 5 min of jogging',
  det(newbie(0),1)==='Brisk Walk 20 min' && /^Walk \+ Jog 20 min · walk 15 min, then jog the last 5 min at your walking pace$/.test(det(newbie(0),3)) && /jog the last 5 min a touch quicker$/.test(det(newbie(0),5)),
  runsOf(newbie(0)).map(d=>d.p.en.title+' '+d.p.en.detail).join(' | '));
check('Week 2 (no jog logged yet): walk 10, then jog 3 / walk 1 to the end', newbie(1)[1].p.en.detail==='20 min · walk 10 min, then jog 3 min / walk 1 min to the end', newbie(1)[1].p.en.detail);
const logged2 = setup({days:[1,3,5], focus:0, level:'beginner', miles:0, jog:{min:2, week:0, held:false}});
check('...built from the jog they actually held in week 1 (2 min)', /jog 2 min \/ walk 1 min/.test(logged2(1)[1].p.en.detail), logged2(1)[1].p.en.detail);
const blockOf = w => +((w[1].p.en.detail.match(/jog (?:the whole )?(\d+) min/)||[])[1]);
const blocks = [1,2,3,4,5,6,7,8].map(n=>blockOf(newbie(n)));
check('Jog blocks grow each week (a recovery week repeats the one before)', blocks[0]<blocks[1] && blocks[2]===blocks[1] && blocks[3]>blocks[2] && blocks[7]>blocks[3], blocks.join(', '));
check('The starting walk shrinks: 10, then 5, then none', /walk 10 min/.test(newbie(1)[1].p.en.detail) && /walk 5 min/.test(newbie(2)[1].p.en.detail) && !/walk \d+ min, then/.test(newbie(5)[1].p.en.detail), [1,2,5].map(n=>newbie(n)[1].p.en.detail).join(' | '));
const held = setup({days:[1,3,5], focus:0, level:'beginner', miles:0, jog:{min:4, week:2, held:true}})(4);
check('Held the block: next week it grows', blockOf(held)===5, held[1].p.en.detail);
const missed = setup({days:[1,3,5], focus:0, level:'beginner', miles:0, jog:{min:3, week:2, held:false}})(4);
check('Couldn\'t hold it: next week repeats what they managed', blockOf(missed)===3, missed[1].p.en.detail);
setup({days:[1,3,5], focus:0, level:'beginner', miles:0});
check('...with no miles planned for timed sessions', [0,1,2,5].every(n=> runsOf(newbie(n)).every(d=>!/\bmi\b/.test(d.p.en.detail))));
const grad = [...Array(16).keys()].find(n=> /jog the whole 20 min/.test(newbie(n)[1].p.en.detail));
check('...until they jog the whole 20 minutes', grad!=null, grad);
// (the week after -- or after the recovery week, which repeats it)
const running = [grad+1, grad+2].find(n=> runsOf(newbie(n)).every(d=>['Easy Run','Long Run','Recovery Jog'].includes(d.p.en.title)));
check('...then run continuously', running!=null, runsOf(newbie(grad+2)).map(d=>d.p.en.title).join(', '));
check('...still with no hard sessions for a while after that', [0,1,2,3].every(k=> runsOf(newbie(running+k)).every(d=>!/Tempo|Interval|Fartlek|Hill/.test(d.p.en.title))));
const beginner = setup({days:[1,3,5], focus:0, level:'beginner', miles:8});
check('A beginner gets no hard runs in their first 4 weeks', [0,1,2,3].every(n=> beginner(n).every(d=> !/Tempo|Interval|Fartlek|Hill/.test(d.p.en.title))));
check('...and one tempo or interval run a week after that', beginner(4).filter(d=>/Tempo|Interval/.test(d.p.en.title)).length===1);

// ---- the weekly split matches real training weeks ----
// 21 mi: repeats 3.8, easy 4.5, easy 4.5, long 8.5 · 27 mi: tempo 4.5, easy 5.5, easy 3.25, long 14 · 30 mi: tempo 4.5, easy 6.5, recovery 3.5, long 16
const split = (mi, days) => { const w = setup({days, focus:0, level:'intermediate', miles:mi})(1); return days.map(d=>({t:w[d].p.en.title, mi:miles(w[d])})); };
const near = (a, b, tol) => Math.abs(a-b) <= tol;
const w21 = split(20, [1,2,3,5]), w30 = split(30, [1,2,3,5]);
check('~21 mi week: fast 3.5-4, longer easy 4.5, easy 4.5, long 8.5-9', near(w21[0].mi,3.8,0.5) && near(w21[1].mi,4.5,0.5) && near(w21[2].mi,4.5,0.5) && near(w21[3].mi,8.75,0.5), w21.map(r=>r.t+' '+r.mi).join(' | '));
check('~30 mi week: long about half, longer easy ~6.5, short easy ~3.5-4', w30[3].mi>=14 && near(w30[1].mi,6.75,0.75) && w30[2].mi<=4.5, w30.map(r=>r.t+' '+r.mi).join(' | '));
check('...the longer easy run comes before the short one, and is well short of the long run', w30[1].mi > w30[2].mi && w30[1].mi <= w30[3].mi*0.55 && w21[1].mi <= w21[3].mi*0.55, `${w30[1].mi} vs long ${w30[3].mi}; ${w21[1].mi} vs ${w21[3].mi}`);
check('...a short run that isn\'t the day after the long run is an Easy Run, not a Recovery Jog', w30[2].t==='Easy Run', w30[2].t);
let nearLong = null;
for(const lvl of ['beginner','intermediate','advanced']) for(const mi of [10,15,20,25,30,40,50]) for(const days of [[1,3,5],[1,2,3,5],[1,3,5,6],[0,1,2,3,5,6]]){
  const w = setup({days, focus:0, level:lvl, miles:mi})(2);
  const long = w.find(d=>d.p.en.title==='Long Run');
  if(!long) continue;
  const other = Math.max(...w.filter(d=>d.p.t==='run' && d!==long).map(miles));
  if(other > miles(long)*0.7) nearLong = `${lvl} ${mi}mi ${days}: ${other} vs long ${miles(long)}`;
}
// (A big week on few runs puts more on the others, the recovery run staying at 3-4 mi: 50 mi on 4 runs is
// long 22, two runs of ~12-15, recovery 4.)
check('No other run is ever close to the long run (at most 70% of it)', !nearLong, nearLong);

// ---- running and lifting together: an easy jog after lifting ----
const hybrid = setup({days:[0,1,2,3,4,5], focus:2, level:'intermediate', miles:15})(0);
const liftDaysH = [0,1,2,3,4,5].filter(d=>hybrid[d].p.t==='strength');
const jogAfter = liftDaysH.filter(d=>hybrid[d].c && hybrid[d].c.en.title==='Easy Jog');
check('Hybrid plan: lifting days are followed by an easy 20-30 min jog', jogAfter.length>0 && jogAfter.every(d=>hybrid[d].c.t==='run' && /^20–30 min/.test(hybrid[d].c.en.detail)), liftDaysH.map(d=>hybrid[d].c.en.title).join(', '));
check('...but not on the peak day, or the day before a hard run', jogAfter.every(d=> hybrid[d].wave.pos!=='peak' && !/Long Run|Tempo Run|Interval Run/.test(hybrid[(d+1)%7].p.en.title)));
const newHybrid = setup({days:[0,1,2,3,4,5], focus:2, level:'beginner', miles:0})(0);
check('...and not for someone still building up to running', [0,1,2,3,4,5].every(d=> !newHybrid[d].c || newHybrid[d].c.en.title!=='Easy Jog'));

// ---- exercises follow equipment and level ----
function exercisesFor(o, title, date){
  setup(o);
  return E.exercisesForSession({t:'strength', en:{title}}, date || new Date(2026,8,30));
}
const LIFTS = ['Full Body Strength','Full Body Strength B','Upper Body Strength','Lower Body Strength','Push Day Strength','Pull Day Strength','Upper Body Strength B'];
let bwOnly = true, dbOnly = true, noAdvancedForBeginner = true; const dbBad = new Set();
for(let wkOffset=0; wkOffset<8; wkOffset++){
  const date = new Date(2026,8,30+wkOffset*7);
  for(const title of LIFTS){
    exercisesFor({days:[0,2,4], focus:4, eq:'bodyweight'}, title, date).forEach(ex=>{ if(!ex.bodyweight) bwOnly = false; });
    exercisesFor({days:[0,2,4], focus:4, eq:'dumbbells'}, title, date).forEach(ex=>{
      if(!Object.values(E.MOVEMENTS).some(m=>m.dumbbells.includes(ex.key))){ dbOnly = false; dbBad.add(ex.key); }
    });
    exercisesFor({days:[0,2,4], focus:4, eq:'gym', level:'beginner'}, title, date).forEach(ex=>{
      if(E.EXERCISES[ex.key].minLevel) noAdvancedForBeginner = false;
    });
  }
}
check('Bodyweight-only plans only use bodyweight moves', bwOnly);
check('Dumbbells-at-home plans never use gym-only equipment', dbOnly, [...dbBad].join(', '));
check('Beginners don\'t get technical lifts (Pull-Up, Front Squat, ...)', noAdvancedForBeginner);
const upperA = exercisesFor({days:[0,1,3,4], focus:4, eq:'gym'}, 'Upper Body Strength').map(e=>e.key);
const upperB = exercisesFor({days:[0,1,3,4], focus:4, eq:'gym'}, 'Upper Body Strength B').map(e=>e.key);
check('A second Upper day in the same week uses different exercises', upperA.join()!==upperB.join(), upperA.join()+' / '+upperB.join());
const seconds = [0,1,2].map(w=> exercisesFor({days:[0,2,4], focus:4}, 'Lower Body Strength', new Date(2026,8,28+w*7))[1].key);
check('The second lift stays the same through a 4-week block, so it can progress', new Set(seconds).size===1, seconds.join(', '));
const mainLifts = [0,1,2].map(w=> exercisesFor({days:[0,2,4], focus:4}, 'Lower Body Strength', new Date(2026,8,28+w*7))[0].key);
check('The main lift changes each time its movement leads (see test_workout_rules)', new Set(mainLifts).size>1, mainLifts.join(', '));
const setsNormal = exercisesFor({days:[0,2,4], focus:4, level:'advanced'}, 'Push Day Strength', new Date(2026,8,28))[0].sets;
const setsRecovery = exercisesFor({days:[0,2,4], focus:4, level:'advanced'}, 'Push Day Strength', new Date(2026,9,19))[0].sets;
check('Recovery week lifts a set less', setsRecovery===setsNormal-1, `${setsNormal} -> ${setsRecovery}`);
const squatBw = exercisesFor({days:[0,2,4], focus:4, eq:'bodyweight'}, 'Lower Body Strength', new Date(2026,8,28))[0];
check('A bodyweight move keeps its own reps (not the barbell lift\'s)', squatBw.reps!==8, `${squatBw.name} x${squatBw.reps}`);

// ---- kettlebells and swap alternatives ----
let kbOnly = true;
for(let wkOffset=0; wkOffset<8; wkOffset++) for(const title of LIFTS){
  exercisesFor({days:[0,2,4], focus:4, eq:'kettlebells'}, title, new Date(2026,8,30+wkOffset*7)).forEach(ex=>{
    if(!Object.values(E.MOVEMENTS).some(m=>m.kettlebells.includes(ex.key) || m.bodyweight.includes(ex.key))) kbOnly = false;
  });
}
check('Kettlebell plans only use kettlebell and bodyweight moves', kbOnly);
check('Every movement has a kettlebell option list', Object.values(E.MOVEMENTS).every(m=>Array.isArray(m.kettlebells) && m.kettlebells.length));
setup({days:[0,2,4], focus:4, eq:'bodyweight', level:'beginner'});
const supermanAlts = E.exerciseAlternatives('Superman');
check('Superman can be swapped for easier bodyweight moves', supermanAlts.length>=2 && supermanAlts.every(k=>E.EXERCISES[k].bodyweight), supermanAlts.join(', '));
const firstStep = supermanAlts.findIndex(k=> E.EXERCISES[k].minLevel);
check('...never for a lift that needs equipment; the beginner moves first, then a step up (their choice)', supermanAlts.every(k=> E.EXERCISES[k].bodyweight)
  && firstStep>0 && supermanAlts.slice(firstStep).every(k=> E.EXERCISES[k].minLevel==='intermediate'), supermanAlts.join(', '));
// A beginner's Dumbbell Floor Press: the easier push-ups, then the regular Push-Up.
setup({days:[0,2,4], focus:4, eq:'dumbbells', level:'beginner'});
const floorAlts = E.exerciseAlternatives('Dumbbell Floor Press');
check('A beginner can swap to a regular Push-Up (after the easier ones)', floorAlts.includes('Push-Up') && floorAlts.indexOf('Knee Push-Up') < floorAlts.indexOf('Push-Up'), floorAlts.join(', '));
setup({days:[0,2,4], focus:4, eq:'bodyweight', level:'intermediate'});
check('...and an intermediate can swap down to a Knee Push-Up', E.exerciseAlternatives('Push-Up').includes('Knee Push-Up'), E.exerciseAlternatives('Push-Up').join(', '));
setup({days:[0,2,4], focus:4, eq:'dumbbells'});
const dbAlts = E.exerciseAlternatives('Dumbbell Row');
check('A dumbbells-at-home user is only offered moves they can do', dbAlts.every(k=>Object.values(E.MOVEMENTS).some(m=>m.dumbbells.includes(k) || m.bodyweight.includes(k))), dbAlts.join(', '));
setup({days:[0,2,4], focus:4, eq:'gym'});
check('A gym user can also swap to kettlebell moves', E.exerciseAlternatives('Romanian Deadlift').some(k=>/Kettlebell/.test(k)));
E.setState({trainingDays:[0,2,4], focusRatio:4, level:'intermediate', intensityIdx:1, equipment:'bodyweight', planStart:'2026-09-28', lang:'en', progression:{}, exerciseSwaps:{'Superman':'skip', 'Push-Up':'Incline Push-Up'}});
let swapsApplied = true;
for(let wkOffset=0; wkOffset<8; wkOffset++) for(const title of LIFTS){
  const list = E.exercisesForSession({t:'strength', en:{title}}, new Date(2026,8,30+wkOffset*7));
  if(list.some(ex=>ex.key==='Superman' || ex.key==='Push-Up')) swapsApplied = false;
}
check('Standing swaps and skips apply to every generated workout', swapsApplied);

// ---- hard weekly classes: the plan works around them ----
{
  const cls = (kind, days, from) => [{kind, days, from: from || '2026-09-28'}];
  const title = d => d.p.en.title;
  let longOn = [], fastOn = [], peakOn = [], legsHeavy = [], cases = 0;
  for(const days of DAY_SETS.filter(d=>d.length>=2)) for(const focus of [0,1,2,3,4]) for(const cd of days) for(const n of [0,1,2,3,5,9])
  for(const kind of ['jiujitsu','wrestling','spin','boxing']){
    const w = setup({days, focus, miles:25, classes:cls(kind, [cd])})(n); cases++;
    const at = w[cd];
    if(/Long Run/.test(title(at))) longOn.push(`${kind} ${days.join('')}@${cd} f${focus} n${n}`);
    if(/Tempo|Interval|Fartlek|Hill/.test(title(at))) fastOn.push(`${kind} ${days.join('')}@${cd} f${focus} n${n} ${title(at)}`);
    if(at.wave && at.wave.pos==='peak') peakOn.push(`${kind} ${days.join('')}@${cd} f${focus} n${n}`);
    if(at.wave && at.wave.pos!=='light') legsHeavy.push(`${kind} ${days.join('')}@${cd} f${focus} n${n} ${at.wave.pos}`);
  }
  check(`A hard class's day never gets the long run (${cases} setups)`, !longOn.length, longOn.slice(0,3).join('; '));
  check('...or a fast run (one with nowhere else to go becomes an easy run)', !fastOn.length, fastOn.slice(0,3).join('; '));
  check('...or the week\'s heaviest lifting day: lifting alongside it is a light day', !peakOn.length && !legsHeavy.length, peakOn.concat(legsHeavy).slice(0,3).join('; '));

  // Jiu-jitsu Friday afternoons, lifting that morning: Friday is the light lift, the heavy one moves.
  const base = setup({days:[0,2,4,5], focus:2, miles:25})(1), bjj = setup({days:[0,2,4,5], focus:2, miles:25, classes:cls('jiujitsu',[4])})(1);
  check('(set-up) Friday is normally the week\'s heaviest lift', base[4].wave && base[4].wave.pos==='peak');
  check('Jiu-jitsu on Friday: Friday becomes a light lift and the heavy one moves earlier', bjj[4].wave && bjj[4].wave.pos==='light' && bjj.some((d,i)=> i<4 && d.wave && d.wave.pos==='peak'), bjj.map(d=>d.wave ? d.wave.pos : '-').join(','));
  check('...with no extra jog after it', !bjj[4].c || !/Jog/.test(bjj[4].c.en.title));
  // (Short, too: the shorter ladder the deload week uses -- see applyPyramid.)
  check('...and a short one, without the week\'s top single', bjj[4].wave.classDay && !bjj[4].wave.focus);
  // Wrestling on Saturday: the long run moves to Sunday.
  const sat = setup({days:[0,1,3,5,6], focus:2, miles:25})(1), wr = setup({days:[0,1,3,5,6], focus:2, miles:25, classes:cls('wrestling',[5])})(1);
  check('Wrestling on Saturday moves the long run to Sunday', /Long Run/.test(title(sat[5])) && /Long Run/.test(title(wr[6])) && !/Long Run|Tempo|Interval/.test(title(wr[5])), `${title(sat[5])} -> Sat ${title(wr[5])}, Sun ${title(wr[6])}`);
  // Easy classes, and classes not started yet, change nothing.
  const same = (a, b) => a.map(title).join()===b.map(title).join() && a.map(d=>d.wave ? d.wave.pos : '').join()===b.map(d=>d.wave ? d.wave.pos : '').join();
  check('Yoga and Pilates don\'t change the plan', same(base, setup({days:[0,2,4,5], focus:2, miles:25, classes:[...cls('yoga',[4]), ...cls('pilates',[0,2])]})(1)));
  // Armwrestling is hard on the arms only: upper-body lifting goes to another day where it can, runs don't move for it.
  {
    const UPPER = /Upper|Push|Pull|Chest|Back|Shoulder|Arm/, LEGS = /Leg|Lower|Full/, isUpper = d => d.wave && UPPER.test(title(d)) && !LEGS.test(title(d));
    let before = 0, after = 0, added = [], runsMoved = [];
    for(const days of DAY_SETS.filter(d=>d.length>=3)) for(const cd of days) for(const n of [1,2,5]){
      const o = {days, focus:4, miles:0}, a = setup(o)(n), b = setup({...o, classes:cls('armwrestling', [cd])})(n);
      if(isUpper(a[cd])) before++;
      if(isUpper(b[cd])){ after++; if(!isUpper(a[cd])) added.push(`${days.join('')}@${cd} n${n}`); }
    }
    for(const cd of [0,1,2,3,4,5]) { const o = {days:[0,1,2,3,5], miles:25, int:2}, a = setup(o)(1), b = setup({...o, classes:cls('armwrestling', [cd])})(1);
      if(a.findIndex(d=>/Long Run/.test(title(d)))!==b.findIndex(d=>/Long Run/.test(title(d)))) runsMoved.push(cd); }
    check(`Armwrestling: fewer upper-body days land on it (${before} -> ${after})`, before>0 && after<before && !added.length, added.join('; '));
    check('...and the long run stays where it was', !runsMoved.length, runsMoved.join());
  }
  // Full body days with climbing or armwrestling: the legs lead where they can, no heavy bench, press or deadlift,
  // a shorter pull, and triceps in place of biceps.
  {
    const PULL = /Row|Pulldown|Pull-Up|Chin-Up|High Pull|Pullover|Superman/, ARMS = /Curl|Dead Hang/, part = d => (d.p.en.detail.match(/(\w+) focus/)||[])[1];
    let count = 0, badLead = [], badPeak = [], badPull = [], badArms = [], badCount = [], lost = [], notLegs = [], legs = 0, kinds = new Set();
    for(const kind of ['armwrestling','climbing']) for(const level of ['beginner','intermediate','advanced']) for(const eq of ['gym','dumbbells','kettlebells','bodyweight'])
    for(const days of [[0,2,4],[0,1,3,4],[1,4],[2]]) for(const cd of [days[0], days[days.length-1]]) for(const split of ['full','auto']) for(const exercises of [null, 8]) for(const n of [0,1,2,3,4,5]){
      const o = {days, focus:4, miles:0, level, eq, split, exercises}, plain = setup(o)(n), plainEx = E.exercisesForSession(plain[cd].p, new Date(2026,8,28+7*n+cd));
      const w = setup({...o, classes:cls(kind, [cd])})(n), d = w[cd];
      if(!/^Full Body Strength/.test(title(d))) continue;
      const at = `${kind} ${level} ${eq} ${days.join('')}@${cd} ${split} n${n}`, list = E.exercisesForSession(d.p, new Date(2026,8,28+7*n+cd));
      count++; kinds.add(kind);
      if(!['Legs','Chest'].includes(part(d))) badLead.push(at+' '+part(d)); else if(part(d)==='Legs') legs++;
      else if(split==='full' && days.length===3 && !w.some(x=> x!==d && x.wave && x.wave.focus && x.wave.focus.movement==='squat')) notLegs.push(at);
      if(d.wave.pos==='peak' && d.wave.focus && d.wave.focus.movement!=='squat') badPeak.push(at+' '+d.wave.focus.movement);
      const pulls = list.filter(ex=> PULL.test(ex.key));
      if(pulls.length>1 || pulls.some(ex=> ex.sets>(level==='advanced' ? 3 : 2))) badPull.push(at+' '+pulls.map(ex=> ex.key+' x'+ex.sets).join(', '));
      if(list.some(ex=> ARMS.test(ex.key))) badArms.push(at+' '+list.map(ex=>ex.key).join(', '));
      if(exercises && list.length<Math.min(exercises, plainEx.length)) badCount.push(at+' '+list.length+' of '+plainEx.length);
      if(!d.wave.armsClass) lost.push(at);
      // The other full body days are trained as before: with three, each part still leads once.
      if(split==='full' && days.length===3 && new Set(w.filter(x=>x.wave).map(part)).size!==3) lost.push(at+' parts '+w.filter(x=>x.wave).map(part));
    }
    check(`Climbing or armwrestling on a full body day (${count} setups): legs or chest lead, never back or shoulders`, count>200 && kinds.size===2 && !badLead.length, badLead.slice(0,3).join('; '));
    check(`...with three full body days, always the legs, unless another day has the week's heavy squat (legs lead ${legs} of ${count})`, !notLegs.length, notLegs.slice(0,3).join('; '));
    check('...no heavy bench, press or deadlift day on it', !badPeak.length, badPeak.slice(0,3).join('; '));
    check('...one pull at most, a set shorter', !badPull.length, badPull.slice(0,3).join('; '));
    check('...no biceps or grip work', !badArms.length, badArms.slice(0,3).join('; '));
    check('...as many exercises as asked for', !badCount.length, badCount.slice(0,3).join('; '));
    check('...and with three days the week still has a chest, a back and a legs day', !lost.length, lost.slice(0,3).join('; '));
    // With jiu-jitsu the same day too, the legs are spared as well: the chest leads.
    const both = setup({days:[0,2,4], focus:4, miles:0, split:'full', classes:[...cls('armwrestling',[4]), ...cls('jiujitsu',[4])]})(1);
    check('Armwrestling and jiu-jitsu the same day: a light day, led by the chest', both[4].wave.classDay && part(both[4])==='Chest', both.map(d=>d.p.en.detail).join(' | '));
  }
  // The user's own day for the week's faster run.
  const FAST = /Tempo Run|Interval Run|Fartlek Run|Hill Repeats/;
  const fastDay = w => w.findIndex(d=> FAST.test(d.p.en.title));
  const auto = [0,1,2].map(n=> fastDay(setup({days:[0,1,2,3,5], miles:25, int:2})(n)));
  const onTue = [0,1,2].map(n=> fastDay(setup({days:[0,1,2,3,5], miles:25, int:2, hardRunDay:1})(n)));
  const onWed = [0,1,2].map(n=> fastDay(setup({days:[0,1,2,3,5], miles:25, int:2, hardRunDay:2})(n)));
  check('Faster run day: Auto puts it early in the week (Monday here)', auto.every(d=> d===0), auto.join());
  check('...choosing Tuesday puts it on Tuesday every week', onTue.every(d=> d===1), onTue.join());
  check('...choosing Wednesday, on Wednesday', onWed.every(d=> d===2), onWed.join());
  const longStays = setup({days:[0,1,2,3,5], miles:25, int:2, hardRunDay:2})(1);
  check('...and the long run stays where it was (Saturday)', /Long Run/.test(longStays[5].p.en.title), longStays.map(d=>d.p.en.title).join(' | '));
  const classWeek = setup({days:[0,1,2,3,5], miles:25, int:2, hardRunDay:2, classes:cls('jiujitsu',[2])})(1);
  check('A hard class on the chosen day: the faster run moves to another day that week (not lost)', fastDay(classWeek)>=0 && fastDay(classWeek)!==2, classWeek.map(d=>d.p.en.title).join(' | '));
  const gone = setup({days:[0,2,3,5], miles:25, int:2, hardRunDay:1})(1);
  check('A chosen day that is no longer a training day is ignored', fastDay(gone)>=0, gone.map(d=>d.p.en.title).join(' | '));

  // ...and for the long run.
  const longDay = w => w.findIndex(d=> /Long Run/.test(d.p.en.title));
  const longSat = [1,2].map(n=> longDay(setup({days:[0,1,2,3,5], miles:25, int:2})(n)));
  const longThu = [1,2].map(n=> longDay(setup({days:[0,1,2,3,5], miles:25, int:2, longRunDay:3})(n)));
  check('Long run day: Auto puts it at the weekend (Saturday here)', longSat.every(d=> d===5), longSat.join());
  check('...choosing Thursday puts it on Thursday every week', longThu.every(d=> d===3), longThu.join());
  const both = setup({days:[0,1,2,3,5], miles:25, int:2, longRunDay:3, hardRunDay:1})(1);
  check('...together with a faster run day: both where chosen', longDay(both)===3 && fastDay(both)===1, both.map(d=>d.p.en.title).join(' | '));
  const sameDay = setup({days:[0,1,2,3,5], miles:25, int:2, longRunDay:3, hardRunDay:3})(1);
  check('...the same day for both: the long run keeps it, the faster run goes elsewhere', longDay(sameDay)===3 && fastDay(sameDay)>=0 && fastDay(sameDay)!==3, sameDay.map(d=>d.p.en.title).join(' | '));

  check('A class only shapes the weeks from when it starts', same(setup({days:[0,2,4,5], focus:2, miles:25})(0), setup({days:[0,2,4,5], focus:2, miles:25, classes:cls('jiujitsu',[4],'2026-10-05')})(0))
    && !same(base, setup({days:[0,2,4,5], focus:2, miles:25, classes:cls('jiujitsu',[4],'2026-10-05')})(1)));
}

console.log('ALL DONE');
process.exit(failures ? 1 : 0);
