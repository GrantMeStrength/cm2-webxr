const sharp = require('sharp'); const fs = require('fs'); const path = require('path');
const TEX = 'C:/Users/jken/CM2_Scene/Quality_Export_v11/textures';
const find = (n) => { const st=[TEX]; while (st.length){ const d=st.pop(); for (const e of fs.readdirSync(d,{withFileTypes:true})){ const p=path.join(d,e.name); if (e.isDirectory()) st.push(p); else if (e.name===n) return p; } } throw new Error(n); };
const arts = ['art.png','art2.png','art3.png'].map(f => 'C:/Users/jken/Pictures/Tomiko/'+f);
const GAIN_SCALE = +(process.env.GAIN_SCALE || 1);
const GW=32, GH=18, S=2048;
const lin = (c) => { c/=255; return c<=0.04045? c/12.92 : ((c+0.055)/1.055)**2.4; };
const srgb = (v) => Math.round(255*(v<=0.0031308? v*12.92 : 1.055*v**(1/2.4)-0.055));
const small = async (f) => (await sharp(f).removeAlpha().resize(GW, GH, { fit: 'fill', kernel: 'cubic' }).blur(1.2).raw().toBuffer());
(async () => {
  const artSmall = await Promise.all(arts.map(small));
  for (let n=1; n<=3; n++) {
    const bakedFile = find(`Room_Poster_Art_0${n}_BakedLight.png`);
    const b = await small(bakedFile);
    // Match the bake to its source art by correlation of the low-resolution images.
    const score = artSmall.map(a => { let s=0; for (let i=0;i<a.length;i++) s+=Math.abs(lin(a[i])*1.3-lin(b[i])); return s; });
    const k = score.indexOf(Math.min(...score));
    const a = artSmall[k];
    const gain = new Float32Array(GW*GH*3);
    const Y=(p,i)=>0.2126*lin(p[i])+0.7152*lin(p[i+1])+0.0722*lin(p[i+2]); for (let i=0;i<gain.length;i+=3){ const r=Math.min(3, Math.max(0.3, (Y(b,i)+1e-3)/(Y(a,i)+1e-3))) * GAIN_SCALE; gain[i]=gain[i+1]=gain[i+2]=r; }
    // Wall lighting across a flat poster is smooth, so fit a plane (gain = c0 + c1*u + c2*v) to the ratio.
    // This keeps the lighting gradient and discards any trace of the original artwork's shapes.
    { const M=[[0,0,0],[0,0,0],[0,0,0]], R=[0,0,0];
      for (let y=0;y<GH;y++) for (let x=0;x<GW;x++){ const f=[1,x/(GW-1),y/(GH-1)], g=gain[(y*GW+x)*3];
        for (let p=0;p<3;p++){ R[p]+=f[p]*g; for (let q=0;q<3;q++) M[p][q]+=f[p]*f[q]; } }
      for (let p=0;p<3;p++){ let m=p; for (let r=p+1;r<3;r++) if (Math.abs(M[r][p])>Math.abs(M[m][p])) m=r; [M[p],M[m]]=[M[m],M[p]]; [R[p],R[m]]=[R[m],R[p]];
        for (let r=0;r<3;r++) if (r!==p){ const k=M[r][p]/M[p][p]; for (let q=0;q<3;q++) M[r][q]-=k*M[p][q]; R[r]-=k*R[p]; } }
      const c=R.map((v,p)=>v/M[p][p]);
      for (let y=0;y<GH;y++) for (let x=0;x<GW;x++){ const v=c[0]+c[1]*x/(GW-1)+c[2]*y/(GH-1); const i=(y*GW+x)*3; gain[i]=gain[i+1]=gain[i+2]=v; } }
    const g=[0,1,2].map(c=>{ let s=0,mn=9,mx=0; for (let i=c;i<gain.length;i+=3){s+=gain[i];mn=Math.min(mn,gain[i]);mx=Math.max(mx,gain[i]);} return [+(s/(GW*GH)).toFixed(2),+mn.toFixed(2),+mx.toFixed(2)]; });
    const poster = await sharp(`posters/poster${n}.png`).removeAlpha().resize(S, S, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer();
    const out = Buffer.alloc(S*S*3);
    for (let y=0;y<S;y++){ const gy=Math.min(GH-1.001, Math.max(0,(y+0.5)/S*GH-0.5)); const y0=Math.floor(gy), fy=gy-y0;
      for (let x=0;x<S;x++){ const gx=Math.min(GW-1.001, Math.max(0,(x+0.5)/S*GW-0.5)); const x0=Math.floor(gx), fx=gx-x0;
        for (let c=0;c<3;c++){ const G=(i,j)=>gain[((j)*GW+(i))*3+c];
          const gg=(G(x0,y0)*(1-fx)+G(x0+1,y0)*fx)*(1-fy)+(G(x0,y0+1)*(1-fx)+G(x0+1,y0+1)*fx)*fy;
          let v=lin(poster[(y*S+x)*3+c])*gg; if (v>0.8) v=0.8+0.2*(1-Math.exp(-(v-0.8)/0.2));
          out[(y*S+x)*3+c]=srgb(Math.min(1,v)); } } }
    await sharp(out,{raw:{width:S,height:S,channels:3}}).png({compressionLevel:9}).toFile(`posters/Room_Poster_Art_0${n}_BakedLight.png`);
    console.log(`poster 0${n}: source ${path.basename(arts[k])} (scores ${score.map(s=>s.toFixed(1)).join('/')}), gain mean/min/max per RGB`, JSON.stringify(g));
  }
})().catch(e=>{console.error(e);process.exit(1);});

