{
'use strict';
/* =========================================================
   GR 風格相機 — 單檔邏輯
   1 工具與設定  2 GR 風格  3 影像處理  4 幾何（裁切／旋轉／透視）
   5 外框  6 EXIF  7 相簿資料庫  8 介面工具  9 相機
   10 相簿  11 修圖  12 輸出  13 啟動
   ========================================================= */

/* ---------- 1 工具與設定 ---------- */
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const clamp=(x,a,b)=>x<a?a:x>b?b:x;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const clone=o=>JSON.parse(JSON.stringify(o));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const pad=n=>String(n).padStart(2,'0');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function store(key,def){try{return Object.assign(clone(def),JSON.parse(localStorage.getItem(key)||'{}'))}catch(e){return clone(def)}}
function persist(key,val){try{localStorage.setItem(key,JSON.stringify(val))}catch(e){}}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
const ctx2d=c=>c.getContext('2d',{willReadFrequently:true});

const S=store('grcam2',{style:'hicon',ev:0,ratio:'3:2',focal:28,flash:'off',timer:0,hist:true,grid:false,haptic:true,dbl:true,auto:false,direct:false,fmt:'jpg',q:92,size:'orig',tl:1,mode:'photo',fav:[]});
const saveS=()=>persist('grcam2',S);
const RATIOS=['3:2','4:3','1:1','16:9'];
const FOCALS=[13,18,24,28,35,50,75,90,120,200];
const CYCLE=[24,28,35];

/* ---------- 2 GR 風格 ---------- */
const GR=[
 {id:'std',n:'標準',d:'GR 的預設：色彩忠實、帶一點對比。',sat:1.05,con:.15},
 {id:'vivid',n:'鮮豔',d:'飽和度與對比拉高。',sat:1.45,con:.3,bri:.01},
 {id:'mono',n:'單色',d:'標準黑白，中間調層次完整。',mono:[.3,.59,.11],con:.2},
 {id:'smono',n:'柔和單色',d:'低對比、黑位微抬的柔灰黑白。',mono:[.3,.59,.11],con:-.2,fade:.07,roll:.05,bri:.03},
 {id:'hmono',n:'硬調單色',d:'反差強、灰階較少的俐落黑白。',mono:[.36,.54,.1],con:.65},
 {id:'hicon',n:'高對比黑白',d:'GR 招牌：極高反差、粗顆粒加暗角。',mono:[.5,.45,.05],con:1.6,bri:-.02,grain:.26,gsz:1,vig:.6},
 {id:'neg',n:'負片',d:'柔和偏淡，暗部帶青綠、亮部微暖。',sat:.82,con:.05,fade:.05,roll:.06,sh:[-4,5,7],hi:[9,5,-4],ch:{g:[.98,0,1]}},
 {id:'pos',n:'正片',d:'濃郁飽和、暗部沉，像反轉片。',sat:1.3,con:.45,bri:-.01,sh:[-6,-2,9],hi:[6,3,-6],vig:.25,ch:{b:[1.05,.01,1]}},
 {id:'cy',n:'電影（黃）',d:'GR IV：暖黃亮部配偏青暗部。',sat:.85,con:.2,fade:.04,wr:1.04,wb:.9,sh:[-6,4,10],hi:[14,9,-12],ch:{r:[.95,0,1]}},
 {id:'cg',n:'電影（綠）',d:'GR IV：低飽和、偏綠的冷調。',sat:.78,con:.18,fade:.05,sh:[-8,8,4],hi:[-2,8,-2],ch:{g:[.94,0,1]}},
 {id:'bleach',n:'漂白效果',d:'低彩度、高反差的銀色調。',sat:.42,con:.7,bri:-.02,sh:[0,2,6]},
 {id:'retro',n:'復古',d:'褪色、偏暖的老照片感。',sat:.55,con:-.05,fade:.1,roll:.1,wr:1.06,wb:.86,sh:[10,4,-6],hi:[12,6,-10],vig:.45,grain:.08},
 {id:'cross',n:'交叉沖印',d:'黃綠亮部、藍色暗部。',sat:1.3,con:.3,hi:[10,12,-14],ch:{r:[.8,0,1],g:[.92,.03,1],b:[1.35,.22,.7]}},
 {id:'hdr',n:'HDR 色調',d:'強化局部對比與細節。',sat:1.3,con:.05,hdr:1.4,bri:.02,roll:.05,fade:.02}
];
const GRM=Object.fromEntries(GR.map(g=>[g.id,g]));
const COLOR_KEYS=['f','k','con','hl','sh','temp','tint','sat','curve','curveName','hsl','grain','mist','glow','vig'];
const DEF_P={f:'hicon',k:100,ev:0,con:0,hl:0,sh:0,temp:0,tint:0,sat:0,curve:{m:null,r:null,g:null,b:null},curveName:'線性',hsl:null,grain:'none',mist:0,glow:0,vig:0,crop:{x:0,y:0,w:1,h:1},ratio:'orig',rot:0,px:0,py:0,frame:'none',border:4,label:''};
let CUSTOM=store('grcam-custom',{});
function styles(){
  const list=[{id:'none',n:'原色',d:'不套風格，保留手機原本的顏色。'},...GR];
  ['c1','c2','c3'].forEach((c,i)=>{if(CUSTOM[c])list.push({id:c,n:'自訂 '+(i+1),d:'你存的設定：'+(CUSTOM[c].label||'')})});
  return list}
function styleName(id){const s=styles().find(x=>x.id===id);return s?s.n:'原色'}
function styleParams(id){
  if(CUSTOM[id]){const c=clone(CUSTOM[id]);c.label=styleName(id);c.sid=id;return c}
  const base={};COLOR_KEYS.forEach(k=>base[k]=clone(DEF_P[k]));base.f=id;base.label='';base.sid=id;return base}

/* ---------- 3 影像處理 ---------- */
const lutC=new Map();
function grLuts(p){
  let v=lutC.get(p.id);if(v)return v;
  v=['r','g','b'].map(c=>{
    const q=(p.ch&&p.ch[c])||[1,0,1],fade=(p.fade||0)+q[1],gain=q[2]-(p.roll||0),con=p.con||0,bri=p.bri||0,L=new Uint8ClampedArray(256);
    for(let i=0;i<256;i++){let x=i/255+bri;x=clamp(x,0,1);const s=x*x*(3-2*x);x+=(s-x)*con;x=clamp(x,0,1);x=Math.pow(x,q[0]);L[i]=(fade+x*(gain-fade))*255+.5}
    return L});
  lutC.set(p.id,v);return v}
const vC=new Map();
function vmap(w,h,a){
  const key=w+'x'+h+':'+a;let V=vC.get(key);if(V)return V;if(vC.size>8)vC.clear();
  V=new Float32Array(w*h);const cx=w/2,cy=h/2,R=Math.hypot(cx,cy);
  for(let y=0,j=0;y<h;y++)for(let x=0;x<w;x++,j++){let d=(Math.hypot(x-cx,y-cy)/R-.35)/.65;d=clamp(d,0,1);V[j]=1-a*d*d*(3-2*d)}
  vC.set(key,V);return V}
function boxBlur(src,w,h,r){
  const t=new Float32Array(w*h),o=new Float32Array(w*h),n=2*r+1;
  for(let y=0;y<h;y++){const row=y*w;let s=0;for(let x=-r;x<=r;x++)s+=src[row+clamp(x,0,w-1)];
    for(let x=0;x<w;x++){t[row+x]=s/n;s+=src[row+Math.min(w-1,x+r+1)]-src[row+Math.max(0,x-r)]}}
  for(let x=0;x<w;x++){let s=0;for(let y=-r;y<=r;y++)s+=t[clamp(y,0,h-1)*w+x];
    for(let y=0;y<h;y++){o[y*w+x]=s/n;s+=t[Math.min(h-1,y+r+1)*w+x]-t[Math.max(0,y-r)*w+x]}}
  return o}
function hash(x,y){let h=(Math.imul(x,374761393)+Math.imul(y,668265263))|0;h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296}
/* GR 風格本體（強度 k 0..1） */
function grRender(S0,D,w,h,p,k,seed){
  const LUT=grLuts(p),LR=LUT[0],LG=LUT[1],LB=LUT[2],sat=p.sat??1,m=p.mono,wr=p.wr||1,wb=p.wb||1,sh=p.sh,hi=p.hi;
  const g=(p.grain||0)*255,vg=p.vig||0,V=vg>0?vmap(w,h,vg):null;
  const gs=(p.gsz||0)+Math.max(0,Math.round(Math.log2(w/900))),hd=p.hdr||0;
  let Lm=null,Bl=null;
  if(hd){Lm=new Float32Array(w*h);for(let j=0;j<w*h;j++){const i=j*4;Lm[j]=.299*S0[i]+.587*S0[i+1]+.114*S0[i+2]}const r=Math.max(2,w/50|0);Bl=boxBlur(boxBlur(Lm,w,h,r),w,h,r)}
  for(let y=0,j=0;y<h;y++){const gy=(y>>gs)+seed;
    for(let x=0;x<w;x++,j++){
      const i=j*4,r0=S0[i],g0=S0[i+1],b0=S0[i+2];
      let r=r0*wr,gg=g0,b=b0*wb;
      if(hd){const dl=(Lm[j]-Bl[j])*hd;r+=dl;gg+=dl;b+=dl}
      if(m){r=gg=b=r*m[0]+gg*m[1]+b*m[2]}
      else if(sat!==1){const l=.299*r+.587*gg+.114*b;r=l+(r-l)*sat;gg=l+(gg-l)*sat;b=l+(b-l)*sat}
      r=LR[r<0?0:r>255?255:r|0];gg=LG[gg<0?0:gg>255?255:gg|0];b=LB[b<0?0:b>255?255:b|0];
      if(sh||hi||g){const l=(.299*r+.587*gg+.114*b)/255;
        if(sh){const s=(1-l)*(1-l);r+=sh[0]*s;gg+=sh[1]*s;b+=sh[2]*s}
        if(hi){const s=l*l;r+=hi[0]*s;gg+=hi[1]*s;b+=hi[2]*s}
        if(g){const n=(hash(x>>gs,gy)-.5)*g*(1-Math.abs(2*l-1)*.6);r+=n;gg+=n;b+=n}}
      if(V){const v=V[j];r*=v;gg*=v;b*=v}
      D[i]=r0+(r-r0)*k;D[i+1]=g0+(gg-g0)*k;D[i+2]=b0+(b-b0)*k;D[i+3]=255}}}
/* 曲線：單調三次插值 */
const curveC=new Map();
function curveLUT(pts){
  if(!pts||pts.length<2)return null;
  const key=JSON.stringify(pts);if(curveC.has(key))return curveC.get(key);
  const P=pts.slice().sort((a,b)=>a[0]-b[0]),n=P.length;
  if(n===2&&P[0][0]===0&&P[0][1]===0&&P[1][0]===1&&P[1][1]===1){curveC.set(key,null);return null}
  const xs=P.map(p=>p[0]),ys=P.map(p=>p[1]),d=[],m=new Array(n).fill(0);
  for(let i=0;i<n-1;i++)d[i]=(ys[i+1]-ys[i])/Math.max(1e-6,xs[i+1]-xs[i]);
  m[0]=d[0];m[n-1]=d[n-2];for(let i=1;i<n-1;i++)m[i]=d[i-1]*d[i]<=0?0:(d[i-1]+d[i])/2;
  for(let i=0;i<n-1;i++){if(d[i]===0){m[i]=m[i+1]=0;continue}const a=m[i]/d[i],b=m[i+1]/d[i],s=a*a+b*b;if(s>9){const t=3/Math.sqrt(s);m[i]=t*a*d[i];m[i+1]=t*b*d[i]}}
  const L=new Float32Array(256);
  for(let k=0;k<256;k++){const x=k/255;let y;
    if(x<=xs[0])y=ys[0];else if(x>=xs[n-1])y=ys[n-1];
    else{let i=0;while(x>xs[i+1])i++;const hh=xs[i+1]-xs[i],t=(x-xs[i])/hh,t2=t*t,t3=t2*t;
      y=(2*t3-3*t2+1)*ys[i]+(t3-2*t2+t)*hh*m[i]+(-2*t3+3*t2)*ys[i+1]+(t3-t2)*hh*m[i+1]}
    L[k]=clamp(y,0,1)}
  if(curveC.size>40)curveC.clear();curveC.set(key,L);return L}
const toneC=new Map();
function toneLUT(P){
  const cv=P.curve||{},key=[P.con,P.hl,P.sh,JSON.stringify(cv)].join('|');
  if(toneC.has(key))return toneC.get(key);
  const c=(P.con||0)/100,hl=(P.hl||0)/100,sh=(P.sh||0)/100,cm=curveLUT(cv.m),cc=[curveLUT(cv.r),curveLUT(cv.g),curveLUT(cv.b)];
  let out=null;
  if(c||hl||sh||cm||cc[0]||cc[1]||cc[2]){
    const base=new Float32Array(256);
    for(let i=0;i<256;i++){let x=i/255;
      if(c>0){const s=x*x*(3-2*x);x+=(s-x)*c*1.3}else if(c<0)x=.5+(x-.5)*(1+c*.6);
      if(hl){const w=Math.max(0,(x-.45)/.55);x+=hl*.28*w*w*(hl>0?1:1.2)}
      if(sh){const w=Math.max(0,(.55-x)/.55);x+=sh*.28*w*w}
      x=clamp(x,0,1);if(cm)x=cm[Math.round(x*255)];base[i]=x}
    out=cc.map(L=>{const U=new Uint8ClampedArray(256);for(let i=0;i<256;i++){let x=base[i];if(L)x=L[Math.round(x*255)];U[i]=x*255+.5}return U})}
  if(toneC.size>40)toneC.clear();toneC.set(key,out);return out}
/* HSL：8 個色帶 */
const BANDS=[{n:'紅',h:0,c:'#e5483f'},{n:'橙',h:30,c:'#ef8a2e'},{n:'黃',h:60,c:'#e9cf35'},{n:'綠',h:120,c:'#4cae52'},{n:'青',h:180,c:'#3cb8c2'},{n:'藍',h:225,c:'#3f6fe0'},{n:'紫',h:270,c:'#8a55d6'},{n:'洋紅',h:315,c:'#d64fa8'}];
const hslC=new Map();
function hslTable(hsl){
  if(!hsl||!hsl.some(v=>v[0]||v[1]||v[2]))return null;
  const key=JSON.stringify(hsl);if(hslC.has(key))return hslC.get(key);
  const T=new Float32Array(360*3),cs=BANDS.map(b=>b.h);
  for(let d=0;d<360;d++){let j=cs.length-1;for(let q=0;q<cs.length;q++)if(cs[q]<=d)j=q;
    const a=cs[j],b=j===cs.length-1?360:cs[j+1],t=(d-a)/(b-a),A=hsl[j],B=hsl[(j+1)%cs.length];
    T[d*3]=(A[0]*(1-t)+B[0]*t)*.3;T[d*3+1]=(A[1]*(1-t)+B[1]*t)/100;T[d*3+2]=(A[2]*(1-t)+B[2]*t)/100}
  if(hslC.size>20)hslC.clear();hslC.set(key,T);return T}
const GRAIN={fine:{a:.10,s:1},coarse:{a:.15,s:2.2},strong:{a:.28,s:2.8}};
function blurRGB(B,w,h){
  const a=canvas(w,h);ctx2d(a).putImageData(new ImageData(B,w,h),0,0);
  const w1=Math.max(4,Math.round(w/4)),h1=Math.max(4,Math.round(h/4)),w2=Math.max(2,Math.round(w/14)),h2=Math.max(2,Math.round(h/14));
  const b=canvas(w1,h1),c=canvas(w2,h2),bx=ctx2d(b),cx=ctx2d(c);
  bx.imageSmoothingQuality=cx.imageSmoothingQuality='high';
  bx.drawImage(a,0,0,w1,h1);cx.drawImage(b,0,0,w2,h2);bx.drawImage(c,0,0,w1,h1);
  const ax=ctx2d(a);ax.imageSmoothingQuality='high';ax.drawImage(b,0,0,w,h);return ax.getImageData(0,0,w,h).data}
/* 完整色彩流程：白平衡／曝光／HSL／飽和 → GR 風格 → 對比亮暗部曲線 → 黑柔光暈 → 顆粒 → 暗角 */
function proc(S0,w,h,P,seed){
  const n=w*h*4,A=new Uint8ClampedArray(n);
  const e=Math.pow(2,P.ev||0),t=(P.temp||0)/100,ti=(P.tint||0)/100;
  const mr=e*(1+.14*t)*(1+.05*ti),mg=e*(1-.09*ti),mb=e*(1-.14*t)*(1+.05*ti);
  const sat=1+(P.sat||0)/100,H=hslTable(P.hsl);
  for(let i=0;i<n;i+=4){
    let r=S0[i]*mr,g=S0[i+1]*mg,b=S0[i+2]*mb;
    if(H){r=clamp(r,0,255);g=clamp(g,0,255);b=clamp(b,0,255);
      const mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;
      if(d>2){let l=(mx+mn)/510,s=l>.5?d/(510-mx-mn):d/(mx+mn),hh;
        if(mx===r)hh=((g-b)/d)%6;else if(mx===g)hh=(b-r)/d+2;else hh=(r-g)/d+4;hh*=60;if(hh<0)hh+=360;
        const q=(hh|0)%360*3,dh=H[q],ds=H[q+1],dl=H[q+2];
        if(dh||ds||dl){const wg=Math.min(1,s*2.5);hh=(hh+dh*wg+360)%360;s=clamp(s*(1+ds*wg),0,1);l=clamp(l+dl*.3*wg,0,1);
          const C=(1-Math.abs(2*l-1))*s,X=C*(1-Math.abs((hh/60)%2-1)),m=l-C/2,sx=hh/60|0;
          let R,G,Bb;if(sx===0){R=C;G=X;Bb=0}else if(sx===1){R=X;G=C;Bb=0}else if(sx===2){R=0;G=C;Bb=X}else if(sx===3){R=0;G=X;Bb=C}else if(sx===4){R=X;G=0;Bb=C}else{R=C;G=0;Bb=X}
          r=(R+m)*255;g=(G+m)*255;b=(Bb+m)*255}}}
    if(sat!==1){const l=.299*r+.587*g+.114*b;r=l+(r-l)*sat;g=l+(g-l)*sat;b=l+(b-l)*sat}
    A[i]=r;A[i+1]=g;A[i+2]=b;A[i+3]=255}
  let B=A;const pre=GRM[P.f];
  if(pre&&(P.k??100)>0){B=new Uint8ClampedArray(n);grRender(A,B,w,h,pre,(P.k??100)/100,seed|0)}
  const T=toneLUT(P),mist=(P.mist||0)/100,glow=(P.glow||0)/100,G=GRAIN[P.grain],vg=(P.vig||0)/100;
  if(!T&&!mist&&!glow&&!G&&!vg)return B;
  const Bl=(mist||glow)?blurRGB(B,w,h):null,V=vg?vmap(w,h,vg):null;
  const bs=G?Math.max(1,Math.round(G.s*w/1600)):1,ga=G?G.a*255:0,sd=(seed|0)*7;
  for(let y=0,j=0;y<h;y++){const gy=((y/bs)|0)+sd;for(let x=0;x<w;x++,j++){const i=j*4;
    let r=B[i],g=B[i+1],b=B[i+2];
    if(T){r=T[0][r];g=T[1][g];b=T[2][b]}
    if(Bl){const br=Bl[i],bg=Bl[i+1],bb=Bl[i+2];
      if(glow){const lum=(.299*br+.587*bg+.114*bb),m=Math.max(0,(lum-120)/135)*glow*1.2;r=255-(255-r)*(255-br*m)/255;g=255-(255-g)*(255-bg*m)/255;b=255-(255-b)*(255-bb*m)/255}
      if(mist){r+=Math.max(0,br-r)*mist*.75;g+=Math.max(0,bg-g)*mist*.75;b+=Math.max(0,bb-b)*mist*.75;r=r*(1-mist*.08)+mist*12;g=g*(1-mist*.08)+mist*12;b=b*(1-mist*.08)+mist*12}}
    if(G){const l=(.299*r+.587*g+.114*b)/255,nz=((hash((x/bs)|0,gy)-.5)*.75+(hash(x,y+sd)-.5)*.25)*ga*(1-Math.abs(2*l-1)*.55);r+=nz;g+=nz;b+=nz}
    if(V){const v=V[j];r*=v;g*=v;b*=v}
    B[i]=r;B[i+1]=g;B[i+2]=b}}
  return B}

/* ---------- 4 幾何 ---------- */
function quadFor(px,py){
  const sy=Math.abs(py)/100*.22,sx=Math.abs(px)/100*.22;
  const q=[[0,0],[1,0],[1,1],[0,1]];
  if(py>0){q[0][0]+=sy;q[1][0]-=sy}else if(py<0){q[3][0]+=sy;q[2][0]-=sy}
  if(px>0){q[1][1]+=sx;q[2][1]-=sx}else if(px<0){q[0][1]+=sx;q[3][1]-=sx}
  return q}
function homography(q){
  const [x0,y0]=q[0],[x1,y1]=q[1],[x2,y2]=q[2],[x3,y3]=q[3];
  const dx1=x1-x2,dx2=x3-x2,dx3=x0-x1+x2-x3,dy1=y1-y2,dy2=y3-y2,dy3=y0-y1+y2-y3;
  let a,b,c,d,e,f,g=0,h=0;
  if(Math.abs(dx3)<1e-9&&Math.abs(dy3)<1e-9){a=x1-x0;b=x2-x1;c=x0;d=y1-y0;e=y2-y1;f=y0}
  else{const den=dx1*dy2-dx2*dy1;g=(dx3*dy2-dx2*dy3)/den;h=(dx1*dy3-dx3*dy1)/den;a=x1-x0+g*x1;b=x3-x0+h*x3;c=x0;d=y1-y0+g*y1;e=y3-y0+h*y3;f=y0}
  return[a,b,c,d,e,f,g,h]}
function rotScale(W,H,t){const c=Math.abs(Math.cos(t)),s=Math.abs(Math.sin(t));return Math.min(W/(W*c+H*s),H/(W*s+H*c))}
/* 回傳套用裁切（full=true 時不裁切）、旋轉、透視後的 ImageData */
function geom(src,W,H,P,maxSide,full){
  const c=full?{x:0,y:0,w:1,h:1}:P.crop;
  let ow=W*c.w,oh=H*c.h;const s=Math.min(1,maxSide/Math.max(ow,oh));ow=Math.max(1,Math.round(ow*s));oh=Math.max(1,Math.round(oh*s));
  const out=canvas(ow,oh),ox=ctx2d(out);ox.imageSmoothingQuality='high';
  if(!P.rot&&!P.px&&!P.py){ox.drawImage(src,c.x*W,c.y*H,c.w*W,c.h*H,0,0,ow,oh);return ox.getImageData(0,0,ow,oh)}
  const sw=Math.max(2,Math.round(W*s)),sh=Math.max(2,Math.round(H*s)),sc=canvas(sw,sh),sx=ctx2d(sc);sx.imageSmoothingQuality='high';
  sx.drawImage(src,0,0,sw,sh);const SD=sx.getImageData(0,0,sw,sh).data;
  const [a,b,cc,d,e,f,g,h]=homography(quadFor(P.px||0,P.py||0));
  const th=(P.rot||0)*Math.PI/180,cs=Math.cos(th),sn=Math.sin(th),k=rotScale(W,H,th),cx=W/2,cy=H/2;
  const D=ox.createImageData(ow,oh),DD=D.data;
  for(let y=0;y<oh;y++){const v=c.y+(y+.5)/oh*c.h,Y=v*H-cy;
    for(let x=0;x<ow;x++){const u=c.x+(x+.5)/ow*c.w,X=u*W-cx;
      const qx=(cx+(cs*X-sn*Y)*k)/W,qy=(cy+(sn*X+cs*Y)*k)/H,z=g*qx+h*qy+1;
      let fx=(a*qx+b*qy+cc)/z*sw-.5,fy=(d*qx+e*qy+f)/z*sh-.5;
      fx=clamp(fx,0,sw-1.001);fy=clamp(fy,0,sh-1.001);
      const x0=fx|0,y0=fy|0,tx=fx-x0,ty=fy-y0,i00=(y0*sw+x0)*4,i10=i00+4,i01=i00+sw*4,i11=i01+4,o=(y*ow+x)*4;
      for(let ch=0;ch<3;ch++){const top=SD[i00+ch]+(SD[i10+ch]-SD[i00+ch])*tx,bot=SD[i01+ch]+(SD[i11+ch]-SD[i01+ch])*tx;DD[o+ch]=top+(bot-top)*ty}
      DD[o+3]=255}}
  return D}

/* ---------- 5 外框 ---------- */
function fmtExp(t){return t>=1?`${+t.toFixed(1)}s`:`1/${Math.round(1/t)}s`}
function paramsLine(m){return[m.focal&&`${m.focal}mm`,m.fnum&&`f/${+(+m.fnum).toFixed(1)}`,m.exp&&fmtExp(m.exp),m.iso&&`ISO ${m.iso}`,m.evc&&`${m.evc>0?'+':''}${m.evc.toFixed(1)}EV`].filter(Boolean).join('   ')}
function dateLine(m){const d=m.date?new Date(m.date):null;return d&&!isNaN(d)?`${d.getFullYear()}.${pad(d.getMonth()+1)}.${pad(d.getDate())}  ${pad(d.getHours())}:${pad(d.getMinutes())}`:''}
function frameIt(cv,P,meta){
  if(!P.frame||P.frame==='none')return cv;
  const w=cv.width,h=cv.height,m=Math.min(w,h),b=Math.max(2,Math.round(m*(P.border??4)/100));
  let T=b,B=b,bg='#ffffff',fg='#1a1a1a',fg2='#8a857c';
  if(P.frame==='black'){bg='#0c0c0b';fg='#eeeae3';fg2='#8a857c'}
  if(P.frame==='polaroid')B=Math.round(b*3+m*.09);
  if(P.frame==='info')B=Math.round(Math.max(b*2,m*.11));
  const out=canvas(w+b*2,h+T+B),x=out.getContext('2d');
  x.fillStyle=bg;x.fillRect(0,0,out.width,out.height);x.drawImage(cv,b,T);
  if(P.frame==='info'||P.frame==='black'&&B>b){
    const fs=Math.round(B*.21),y1=h+T+B*.42,y2=h+T+B*.74,mt=meta||{};
    x.textBaseline='middle';
    x.fillStyle=fg;x.font=`700 ${fs}px "Archivo Narrow","Noto Sans TC",system-ui,sans-serif`;x.textAlign='left';
    x.fillText([mt.make&&!String(mt.model||'').includes(mt.make)?mt.make:'',mt.model||'GR 風格相機'].filter(Boolean).join(' '),b*1.2,y1);
    x.fillStyle=fg2;x.font=`500 ${Math.round(fs*.8)}px "Noto Sans TC",system-ui,sans-serif`;x.fillText(P.label||styleName(P.f),b*1.2,y2);
    x.textAlign='right';x.fillStyle=fg;x.font=`700 ${fs}px "Archivo Narrow","Noto Sans TC",system-ui,sans-serif`;x.fillText(paramsLine(mt)||'—',out.width-b*1.2,y1);
    x.fillStyle=fg2;x.font=`500 ${Math.round(fs*.8)}px "Archivo Narrow",system-ui,sans-serif`;x.fillText(dateLine(mt),out.width-b*1.2,y2)}
  return out}

/* ---------- 6 EXIF ---------- */
function readExif(buf){
  try{const v=new DataView(buf);if(v.getUint16(0)!==0xFFD8)return{};let o=2;
    while(o<v.byteLength-10){const mk=v.getUint16(o);if((mk&0xFF00)!==0xFF00)break;const len=v.getUint16(o+2);
      if(mk===0xFFE1&&v.getUint32(o+4)===0x45786966)return parseTiff(v,o+10);
      if(mk===0xFFDA)break;o+=2+len}}catch(e){}
  return{}}
function parseTiff(v,t){
  const le=v.getUint16(t)===0x4949,u16=p=>v.getUint16(p,le),u32=p=>v.getUint32(p,le),out={};
  const str=(p,n)=>{let s='';for(let i=0;i<n&&p+i<v.byteLength;i++){const c=v.getUint8(p+i);if(!c)break;s+=String.fromCharCode(c)}return s.trim()};
  const ifd=(off,map)=>{const n=u16(t+off);for(let i=0;i<n;i++){const e=t+off+2+i*12,tag=u16(e),type=u16(e+2),cnt=u32(e+4),vo=e+8,k=map[tag];if(!k)continue;
    let val;if(type===2)val=str(cnt<=4?vo:t+u32(vo),cnt);else if(type===3)val=u16(vo);else if(type===4)val=u32(vo);else if(type===5||type===10){const p=t+u32(vo),a=u32(p),b=u32(p+4);val=b?a/b:0}
    out[k]=val}};
  ifd(u32(t+4),{0x010F:'make',0x0110:'model',0x8769:'exif'});
  if(out.exif){ifd(out.exif,{0x829A:'exp',0x829D:'fnum',0x8827:'iso',0x9003:'date',0x920A:'fl',0xA405:'focal',0xA434:'lens'});delete out.exif}
  if(out.date){const m=out.date.match(/(\d+):(\d+):(\d+) (\d+):(\d+)/);out.date=m?new Date(+m[1],m[2]-1,+m[3],+m[4],+m[5]).toISOString():''}
  if(!out.focal&&out.fl)out.focal=Math.round(out.fl);
  return out}

/* ---------- 7 相簿資料庫 ---------- */
const reqP=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const DB={db:null,mem:[],
  async open(){try{this.db=await new Promise((res,rej)=>{const r=indexedDB.open('grcam',1);r.onupgradeneeded=()=>r.result.createObjectStore('photos',{keyPath:'id'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}catch(e){this.db=null}},
  st(mode){return this.db.transaction('photos',mode).objectStore('photos')},
  async all(){if(this.db){try{return await reqP(this.st('readonly').getAll())}catch(e){this.db=null}}return this.mem.slice()},
  async put(r){if(this.db){try{await reqP(this.st('readwrite').put(r));return}catch(e){this.db=null}}const i=this.mem.findIndex(x=>x.id===r.id);i<0?this.mem.push(r):this.mem[i]=r},
  async del(id){if(this.db){try{await reqP(this.st('readwrite').delete(id));return}catch(e){this.db=null}}this.mem=this.mem.filter(x=>x.id!==id)}};
let PHOTOS=[];

/* ---------- 8 介面工具 ---------- */
let toastT=0;
function toast(t,ms=2200){const el=$('#toast');el.textContent=t;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>el.hidden=true,ms)}
function buzz(){if(!S.haptic)return;try{if(navigator.vibrate&&navigator.vibrate(10))return}catch(e){}try{$('#hapt').click()}catch(e){}}
function busy(on,t){$('#busy').hidden=!on;if(t)$('#busyTxt').textContent=t}
function openSheet(id){closeSheets();$('#'+id).hidden=false;$('#scrim').hidden=false}
function closeSheets(){$$('.sheet').forEach(s=>s.hidden=true);$('#scrim').hidden=true}
$('#scrim').addEventListener('click',closeSheets);
$$('[data-close]').forEach(b=>b.addEventListener('click',closeSheets));
let screen='cam';
function go(id){if(screen==='edit'&&id!=='edit')leaveEditor();screen=id;$$('.screen').forEach(s=>s.hidden=s.id!==id);closeSheets();
  if(id==='cam'){camDirty=true;loopStart()}if(id==='lib')renderLib()}
$$('[data-go]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.go)));
function toBlob(cv,type,q){return new Promise(r=>cv.toBlob(r,type,q))}
let dlNS=null;
if(window.claude&&typeof window.claude.use==='function')window.claude.use('downloads').then(n=>{dlNS=n}).catch(()=>{});
async function saveFile(blob,name){
  if(dlNS){try{await dlNS.save({filename:name,data:blob});toast('已存檔：'+name);return true}
    catch(e){toast(e&&e.code==='declined'?'已取消下載':'這裡無法下載，請改用自己的網址開這頁');return false}}
  const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);return true}
function stamp(t){const d=new Date(t);return`${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`}
function deviceModel(){const u=navigator.userAgent;if(/iPhone/.test(u))return'iPhone';if(/iPad/.test(u))return'iPad';const m=u.match(/Android [\d.]+; ([^;)]+)/);if(m)return m[1].replace(/ Build.*/,'').trim();return/Mac/.test(u)?'Mac':'Web 相機'}
/* 滑桿（點兩下歸零） */
function slider(label,min,max,step,get,set,fmt,reset=0){
  const w=document.createElement('div');w.className='sl';const id='s'+uid();
  w.innerHTML=`<label for="${id}">${esc(label)}</label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}"><output class="num"></output>`;
  const inp=w.querySelector('input'),o=w.querySelector('output'),sync=()=>{inp.value=get();o.textContent=fmt?fmt(+inp.value):inp.value};
  inp.addEventListener('input',()=>{set(+inp.value);o.textContent=fmt?fmt(+inp.value):inp.value});
  dblReset(inp,()=>{set(reset);sync()});sync();w.sync=sync;return w}
function dblReset(el,fn){let last=0,lx=0;el.addEventListener('pointerdown',e=>{const t=performance.now();if(t-last<320&&Math.abs(e.clientX-lx)<24){fn();buzz();last=0}else{last=t;lx=e.clientX}});el.addEventListener('dblclick',fn)}
function segment(opts,get,set){const w=document.createElement('div');w.className='seg';
  w.innerHTML=opts.map(([v,t])=>`<button data-v="${esc(v)}">${esc(t)}</button>`).join('');
  const sync=()=>w.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===String(get())));
  w.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;set(b.dataset.v);sync()});sync();w.sync=sync;return w}

