// Store screenshots, step 2: the ten screens with the demo account, at 1290x2796 (EN or ES).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
// The app's own fonts (Montserrat, IBM Plex Sans/Mono from @fontsource), served to the page locally.
function fontCss(){
  const base = path.join(__dirname, '..', '..', 'node_modules', '@fontsource');
  const spec = [['Montserrat','montserrat',[600,700,800,900]],['IBM Plex Sans','ibm-plex-sans',[400,500,600]],['IBM Plex Mono','ibm-plex-mono',[500,600]]];
  const out = [];
  for(const [fam, pkg, ws] of spec) for(const w of ws) for(const sub of ['latin','latin-ext']){
    const f = path.join(base, pkg, 'files', `${pkg}-${sub}-${w}-normal.woff2`);
    if(fs.existsSync(f)) out.push(`@font-face{font-family:'${fam}';font-style:normal;font-weight:${w};font-display:block;src:url(https://localfonts.test/${encodeURIComponent(f)}) format('woff2');}`);
  }
  return out.join('\n');
}
async function serveFonts(page){
  await page.route(/fonts\.googleapis\.com/, r=>r.fulfill({status:200, contentType:'text/css', body: fontCss()}));
  await page.route(/fonts\.gstatic\.com/, r=>r.abort());
  await page.route(/^https:\/\/localfonts\.test\//, r=> r.fulfill({status:200, contentType:'font/woff2', body: fs.readFileSync(decodeURIComponent(new URL(r.request().url()).pathname.slice(1)))}));
}

const sleep = ms => new Promise(r=>setTimeout(r,ms));
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, '.demo-data-six.json'),'utf8'));
const LANG = process.env.LANG_CODE || 'en';
const OUT = path.join(__dirname, '.raw', LANG);
const VW = +(process.env.VW || 430), VH = +(process.env.VH || 932), DSF = +(process.env.DSF || 3);
fs.mkdirSync(OUT, {recursive:true});
const FAKE = ({logs, lang, classes, geo}) => {
  if(geo){ let ml; Object.defineProperty(window,'maplibregl',{configurable:true,get:()=>ml,set:v=>{ml=v;try{const M=v.Map;const P=class extends M{constructor(o){super(o);window.__map=this}};ml=Object.assign(Object.create(v),{});Object.defineProperty(ml,'Map',{value:P});}catch(e){}}}); window.__geo={cb:null}; navigator.geolocation.watchPosition=cb=>{window.__geo.cb=cb;return 7;}; navigator.geolocation.clearWatch=()=>{}; navigator.geolocation.getCurrentPosition=cb=>setTimeout(()=>cb({coords:{latitude:geo[0],longitude:geo[1],accuracy:5},timestamp:Date.now()}),10); window.__fix=(a,b)=>window.__geo.cb&&window.__geo.cb({coords:{latitude:a,longitude:b,accuracy:5},timestamp:Date.now()}); }
  window.__ALTIRO_TEST_TODAY__ = '2026-10-09';
  try{ localStorage.setItem('altiro_install_nudge_dismissed','1'); localStorage.setItem('altiro_tour_done','1'); localStorage.setItem('altiro_lang', lang); localStorage.setItem('altiro_loc_asked', 'later'); localStorage.setItem('altiro_theme_nudge', 'done');
    localStorage.setItem('altiro_weather', JSON.stringify({})); }catch(e){}
  const user = {id:'u1', email:'alex.rivera@gmail.com', user_metadata:{}};
  const rows = {
    profiles: [{id:'u1', full_name:'Alex Rivera', goal:'mix', level:'intermediate', training_days:[0,2,4,5], focus_ratio:2, intensity_idx:1, weekly_miles:15, equipment:'gym',
      plan_start:'2026-09-07', best_streak:5, total_workouts:17, streak:4,
      classes: classes || [{id:'c1', kind:'jiujitsu', name:'Jiu-Jitsu', days:[4], time:'18:00', minutes:90, from:'2026-09-07', skips:[]}]}],
    // (Spanish screens get Spanish names for the watch's walks, hikes and rides.)
    workout_logs: logs.map((l,i)=>{ const row = {id:'l'+i, user_id:'u1', completed_override:null, manual_entries:[], ...l};
      const ES = {'Ridge Trail Hike':'Ruta de la cresta', 'Evening Walk':'Caminata de la tarde', 'Sunday Ride':'Bici del domingo', 'Morning Ride':'Bici de la mañana', 'Lakeside Hike':'Ruta del lago'};
      if(lang==='es') row.manual_entries = row.manual_entries.map(e=> ({...e, name: ES[e.name] || e.name}));
      return row; }),
    personal_records: [
      {id:1, exercise:'Deadlift', value:285, unit:'lb', created_at:'2026-10-02T18:00:00Z'},
      {id:2, exercise:'Back Squat', value:225, unit:'lb', created_at:'2026-09-28T18:00:00Z'},
      {id:3, exercise:'Bench Press', value:185, unit:'lb', created_at:'2026-09-21T18:00:00Z'},
    ],
  };
  const from = t => { const api = { select(){return api;}, eq(){return api;}, order(){return api;}, in(){return api;}, is(){return api;}, not(){return api;}, gte(){return api;}, lte(){return api;}, limit(){return api;},
    upsert(){return api;}, update(){return api;}, insert(){return api;}, delete(){return api;},
    maybeSingle(){ return Promise.resolve({data:(rows[t]||[])[0]||null, error:null}); }, single(){ return api.maybeSingle(); },
    then(res,rej){ return Promise.resolve({data: rows[t]||[], error:null}).then(res,rej); } }; return api; };
  const client = { auth: { async getSession(){ return {data:{session:{user, access_token:'t'}}}; }, onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; }, async signOut(){ return {}; } },
    from, functions:{ async invoke(){ return {data:{connected:false}, error:null}; } } };
  Object.defineProperty(window, 'supabase', { value: { createClient: () => client }, writable: false, configurable: false });
};

