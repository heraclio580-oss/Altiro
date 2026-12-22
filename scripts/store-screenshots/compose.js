// Store screenshots, step 3: each screen framed with its caption -> docs/store/screenshots/<size>/<lang>/.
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

const CAP = {
  en: ['Your workout for today, ready to start', 'Running and lifting in one weekly plan', 'Every set, weight and rep, checked off', 'Runs, walks, hikes and rides, all in one place', 'Share every workout, route and all', 'See your progress week by week', 'Your days, your mix, your intensity', 'Plans around your classes', 'Not in our list? Add your own exercise'],
  es: ['Tu entrenamiento de hoy, listo para empezar', 'Correr y pesas en un plan semanal', 'Cada serie, peso y repetición, marcada', 'Carreras, caminatas, senderismo y bici, todo en un lugar', 'Comparte cada entrenamiento, con tu ruta', 'Mira tu progreso semana a semana', 'Tus días, tu mezcla, tu intensidad', 'Planea alrededor de tus clases', '¿No está en la lista? Añade tu propio ejercicio'],
};
const COLORS_CAP = {en: 'Go light, in the color you like', es: 'Modo claro, en el color que te guste'};
// Light mode's frame: a pale one, with Today in lilac and green behind the color picker.
function colorsFrame(S, src){
  const w = Math.round(S.shotW*0.93), h = Math.round(w*932/430), side = Math.round(w*0.86), sh = Math.round(side*932/430);
  const ph = (raw, w, h, css)=> `<div class="phone lt" style="width:${w}px;height:${h}px;${css}"><img src="${src(raw)}"></div>`;
  const drop = Math.round((h-sh)/2), off = Math.round(w*0.36);
  return ph('colors-lilac', side, sh, `left:${Math.round((S.w-side)/2)-off}px;top:${S.top+drop}px;`)
    + ph('colors-green', side, sh, `left:${Math.round((S.w-side)/2)+off}px;top:${S.top+drop}px;`)
    + ph('colors-pick', w, h, `left:${Math.round((S.w-w)/2)}px;top:${S.top}px;`);
}
// The App Store's order (its first three show in search).
const PHONE = ['1-today', '2-plan', '3-workout', '9-own-exercise', 'colors', '4-activities', '5-share', '6-progress', '7-adjust', '8-classes'];
// Google Play's order (from the listing audit): the one-plan-for-both frame first, today second. Play takes 8 at
// most (the App Store 10), so it has no share card or walks and hikes. ('week' -- the homepage's sample week as a
// card -- can still be a frame; their own exercises took its place.)
// [raw screen or 'week', output name, caption EN, caption ES]
const PLAY = [
  ['2-plan', '1-plan', 'Running and lifting in one weekly plan', 'Correr y pesas en un plan semanal'],
  ['1-today', '2-today', "Open the app, see today's workout", 'Abre la app y mira el entrenamiento de hoy'],
  ['3-workout', '3-workout', CAP.en[2], CAP.es[2]],
  ['9-own-exercise', '4-own-exercise', CAP.en[8], CAP.es[8]],
  ['colors', '5-light-mode', COLORS_CAP.en, COLORS_CAP.es],
  ['6-progress', '6-progress', CAP.en[5], CAP.es[5]],
  ['7-adjust', '7-adjust', CAP.en[6], CAP.es[6]],
  ['8-classes', '8-classes', CAP.en[7], CAP.es[7]],
];
// The sample week (the same sessions and words as the homepage's hero week).
const WEEK = {
  en: {head: 'This week', sub: 'Build week · 14 mi', days: ['Mon','Tue','Wed','Thu','Fri','Sat'],
    rows: [['Leg Day','45 min'],['Easy Run','3 mi'],['Push Day','40 min'],['Tempo Run','4 mi'],['Rest Day',''],['Long Run','7 mi']]},
  es: {head: 'Esta semana', sub: 'Semana de progresión · 14 mi', days: ['Lun','Mar','Mié','Jue','Vie','Sáb'],
    rows: [['Día de piernas','45 min'],['Carrera suave','3 mi'],['Día de empuje','40 min'],['Carrera de tempo','4 mi'],['Día de descanso',''],['Carrera larga','7 mi']]},
};
function weekCard(lang, S){
  const W = WEEK[lang], k = S.shotW/236 * 1.3; // (sized to fill about as much as the phone frames)
  const run = t => /Run|Carrera/.test(t), rest = t => /Rest|descanso/.test(t);
  return `<div class="week" style="position:absolute;left:${Math.round(S.w*0.08)}px;right:${Math.round(S.w*0.08)}px;top:${S.top + Math.round(14*k)}px;
      background:#161617;border:1px solid #2a2a2d;border-radius:${Math.round(18*k)}px;padding:${Math.round(18*k)}px ${Math.round(16*k)}px;box-shadow:0 24px 60px rgba(0,0,0,0.65)">
    <div style="margin-bottom:${Math.round(12*k)}px;font-family:'IBM Plex Mono',monospace;font-size:${Math.round(10*k)}px;letter-spacing:.06em;text-transform:uppercase;color:#a1a1a6;line-height:1.5">
      <div style="color:#fff;font-weight:600">${W.head}</div><div>${W.sub}</div></div>
    ${W.rows.map(([t,d],i)=>`<div style="display:flex;align-items:center;gap:${Math.round(10*k)}px;margin-top:${Math.round(8*k)}px">
      <span style="width:${Math.round(30*k)}px;flex-shrink:0;font-family:'IBM Plex Mono',monospace;font-size:${Math.round(11*k)}px;color:#a1a1a6;text-transform:uppercase">${W.days[i]}</span>
      <span style="flex:1;display:flex;justify-content:space-between;align-items:center;padding:${Math.round(11*k)}px ${Math.round(12*k)}px;border-radius:${Math.round(11*k)}px;
        background:${rest(t) ? 'transparent' : run(t) ? 'rgba(225,29,42,0.16)' : '#232326'};border:1px ${rest(t) ? 'dashed #3a3a3e' : 'solid ' + (run(t) ? 'rgba(225,29,42,0.45)' : '#323236')}">
        <span style="font-family:'IBM Plex Sans',sans-serif;font-weight:600;font-size:${Math.round(12.5*k)}px;white-space:nowrap;color:${rest(t) ? '#8e8e93' : '#fff'}">${t}</span>
        <span style="font-family:'IBM Plex Mono',monospace;font-size:${Math.round(11*k)}px;white-space:nowrap;color:#c7c7cc">${d}</span></span></div>`).join('')}
  </div>`;
}
// CSS px; x3 = output: iPhone 6.7" 1290x2796, Android 1080x1920.
const SIZES = {
  'iphone-6.7': {w:430, h:932, cap:30, top:168, shotW:338},
  'android':    {w:360, h:640, cap:22, top:112, shotW:236},
};
(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  // (ONLY=android or ONLY=iphone-6.7 makes just that set; FRAME=own-exercise just the frames with that in their name.)
  for(const [size, S] of Object.entries(SIZES)) for(const lang of ['en','es']){
    if(process.env.ONLY && process.env.ONLY!==size) continue;
    const dir = path.join(__dirname, '.raw', lang);
    const frames = size==='android'
      ? PLAY.map(([raw, name, en, es])=>({raw, file: name + '.png', cap: lang==='es' ? es : en}))
      : PHONE.map((raw, i)=>({raw, file: `${String(i+1).padStart(2,'0')}-${raw.replace(/^\d-/,'')}${raw==='colors' ? '-light-mode' : ''}.png`.replace('colors-',''), cap: raw==='colors' ? COLORS_CAP[lang] : CAP[lang][parseInt(raw,10)-1]}));
    const out = path.join(__dirname, '..', '..', 'docs', 'store', 'screenshots', size, lang); fs.mkdirSync(out, {recursive:true});
    for(const f of fs.readdirSync(out)) if(f.endsWith('.png') && !frames.some(x=>x.file===f)) fs.unlinkSync(path.join(out, f));
    const page = await browser.newPage({viewport:{width:S.w, height:S.h}, deviceScaleFactor:3});
    await serveFonts(page);
    for(let i=0;i<frames.length;i++){
      const fr = frames[i];
      if(process.env.FRAME && !fr.file.includes(process.env.FRAME)) continue;
      const src = raw => 'data:image/png;base64,' + fs.readFileSync(path.join(dir, raw + '.png')).toString('base64');
      const colors = fr.raw==='colors', img = fr.raw==='week' || colors ? null : src(fr.raw);
      const shotH = Math.round(S.shotW * 932/430);
      await page.setContent(`<!doctype html><html><head><style>${fontCss()}
        *{margin:0;box-sizing:border-box}
        body{width:${S.w}px;height:${S.h}px;overflow:hidden;background:radial-gradient(120% 70% at 50% 0%, #3a0a0c 0%, #140708 45%, #0a0a0a 100%);font-family:Montserrat,sans-serif;color:#fff;position:relative}
        .cap{position:absolute;left:${Math.round(S.w*0.09)}px;right:${Math.round(S.w*0.09)}px;top:0;height:${S.top}px;display:flex;align-items:center;justify-content:center;text-align:center;font-weight:800;font-size:${S.cap}px;line-height:1.12;letter-spacing:-0.01em;text-wrap:balance}
        .phone{position:absolute;left:${(S.w-S.shotW)/2}px;top:${S.top}px;width:${S.shotW}px;height:${shotH}px;border-radius:${Math.round(S.shotW*0.11)}px;overflow:hidden;box-shadow:0 0 0 ${Math.max(3,Math.round(S.shotW*0.018))}px #2a2a2d, 0 24px 60px rgba(0,0,0,0.65)}
        .phone img{width:100%;height:100%;display:block}
        .phone.lt{box-shadow:0 0 0 ${Math.max(3,Math.round(S.shotW*0.018))}px #fff, 0 0 0 ${Math.max(4,Math.round(S.shotW*0.018)+1)}px #c9d3e6, 0 18px 50px rgba(30,50,90,0.4)}
        ${colors ? 'body{background:radial-gradient(120% 70% at 50% 0%, #ffffff 0%, #dfe9fa 55%, #c3d6f5 100%);color:#10131a}' : ''}
      </style></head><body><div class="cap">${fr.cap}</div>${img ? `<div class="phone"><img src="${img}"></div>` : colors ? colorsFrame(S, src) : weekCard(lang, S)}</body></html>`);
      await page.evaluate(()=>document.fonts.ready);
      // Long captions shrink until they fit on two lines.
      await page.evaluate(()=>{ const c = document.querySelector('.cap'); let fs = parseFloat(getComputedStyle(c).fontSize);
        const lines = () => Math.round(c.scrollHeight / (fs*1.12));
        c.style.height = 'auto'; c.style.top = '0'; c.style.display = 'block';
        while(c.getBoundingClientRect().height > fs*1.12*2 + 2 && fs > 12){ fs -= 1; c.style.fontSize = fs + 'px'; }
        const box = document.querySelector('.phone:last-child') || document.querySelector('.week');
        const top = parseFloat(box.style.top || getComputedStyle(box).top);
        c.style.top = ((top - c.getBoundingClientRect().height) / 2) + 'px'; });
      await page.waitForTimeout(150);
      await page.screenshot({path: `${out}/${fr.file}`});
    }
    await page.close();
  }
  await browser.close();
})();