/* ---------- 9 相機 ---------- */
const vf=$('#vf'),view=$('#view'),vctx=ctx2d(view),video=$('#vid');
const work=canvas(2,2),wctx=ctx2d(work);
const sample=new Image();
let live=false,stream=null,track=null,facing='environment',caps={},hwZoom=1,native=24,devs=[],ultraId=null,mainId=null,onUltra=false;
let camDirty=true,looping=false,frameN=0,liveP=null,recState=null;
function srcEl(){return live?video:sample}
function srcDims(){return live?[video.videoWidth,video.videoHeight]:[sample.naturalWidth,sample.naturalHeight]}
function ratioNum(sw,sh){const [a,b]=S.ratio.split(':').map(Number);let r=a/b;if(sh>sw&&r!==1)r=1/r;return r}
function cropRect(sw,sh){
  const r=ratioNum(sw,sh);let cw,ch;if(sw/sh>r){ch=sh;cw=sh*r}else{cw=sw;ch=sw/r}
  const f=Math.max(1,S.focal/(native*hwZoom));cw/=f;ch/=f;return[(sw-cw)/2,(sh-ch)/2,cw,ch]}
function buildLiveP(){liveP=Object.assign(clone(DEF_P),styleParams(S.style),{ev:S.ev/10});camDirty=true}
function drawCam(){
  const [sw,sh]=srcDims();if(!sw)return;
  const c=cropRect(sw,sh),ar=c[2]/c[3],W=vf.clientWidth||400,H=vf.clientHeight||400;
  const dw=W/H>ar?H*ar:W,dh=dw/ar,g=$('#grid3');
  g.style.left=(W-dw)/2+'px';g.style.top=(H-dh)/2+'px';g.style.width=dw+'px';g.style.height=dh+'px';
  const cap=recState?960:live?640:1000,pw=Math.max(120,Math.round(Math.min(cap,dw*Math.min(2,devicePixelRatio||1))))&~1,ph=Math.round(pw/ar)&~1;
  if(view.width!==pw||view.height!==ph){if(recState&&recState.kind==='video'){}else{view.width=work.width=pw;view.height=work.height=ph}}
  if(work.width!==view.width||work.height!==view.height){work.width=view.width;work.height=view.height}
  wctx.drawImage(srcEl(),c[0],c[1],c[2],c[3],0,0,work.width,work.height);
  const I=wctx.getImageData(0,0,work.width,work.height),O=proc(I.data,work.width,work.height,liveP,live?frameN:0);
  vctx.putImageData(new ImageData(O,work.width,work.height),0,0);
  if(recState&&recState.rc)drawRot(recState.rc,view,recState.rot);
  if(S.hist&&(frameN%4===0||!live))drawHist($('#hist'),O);
  frameN++}
