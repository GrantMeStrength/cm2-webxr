const { chromium } = require('playwright-core');
const W = 1792, H = 1000;
const base = `*{margin:0;box-sizing:border-box} body{width:${W}px;height:${H}px;overflow:hidden;font-family:Bahnschrift,'DIN Alternate',Arial,sans-serif}`;
function dots() { let s=''; for (let c=0;c<24;c++) for (let r=0;r<14;r++){ const on=((c*7+r*13+(c*r)%5)%9)<4; s+=`<circle cx="${c*30+15}" cy="${r*30+15}" r="8" fill="${on?'#ff2a10':'#3a0c08'}"/>`;} return `<svg width="720" height="420">${s}</svg>`; }
function tesseract() {
  const v=[]; for (let i=0;i<16;i++) v.push([i&1?1:-1,i&2?1:-1,i&4?1:-1,i&8?1:-1]);
  const P=p=>{ const w=1/(2.6-p[3]); const x=p[0]*w, y=p[1]*w, z=p[2]*w; const a=0.6,b=0.45; const X=x*Math.cos(a)-z*Math.sin(a); const Z=x*Math.sin(a)+z*Math.cos(a); const Y=y*Math.cos(b)-Z*Math.sin(b); return [330+X*330, 330+Y*330]; };
  let s=''; for (let i=0;i<16;i++) for (let k=0;k<4;k++){ const j=i^(1<<k); if (j>i){ const [x1,y1]=P(v[i]),[x2,y2]=P(v[j]); s+=`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${k===3?'#ff3b1f':'#e8e2d2'}" stroke-width="${k===3?4:5}"/>`; } }
  for (const p of v){ const [x,y]=P(p); s+=`<circle cx="${x}" cy="${y}" r="9" fill="#ff3b1f"/>`; }
  return `<svg width="660" height="660">${s}</svg>`;
}
const posters = {
 poster1: `<body style="background:#121212;color:#ece6d8;padding:90px 100px;display:flex;gap:80px;align-items:center">
   <div style="flex:1"><div style="font-size:30px;letter-spacing:.35em;color:#ff3b1f">CONNECTION MACHINE · CM-2</div>
   <div style="font-size:178px;font-weight:700;line-height:.9;margin:40px 0 44px;letter-spacing:-.01em">DATA<br>PARALLEL</div>
   <div style="font-size:46px;line-height:1.25;font-weight:300">One instruction.<br>65,536 processors.</div></div>
   <div>${dots()}<div style="font-size:24px;letter-spacing:.3em;margin-top:26px;color:#8d877c">4,096 LEDS · ONE PER CHIP</div></div></body>`,
 poster2: `<body style="background:#ece6d8;color:#151515;padding:90px 110px;display:flex;flex-direction:column;justify-content:space-between">
   <div style="font-size:30px;letter-spacing:.35em">PROGRAMMING THE CONNECTION MACHINE</div>
   <div style="display:flex;align-items:baseline;gap:70px"><span style="font-size:300px;font-weight:700;color:#d8301b;line-height:.8">*Lisp</span>
   <span style="font-size:120px;font-weight:600;line-height:.8">C*</span><span style="font-size:120px;font-weight:300;line-height:.8">Paris</span></div>
   <div style="border-top:8px solid #151515;padding-top:28px;display:flex;justify-content:space-between;font-size:38px"><span>Think in parallel.</span><span style="font-weight:700">1987</span></div></body>`,
 poster3: `<body style="background:#1b2430;color:#ece6d8;padding:70px 100px;display:flex;align-items:center;gap:70px">
   <div style="width:660px;height:660px;flex:none">${tesseract()}</div>
   <div><div style="font-size:30px;letter-spacing:.35em;color:#ff3b1f">RESEARCH LAB SEMINAR · FALL 1987</div>
   <div style="font-size:92px;font-weight:700;line-height:1;margin:36px 0;white-space:nowrap">12-DIMENSIONAL<br>HYPERCUBE</div>
   <div style="font-size:42px;font-weight:300;line-height:1.3">4,096 router nodes<br>16 processors per chip</div></div></body>`,
};
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  for (const [name, body] of Object.entries(posters)) {
    await page.setContent(`<!doctype html><html><head><style>${base}</style></head>${body}</html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `posters/${name}.png` });
    console.log(name, await page.evaluate(() => getComputedStyle(document.body).fontFamily));
  }
  await browser.close();
})();

