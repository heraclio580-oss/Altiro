const fs = require('fs');
const path = require('path');

// A watch's copy of a run that says it climbed nothing (its Strava copy, from a watch without a barometer)
// doesn't replace the climb the phone measured; and runs where it already did (a user's Dec 8 run: 0 ft,
// with its elevation chart still showing the hills) get it worked out again from that chart, once.
let failures = 0;
function check(label, ok, detail){ if(!ok) failures++; console.log(label+':', ok ? 'OK' : `FAIL${detail!==undefined ? ' ('+detail+')' : ''}`); }
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const fn = name=>{ const i = html.indexOf(`function ${name}(`); let d = 0, j = html.indexOf('{', i); for(; j<html.length; j++){ if(html[j]==='{') d++; else if(html[j]==='}' && !--d) break; } return html.slice(i, j+1); };
const R = new Function(`const saved = [];
  const cloudSetDayPerformance = k=> saved.push('day '+k), cloudSetExtraWorkoutPerformance = ()=> saved.push('extra'), cloudSetManualEntryPerformance = ()=> saved.push('entry');
  const state = {dayLog: {}};
  ${fn('withWatchClimb')} ${fn('climbFromProfile')} ${fn('repairWatchZeroClimbs')}
  return {state, saved, withWatchClimb, repairWatchZeroClimbs};`)();

// ---- A watch's copy coming in ----
const phoneRun = {distance: 4.07, time: 45.1, elevGain: 63.7, elevLoss: 60.2, elevSource: 'dem'};
check('The watch says 0 m: the phone\'s 64 m climb stays', R.withWatchClimb(phoneRun, 0)===null);
const real = R.withWatchClimb(phoneRun, 71);
check('The watch says 71 m (a barometer): it wins, as before', real && real.elevGain===71 && real.elevSource==='watch' && real.elevLoss===67.5, JSON.stringify(real));
const noPhone = R.withWatchClimb({distance: 3}, 0);
check('A run with no climb of its own takes the watch\'s 0', noPhone && noPhone.elevGain===0, JSON.stringify(noPhone));

// ---- Runs already saved with the watch's 0 ----
const hills = {d: [0, 400, 800, 1200, 1600, 2000, 2400], a: [500, 512, 530, 521, 505, 498, 510]};
const dec8 = {distance: 4.1, time: 45.1, elevGain: 0, elevLoss: 0, elevSource: 'watch', elevProfile: hills};
const flat = {distance: 3, time: 30, elevGain: 0, elevLoss: 0, elevSource: 'watch', elevProfile: {d: [0, 500, 1000], a: [20, 21, 20.5]}};
const phoneZero = {distance: 2, time: 20, elevGain: 0, elevSource: 'dem', elevProfile: hills};
const extra = {distance: 5, time: 50, elevGain: 0, elevSource: 'watch', elevProfile: hills};
R.state.dayLog = {
  '2026-12-08': {performance: dec8, extraWorkouts: [{id: 'w1', supabaseId: 7, performance: extra}], manualEntries: []},
  '2026-12-07': {performance: flat, extraWorkouts: [], manualEntries: [{id: 'e1', supabaseId: 9, performance: phoneZero}]},
};
R.repairWatchZeroClimbs();
check('The Dec 8 run: its climb from its chart again (42 m up, 32 m down)', dec8.elevGain===42 && dec8.elevLoss===32 && dec8.elevSource==='profile', JSON.stringify(dec8));
check('...saved to the account (the day\'s own and an additional run)', R.saved.includes('day 2026-12-08') && R.saved.includes('extra') && extra.elevGain===42, R.saved.join(','));
check('A flat run (its chart within 5 m) stays at 0', flat.elevGain===0 && flat.elevSource==='watch');
check('A 0 that wasn\'t the watch\'s is left as it is', phoneZero.elevGain===0 && phoneZero.elevSource==='dem' && !R.saved.includes('entry'));
R.saved.length = 0;
R.repairWatchZeroClimbs();
check('Repairing again changes nothing', !R.saved.length && dec8.elevGain===42, R.saved.join(','));
console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