function loopStart(){if(looping)return;looping=true;requestAnimationFrame(loop)}
function loop(){
  if(screen!=='cam'||document.hidden){looping=false;return}
  if(live){if(video.readyState>=2&&video.videoWidth){drawCam();if(frameN%120===1)stripThumbs()}}
  else if(camDirty&&sample.complete&&sample.naturalWidth){camDirty=false;drawCam()}
  requestAnimationFrame(loop)}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&screen==='cam')loopStart()});
new ResizeObserver(()=>{camDirty=true}).observe(vf);
function drawHist(cv,D){
  const bins=new Uint32Array(64);for(let i=0;i<D.length;i+=16)bins[(.299*D[i]+.587*D[i+1]+.114*D[i+2])>>2]++;
  let mx=1;for(let i=1;i<63;i++)mx=Math.max(mx,bins[i]);
  const x=cv.getContext('2d'),w=cv.width,h=cv.height;x.clearRect(0,0,w,h);x.fillStyle='rgba(255,255,255,.78)';x.beginPath();x.moveTo(0,h);
  for(let i=0;i<64;i++)x.lineTo(i/63*w,h-Math.min(1,bins[i]/mx)*(h-4));x.lineTo(w,h);x.fill();
  x.fillStyle='rgba(255,59,59,.9)';if(bins[0]>mx*.5)x.fillRect(0,0,3,h);if(bins[63]>mx*.5)x.fillRect(w-3,0,3,h)}