// A made-up town for the run's map, in the map's own colors (its tiles can't be reached from here).
const C=[40.7812,-73.9835], mk=(la,ln)=>[C[1]+ln/84300,C[0]+la/111195];
function town(){
  const f=[],add=(k,g)=>f.push({type:'Feature',properties:{k},geometry:g}),ring=(r,cy,cx,ky=1,kx=1,w=.08)=>{const o=[];for(let i=0;i<=72;i++){const a=i/72*2*Math.PI,q=r*(1+w*Math.sin(3*a)+w/2*Math.cos(5*a));o.push(mk(cy+q*ky*Math.sin(a),cx+q*kx*Math.cos(a)))}return o};
  add('park',{type:'Polygon',coordinates:[ring(1150,0,0,1.25,.95,.05)]}); add('water',{type:'Polygon',coordinates:[ring(560,60,-40,1.45,.8,.12)]});
  add('park',{type:'Polygon',coordinates:[ring(260,900,1900,1,1.3)]}); add('wood',{type:'Polygon',coordinates:[ring(210,-1050,250,.8,1.6)]}); add('wood',{type:'Polygon',coordinates:[ring(150,1150,-350,.8,1.6)]});
  const inPark=(y,x)=>Math.hypot(y/1.25,x/.95)<1190;
  for(let k=-22;k<=22;k++) for(const hor of [0,1]){ let seg=[]; const push=()=>{if(seg.length>1)add(k%5===0?'major':'minor',{type:'LineString',coordinates:seg});seg=[]};
    for(let t=-3600;t<=3600;t+=60){const o=k*(hor?150:210)+40*Math.sin(t/900+k*.15),y=hor?o:t,x=hor?t:o; if(inPark(y,x))push(); else seg.push(mk(y,x));} push(); }
  add('path',{type:'LineString',coordinates:ring(1010,0,0,1.25,.95,.05)}); add('path',{type:'LineString',coordinates:ring(700,60,-40,1.4,.85,.12)});
  add('major',{type:'LineString',coordinates:ring(1200,0,0,1.25,.95,.05)});
  return {type:'FeatureCollection',features:f};
}
const L=(k,p,w)=>({id:k+w[2],type:'line',source:'t',filter:['==',['get','k'],k],layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':p,'line-width':['interpolate',['exponential',1.6],['zoom'],12,w[0],17,w[1]],...(w[3]?{'line-dasharray':w[3]}:{})}});
const F=(k,c)=>({id:'f'+k,type:'fill',source:'t',filter:['==',['get','k'],k],paint:{'fill-color':c}});
const STYLE=()=>({version:8,sources:{t:{type:'geojson',data:town()}},layers:[{id:'bg',type:'background',paint:{'background-color':'#f8f4f0'}},F('park','#d8e8c8'),F('wood','#bcd9a6'),F('water','#a0c8f0'),
  L('minor','#cfcdca',[1.2,15,'a']),L('major','#e9ac77',[2.6,22,'a']),L('minor','#ffffff',[.8,12,'b']),L('major','#ffeeaa',[1.8,18,'b']),L('path','#cba',[.8,4,'b',[2,1.4]])]});
(async()=>{
  const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']}), only=(process.env.DO||'').split(',').filter(Boolean), want=n=>!only.length||only.includes(n);
  async function open(o={}){
    const ctx=await browser.newContext({viewport:{width:VW,height:VH},deviceScaleFactor:DSF,isMobile:true,hasTouch:true,colorScheme:'dark'}),page=await ctx.newPage();
    page.on('pageerror',e=>console.log('PAGEERROR',e.message));
    await page.route(/^https:\/\/(cdn|api)/,r=>r.abort()); await serveFonts(page);
    await page.route(/openfreemap/,r=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(STYLE())}));
    await page.route(/vendor\/supabase\.js/,r=>r.fulfill({status:200,contentType:'text/javascript',body:''}));
    if(o.geo) await page.clock.install({time:new Date('2026-10-05T07:30:00')});
    await page.addInitScript(FAKE,{logs:o.logs||DATA.logs,lang:LANG,classes:o.classes,geo:o.geo});
    await page.goto(process.env.APP_URL || 'http://localhost:8765/'); await page.evaluate(()=>document.fonts.ready); await sleep(1500);
    await page.evaluate(()=>{document.documentElement.classList.remove('proto-on');for(const id of['badgeOverlay','locPromptOverlay']){const e=document.getElementById(id);if(e)e.hidden=true}});
    page.nav=id=>page.evaluate(id=>[...document.querySelectorAll('.proto-pill')].find(p=>p.dataset.navId===id).click(),id);
    page.shot=async n=>{await sleep(400);await page.screenshot({path:`${OUT}/${n}.png`});console.log(LANG,n)};
    if(LANG==='es'){await page.nav('settings');await sleep(200);await page.evaluate(()=>document.querySelector('#screen-settings .lang-btn[data-lang="es"]').click());await sleep(200)}
    return page;
  }
  const jobs={
    async share(){ const page=await open(); await page.nav('calendar');await sleep(300);
      await page.evaluate(()=>document.querySelector('#screen-calendar .mo-cell[data-date="2026-10-05"]').click());await sleep(300);
      await page.evaluate(()=>document.getElementById('dayDetailPlanRow').click());await sleep(500);
      await page.evaluate(()=>document.getElementById('shareWorkoutBtn').click());await sleep(1200);
      await page.evaluate(()=>document.querySelector('[data-share-format="story"]').click());await sleep(600);
      await page.evaluate(()=>{const c=document.getElementById('shareClearChip');if(c.getAttribute('aria-checked')!=='true')c.click()});await sleep(1500);
      await page.shot('n-sharesheet');
      const r=await page.evaluate(()=>[...document.querySelectorAll('#shareSlides .share-slide')].map(s=>{const c=s.querySelector('canvas');return[s.dataset.style,c&&c.toDataURL('image/png')]}));
      for(const[n,u]of r)if(u)fs.writeFileSync(`${OUT}/story-${n}.png`,Buffer.from(u.split(',')[1],'base64')); },
    // A real run of the owner's: its shape and numbers from the card they shared, at a made-up place.
    async myrun(){ const pts=JSON.parse(fs.readFileSync(__dirname+'/story-route.json')),k=.00006,day='2026-10-03',t0=Date.UTC(2026,9,3,13);
      const logs=DATA.logs.filter(l=>l.log_date!==day).concat({log_date:day,completed_override:true,actual_run_distance:9.05,performance:{distance:9.05,time:102.5,elevGain:203/3.28084,elevLoss:203/3.28084,source:'gps',startedAt:t0,finishedAt:t0+6150000,route:[pts.map(([x,y])=>[+(40-y*k).toFixed(6),+(-73+x*k/Math.cos(40*Math.PI/180)).toFixed(6)])]}});
      const page=await open({logs});
      await page.evaluate(()=>{for(const n of['fillText','strokeText']){const f=CanvasRenderingContext2D.prototype[n];CanvasRenderingContext2D.prototype[n]=function(t,...a){return f.call(this,String(t).replace(/^\d+(-WEEK STREAK| SEMANAS SEGUIDAS)$/,'14$1'),...a)}}});
      await page.nav('calendar');await sleep(300);
      await page.evaluate(d=>document.querySelector(`#screen-calendar .mo-cell[data-date="${d}"]`).click(),day);await sleep(300);
      await page.evaluate(()=>document.getElementById('dayDetailPlanRow').click());await sleep(500);
      await page.evaluate(()=>document.getElementById('shareWorkoutBtn').click());await sleep(1200);
      await page.evaluate(()=>document.querySelector('[data-share-format="story"]').click());await sleep(600);
      await page.evaluate(()=>{const c=document.getElementById('shareClearChip');if(c.getAttribute('aria-checked')!=='true')c.click()});await sleep(1500);
      const r=await page.evaluate(()=>[...document.querySelectorAll('#shareSlides .share-slide')].map(s=>{const c=s.querySelector('canvas');return[s.dataset.style,c&&c.toDataURL('image/png')]}));
      for(const[n,u]of r)if(u)fs.writeFileSync(`${OUT}/my-${n}.png`,Buffer.from(u.split(',')[1],'base64')); console.log(LANG,'myrun'); },
    // An arm workout of the owner's, as logged: its card, drawn by the app in either language.
    async arm(){ const es=LANG==='es', day='2026-10-07', st=l=>l.map(([reps,weight])=>({weight,reps})), wr=top=>st([[20,40.5],[20,45.5],[15,50.5],[10,57.5],[5,62],[5,67.5],[5,76],[1,83],[1,90],[1,top],[10,50.5],[10,50.5],[10,50.5]]), n=(k,r,w)=>st(Array.from({length:k},()=>[r,w]));
      const ex=[['Wrist wrench '+(es?'izquierdo':'Left'),wr(99)],['Wrist wrench '+(es?'derecho':'Right'),wr(99.5)],[es?'Tríceps en polea':'Triceps Pushdown',n(4,10,76)],[es?'Curl martillo':'Hammer Curl',n(4,10,76)],[es?'Elevación lateral en polea':'Cable Lateral Raise',n(3,10,30)]].map(([key,sets])=>({key,name:key,own:true,weight:Math.max(...sets.map(x=>x.weight)),reps:10,sets}));
      const title=es?'Brazos':'Arm workout', logs=DATA.logs.filter(l=>l.log_date!==day).concat({log_date:day,completed_override:true,planned_type:'strength',planned_title:title,planned_detail:'',planned_exercises:ex.map(e=>({key:e.key,name:e.key,sets:e.sets.length,reps:10})),performance:{time:60,unit:'lb',exercises:ex}});
      const page=await open({logs}); await page.nav('calendar');await sleep(300);
      await page.evaluate(d=>document.querySelector(`#screen-calendar .mo-cell[data-date="${d}"]`).click(),day);await sleep(300);
      await page.evaluate(()=>document.getElementById('dayDetailPlanRow').click());await sleep(500);
      await page.evaluate(()=>document.getElementById('shareWorkoutBtn').click());await sleep(1200);
      await page.evaluate(()=>document.querySelector('[data-share-format="story"]').click());await sleep(1800);
      const r=await page.evaluate(()=>[...document.querySelectorAll('#shareSlides .share-slide')].map(s=>{const c=s.querySelector('canvas');return[s.dataset.style,c&&c.toDataURL('image/png')]}));
      for(const[n,u]of r)if(u&&n==='full')fs.writeFileSync(`${OUT}/arm-full.png`,Buffer.from(u.split(',')[1],'base64')); console.log(LANG,'arm'); },
    async progress(){ const page=await open(); await page.nav('progress');await sleep(400);
      await page.evaluate(()=>{const s=document.getElementById('screen-progress'),e=document.getElementById('liftProgress');s.scrollTop+=e.getBoundingClientRect().top-120});await page.evaluate(()=>{const b=document.getElementById('liftsMoreBtn');b&&b.click()});
      await page.evaluate(()=>[...document.querySelectorAll('#liftProgress [data-lift]')].find(e=>/Bench Press|[Bb]anca/.test(e.textContent)).click());await sleep(600);await page.shot('n-liftdetail'); },
    async log(){ const page=await open(); await page.nav('home');await sleep(200);await page.click('#recordBtn');await sleep(900);
      await page.evaluate(()=>{const p=document.querySelector('#logPerfOverlay .sheet-panel');[...p.querySelectorAll('button')].filter(b=>b.textContent.trim()==='✕'||/dismiss|tip/i.test(b.className+b.id)).filter(b=>b.closest('[class*=tip],[class*=hint],[id*=Tip],[id*=Hint]')).forEach(b=>b.click())});
      for(let i=0;i<5;i++){await page.evaluate(i=>document.querySelectorAll('#logPerfExercisesList .exercise-log-row .set-check-dot')[i].click(),i);await sleep(150)}
      await page.evaluate(()=>{document.querySelector('#logPerfOverlay .sheet-panel').scrollTop=0}); await sleep(300);
      await page.shot('n-log'); },
    async classes(){ const c=(id,kind,name,days,time,minutes)=>({id,kind,name,days,time,minutes,from:'2026-09-07',skips:[]});
      const page=await open({classes:[c('c1','boxing',LANG==='es'?'Boxeo':'Boxing',[1],'18:30',60),c('c2','jiujitsu','Jiu-Jitsu',[4],'18:00',90),c('c3','yoga','Yoga',[6],'09:00',60)]}); await page.nav('week');await sleep(500);await page.shot('n-classes'); },
    async gps(){ const page=await open({geo:[C[0],C[1]]});
      await page.clock.pauseAt(new Date('2026-10-05T07:31:00'));
      await page.evaluate(()=>[...document.querySelectorAll('.proto-pill')].find(p=>p.dataset.navId==='home').click());
      if(!(await page.evaluate(()=>{const e=document.getElementById('trackRunBtn');return!!e&&!e.closest('[hidden]')})))await page.evaluate(()=>document.getElementById('homeMoreBtn').click());
      await page.evaluate(()=>document.getElementById('trackRunBtn').click()); await page.clock.runFor(1500);
      const at=m=>{const a=-.55+m/7100*2*Math.PI,q=1010*(1+.05*Math.sin(3*a)+.025*Math.cos(5*a));return[C[0]+q*1.25*Math.sin(a)/111195,C[1]+q*.95*Math.cos(a)/84300]};
      await page.evaluate(p=>window.__fix(...p),at(0));await page.clock.runFor(1000);await page.evaluate(p=>window.__fix(...p),at(0));await sleep(1200);
      await page.evaluate(()=>{const a=document.querySelector('#gpsActRow [data-act="run"]');a&&a.click();document.getElementById('gpsStartBtn').click()}); await page.clock.runFor(4000);
      let m=0; for(let i=0;i<330;i++){m+=14.9+1.1*Math.sin(i/25);await page.evaluate(p=>window.__fix(...p),at(m));await page.clock.fastForward(5000)}
      await page.evaluate(()=>{const x=document.getElementById('gpsNoteX');x&&x.click()});await sleep(500);await page.clock.runFor(1200);await sleep(600);await page.evaluate(()=>window.__map&&window.__map.jumpTo({zoom:13.2,center:[-73.9835+.0005,40.7812+.001]}));await page.clock.runFor(100);await sleep(1200);await page.clock.runFor(60);await page.shot('n-gps'); },
  };
  await Promise.all(Object.keys(jobs).filter(want).map(k=>jobs[k]().catch(e=>console.log('ERR',k,e.message.slice(0,300)))));
  await browser.close();
})();
