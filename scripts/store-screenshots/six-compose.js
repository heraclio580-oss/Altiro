// The six store pictures: what Altiro does for you, one idea a picture.
const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
const src0=fs.readFileSync(__dirname+'/compose.js','utf8'); const fontCss=new Function('path','fs','__dirname',src0.slice(src0.indexOf('function fontCss'),src0.indexOf('async function serveFonts'))+';return fontCss')(path,fs,__dirname);
const fonts=fontCss();
const CAP={en:['Run and lift in one plan','Turn your workout into a story','Track every run and every set','Make it your color','Watch yourself get stronger','Works around your classes','Beat your best and earn badges'],
 es:['Corre y levanta pesas con un solo plan','Convierte tu entreno en una historia','Registra cada carrera y cada serie','Ponle tu color','Mira cómo te haces más fuerte','Se adapta a tus clases','Supera tus marcas y gana insignias']};
const NAMES=['1-plan','2-story','3-track','4-colors','5-stronger','6-classes','7-badges'];
const SIZES={'iphone-6.7':{w:430,h:932,cap:40,top:172,ph:352},'android':{w:360,h:640,cap:30,top:118,ph:262}};
const PHOTO=process.env.PHOTO||path.join(__dirname,'story-photo.jpg'); // (a tall photo behind the second picture; PHOTO=none: a drawn sunrise)
const sunrise=`<svg viewBox="0 0 270 480" preserveAspectRatio="xMidYMid slice" style="position:absolute;inset:0;width:100%;height:100%"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2a4d"/><stop offset=".45" stop-color="#7a4a6e"/><stop offset=".72" stop-color="#e8835a"/><stop offset=".84" stop-color="#ffc27a"/></linearGradient><linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a2d38"/><stop offset="1" stop-color="#1c1820"/></linearGradient></defs><rect width="270" height="480" fill="url(#s)"/><circle cx="188" cy="262" r="24" fill="#ffe6b0"/><path d="M0 300 L42 262 L82 290 L128 246 L176 296 L214 266 L270 304 V480 H0Z" fill="#6b4560"/><path d="M0 336 Q60 306 132 332 T270 326 V480 H0Z" fill="#33243a"/><path d="M0 404 Q90 382 170 398 T270 392 V480 H0Z" fill="#17111d"/><path d="M154 397 C150 420 118 440 60 480 H226 C206 440 170 420 162 397Z" fill="url(#r)"/><path d="M158 402 L156 412 M154 420 L151 432 M148 442 L144 458" stroke="#ffd9a0" stroke-width="2" stroke-linecap="round"/></svg>`;
(async()=>{const b=await chromium.launch();
const jobs=[];for(const[size,S]of Object.entries(SIZES))for(const lang of['en','es'])jobs.push([size,S,lang]);
await Promise.all(jobs.map(async([size,S,lang])=>{
 const u=(n,l=lang)=>'data:image/png;base64,'+fs.readFileSync(`${__dirname}/.raw/${l}/${n}.png`).toString('base64');
 const R=932/430, bez=Math.round(S.ph*.018)+1;
 const phone=(n,w,x,y,rot=0,lt=0,z=1)=>`<div class="ph${lt?' lt':''}" style="width:${w}px;height:${Math.round(w*R)}px;left:${x}px;top:${y}px;border-radius:${Math.round(w*.12)}px;transform:rotate(${rot}deg);z-index:${z}"><img src="${u(n)}"></div>`;
 // A piece of the screen, enlarged and lifted off the phone: css px of the 430 x 932 capture.
 const pop=(n,[cx,cy,cw,ch],w,x,y,line)=>{const k=w/cw;return`<div class="pop" style="left:${x}px;top:${y}px;width:${w}px;height:${Math.round(ch*k)}px;border-color:${line}"><img src="${u(n)}" style="width:${430*k}px;left:${-cx*k}px;top:${-cy*k}px"></div>`};
 const mid=w=>(S.w-w)/2, m=S.w/360;
 const B=[
  ()=>phone('2-plan',S.ph,mid(S.ph),S.top)+pop('2-plan',P.run,S.w*.88,S.w*.06,S.top+S.ph*P.runY,'#da1419')+pop('2-plan',P.lift,S.w*.88,S.w*.06,S.top+S.ph*P.liftY,'#4a8cff'),
  ()=>{const av=S.h-S.top-22*m,w=Math.min(S.w*.80,av*9/16),h=Math.min(av,w*R),ch=w*16/9;return`<div class="ph" style="width:${w}px;height:${h}px;left:${mid(w)}px;top:${S.top}px;border-radius:${w*.09}px"><div style="position:absolute;inset:0">${PHOTO!=='none'?`<img src="data:image/jpeg;base64,${fs.readFileSync(PHOTO).toString('base64')}" style="object-fit:cover;width:100%;height:100%">`:sunrise}</div><div style="position:absolute;left:4%;right:4%;top:1.8%;display:flex;gap:3px"><i class="b" style="background:#fff"></i><i class="b"></i><i class="b"></i></div><div class="me" style="top:3.6%;font-size:${w*.045}px"><span style="width:${w*.1}px;height:${w*.1}px;font-size:${w*.05}px">A</span>${lang==='es'?'Tu historia':'Your story'} <em>2h</em></div><img src="${u('my-minimal')}" style="position:absolute;left:0;top:${(h-ch)/2}px;width:100%;height:${ch}px"></div>`},
  // Two real workouts of the owner's: a run with its map, height and numbers, and an arm workout set by set.
  ()=>{const W=S.w*.90,x=S.w*.05,g=10*m,big=S.h/S.w>2,f=(W-4)/980,y0=big?440:446,ih=((big?1330:1088)-y0)*f,lh=ih+4+5*m,ty=S.h-14*m-lh,rh=ty-g-S.top+6*m,es=lang==='es';
   const img=n=>'data:image/png;base64,'+fs.readFileSync(`${__dirname}/${n}`).toString('base64'), T=es?['Distancia','Tiempo','Ritmo','Desnivel']:['Distance','Time','Pace','Elevation'],V=['6.07 mi','1:13:19','12:05/mi','532 ft'];
   return`<div class="pop run" style="left:${x}px;top:${S.top-6*m}px;width:${W}px;height:${rh}px;border-color:#da1419"><b>${es?'Carrera':'Run'}</b><div class="ts">${T.map((t,i)=>`<div><i>${t}</i><u>${V[i]}</u></div>`).join('')}</div><div class="mp"><img src="${img('track-map.png')}"><em>© OpenStreetMap</em></div><div class="el"><i>${es?'Altura':'Elevation'}</i><img src="${img('track-elev.png')}"></div></div>
   <div class="pop" style="left:${x}px;top:${ty}px;width:${W}px;height:${lh}px;border-color:#2ecc71;background:#0a0a0b"><div style="position:absolute;left:0;top:0;width:100%;height:${ih}px;overflow:hidden"><img src="${u('arm-full')}" style="height:auto;width:${1080*f}px;left:${-50*f}px;top:${-y0*f}px"></div></div>`},
  ()=>{const w=S.w*.425,g=S.w*.055,x=(S.w-2*w-g)/2,h=(S.h-S.top-g-18*m)/2;return['1-today','colors-blue','colors-lilac','colors-green'].map((n,i)=>`<div class="ph${i?' lt':''}" style="width:${w}px;height:${h}px;left:${x+(i%2)*(w+g)}px;top:${S.top+(i>1)*(h+g)}px;border-radius:${w*.12}px"><img src="${u(n)}" style="height:auto"></div>`).join('')},
  ()=>phone('n-liftdetail',S.ph,mid(S.ph),S.top)+pop('n-liftdetail',P.gain,S.w*.70,S.w*.05,S.top+S.ph*P.gainY,'#2ecc71'),
  ()=>phone('n-classes',S.ph,mid(S.ph),S.top)+['c1','c2','c3'].map(c=>pop('n-classes',P[c],S.w*.70,S.w*.15,S.top+S.ph*P[c+'Y'],'#da1419')).join(''),
  // Best efforts (the owner's own times) and badges, both as the app draws them.
  ()=>{const W=S.w*.90,x=S.w*.05,big=S.h/S.w>2,es=lang==='es',g=9*m,y=S.top-6*m,H=S.h-14*m-y; return`<div style="position:absolute;left:${x}px;top:${y}px;width:${W}px;height:${H}px;display:flex;flex-direction:column;gap:${g}px"><div class="tb" style="border-color:#e0b040"><b>${es?'Mejores marcas':'Best efforts'}</b><img src="${u('efforts')}"></div><div class="tb gr" style="border-color:#2ecc71"><b>${es?'Insignias':'Badges'}</b><div><img src="${u(big?'badges':'badges12')}"></div></div></div>`},
 ];
 const P={run:[62,79,302,54],runY:.13,lift:[62,214,302,54],liftY:.44,gain:[6,201,250,66],gainY:.42,stats:[18,686,394,56],sets:[[20,276,390,46],[20,367,390,186]],
  c1:[60,198,186,26],c1Y:.43,c2:[60,422,186,26],c2Y:.95,c3:[60,563,186,26],c3Y:1.28};
 const out=`${__dirname}/../../docs/store/screenshots/${size}/${lang}`;fs.mkdirSync(out,{recursive:true});
 const page=await b.newPage({viewport:{width:S.w,height:S.h},deviceScaleFactor:3});
 await page.route(/^https:\/\/localfonts\.test\//,r=>r.fulfill({status:200,contentType:'font/woff2',body:fs.readFileSync(decodeURIComponent(new URL(r.request().url()).pathname.slice(1)))}));
 for(let i=0;i<B.length;i++){
  await page.setContent(`<!doctype html><style>${fonts}*{margin:0;box-sizing:border-box}body{width:${S.w}px;height:${S.h}px;overflow:hidden;position:relative;background:radial-gradient(120% 75% at 50% 0%,#6a0d11 0%,#2a090b 48%,#0a0a0a 100%);font-family:Montserrat;color:#fff}
  .cap{position:absolute;left:5%;right:5%;top:0;height:${S.top}px;display:flex;align-items:center;justify-content:center;text-align:center}.cap span{font-weight:900;font-size:${S.cap}px;line-height:1.08;letter-spacing:-.015em;text-wrap:balance}
  .ph{position:absolute;overflow:hidden;background:#000;box-shadow:0 0 0 ${bez}px #2f2f33,0 24px 60px rgba(0,0,0,.65)}.ph img{display:block;width:100%;height:100%}.ph.lt{box-shadow:0 0 0 ${bez}px #fff,0 18px 50px rgba(0,0,0,.5)}
  .pop{position:absolute;overflow:hidden;border-radius:${14*m}px;border:2px solid;background:#1c1c1e;box-shadow:0 14px 34px rgba(0,0,0,.75);z-index:5}.pop img{position:absolute}
  .tb{border:2px solid;border-radius:${14*m}px;background:#0a0a0b;box-shadow:0 14px 34px rgba(0,0,0,.75);padding:${9*m}px ${11*m}px ${5*m}px;display:flex;flex-direction:column}.tb b{font-weight:800;font-size:${19*m}px;line-height:1.1}.tb img{display:block;width:100%}.tb.gr{flex:1;min-height:0;padding-bottom:${8*m}px}.tb.gr div{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding-top:${6*m}px}.tb.gr img{width:auto;max-width:100%;max-height:100%}
  .run{display:flex;flex-direction:column;background:#0a0a0b;padding:${9*m}px ${10*m}px;gap:${7*m}px}.run b{font-weight:800;font-size:${19*m}px;line-height:1}.run i{font:500 ${7.4*m}px 'IBM Plex Mono';letter-spacing:.06em;text-transform:uppercase;color:#a5a5aa}
  .ts{display:flex;gap:${5*m}px}.ts div{flex:1;background:#17171a;border:1px solid #2f2f33;border-radius:${7*m}px;padding:${5*m}px ${6*m}px}.ts i,.ts u{display:block;white-space:nowrap}.ts u{text-decoration:none;font-weight:800;font-size:${13.5*m}px;margin-top:${2*m}px;letter-spacing:-.02em}
  .mp{position:relative;flex:1;min-height:0;border-radius:${9*m}px;overflow:hidden}.pop .mp img{width:100%;height:100%;object-fit:cover;object-position:50% 45%}.mp em{position:absolute;right:5px;bottom:3px;font:400 ${5.6*m}px 'IBM Plex Sans';color:#555;background:rgba(255,255,255,.75);padding:0 3px;border-radius:2px}
  .el{position:relative;height:${46*m}px;background:#2a2a2c;border-radius:${9*m}px;padding:${5*m}px ${7*m}px;overflow:hidden}.pop .el img{left:0;bottom:0;width:100%;height:78%}.el i{position:relative;z-index:2}
  .b{flex:1;height:2px;border-radius:2px;background:rgba(255,255,255,.4)}.me{position:absolute;left:4%;display:flex;align-items:center;gap:6px;font-family:'IBM Plex Sans';font-weight:600}.me span{border-radius:50%;background:#da1419;display:flex;align-items:center;justify-content:center;font-family:Montserrat;font-weight:800}.me em{font-style:normal;font-weight:400;opacity:.75}</style><div class="cap"><span>${CAP[lang][i]}</span></div>${B[i]()}`);
  await page.evaluate(()=>document.fonts.ready);
  await page.evaluate(()=>{const s=document.querySelector('.cap span'),c=s.parentNode;let f=parseFloat(getComputedStyle(s).fontSize);while((s.getBoundingClientRect().height>f*1.08*2+3||s.scrollWidth>c.clientWidth)&&f>14){f--;s.style.fontSize=f+'px'}});
  await page.waitForTimeout(120); await page.screenshot({path:`${out}/${NAMES[i]}.png`});
 }
 await page.close();
}));await b.close()})();