/* 風格轉盤（相機） */
function buildStrip(el,getSel,onPick,list=styles(),fav=[],pre=''){
  el.innerHTML=pre+list.map(s=>`<button class="fi" data-id="${s.id}" aria-pressed="false"><canvas width="96" height="96"></canvas><span>${fav.includes(s.id)?'★ ':''}${esc(s.n)}</span></button>`).join('');
  el.onclick=e=>{const b=e.target.closest('.fi');if(b)onPick(b.dataset.id)};
  markStrip(el,getSel())}
/* 標出選中的風格；scroll=true 平滑捲到中間，'auto' 直接跳過去。只捲縮圖列本身，不會帶動整頁 */
function markStrip(el,id,scroll){let sel=null;el.querySelectorAll('.fi').forEach(b=>{const on=b.dataset.id===id;b.setAttribute('aria-pressed',on);if(on)sel=b});
  if(sel&&scroll&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1))
    el.scrollTo({left:sel.offsetLeft-(el.clientWidth-sel.offsetWidth)/2,top:sel.offsetTop-(el.clientHeight-sel.offsetHeight)/2,behavior:scroll==='auto'?'auto':'smooth'})}
function thumbsFrom(el,img,sw,sh,base){
  const s=Math.min(sw,sh),T=96,t=canvas(T,T),x=ctx2d(t);x.drawImage(img,(sw-s)/2,(sh-s)/2,s,s,0,0,T,T);const I=x.getImageData(0,0,T,T).data;
  el.querySelectorAll('.fi').forEach(b=>{const cv=b.querySelector('canvas'),P=Object.assign(clone(base||DEF_P),styleParams(b.dataset.id));P.grain=P.grain==='none'?'none':P.grain;
    cv.getContext('2d').putImageData(new ImageData(proc(I,T,T,P,0),T,T),0,0)})}
function stripThumbs(){const [sw,sh]=srcDims();if(sw)thumbsFrom($('#fstrip'),srcEl(),sw,sh,Object.assign(clone(DEF_P),{ev:S.ev/10}))}
function pickStyle(id,scroll=true){if(id===S.style)return;S.style=id;saveS();buildLiveP();markStrip($('#fstrip'),id,scroll);flashName();buzz();updInfo()}
function stepStyle(d){const l=dialList(),i=l.findIndex(s=>s.id===S.style);pickStyle(l[(i+d+l.length)%l.length].id)}
/* 風格縮圖列（相機）：常用的排前面，長按加入／移出常用。
   手機上平常收成一顆膠囊，點開後縮圖列取代「膠囊＋模式」那一塊，不蓋住取景窗 */
const favs=()=>Array.isArray(S.fav)?S.fav:[];
function dialList(){const l=styles(),f=favs();return[...l.filter(s=>f.includes(s.id)),...l.filter(s=>!f.includes(s.id))]}
let lpFired=false;
function camPick(id){if(lpFired){lpFired=false;return}if(id===S.style){openDial(false);return}pickStyle(id)}
const CLOSE_BTN='<button class="fclose" aria-label="收起風格列"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>';
function buildDial(){buildStrip($('#fstrip'),()=>S.style,camPick,dialList(),favs(),CLOSE_BTN);stripThumbs()}
function openDial(on){const c=$('#ctrl'),sp=$('#spill'),st=$('#fstrip'),hadFocus=st.contains(document.activeElement)||document.activeElement===sp;
  c.classList.toggle('picking',on);sp.setAttribute('aria-expanded',on);
  if(on){$('#evpop').hidden=true;$('#bEv').setAttribute('aria-expanded',false);$('#fmenu').hidden=true;markStrip(st,S.style,'auto');
    if(hadFocus){const b=st.querySelector('.fi[aria-pressed=true]');if(b)b.focus({preventScroll:true})}}
  else if(hadFocus&&getComputedStyle(sp).display!=='none')sp.focus({preventScroll:true})}
let nameT=0;
function flashName(sub){const el=$('#sname');$('#snameT').textContent=styleName(S.style);$('#snameS').textContent=sub||'';el.classList.add('on');clearTimeout(nameT);nameT=setTimeout(()=>el.classList.remove('on'),sub?1800:900)}
(()=>{let lp=0;const d=$('#fstrip');
  d.addEventListener('pointerdown',e=>{const b=e.target.closest('.fi');lpFired=false;if(!b)return;clearTimeout(lp);lp=setTimeout(()=>{lpFired=true;const id=b.dataset.id,f=favs().slice(),i=f.indexOf(id);i<0?f.push(id):f.splice(i,1);S.fav=f;saveS();buildDial();buzz();toast(i<0?`「${styleName(id)}」加入常用，排到最前面`:`「${styleName(id)}」移出常用`)},500)});
  ['pointerup','pointerleave','pointercancel'].forEach(t=>d.addEventListener(t,()=>clearTimeout(lp)));
  d.addEventListener('scroll',()=>clearTimeout(lp),{passive:true});
  d.addEventListener('contextmenu',e=>e.preventDefault());
  d.addEventListener('click',e=>{if(e.target.closest('.fclose')){openDial(false);buzz()}})})();
$('#spill').addEventListener('click',()=>{openDial(!$('#ctrl').classList.contains('picking'));buzz()});
/* 曝光：點頂列的數字才展開，停 3 秒自動收起 */
let evT=0;
function openEv(on){$('#evpop').hidden=!on;$('#bEv').setAttribute('aria-expanded',on);if(on){openDial(false);armEv()}}
function armEv(){clearTimeout(evT);evT=setTimeout(()=>openEv(false),3000)}
$('#bEv').addEventListener('click',()=>{openEv($('#evpop').hidden);buzz()});

/* 轉向
   1) 頁面跟著轉的時候（一般瀏覽器）：CSS 換成橫向版面，快門留在手機實體底部那一側。
   2) 頁面沒轉的時候（開了旋轉鎖定、或加到主畫面後鎖直向）：跟內建相機一樣，版面不動、
      圖示原地轉正，拍出來的照片／影片依手機實際方向轉正。手機方向用陀螺儀判斷。 */
let devRot=0,devPend=null,devT=0,motionAsked=false,devKnown=false;
function pageAngle(){const o=typeof window.orientation==='number'?window.orientation:(window.screen.orientation&&window.screen.orientation.angle)||0;return o===270?-90:o}
/* 手機方向和頁面方向的差：90＝手機逆時針轉了但頁面沒轉，-90＝順時針。倒拿不處理 */
function residual(){if(!devKnown)return 0;let r=devRot-pageAngle();if(r>180)r-=360;if(r<-180)r+=360;return Math.abs(r)===90?r:0}
let lastRes=null;
function applyRot(){const root=document.documentElement,r=residual();root.dataset.side=pageAngle()===-90?'l':'r';root.style.setProperty('--r',r+'deg');
  if(r!==lastRes){lastRes=r;updInfo()}}
function onTilt(e){if(e.beta==null||e.gamma==null)return;
  // 由 beta／gamma 算出「上方」在螢幕平面上的方向：0＝手機直立，90＝右邊朝上（逆時針轉）
  const b=e.beta*Math.PI/180,g=e.gamma*Math.PI/180,x=-Math.sin(g)*Math.cos(b),y=Math.sin(b);
  if(Math.hypot(x,y)<.5)return;                      // 平放：維持原本方向
  const t=Math.atan2(x,y)*180/Math.PI,near=a=>Math.abs(((t-a)%360+540)%360-180)<35;  // 留 20° 緩衝，避免在 45° 附近來回跳
  const n=near(0)?0:near(90)?90:near(-90)?-90:near(180)?180:devPend;
  if(n===devPend)return;devPend=n;clearTimeout(devT);devT=setTimeout(()=>{devRot=devPend;devKnown=true;applyRot()},devKnown?350:0)}
function listenTilt(){if(motionAsked)return;motionAsked=true;
  const D=window.DeviceOrientationEvent;if(!D)return;
  if(typeof D.requestPermission==='function')D.requestPermission().then(s=>{if(s==='granted')addEventListener('deviceorientation',onTilt)}).catch(()=>{});
  else addEventListener('deviceorientation',onTilt)}
/* iOS 要在點擊裡才可以問陀螺儀權限：第一次在相機畫面點東西時問一次 */
if(window.DeviceOrientationEvent&&typeof DeviceOrientationEvent.requestPermission==='function')
  document.addEventListener('click',function ask(e){if(screen!=='cam'&&!e.target.closest('#oCam'))return;document.removeEventListener('click',ask,true);listenTilt()},true);
else listenTilt();
const SO=window.screen.orientation;if(SO&&SO.addEventListener)SO.addEventListener('change',applyRot);
addEventListener('orientationchange',applyRot);addEventListener('resize',applyRot);
function rotCanvas(c,deg){const o=canvas(c.height,c.width);drawRot(o,c,deg);return o}
function drawRot(dst,src,deg){const x=dst.getContext('2d');x.setTransform(1,0,0,1,dst.width/2,dst.height/2);x.rotate(deg*Math.PI/180);x.drawImage(src,-src.width/2,-src.height/2);x.setTransform(1,0,0,1,0,0)}

/* 頂列：閃光、定時、比例、直方圖、構圖線 */
function updInfo(){
  const [sw,sh]=srcDims(),tall=!!sw&&(sh>sw)!==(residual()!==0);const r=tall&&S.ratio!=='1:1'?S.ratio.split(':').reverse().join(':'):S.ratio;
  $('#info').textContent=`${S.focal}mm · ${r}`;$('#spillName').textContent=styleName(S.style);$('#spill').setAttribute('aria-label','影像風格：'+styleName(S.style));
  const evs=(S.ev>0?'+':S.ev<0?'':'±')+(S.ev/10).toFixed(1);$('#evTxt').textContent=evs;$('#bEv').classList.toggle('on',S.ev!==0);
  $('#focalTxt').textContent=S.focal;$('#ratioTxt').textContent=r;
  $('#flashTxt').textContent={off:'',on:'開',torch:'常亮'}[S.flash];$('#bFlash').setAttribute('aria-label','閃光燈：'+{off:'關',on:'開',torch:'常亮'}[S.flash]);$('#bFlash').classList.toggle('on',S.flash!=='off');
  $('#timerTxt').textContent=S.timer?S.timer+'s':'';$('#bTimer').setAttribute('aria-label','定時拍照：'+(S.timer?S.timer+' 秒':'關'));$('#bTimer').classList.toggle('on',!!S.timer);
  $('#bHist').setAttribute('aria-pressed',S.hist);$('#hist').hidden=!S.hist;
  $('#bGrid').setAttribute('aria-pressed',S.grid);$('#grid3').hidden=!S.grid;
  $('#credit').hidden=live;
  $$('.modes button').forEach(b=>b.setAttribute('aria-selected',b.dataset.m===S.mode));
  const sh2=$('#shoot');sh2.classList.toggle('video',S.mode==='video');sh2.classList.toggle('tl',S.mode==='tl');
  $('#sEv').value=S.ev;$('#oEv').textContent=(S.ev>0?'+':S.ev<0?'':'±')+(S.ev/10).toFixed(1);
  camDirty=true}
$('#bFlash').addEventListener('click',()=>{S.flash={off:'on',on:'torch',torch:'off'}[S.flash];saveS();applyTorch();updInfo();
  if(live&&facing==='environment'&&!caps.torch&&S.flash!=='off')toast('這支手機的瀏覽器不支援閃光燈，拍照時會照常拍');buzz()});
$('#bTimer').addEventListener('click',()=>{S.timer={0:3,3:10,10:0}[S.timer];saveS();updInfo();buzz()});
$('#bRatio').addEventListener('click',()=>{S.ratio=RATIOS[(RATIOS.indexOf(S.ratio)+1)%RATIOS.length];saveS();updInfo();buzz()});
$('#bHist').addEventListener('click',()=>{S.hist=!S.hist;saveS();updInfo()});
$('#bGrid').addEventListener('click',()=>{S.grid=!S.grid;saveS();updInfo()});
$('#bSet').addEventListener('click',()=>{syncSettings();openSheet('setSheet')});
$('#sEv').addEventListener('input',e=>{S.ev=+e.target.value;saveS();buildLiveP();updInfo();armEv()});
dblReset($('#sEv'),()=>{S.ev=0;saveS();buildLiveP();updInfo();armEv()});
$('#oEv').addEventListener('dblclick',()=>{S.ev=0;saveS();buildLiveP();updInfo()});
$$('.modes button').forEach(b=>b.addEventListener('click',()=>{if(recState)return;S.mode=b.dataset.m;saveS();updInfo();buzz();
  if(S.mode!=='photo'&&!live)toast(S.mode==='video'?'錄影要先開即時鏡頭（右下角按鈕）':'縮時要先開即時鏡頭（右下角按鈕）')}));
/* 左右滑取景窗換風格 */
let swX=null;
vf.addEventListener('pointerdown',e=>{if(e.target.closest('button,a,.fmenu,.evpop'))return;swX=[e.clientX,e.clientY,performance.now()]});
vf.addEventListener('pointerup',e=>{if(!swX)return;const dx=e.clientX-swX[0],dy=e.clientY-swX[1];swX=null;if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.5)stepStyle(dx<0?1:-1);else{$('#fmenu').hidden=true;openDial(false);openEv(false)}});

/* 焦段：點一下循環、點兩下跳 120／13、長按看全部 */
let fLast=0,fPress=0,fLong=false;
const bF=$('#bFocal');
bF.addEventListener('pointerdown',()=>{fLong=false;clearTimeout(fPress);fPress=setTimeout(()=>{fLong=true;openFocalMenu();buzz()},450)});
['pointerup','pointerleave','pointercancel'].forEach(t=>bF.addEventListener(t,()=>clearTimeout(fPress)));
bF.addEventListener('contextmenu',e=>e.preventDefault());
bF.addEventListener('click',()=>{
  if(fLong){fLong=false;return}
  const now=performance.now(),dbl=S.dbl&&now-fLast<300;fLast=dbl?0:now;
  if(dbl){setFocal(S.focal===120?13:120)}
  else{const i=CYCLE.indexOf(S.focal);setFocal(CYCLE[(i+1)%CYCLE.length])}});
function openFocalMenu(){
  const m=$('#fmenu');
  m.innerHTML=FOCALS.map(f=>`<button role="menuitemradio" data-f="${f}" aria-checked="${f===S.focal}" class="num">${f}</button>`).join('');
  openDial(false);openEv(false);m.hidden=false}
$('#fmenu').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;setFocal(+b.dataset.f);$('#fmenu').hidden=true});
async function setFocal(f){
  if(f<24){
    if(live&&caps.zoom&&caps.zoom.min<.95){S.focal=f;await applyZoom()}
    else if(live&&ultraId&&facing==='environment'){S.focal=f;if(!onUltra)await startCam(ultraId)}
    else{toast(live?'這支手機的瀏覽器拿不到超廣角，最廣是 24mm':'範例照片最廣就是 24mm');f=24;S.focal=f}
  }else{S.focal=f;if(live&&onUltra)await startCam(mainId);else if(live)await applyZoom()}
  saveS();updInfo();buzz()}
async function applyZoom(){
  if(!track||!caps.zoom){hwZoom=1;return}
  const want=S.focal/native,z=clamp(want,caps.zoom.min,caps.zoom.max);
  try{await track.applyConstraints({advanced:[{zoom:z}]});hwZoom=z}catch(e){hwZoom=1}}
async function applyTorch(){if(!track||!caps.torch)return;try{await track.applyConstraints({advanced:[{torch:S.flash==='torch'}]})}catch(e){}}

/* 開關鏡頭 */
const msg=t=>{$('#msg').textContent=t};
function stopCam(){if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;track=null}}
async function startCam(deviceId){
  msg('');
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){msg('這個瀏覽器不支援即時鏡頭，請改用「用手機相機拍一張」或「從手機相簿匯入」。');openSheet('srcSheet');return false}
  try{
    stopCam();
    const v={width:{ideal:4032},height:{ideal:3024}};if(deviceId)v.deviceId={exact:deviceId};else v.facingMode={ideal:facing};
    stream=await navigator.mediaDevices.getUserMedia({audio:false,video:v});
    track=stream.getVideoTracks()[0];caps=track.getCapabilities?track.getCapabilities():{};
    video.srcObject=stream;await video.play();live=true;
    onUltra=!!deviceId&&deviceId===ultraId;native=onUltra?13:24;hwZoom=1;
    if(!devs.length)await findDevices();
    if(!onUltra){const id=track.getSettings&&track.getSettings().deviceId;if(id&&facing==='environment')mainId=mainId||id}
    if(!onUltra)await applyZoom();await applyTorch();
    closeSheets();updInfo();camDirty=true;loopStart();setTimeout(stripThumbs,400);return true
  }catch(e){live=false;msg('這裡開不了即時鏡頭（Claude 的預覽或瀏覽器擋了相機權限）。把這頁放到自己的 https 網址（例如 GitHub Pages）就能即時取景；或先用下面的「用手機相機拍一張」。');openSheet('srcSheet');updInfo();return false}}
async function findDevices(){try{devs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
  const u=devs.find(d=>/ultra|超廣角|0\.5|ultrawide/i.test(d.label));ultraId=u?u.deviceId:null;
  const m=devs.find(d=>/back|後|rear|environment/i.test(d.label)&&!/ultra|超廣角|tele|長焦/i.test(d.label));if(m)mainId=m.deviceId}catch(e){}}
$('#bSrc').addEventListener('click',()=>{$('#oFlip').hidden=!live;msg('');openSheet('srcSheet')});
$('#oCam').addEventListener('click',()=>startCam());
$('#oFlip').addEventListener('click',()=>{facing=facing==='environment'?'user':'environment';onUltra=false;if(S.focal<24)S.focal=24;startCam()});
$('#oShot').addEventListener('click',()=>$('#fCam').click());
$('#oPick').addEventListener('click',()=>$('#fPick').click());
$('#oDemo').addEventListener('click',()=>{stopCam();live=false;native=24;hwZoom=1;if(S.focal<24)S.focal=24;closeSheets();updInfo();camDirty=true;stripThumbs()});
['fCam','fPick'].forEach(id=>$('#'+id).addEventListener('change',async e=>{const fs=[...e.target.files];e.target.value='';if(fs.length)await importFiles(fs)}));

/* 快門 */
let cancelCount=false;
$('#shoot').addEventListener('click',()=>{
  if(recState){stopRec();return}
  if($('#count').hidden===false){cancelCount=true;return}
  if(S.mode==='photo')takePhoto();else if(S.mode==='video')startVideo();else startTL()});
async function countdown(n){const el=$('#count');cancelCount=false;el.hidden=false;
  for(let i=n;i>0;i--){if(cancelCount)break;el.textContent=i;buzz();await sleep(1000)}
  el.hidden=true;const c=cancelCount;cancelCount=false;return!c}
async function takePhoto(){
  const [sw,sh]=srcDims();if(!sw){toast('畫面還沒準備好');return}
  if(S.timer&&!(await countdown(S.timer))){toast('已取消定時');return}
  const front=live&&facing==='user',useFlash=live&&S.flash==='on';
  if(useFlash&&front){$('#flash').classList.add('hold');await sleep(260)}
  else if(useFlash&&caps.torch){try{await track.applyConstraints({advanced:[{torch:true}]})}catch(e){}await sleep(450)}
  const c=cropRect(sw,sh),s=Math.min(1,4096/Math.max(c[2],c[3])),W=Math.round(c[2]*s),H=Math.round(c[3]*s);
  const cv=canvas(W,H),x=ctx2d(cv);x.imageSmoothingQuality='high';
  if(front){x.translate(W,0);x.scale(-1,1)}
  x.drawImage(srcEl(),c[0],c[1],c[2],c[3],0,0,W,H);
  if(useFlash&&front)$('#flash').classList.remove('hold');
  if(useFlash&&caps.torch&&S.flash!=='torch'){try{await track.applyConstraints({advanced:[{torch:false}]})}catch(e){}}
  const fl=$('#flash');fl.classList.remove('on');void fl.offsetWidth;fl.classList.add('on');buzz();
  const rot=residual(),out=rot?rotCanvas(cv,-rot):cv;   // 頁面鎖直向但手機橫拿：照片轉正
  const blob=await toBlob(out,'image/jpeg',.95);
  const st=live&&track&&track.getSettings?track.getSettings():{};
  const meta=live?{model:deviceModel(),focal:S.focal,iso:st.iso||undefined,exp:st.exposureTime?st.exposureTime/1e6:undefined,evc:S.ev/10||undefined,date:new Date().toISOString()}
                 :{make:'範例',model:'池袋西一番街 · Yuki Uchida',focal:S.focal,evc:S.ev/10||undefined,date:new Date().toISOString()};
  const P=Object.assign(clone(DEF_P),styleParams(S.style),{ev:S.ev/10});
  const rec={id:uid(),t:Date.now(),type:'photo',blob,w:out.width,h:out.height,meta,P,rating:0};
  rec.thumb=await makeThumb(rec);await DB.put(rec);PHOTOS.unshift(rec);updLibThumb();toast('已存到相簿');
  if(S.direct)exportRec(rec,S.fmt)}
/* 錄影 */
function pickMime(){for(const m of['video/mp4;codecs=avc1','video/mp4','video/webm;codecs=vp9','video/webm'])if(window.MediaRecorder&&MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(m))return m;return''}
async function startVideo(){
  if(!live){openSheet('srcSheet');msg('錄影要先開即時鏡頭。');return}
  if(!window.MediaRecorder||!view.captureStream){toast('這個瀏覽器不支援錄影');return}
  recState={kind:'video',t0:0,chunks:[]};drawCam();
  let src=view;const rot=-residual();if(rot){src=canvas(view.height,view.width);recState.rc=src;recState.rot=rot;drawRot(src,view,rot)}
  if(!src.captureStream){recState=null;toast('這個瀏覽器不支援錄影');return}
  const st=src.captureStream(30);
  try{const a=await navigator.mediaDevices.getUserMedia({audio:true});a.getAudioTracks().forEach(t=>st.addTrack(t));recState.mic=a}catch(e){}
  const mime=pickMime();let mr;try{mr=new MediaRecorder(st,mime?{mimeType:mime,videoBitsPerSecond:6e6}:{})}catch(e){recState=null;toast('這個瀏覽器不支援錄影');return}
  recState.mr=mr;recState.mime=mr.mimeType||mime||'video/webm';recState.thumb=src.toDataURL('image/jpeg',.7);
  mr.ondataavailable=e=>{if(e.data&&e.data.size)recState.chunks.push(e.data)};
  mr.onstop=()=>finishVideo();mr.start(1000);recState.t0=Date.now();recUI(true);buzz()}
async function finishVideo(){
  const r=recState;recState=null;recUI(false);if(r.mic)r.mic.getTracks().forEach(t=>t.stop());
  const blob=new Blob(r.chunks,{type:r.mime}),ext=r.mime.includes('mp4')?'mp4':'webm';
  await saveVideo(blob,ext,r.thumb,(Date.now()-r.t0)/1000,'錄影')}
async function saveVideo(blob,ext,thumb,dur,kind){
  const rec={id:uid(),t:Date.now(),type:'video',blob,ext,thumb,dur,kind,rating:0,meta:{model:deviceModel(),date:new Date().toISOString()},P:{label:styleName(S.style)}};
  await DB.put(rec);PHOTOS.unshift(rec);updLibThumb();toast(kind+'已存到相簿')}
/* 縮時：WebCodecs + mp4-muxer */
function loadScript(src){return new Promise((res,rej)=>{if(window.Mp4Muxer)return res();const s=document.createElement('script');s.src=src;s.onload=res;s.onerror=rej;document.head.appendChild(s)})}
async function startTL(){
  if(!live){openSheet('srcSheet');msg('縮時要先開即時鏡頭。');return}
  if(!('VideoEncoder' in window)){toast('這個瀏覽器不支援縮時影片（需要 iOS 17／Chrome 94 以上）',3200);return}
  try{await loadScript('vendor/mp4-muxer.js')}catch(e){toast('縮時元件載入失敗');return}
  drawCam();const rot=-residual(),vw=view.width&~1,vh=view.height&~1,w=rot?vh:vw,h=rot?vw:vh,tc=canvas(w,h),tx=tc.getContext('2d');
  let cfg=null;for(const codec of['avc1.42001f','avc1.4d0028','avc1.640028']){const c={codec,width:w,height:h,bitrate:8e6,framerate:30};try{if((await VideoEncoder.isConfigSupported(c)).supported){cfg=c;break}}catch(e){}}
  if(!cfg){toast('這個瀏覽器不能編碼 MP4 縮時');return}
  const muxer=new Mp4Muxer.Muxer({target:new Mp4Muxer.ArrayBufferTarget(),video:{codec:'avc',width:w,height:h},fastStart:'in-memory'});
  const enc=new VideoEncoder({output:(ch,m)=>muxer.addVideoChunk(ch,m),error:()=>toast('縮時編碼失敗')});enc.configure(cfg);
  recState={kind:'tl',t0:Date.now(),n:0,muxer,enc,thumb:view.toDataURL('image/jpeg',.7)};
  const grab=()=>{if(!recState)return;if(rot)drawRot(tc,view,rot);else tx.drawImage(view,0,0,w,h);const f=new VideoFrame(tc,{timestamp:recState.n*33333,duration:33333});enc.encode(f,{keyFrame:recState.n%30===0});f.close();recState.n++;recUI(true)};
  grab();recState.thumb=tc.toDataURL('image/jpeg',.7);recState.iv=setInterval(grab,S.tl*1000);recUI(true);buzz()}
async function finishTL(){
  const r=recState;recState=null;recUI(false);clearInterval(r.iv);
  if(r.n<2){toast('縮時太短，至少要 2 格');return}
  busy(true,'輸出縮時影片…');try{await r.enc.flush();r.muxer.finalize();await saveVideo(new Blob([r.muxer.target.buffer],{type:'video/mp4'}),'mp4',r.thumb,r.n/30,'縮時')}catch(e){toast('縮時輸出失敗')}busy(false)}
function stopRec(){if(!recState)return;if(recState.kind==='video')recState.mr.stop();else finishTL();buzz()}
let recTick=0;
function recUI(on){
  const el=$('#rec');el.hidden=!on;$('#shoot').classList.toggle('busy',on);clearInterval(recTick);
  if(!on)return;const up=()=>{if(!recState)return;const s=(Date.now()-recState.t0)/1000|0;el.textContent=recState.kind==='tl'?`● 縮時 ${recState.n} 格 · ${pad(s/60|0)}:${pad(s%60)}`:`● ${pad(s/60|0)}:${pad(s%60)}`};up();recTick=setInterval(up,500)}

/* 匯入 */
async function importFiles(files){
  closeSheets();busy(true,'匯入中…');let ok=0;
  for(const f of files){try{
    const buf=await f.arrayBuffer(),meta=readExif(buf),bmp=await createImageBitmap(f);
    const P=Object.assign(clone(DEF_P),styleParams(S.style));
    const rec={id:uid(),t:Date.now()+ok,type:'photo',blob:f,w:bmp.width,h:bmp.height,meta,P,rating:0};bmp.close&&bmp.close();
    rec.thumb=await makeThumb(rec);await DB.put(rec);PHOTOS.unshift(rec);ok++}catch(e){}}
  busy(false);updLibThumb();
  if(ok){toast(`已匯入 ${ok} 張，套用「${styleName(S.style)}」`);if(files.length===1)openEditor(PHOTOS[0])}
  else toast('照片讀不進來（HEIC 檔請在 iPhone 設定改成「最相容」）',3500)}

/* ---------- 10 相簿 ---------- */
let libMin=0;
async function makeThumb(rec){
  try{const bmp=await createImageBitmap(rec.blob),G=geom(bmp,bmp.width,bmp.height,rec.P,360,false);bmp.close&&bmp.close();
    const O=proc(G.data,G.width,G.height,rec.P,1),c=canvas(G.width,G.height);c.getContext('2d').putImageData(new ImageData(O,G.width,G.height),0,0);
    return c.toDataURL('image/jpeg',.8)}catch(e){return''}}
function updLibThumb(){$('#libThumb').style.backgroundImage=PHOTOS[0]&&PHOTOS[0].thumb?`url("${PHOTOS[0].thumb}")`:''}
function renderLib(){
  const list=PHOTOS.filter(p=>(p.rating||0)>=libMin);
  $('#libCount').textContent=PHOTOS.length?`(${PHOTOS.length})`:'';
  $('#libEmpty').hidden=list.length>0;$('#libEmpty').textContent=PHOTOS.length?'沒有符合這個評分的照片。':'還沒有照片。回相機按快門，或按右上「匯入」。';
  $('#libGrid').innerHTML=list.map(p=>`<button class="cell" data-id="${p.id}" style="background-image:url('${p.thumb||''}')" aria-label="${p.type==='video'?'影片':'照片'}，${p.rating||0} 星">${p.rating?`<span class="st">${'★'.repeat(p.rating)}</span>`:''}${p.type==='video'?`<span class="vd num">${esc(p.kind||'影片')} ${Math.round(p.dur||0)}s</span>`:''}</button>`).join('')}
$('#libGrid').addEventListener('click',e=>{const b=e.target.closest('.cell');if(!b)return;const r=PHOTOS.find(p=>p.id===b.dataset.id);if(r)openEditor(r)});
$('#libFilter').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;libMin=+b.dataset.r;$$('#libFilter button').forEach(x=>x.setAttribute('aria-pressed',x===b));renderLib()});
$('#bLib').addEventListener('click',()=>go('lib'));
$('#bImport').addEventListener('click',()=>$('#fPick').click());

/* ---------- 11 修圖 ---------- */
const E={rec:null,P:null,bmp:null,tab:'style',hold:false,geo:null,geoKey:'',raf:0,dirty:false,saveT:0,hsl:0,ch:'m'};
const ecv=$('#ecv'),stage=$('#stage');
async function openEditor(rec){
  E.rec=rec;E.P=Object.assign(clone(DEF_P),clone(rec.P||{}));E.geo=null;E.geoKey='';E.dirty=false;
  go('edit');drawStars();
  const isV=rec.type==='video';
  $('#evid').hidden=!isV;ecv.hidden=isV;$('#panel').hidden=isV;$('#tabs').hidden=isV;$('#ehist').hidden=isV;$('#ehint').hidden=isV;$('#cropbox').hidden=true;
  if(isV){const v=$('#evid');if(v.dataset.u)URL.revokeObjectURL(v.dataset.u);v.dataset.u=URL.createObjectURL(rec.blob);v.src=v.dataset.u;return}
  busy(true,'讀取照片…');try{if(E.bmp&&E.bmp.close)E.bmp.close();E.bmp=await createImageBitmap(rec.blob)}catch(e){busy(false);toast('這張照片讀不進來');go('lib');return}busy(false);
  setTab(E.tab==='crop'?'style':E.tab)}
function leaveEditor(){const v=$('#evid');v.pause();if(E.dirty)commitEdit()}
async function commitEdit(){
  if(!E.rec||E.rec.type!=='photo')return;E.dirty=false;E.rec.P=clone(E.P);E.rec.thumb=await makeThumb(E.rec);await DB.put(E.rec);updLibThumb();if(screen==='lib')renderLib()}
function changed(geoChange){E.dirty=true;if(geoChange)E.geoKey='';clearTimeout(E.saveT);E.saveT=setTimeout(()=>{if(E.dirty)commitEdit()},1500);paint()}
function paint(){if(E.raf)return;E.raf=requestAnimationFrame(()=>{E.raf=0;renderEdit()})}
new ResizeObserver(()=>{if(screen==='edit'&&E.bmp){E.geoKey='';paint()}}).observe(stage);
function renderEdit(){
  if(!E.bmp||screen!=='edit'||E.rec.type!=='photo')return;
  const P=E.P,full=E.tab==='crop',W=E.bmp.width,H=E.bmp.height;
  const maxSide=Math.round(Math.min(1400,Math.max(stage.clientWidth,stage.clientHeight)*Math.min(2,devicePixelRatio||1)));
  const key=JSON.stringify([full?0:P.crop,P.rot,P.px,P.py,maxSide]);
  if(key!==E.geoKey){E.geo=geom(E.bmp,W,H,P,maxSide,full);E.geoKey=key}
  const G=E.geo,O=E.hold?new Uint8ClampedArray(G.data):proc(G.data,G.width,G.height,P,3);
  let c=canvas(G.width,G.height);c.getContext('2d').putImageData(new ImageData(O,G.width,G.height),0,0);
  if(!full&&!E.hold)c=frameIt(c,P,E.rec.meta);
  ecv.width=c.width;ecv.height=c.height;ecv.getContext('2d').drawImage(c,0,0);
  drawHist($('#ehist'),O);
  if(full)placeCrop()}
function imgRect(){const W=stage.clientWidth,H=stage.clientHeight,ar=ecv.width/ecv.height,dw=W/H>ar?H*ar:W,dh=dw/ar;return{x:(W-dw)/2,y:(H-dh)/2,w:dw,h:dh}}
/* 按住看原圖 */
stage.addEventListener('pointerdown',e=>{if(E.tab==='crop'||e.target.closest('.cropbox'))return;E.hold=true;$('#ehint').style.opacity=0;paint()});
['pointerup','pointerleave','pointercancel'].forEach(t=>stage.addEventListener(t,()=>{if(E.hold){E.hold=false;paint()}}));
stage.addEventListener('contextmenu',e=>e.preventDefault());
/* 評分 */
function drawStars(){const r=E.rec.rating||0;$('#stars').innerHTML=[1,2,3,4,5].map(i=>`<button role="radio" aria-checked="${i===r}" aria-label="${i} 星" class="${i<=r?'on':''}">★</button>`).join('')}
$('#stars').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const n=[...b.parentNode.children].indexOf(b)+1;E.rec.rating=E.rec.rating===n?0:n;drawStars();buzz();await DB.put(E.rec)});
/* 工具分頁 */
$('#tabs').addEventListener('click',e=>{const b=e.target.closest('button');if(b)setTab(b.dataset.t)});
function setTab(t){
  const was=E.tab;E.tab=t;$$('#tabs button').forEach(b=>b.setAttribute('aria-selected',b.dataset.t===t));
  $('#cropbox').hidden=t!=='crop';if(was==='crop'||t==='crop')E.geoKey='';
  if(E.raf){cancelAnimationFrame(E.raf);E.raf=0}renderEdit();
  const p=$('#panel');p.innerHTML='';PANELS[t](p);p.scrollTop=0}
const add=(p,...els)=>els.forEach(el=>p.appendChild(el));
function note(t){const n=document.createElement('p');n.className='note';n.textContent=t;return n}
function btnRow(items){const r=document.createElement('div');r.className='btnrow';items.forEach(([t,fn])=>{const b=document.createElement('button');b.className='mini';b.textContent=t;b.onclick=fn;r.appendChild(b)});return r}
const sg=v=>(v>0?'+':'')+v;
const PANELS={
  style(p){
    const st=document.createElement('div');st.className='fstrip ed';p.appendChild(st);
    const sel=()=>E.P.sid||E.P.f;
    buildStrip(st,sel,id=>{if(CUSTOM[id])Object.assign(E.P,styleParams(id));else{E.P.f=id;E.P.label='';E.P.sid=id}markStrip(st,id,true);buzz();changed()});
    const G=E.geo;if(G){const c=canvas(G.width,G.height);c.getContext('2d').putImageData(G,0,0);thumbsFrom(st,c,G.width,G.height,Object.assign(clone(DEF_P),{ev:E.P.ev}))}
    add(p,slider('強度',0,100,1,()=>E.P.k,v=>{E.P.k=v;changed()},v=>v+'%',100));
    add(p,note('存成自訂後，相機和修圖的風格列都會多一個「自訂」，會記住風格、調整、曲線、HSL 和效果。'));
    add(p,btnRow([1,2,3].map(i=>[`存成自訂 ${i}`,()=>{const c={};COLOR_KEYS.forEach(k=>c[k]=clone(E.P[k]));c.label=styleName(E.P.f)+(E.P.con||E.P.sat||E.P.hsl||E.P.curve.m?' + 調整':'');CUSTOM['c'+i]=c;persist('grcam-custom',CUSTOM);E.P.sid='c'+i;E.P.label='自訂 '+i;buildDial();setTab('style');toast(`已存成自訂 ${i}`);buzz()}])))},
  adj(p){
    const P=E.P,ss=[
      slider('曝光',-20,20,1,()=>Math.round(P.ev*10),v=>{P.ev=v/10;changed()},v=>(v>0?'+':'')+(v/10).toFixed(1)),
      slider('對比',-100,100,1,()=>P.con,v=>{P.con=v;changed()},sg),
      slider('亮部',-100,100,1,()=>P.hl,v=>{P.hl=v;changed()},sg),
      slider('陰影',-100,100,1,()=>P.sh,v=>{P.sh=v;changed()},sg),
      slider('色溫',-100,100,1,()=>P.temp,v=>{P.temp=v;changed()},sg),
      slider('色調',-100,100,1,()=>P.tint,v=>{P.tint=v;changed()},sg),
      slider('飽和',-100,100,1,()=>P.sat,v=>{P.sat=v;changed()},sg)];
    add(p,...ss,note('每個滑桿點兩下會歸零。'),btnRow([['全部歸零',()=>{Object.assign(P,{ev:0,con:0,hl:0,sh:0,temp:0,tint:0,sat:0});ss.forEach(s=>s.sync());changed()}]]))},
  curve(p){
    const box=document.createElement('div');box.className='curvebox';
    const cv=canvas(380,380);cv.setAttribute('aria-label','曲線編輯：拖曳點調整，點空白新增，點兩下刪除');
    const side=document.createElement('div');side.style.cssText='display:grid;gap:8px;align-content:start';
    const chs=segment([['m','RGB'],['r','紅'],['g','綠'],['b','藍']],()=>E.ch,v=>{E.ch=v;draw()});
    side.appendChild(chs);side.appendChild(note('拖曳點調整，點空白處新增，點兩下刪除。'));
    const pres={'線性':null,'輕 S':[[0,0],[.25,.2],[.75,.82],[1,1]],'強 S':[[0,0],[.25,.13],[.75,.88],[1,1]],'褪色':[[0,.12],[.5,.52],[1,.94]],'亮調':[[0,0],[.45,.58],[1,1]],'暗調':[[0,0],[.55,.42],[1,1]],'反差底片':[[0,.05],[.3,.22],[.7,.82],[1,.96]]};
    side.appendChild(btnRow(Object.keys(pres).map(n=>[n,()=>{E.P.curve={m:pres[n]?clone(pres[n]):null,r:null,g:null,b:null};E.P.curveName=n;draw();changed()}])));
    box.append(cv,side);p.appendChild(box);
    const cx=cv.getContext('2d'),col={m:'#ece8e1',r:'#ff5a4e',g:'#59c463',b:'#5b8cff'};
    const pts=()=>E.P.curve[E.ch]||[[0,0],[1,1]];
    function draw(){const W=cv.width;cx.clearRect(0,0,W,W);cx.strokeStyle='#2e2d29';cx.lineWidth=1;
      for(let i=1;i<4;i++){cx.beginPath();cx.moveTo(i*W/4,0);cx.lineTo(i*W/4,W);cx.moveTo(0,i*W/4);cx.lineTo(W,i*W/4);cx.stroke()}
      ['m','r','g','b'].forEach(k=>{if(k!==E.ch&&!E.P.curve[k])return;const L=curveLUT(E.P.curve[k]||[[0,0],[1,1]]);cx.strokeStyle=col[k];cx.globalAlpha=k===E.ch?1:.35;cx.lineWidth=k===E.ch?3:2;cx.beginPath();
        for(let i=0;i<256;i++){const y=L?L[i]:i/255;i?cx.lineTo(i/255*W,(1-y)*W):cx.moveTo(0,(1-y)*W)}cx.stroke()});
      cx.globalAlpha=1;pts().forEach(([x,y])=>{cx.fillStyle=col[E.ch];cx.beginPath();cx.arc(x*W,(1-y)*W,10,0,7);cx.fill()});chs.sync()}
    let drag=-1,lastT=0;
    const pos=e=>{const r=cv.getBoundingClientRect();return[clamp((e.clientX-r.left)/r.width,0,1),clamp(1-(e.clientY-r.top)/r.height,0,1)]};
    cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);const [x,y]=pos(e),P=clone(pts());
      let i=P.findIndex(q=>Math.hypot(q[0]-x,q[1]-y)<.06);const now=performance.now();
      if(i>=0&&now-lastT<320&&i>0&&i<P.length-1){P.splice(i,1);E.P.curve[E.ch]=P;drag=-1;draw();changed();return}
      lastT=now;if(i<0){P.push([x,y]);P.sort((a,b)=>a[0]-b[0]);i=P.findIndex(q=>q[0]===x&&q[1]===y)}
      E.P.curve[E.ch]=P;E.P.curveName='自訂';drag=i;draw();changed()});
    cv.addEventListener('pointermove',e=>{if(drag<0)return;const [x,y]=pos(e),P=E.P.curve[E.ch];const lo=drag>0?P[drag-1][0]+.01:0,hi=drag<P.length-1?P[drag+1][0]-.01:1;
      P[drag]=[drag===0?Math.min(x,hi):drag===P.length-1?Math.max(x,lo):clamp(x,lo,hi),y];draw();changed()});
    ['pointerup','pointercancel'].forEach(t=>cv.addEventListener(t,()=>drag=-1));
    draw()},
  hsl(p){
    if(!E.P.hsl)E.P.hsl=BANDS.map(()=>[0,0,0]);
    const sw=document.createElement('div');sw.className='swatches';
    sw.innerHTML=BANDS.map((b,i)=>`<button data-i="${i}" aria-label="${b.n}" aria-pressed="${i===E.hsl}" style="background:${b.c}"></button>`).join('');
    const ttl=document.createElement('p');ttl.className='note';
    const ss=[['色相',0],['飽和',1],['明度',2]].map(([n,k])=>slider(n,-100,100,1,()=>E.P.hsl[E.hsl][k],v=>{E.P.hsl[E.hsl][k]=v;changed()},sg));
    const sync=()=>{sw.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',i===E.hsl));ttl.textContent=`正在調整：${BANDS[E.hsl].n}色（黑白風格時就像黑白濾鏡的色彩混合）`;ss.forEach(s=>s.sync())};
    sw.onclick=e=>{const b=e.target.closest('button');if(!b)return;E.hsl=+b.dataset.i;sync();buzz()};
    add(p,sw,ttl,...ss,btnRow([['這個顏色歸零',()=>{E.P.hsl[E.hsl]=[0,0,0];sync();changed()}],['全部歸零',()=>{E.P.hsl=BANDS.map(()=>[0,0,0]);sync();changed()}]]));sync()},
  fx(p){
    const P=E.P;
    const r=document.createElement('div');r.className='row2';r.innerHTML='<span>顆粒</span>';
    r.appendChild(segment([['none','無'],['fine','細'],['coarse','粗'],['strong','粗+強']],()=>P.grain,v=>{P.grain=v;changed()}));
    add(p,r,
      slider('黑柔',0,100,1,()=>P.mist,v=>{P.mist=v;changed()}),
      slider('光暈',0,100,1,()=>P.glow,v=>{P.glow=v;changed()}),
      slider('暗角',0,100,1,()=>P.vig,v=>{P.vig=v;changed()}),
      note('黑柔：亮部向外暈開、整體反差變柔，像鏡頭前加黑柔濾鏡。光暈：只讓最亮的地方發光。'))},
  crop(p){
    const P=E.P,W=E.bmp.width,H=E.bmp.height;
    const ratios=[['free','自由'],['orig','原始'],['1:1','1:1'],['4:5','4:5'],['3:2','3:2'],['2:3','2:3'],['16:9','16:9'],['9:16','9:16']];
    const fit=v=>{P.ratio=v;if(v==='free')return;const r=v==='orig'?W/H:(([a,b])=>a/b)(v.split(':').map(Number));let w=1,h=W/(H*r);if(h>1){h=1;w=H*r/W}P.crop={x:(1-w)/2,y:(1-h)/2,w,h};changed();placeCrop()};
    add(p,segment(ratios,()=>P.ratio,fit),
      slider('旋轉',-150,150,1,()=>Math.round(P.rot*10),v=>{P.rot=v/10;changed(true)},v=>(v/10).toFixed(1)+'°'),
      slider('透視 X',-100,100,1,()=>P.px,v=>{P.px=v;changed(true)},sg),
      slider('透視 Y',-100,100,1,()=>P.py,v=>{P.py=v;changed(true)},sg),
      note('拍建築往上仰時用「透視 Y」把直線拉正，拍斜面牆用「透視 X」。拖曳框框四角調整裁切。'),
      btnRow([['全部重設',()=>{Object.assign(P,{crop:{x:0,y:0,w:1,h:1},ratio:'orig',rot:0,px:0,py:0});setTab('crop');changed(true)}]]))},
  frame(p){
    const P=E.P,m=E.rec.meta||{};
    add(p,segment([['none','無'],['white','白邊'],['black','黑邊'],['info','資訊框'],['polaroid','拍立得']],()=>P.frame,v=>{P.frame=v;changed()}),
      slider('邊框寬度',1,12,.5,()=>P.border,v=>{P.border=v;changed()},v=>v+'%',4),
      note('資訊框會帶入：'+([m.make,m.model].filter(Boolean).join(' ')||'機型')+' · '+(paramsLine(m)||'沒有讀到拍攝參數')+' · '+(dateLine(m)||'沒有日期')))}
};
/* 裁切框拖曳 */
function placeCrop(){const b=$('#cropbox'),r=imgRect(),c=E.P.crop;b.style.left=r.x+c.x*r.w+'px';b.style.top=r.y+c.y*r.h+'px';b.style.width=c.w*r.w+'px';b.style.height=c.h*r.h+'px'}
(()=>{const box=$('#cropbox');let st=null;
  box.addEventListener('pointerdown',e=>{e.stopPropagation();box.setPointerCapture(e.pointerId);st={h:e.target.dataset.h||'move',x:e.clientX,y:e.clientY,c:clone(E.P.crop)}});
  box.addEventListener('pointermove',e=>{if(!st)return;const r=imgRect(),dx=(e.clientX-st.x)/r.w,dy=(e.clientY-st.y)/r.h,c=st.c,P=E.P,min=.08;let n;
    if(st.h==='move')n={x:clamp(c.x+dx,0,1-c.w),y:clamp(c.y+dy,0,1-c.h),w:c.w,h:c.h};
    else{const L=st.h.includes('w'),T=st.h.includes('n');let ax=L?c.x+c.w:c.x,ay=T?c.y+c.h:c.y,bx=clamp((L?c.x:c.x+c.w)+dx,0,1),by=clamp((T?c.y:c.y+c.h)+dy,0,1);
      let w=Math.max(min,Math.abs(bx-ax)),h=Math.max(min,Math.abs(by-ay));
      if(P.ratio!=='free'){const W=E.bmp.width,H=E.bmp.height,rr=P.ratio==='orig'?W/H:(([a,b])=>a/b)(P.ratio.split(':').map(Number));const hh=w*W/(rr*H);if(hh<=h||true){h=hh}const lim=L?ax:1-ax,limY=T?ay:1-ay;if(w>lim){w=lim;h=w*W/(rr*H)}if(h>limY){h=limY;w=h*rr*H/W}}
      n={x:L?ax-w:ax,y:T?ay-h:ay,w,h}}
    P.crop=n;placeCrop();E.dirty=true});
  ['pointerup','pointercancel'].forEach(t=>box.addEventListener(t,()=>{if(st){st=null;changed()}}))})();

/* ---------- 12 輸出 ---------- */
$('#bExport').addEventListener('click',()=>{
  const r=E.rec,isV=r.type==='video';
  $('#xMainT').textContent=isV?'下載影片':S.fmt==='png'?'下載 PNG（無損）':'下載 JPG（直出）';
  $('#xMainS').textContent=isV?`${(r.ext||'mp4').toUpperCase()} · ${Math.round(r.dur||0)} 秒`:'套用風格、調整與外框。尺寸：'+(S.size==='orig'?'原始':'長邊 2048');
  $('#xAlt').hidden=isV;$('#xOrig').hidden=isV;$('#xAltT').textContent=S.fmt==='png'?'下載 JPG':'下載 PNG（無損）';
  $('#xShare').hidden=!(navigator.canShare&&navigator.share);$('#xMsg').textContent='';$('#xDel').dataset.arm='';$('#xDelS').textContent='從這個網頁的相簿移除。';
  openSheet('expSheet')});
async function renderFull(rec,orig){
  const bmp=await createImageBitmap(rec.blob),W=bmp.width,H=bmp.height,max=S.size==='orig'?4096:2048;
  let c;
  if(orig){const s=Math.min(1,max/Math.max(W,H));c=canvas(Math.round(W*s),Math.round(H*s));c.getContext('2d').drawImage(bmp,0,0,c.width,c.height)}
  else{const G=geom(bmp,W,H,rec.P,max,false),O=proc(G.data,G.width,G.height,rec.P,(Math.random()*1e6)|0);c=canvas(G.width,G.height);c.getContext('2d').putImageData(new ImageData(O,G.width,G.height),0,0);c=frameIt(c,rec.P,rec.meta)}
  bmp.close&&bmp.close();return c}
async function exportRec(rec,kind){
  if(rec.type==='video')return saveFile(rec.blob,`GR_${rec.kind==='縮時'?'TL':'MOV'}_${stamp(rec.t)}.${rec.ext||'mp4'}`);
  if(E.rec===rec&&E.dirty)await commitEdit();
  busy(true,'沖洗中…');await sleep(30);
  try{const c=await renderFull(rec,kind==='orig'),png=kind==='png',blob=await toBlob(c,png?'image/png':'image/jpeg',S.q/100);
    busy(false);return saveFile(blob,`GR_${stamp(rec.t)}_${kind==='orig'?'original':(rec.P.sid||rec.P.f)}.${png?'png':'jpg'}`)}
  catch(e){busy(false);toast('輸出失敗，可能照片太大，試試設定裡的「長邊 2048」',3500)}}
$('#xMain').addEventListener('click',()=>exportRec(E.rec,E.rec.type==='video'?'video':S.fmt));
$('#xAlt').addEventListener('click',()=>exportRec(E.rec,S.fmt==='png'?'jpg':'png'));
$('#xOrig').addEventListener('click',()=>exportRec(E.rec,'orig'));
$('#xShare').addEventListener('click',async()=>{
  const r=E.rec;busy(true,'準備分享…');
  try{let blob,name;if(r.type==='video'){blob=r.blob;name=`GR_${stamp(r.t)}.${r.ext||'mp4'}`}else{const c=await renderFull(r,false);blob=await toBlob(c,'image/jpeg',S.q/100);name=`GR_${stamp(r.t)}.jpg`}
    const f=new File([blob],name,{type:blob.type});busy(false);
    if(navigator.canShare({files:[f]}))await navigator.share({files:[f]});else $('#xMsg').textContent='這個瀏覽器不能分享檔案，請改用下載。'}
  catch(e){busy(false);if(e&&e.name!=='AbortError')$('#xMsg').textContent='這裡不能分享（Claude 的預覽會擋），放到自己的網址就能用。'}});
$('#xDel').addEventListener('click',async()=>{
  const b=$('#xDel');if(!b.dataset.arm){b.dataset.arm=1;$('#xDelS').textContent='再按一次確定刪除，無法復原。';return}
  const id=E.rec.id;await DB.del(id);PHOTOS=PHOTOS.filter(p=>p.id!==id);E.dirty=false;E.rec=null;updLibThumb();closeSheets();go('lib');toast('已刪除')});

/* 設定 */
function syncSettings(){
  const segs=[['#segFmt','fmt'],['#segSize','size'],['#segTl','tl']];
  segs.forEach(([s,k])=>$$(s+' button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===String(S[k]))));
  $('#sQ').value=S.q;$('#oQ').textContent=S.q;$('#cHaptic').checked=S.haptic;$('#cDbl').checked=S.dbl;$('#cAuto').checked=S.auto}
[['#segFmt','fmt',v=>v],['#segSize','size',v=>v],['#segTl','tl',Number]].forEach(([s,k,f])=>$(s).addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;S[k]=f(b.dataset.v);saveS();syncSettings()}));
$('#sQ').addEventListener('input',e=>{S.q=+e.target.value;$('#oQ').textContent=S.q;saveS()});
$('#cHaptic').addEventListener('change',e=>{S.haptic=e.target.checked;saveS();buzz()});
$('#cDbl').addEventListener('change',e=>{S.dbl=e.target.checked;saveS()});
$('#cAuto').addEventListener('change',e=>{S.auto=e.target.checked;saveS()});
/* 鍵盤 */
document.addEventListener('keydown',e=>{
  if(e.target.matches('input,textarea'))return;
  if(e.key==='Escape'){closeSheets();$('#fmenu').hidden=true;return}
  if(screen!=='cam')return;
  if(e.key==='ArrowRight')stepStyle(1);else if(e.key==='ArrowLeft')stepStyle(-1);
  else if(e.key===' '||e.key==='Enter'&&e.target===document.body){e.preventDefault();$('#shoot').click()}});

/* ---------- 13 啟動 ---------- */
(async()=>{
  if(!styles().some(s=>s.id===S.style))S.style='hicon';
  buildLiveP();buildDial();applyRot();updInfo();
  sample.onload=()=>{camDirty=true;updInfo();stripThumbs();markStrip($('#fstrip'),S.style,true)};
  setTimeout(()=>flashName('左右滑動畫面換風格'),600);
  sample.src='sample.jpg';loopStart();
  await DB.open();PHOTOS=(await DB.all()).sort((a,b)=>b.t-a.t);updLibThumb();
  const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
  if(location.hash==='#shoot'||standalone||S.auto)startCam();
})();
}
