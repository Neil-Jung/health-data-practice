(function(){
"use strict";
const META=JSON.parse(document.getElementById('meta').textContent);
const $=id=>document.getElementById(id);
const RM=window.matchMedia('(prefers-reduced-motion: reduce)');
const ITEMS=['라면주3회이상','음료수주3회이상','패스트푸드주3회이상','아침거의안먹음','운동거의안함','잠6시간이내','게임2시간이상_예','살쪘다고생각','비만','혈압높음','식단조절','여학생'];
const IT=Object.fromEntries(ITEMS.map((n,i)=>[n,i]));
const fmtN=v=>Math.round(v).toLocaleString('ko-KR');
const f=(v,d)=>{let s=(+v).toFixed(d);if(/^-0\.?0*$/.test(s))s=s.slice(1);return s.replace(/^-/,'−')};
const pct=(v,d=1)=>f(v*100,d)+'%';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

/* ================= data ================= */
const csvText=document.getElementById('csv').textContent.replace(/^﻿/,'').replace(/\r/g,'').trim();
const LINES=csvText.split('\n');
const HEADER=LINES[0].split(',');
const N=LINES.length-1;
const COL={};HEADER.forEach((h,j)=>COL[h]=j);
const RAW=new Array(N);
const H=new Float64Array(N),W=new Float64Array(N),BMI=new Float64Array(N),SBP=new Float64Array(N),DBP=new Float64Array(N);
const FEM=new Uint8Array(N),MASK=new Uint16Array(N);
const BIN=ITEMS.map(()=>new Uint8Array(N));
for(let i=0;i<N;i++){
  const r=LINES[i+1].split(',');RAW[i]=r;
  H[i]=+r[COL['키']];W[i]=+r[COL['몸무게']];BMI[i]=+r[COL['BMI']];SBP[i]=+r[COL['수축기혈압']];DBP[i]=+r[COL['이완기혈압']];
  FEM[i]=r[COL['성별']]==='여'?1:0;
  let m=0;for(let k=0;k<ITEMS.length;k++){const v=+r[COL[ITEMS[k]]];BIN[k][i]=v;if(v)m|=1<<k}MASK[i]=m;
}
const range=n=>{const a=new Int32Array(n);for(let i=0;i<n;i++)a[i]=i;return a};
const ALL=range(N);
const sel=(idx,fn)=>{const o=[];for(const i of idx)if(fn(i))o.push(i);return Int32Array.from(o)};
const MALE=sel(ALL,i=>!FEM[i]),FEMALE=sel(ALL,i=>FEM[i]);
let seed=12345;const rnd=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const JY=new Float32Array(N),JX=new Float32Array(N);for(let i=0;i<N;i++){JY[i]=(rnd()-.5)*.9;JX[i]=(rnd()-.5)*.1}

/* ================= stats ================= */
function mean(a,idx){let s=0;for(const i of idx)s+=a[i];return s/idx.length}
function sdS(a,idx){const m=mean(a,idx);let s=0;for(const i of idx)s+=(a[i]-m)**2;return Math.sqrt(s/(idx.length-1))}
function linreg(x,y,idx){const n=idx.length;let mx=0,my=0;for(const i of idx){mx+=x[i];my+=y[i]}mx/=n;my/=n;let sxx=0,sxy=0,syy=0;for(const i of idx){const dx=x[i]-mx,dy=y[i]-my;sxx+=dx*dx;sxy+=dx*dy;syy+=dy*dy}const a=sxy/sxx,r=sxy/Math.sqrt(sxx*syy);return{a,b:my-a*mx,r,r2:r*r,n}}
function rate(k,idx){let s=0;const b=BIN[k];for(const i of idx)s+=b[i];return idx.length?s/idx.length:0}
const START=[[-0.5,-1.0],[-0.3,0.6],[2.0,0.8]];
const DEFSTART={2:[[-0.5,-0.6],[1.5,0.8]],3:START,4:[[-0.5,-1.0],[-0.3,0.6],[2.0,0.8],[0.3,1.8]],5:[[-0.5,-1.0],[-0.3,0.6],[2.0,0.8],[0.3,1.8],[0.8,-0.6]]};
function assign(zx,zy,c){const m=zx.length,k=c.length,lab=new Uint8Array(m),sizes=new Array(k).fill(0),sx=new Array(k).fill(0),sy=new Array(k).fill(0);let sse=0;
  for(let j=0;j<m;j++){let best=0,bd=Infinity;for(let q=0;q<k;q++){const d=(zx[j]-c[q][0])**2+(zy[j]-c[q][1])**2;if(d<bd){bd=d;best=q}}lab[j]=best;sizes[best]++;sx[best]+=zx[j];sy[best]+=zy[j];sse+=bd}
  return{c:c.map(p=>p.slice()),lab,sizes,sse,sx,sy}}
function kmeansZ(zx,zy,start){let c=start.map(p=>p.slice());const states=[];
  for(let it=0;it<200;it++){const st=assign(zx,zy,c);states.push(st);
    const nc=c.map((p,k)=>st.sizes[k]?[st.sx[k]/st.sizes[k],st.sy[k]/st.sizes[k]]:p.slice());
    if(nc.every((p,k)=>p[0]===c[k][0]&&p[1]===c[k][1]))break;c=nc}
  return{states,final:states[states.length-1],moves:states.length-1}}
function kmeansFixed(idx,start){const m=idx.length,mb=mean(BMI,idx),sb=sdS(BMI,idx),ms=mean(SBP,idx),ss=sdS(SBP,idx);
  const zx=new Float64Array(m),zy=new Float64Array(m);for(let j=0;j<m;j++){zx[j]=(BMI[idx[j]]-mb)/sb;zy[j]=(SBP[idx[j]]-ms)/ss}
  const r=kmeansZ(zx,zy,start);return Object.assign(r,{idx,mb,sb,ms,ss,zx,zy,toReal:p=>[p[0]*sb+mb,p[1]*ss+ms],toZ:p=>[(p[0]-mb)/sb,(p[1]-ms)/ss]})}
function kmeansPP(zx,zy,k,sd){let s=sd;const r=()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
  const m=zx.length,c=[];let j0=Math.floor(r()*m);c.push([zx[j0],zy[j0]]);const d=new Float64Array(m).fill(Infinity);
  while(c.length<k){const cc=c[c.length-1];let tot=0;for(let j=0;j<m;j++){const v=(zx[j]-cc[0])**2+(zy[j]-cc[1])**2;if(v<d[j])d[j]=v;tot+=d[j]}let t=r()*tot,j=0;for(;j<m-1;j++){t-=d[j];if(t<=0)break}c.push([zx[j],zy[j]])}
  return kmeansZ(zx,zy,c).final.sse}
function supersetSums(idx){const f=new Float64Array(4096);for(const i of idx)f[MASK[i]]++;for(let b=0;b<12;b++){const bit=1<<b;for(let m=0;m<4096;m++)if(!(m&bit))f[m]+=f[m|bit]}return f}
function mineRules(idx,opt={}){const Nn=idx.length,F=supersetSums(idx);const act=[];for(let k=0;k<12;k++){const c=F[1<<k];if(c>0&&c<Nn)act.push(k)}
  const ants=[];for(let a=0;a<act.length;a++){ants.push([act[a]]);for(let b=a+1;b<act.length;b++)ants.push([act[a],act[b]])}
  const out=[];for(const A of ants){const am=A.reduce((m,k)=>m|1<<k,0),nA=F[am];if(!nA)continue;
    for(const B of act){if(A.includes(B))continue;const nAB=F[am|1<<B];if(!nAB)continue;const s=nAB/Nn,c=nAB/nA,l=c/(F[1<<B]/Nn);if(s<(opt.minS||0)||c<(opt.minC||0))continue;out.push({A,B,nA,nAB,nB:F[1<<B],s,c,l})}}
  return out}
function quantile7(sorted,q){const h=(sorted.length-1)*q,lo=Math.floor(h);return sorted[lo]+(h-lo)*((sorted[lo+1]??sorted[lo])-sorted[lo])}
function lowerBound(a,v){let lo=0,hi=a.length;while(lo<hi){const m=(lo+hi)>>1;if(a[m]<v)lo=m+1;else hi=m}return lo}
function upperBound(a,v){let lo=0,hi=a.length;while(lo<hi){const m=(lo+hi)>>1;if(a[m]<=v)lo=m+1;else hi=m}return lo}
function tween(dur,fn,done){if(RM.matches||dur<=0){fn(1);done&&done();return}const t0=performance.now();const st=now=>{let t=Math.min(1,(now-t0)/dur);const e=t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;fn(e);if(t<1)requestAnimationFrame(st);else done&&done()};requestAnimationFrame(st)}

/* ================= core results ================= */
const REG={all:linreg(W,SBP,ALL),m:linreg(W,SBP,MALE),f:linreg(W,SBP,FEMALE),hw:linreg(H,W,ALL)};
const GIDX={all:ALL,m:MALE,f:FEMALE};
const KM=kmeansFixed(ALL,START);
const LAB=new Uint8Array(N);KM.final.lab.forEach((v,j)=>LAB[KM.idx[j]]=v);
const CL=[0,1,2].map(k=>sel(ALL,i=>LAB[i]===k));
const CNAME=['마른 편 · 혈압 낮음','보통 체격 · 혈압 보통','비만 · 혈압 높은 편'];
const GROUPS=[{key:'all',lab:'전체',idx:ALL},{key:'c0',lab:'군집1',idx:CL[0]},{key:'c1',lab:'군집2',idx:CL[1]},{key:'c2',lab:'군집3',idx:CL[2]},{key:'m',lab:'남학생',idx:MALE},{key:'f',lab:'여학생',idx:FEMALE}];
const RULES_ALL=mineRules(ALL);
const F_ALL=supersetSums(ALL);
const findRule=(rules,A,B)=>rules.find(r=>r.B===IT[B]&&r.A.length===A.length&&A.every(a=>r.A.includes(IT[a])));
const EX=[[['라면주3회이상'],'패스트푸드주3회이상'],[['비만'],'살쪘다고생각'],[['살쪘다고생각','여학생'],'식단조절']];
const ruleName=r=>r.A.map(k=>ITEMS[k]).join(' & ')+' → '+ITEMS[r.B];
const ruleHTML=r=>'<span class="rule">'+r.A.map(k=>esc(ITEMS[k])).join(' <span class="arrow">&amp;</span> ')+'<span class="arrow">→</span>'+esc(ITEMS[r.B])+'</span>';
function withinRule(idx,A,B){let nA=0,nAB=0,nB=0;const a=A.map(k=>BIN[IT[k]]),b=BIN[IT[B]];for(const i of idx){nB+=b[i];if(a.every(x=>x[i])){nA++;nAB+=b[i]}}const c=nAB/nA;return{nA,nAB,c,l:c/(nB/idx.length)}}
const NONOB=sel(ALL,i=>{const v=RAW[i][COL['비만판정']];return v==='정상'||v==='저체중'});
const INS={n:NONOB.length,think:rate(IT['살쪘다고생각'],NONOB),m:rate(IT['살쪘다고생각'],sel(NONOB,i=>!FEM[i])),f:rate(IT['살쪘다고생각'],sel(NONOB,i=>FEM[i])),diet:rate(IT['식단조절'],sel(NONOB,i=>BIN[IT['살쪘다고생각']][i]))};

/* ================= colors / plot ================= */
let TOK={};
function readTokens(){const cs=getComputedStyle(document.documentElement);['ink','ink-2','grid','edge','reg','clu','asc','c1','c2','c3','c4','c5','pt','faded','surface','red','pt-alpha','hm','pos','neg','mid','seq0','seq1'].forEach(k=>TOK[k]=cs.getPropertyValue('--'+k).trim());TOK.alpha=parseFloat(TOK['pt-alpha'])||.2}
readTokens();
const SPR=new Map();
function shapePath(x,o,r,shape){x.beginPath();
  if(shape===1)x.arc(o[0],o[1],r,0,Math.PI*2);
  else if(shape===2)x.rect(o[0]-r*.88,o[1]-r*.88,r*1.76,r*1.76);
  else if(shape===3){x.moveTo(o[0],o[1]-r*1.1);x.lineTo(o[0]+r*1.05,o[1]+r*.75);x.lineTo(o[0]-r*1.05,o[1]+r*.75);x.closePath()}
  else if(shape===4){x.moveTo(o[0],o[1]-r*1.15);x.lineTo(o[0]+r*1.15,o[1]);x.lineTo(o[0],o[1]+r*1.15);x.lineTo(o[0]-r*1.15,o[1]);x.closePath()}
  else{const a=r*.38,b=r*1.05;x.moveTo(o[0]-a,o[1]-b);x.lineTo(o[0]+a,o[1]-b);x.lineTo(o[0]+a,o[1]-a);x.lineTo(o[0]+b,o[1]-a);x.lineTo(o[0]+b,o[1]+a);x.lineTo(o[0]+a,o[1]+a);x.lineTo(o[0]+a,o[1]+b);x.lineTo(o[0]-a,o[1]+b);x.lineTo(o[0]-a,o[1]+a);x.lineTo(o[0]-b,o[1]+a);x.lineTo(o[0]-b,o[1]-a);x.lineTo(o[0]-a,o[1]-a);x.closePath()}}
function sprite(color,shape,size){const dpr=Math.min(window.devicePixelRatio||1,2.5);const key=color+shape+size+dpr;let s=SPR.get(key);if(s)return s;
  const px=Math.ceil(size*dpr*1.3)+2;const c=document.createElement('canvas');c.width=c.height=px;const x=c.getContext('2d');x.fillStyle=color;shapePath(x,[px/2,px/2],size*dpr/2,shape);x.fill();s={c,h:px/2};SPR.set(key,s);return s}
const PLOTS=[];
class Plot{
  constructor(cv,o){this.c=cv;this.o=o;this.ctx=cv.getContext('2d');this.base=document.createElement('canvas');this.prev=document.createElement('canvas');this.fade=1;this.raf=0;this.paint=null;this.overlay=null;this.dirty=true;PLOTS.push(this);
    this.m=Object.assign({l:46,r:14,t:26,b:42},o.m||{});new ResizeObserver(()=>this.resize()).observe(cv.parentElement);this.resize()}
  resize(){const w=Math.max(220,Math.floor(this.c.clientWidth||this.c.parentElement.clientWidth));const h=Math.round(Math.max(this.o.minH||240,Math.min(w*(this.o.aspect||.66),this.o.maxH||440)));const dpr=Math.min(window.devicePixelRatio||1,2.5);
    if(w===this.w&&h===this.h&&dpr===this.dpr)return;this.w=w;this.h=h;this.dpr=dpr;this.c.style.height=h+'px';for(const k of [this.c,this.base,this.prev]){k.width=Math.round(w*dpr);k.height=Math.round(h*dpr)}this.dirty=true;this.fade=1;this.request()}
  sx(v){const[a,b]=this.o.x;return this.m.l+(v-a)/(b-a)*(this.w-this.m.l-this.m.r)}
  sy(v){const[a,b]=this.o.y;return this.h-this.m.b-(v-a)/(b-a)*(this.h-this.m.t-this.m.b)}
  ix(px){const[a,b]=this.o.x;return a+(px-this.m.l)/(this.w-this.m.l-this.m.r)*(b-a)}
  iy(py){const[a,b]=this.o.y;return a+(this.h-this.m.b-py)/(this.h-this.m.t-this.m.b)*(b-a)}
  setPaint(fn,fade){if(fade&&!RM.matches&&this.paint){const t=this.prev;this.prev=this.base;this.base=t;this.paint=fn;this.drawBase();this.fade=0;const t0=performance.now();const step=()=>{this.fade=Math.min(1,(performance.now()-t0)/320);this.render();if(this.fade<1)requestAnimationFrame(step)};requestAnimationFrame(step)}else{this.paint=fn;this.dirty=true;this.request()}}
  drawBase(){const x=this.base.getContext('2d');x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,this.base.width,this.base.height);if(this.paint){x.save();x.beginPath();x.rect(this.m.l*this.dpr,this.m.t*this.dpr,(this.w-this.m.l-this.m.r)*this.dpr,(this.h-this.m.t-this.m.b)*this.dpr);x.clip();this.paint(x,this);x.restore()}this.dirty=false}
  request(){if(this.raf)return;this.raf=requestAnimationFrame(()=>{this.raf=0;this.render()})}
  axes(x){const o=this.o,Wd=this.w,Hh=this.h,m=this.m;x.font='12px "IBM Plex Sans KR",sans-serif';x.lineWidth=1;
    x.strokeStyle=TOK.grid;x.fillStyle=TOK['ink-2'];x.textAlign='center';x.textBaseline='top';
    for(const t of o.xt){const X=Math.round(this.sx(t))+.5;x.beginPath();x.moveTo(X,m.t);x.lineTo(X,Hh-m.b);x.stroke();x.fillText(t,X,Hh-m.b+6)}
    x.textAlign='right';x.textBaseline='middle';
    for(const t of o.yt){const Y=Math.round(this.sy(t))+.5;x.beginPath();x.moveTo(m.l,Y);x.lineTo(Wd-m.r,Y);x.stroke();x.fillText(t,m.l-6,Y)}
    x.strokeStyle=TOK.edge;x.lineWidth=1.5;x.beginPath();x.moveTo(m.l+.5,m.t);x.lineTo(m.l+.5,Hh-m.b+.5);x.lineTo(Wd-m.r,Hh-m.b+.5);x.stroke();
    x.fillStyle=TOK['ink-2'];x.textAlign='right';x.textBaseline='bottom';x.fillText(o.xl+' →',Wd-m.r,Hh-4);
    x.textAlign='left';x.textBaseline='top';x.fillText('↑ '+o.yl,4,2)}
  render(){if(!this.w)return;if(this.dirty)this.drawBase();const x=this.ctx;x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,this.c.width,this.c.height);x.setTransform(this.dpr,0,0,this.dpr,0,0);this.axes(x);x.setTransform(1,0,0,1,0,0);
    if(this.fade<1){x.globalAlpha=1-this.fade;x.drawImage(this.prev,0,0);x.globalAlpha=this.fade;x.drawImage(this.base,0,0);x.globalAlpha=1}else x.drawImage(this.base,0,0);
    x.setTransform(this.dpr,0,0,this.dpr,0,0);if(this.overlay){x.save();x.beginPath();x.rect(this.m.l,0,this.w-this.m.l-this.m.r+2,this.h-this.m.b);x.clip();this.overlay(x,this);x.restore()}}
}
function paintPoints(x,p,idx,xs,ys,jx,jy,styleFn){const d=p.dpr;let lastKey='',spr=null;
  for(const i of idx){const st=styleFn(i);if(!st)continue;const key=st[0]+st[1]+st[2]+'|'+st[3];if(key!==lastKey){spr=sprite(st[0],st[1],st[2]);lastKey=key;x.globalAlpha=st[3]}
    x.drawImage(spr.c,Math.round(p.sx(xs[i]+(jx?jx[i]:0))*d-spr.h),Math.round(p.sy(ys[i]+(jy?jy[i]:0))*d-spr.h))}x.globalAlpha=1}
const CCOL=k=>TOK['c'+(k+1)];
function centerMark(x,X,Y,k,opt={}){const r=opt.r||9;x.lineWidth=4;x.strokeStyle=TOK.surface;shapePath(x,[X,Y],r,k+1);x.stroke();x.fillStyle=CCOL(k);x.fill();x.lineWidth=opt.sel?3:1.6;x.strokeStyle=TOK.ink;x.stroke();
  if(opt.sel){x.setLineDash([3,3]);x.beginPath();x.arc(X,Y,r+7,0,Math.PI*2);x.stroke();x.setLineDash([])}
  x.fillStyle=TOK.ink;x.font='700 12px "IBM Plex Sans KR",sans-serif';x.textAlign='left';x.textBaseline='middle';const t=String(k+1);x.lineWidth=3;x.strokeStyle=TOK.surface;x.strokeText(t,X+r+4,Y);x.fillText(t,X+r+4,Y)}
function haloLine(x,p,a,b,color,w,dash){x.setLineDash([]);x.strokeStyle=TOK.surface;x.lineWidth=w+4;x.beginPath();x.moveTo(p.sx(p.o.x[0]),p.sy(a*p.o.x[0]+b));x.lineTo(p.sx(p.o.x[1]),p.sy(a*p.o.x[1]+b));x.stroke();if(dash)x.setLineDash(dash);x.strokeStyle=color;x.lineWidth=w;x.stroke();x.setLineDash([])}

/* ================= 1 · 2 ================= */
const S=META.source,STEPS=META.steps;
$('srcName').textContent=S.name;$('srcFile').textContent=S.file;$('srcUrl').href=S.url;$('srcUpd').textContent=S.updated;$('srcLic').textContent=S.license;
$('srcSize').textContent=fmtN(STEPS[0].rows)+'행 × '+STEPS[0].cols+'열 (전체 학년)';
let RAWCOUNT={blank:0,bad:0,badRows:0};
(function(){const cols=META.raw_cols,ix=n=>cols.indexOf(n);const iw=ix('몸무게'),is=ix('수축기혈압'),id=ix('이완기혈압'),ih=ix('키');
  let h='<thead><tr><th class="rowno">#</th>'+cols.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>';
  META.raw_sample.forEach((r,ri)=>{const bad=new Set();if(r[iw]!=null&&r[iw]<30)bad.add(iw);if(r[ih]!=null&&r[ih]<130)bad.add(ih);if(r[is]!=null&&(r[is]<70||r[is]>200))bad.add(is);if(r[id]!=null&&r[id]<30)bad.add(id);if(r[is]!=null&&r[id]!=null&&r[id]>=r[is]){bad.add(is);bad.add(id)}
    RAWCOUNT.bad+=bad.size;if(bad.size)RAWCOUNT.badRows++;
    h+='<tr class="'+(bad.size?'hasbad':'nobad')+'"><td class="rowno">'+(ri+1)+'</td>'+r.map((v,j)=>{if(v===null||v===''){RAWCOUNT.blank++;return'<td class="blank"></td>'}const t=typeof v==='number'&&Number.isInteger(v)?String(v):esc(v);return'<td class="'+(bad.has(j)?'bad':'')+(typeof v==='number'?' n':'')+'">'+t+'</td>'}).join('')+'</tr>'});
  $('rawTable').innerHTML=h+'</tbody>'})();
function rawFilter(fk){const t=$('rawTable');t.classList.toggle('f-blank',fk==='blank');t.classList.toggle('f-bad',fk==='bad');
  $('rawSeg').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.f===fk));
  $('rawCount').innerHTML=fk==='blank'?'빈칸 <b class="num">'+fmtN(RAWCOUNT.blank)+'</b>개':fk==='bad'?'이상한 값 <b class="num">'+RAWCOUNT.bad+'</b>개 · '+RAWCOUNT.badRows+'행':META.raw_sample.length+'행 × '+META.raw_cols.length+'열'}
$('rawSeg').addEventListener('click',e=>{const b=e.target.closest('button');if(b)rawFilter(b.dataset.f)});rawFilter('');
(function(){const br=META.blank_rate;const R=[['비만 학생만 측정','var(--c3)',k=>/허리둘레|혈당|콜레스테롤|지방|효소/.test(k)],['여학생만 측정','var(--c4)',k=>k==='혈색소'],['맨눈·교정 시력 중 한쪽만','var(--c1)',k=>/^시력/.test(k)],['고른 보기만 값(빈칸 = 고르지 않음)','var(--c2)',k=>/다이어트경험/.test(k)]];
  const why=k=>R.find(r=>r[2](k));
  const full=Object.keys(br).filter(k=>br[k]>=1),mid=Object.keys(br).filter(k=>br[k]>=.1&&br[k]<1).sort((a,b)=>br[b]-br[a]);
  $('g1n').textContent=fmtN(STEPS[1].rows);
  $('blankBars').innerHTML=mid.map(k=>{const w=why(k);return'<li style="--rc:'+(w?w[1]:'var(--ink-2)')+'"><span>'+(w?'<i class="rk"></i>':'')+esc(k)+'</span><span class="t"><span class="f" style="width:'+(br[k]*100)+'%"></span></span><span class="v">'+pct(br[k],0)+'</span></li>'}).join('');
  $('blankWhy').innerHTML=R.map(r=>'<li style="--rc:'+r[1]+'"><i class="rk"></i>'+r[0]+'</li>').join('')+'<li><b>100% 빈칸 '+full.length+'개</b>: 고1에게 묻지 않은 문항</li>';
  $('blankRest').textContent='모두 비어 있는 칸 '+full.length+'개: '+full.join(', ')+'. 나머지 '+Object.keys(br).filter(k=>br[k]<.1).length+'개 칸은 빈칸 10% 미만.'})();

/* ================= 3 preprocessing ================= */
const KEEP=['성별','키','몸무게','체질량지수','수축기혈압','이완기혈압','라면','음료수','패스트푸드','아침식사','하루30분이상운동','하루수면량','2시간이상게임','자아신체상체형','다이어트경험_답변2','다이어트경험_답변4'];
const CGROUPS=[
 ['남긴 속성','주제의 세 부분(몸 상태 · 생활 습관 · 체형 생각과 행동)과 비교용 성별',KEEP,'keep','주제'],
 ['학교·개인을 알아볼 수 있는 정보와 날짜','주제와 상관없고, 학생을 알아볼 수 있는 개인정보예요',['학년도','학교ID','도시규모','시도','학교급','공학여부','학년','반','순번','생년월일','건강검진일','구강검진일'],'off','주제와 무관'],
 ['고1에서 대부분 또는 모두 비어 있는 속성','혈당·콜레스테롤처럼 주제와 관련 있어도, 고1은 대부분 빈칸이에요',['시력_나안_좌','시력_나안_우','시력_교정_좌','시력_교정_우','식전혈당','총콜레스테롤','고밀도지단백콜레스테롤(HDL)','중성지방(TG)','저밀도지단백콜레스테롤(LDL)','간세포효소(AST)','간세포효소(ALT)','혈색소','허리둘레','기타','다이어트경험_답변1','다이어트경험_답변3','주3회이상운동','하루TV시청2시간이상','현금갈취','신체접촉','가족지지','체벌경험','가족흡연','가족음주','무기력감','수업태도교정','과잉행동','주의력산만'],'blank','빈칸이 많음'],
 ['민감한 설문 문항','주제와 상관없고, 수업에서 다루기 민감해요 (폭력·가정·고민 상담 등)',['음란물채팅','괴롭힘따돌림','폭력위협','가출생각','가정문제걱정','고민상담대상','상담희망','흡연음주전문가상담희망','성문제전문가상담희망','진로고민','고민상담요청'],'off','주제와 무관'],
 ['주제와 거리가 먼 검진 항목','눈·귀·소변·결핵·치아 등: 몸무게나 혈압과 상관없는 검진이에요',['척추','안질환','청력_좌','청력_우','귓병','콧병','목병','피부병','요단백','요잠혈','결핵흉부방사선검사','건강검진종합소견','충치치아_유무','충치치아_개수_상','충치치아_개수_하','충치발생위험치아_유무','충치발생위험치아_개수_상','충치발생위험치아_개수_하','결손치아(영구치아)_유무','결손치아(영구치아)__개수_상','결손치아(영구치아)__개수_하','구내염및연조직질환','부정교합','구강위생상태','그밖의치아상태','치주질환(잇몸병)_유무','치주질환_종류','턱관절이상','치아마모증','제3대구치(사랑니)','구강검진종합소견'],'off','주제와 무관'],
 ['주제에는 맞지만 이번엔 뺀 식습관','분석을 간단하게 하려고 뺐어요. 원본 파일에서 다시 넣어 직접 분석해 보세요',['육류','우유유제품','과일','채소김치제외'],'fit','주제에 맞음 · 확장 활동'],
 ['주제와 거리가 먼 생활 습관','위생·안전 습관이에요',['손씻기','양치질','안전벨트착용','안전장비착용','외상치료경험'],'off','주제와 무관'],
 ['조사 설계용 값(가중치 등)','전국 값을 추정할 때 쓰는 값이라 이번엔 안 써요',['최종가중치','층화변수','집락변수'],'off','분석용 아님']];
const BADROWS=META.bad_rows;
const IQRMAP={'키':H,'몸무게':W,'수축기혈압':SBP,'이완기혈압':DBP},IQRVALS={},IQRSORT={},IQRQ={};
for(const k in IQRMAP){const a=Array.from(IQRMAP[k]);for(const b of BADROWS)a.push(b[k]);IQRVALS[k]=a;const s=Float64Array.from(a).sort();IQRSORT[k]=s;IQRQ[k]={q1:quantile7(s,.25),q3:quantile7(s,.75)}}
const badHit=(k,b)=>{const v=b[k];return(k==='몸무게'&&v<30)||(k==='키'&&v<130)||(k==='수축기혈압'&&(v<70||v>200||b['이완기혈압']>=v))||(k==='이완기혈압'&&(v<30||v>=b['수축기혈압']))};
function iqrCompute(k,mult){const s=IQRSORT[k],q=IQRQ[k],r=q.q3-q.q1,lo=q.q1-mult*r,hi=q.q3+mult*r;return{q1:q.q1,q3:q.q3,lo,hi,outside:lowerBound(s,lo)+(s.length-upperBound(s,hi)),fixed:BADROWS.filter(b=>badHit(k,b)).length}}
const PPLAB=['원본','① 고1','② 속성','③ 결측치','④ 이상치','⑤ 새 속성'];
const ITEMRULES=[['라면주3회이상','라면 「3~5번」 또는 「매일」'],['음료수주3회이상','음료수 「3~5번」 또는 「매일」'],['패스트푸드주3회이상','패스트푸드 「3~5번」 또는 「매일」'],['아침거의안먹음','아침 「대체로 안 먹음」 또는 「거의 안 먹음」'],['운동거의안함','하루 30분 운동 「거의 안 함」'],['잠6시간이내','수면 「6시간 이내」'],['게임2시간이상_예','하루 2시간 이상 게임 「예」'],['살쪘다고생각','체형 「약간 살찜」 또는 「매우 살찜」'],['비만','원본 비만판정 「비만」'],['혈압높음','수축기혈압 130 이상'],['식단조절','다이어트 경험에서 식단 조절을 고름'],['여학생','성별 「여」']];
(function(){
  const P=[
   '<p class="ppnote">전국 초·중·고 <span class="hl">'+fmtN(STEPS[0].rows)+'명</span> × '+STEPS[0].cols+'열에서 출발해요.</p>',
   '<p class="ppnote">「학교급」 고 + 「학년」 1인 행만 남겨요 → <span class="hl">'+fmtN(STEPS[1].rows)+'명</span></p>',
   '<p class="ppnote">110열 중 <a href="#s1">주제</a>에 필요한 <span class="hl">16열</span>만 남겨요. 그룹을 눌러 무엇을 왜 뺐는지 보세요.</p><div class="groups">'+CGROUPS.map((g,i)=>'<details class="'+(i===0?'keep':g[3])+'"'+(i===0?' open':'')+'><summary>'+(i?'뺀 것: ':'')+esc(g[0])+'<span class="gtag '+g[3]+'">'+g[4]+'</span> <span class="c">'+g[2].length+'개</span></summary><div class="gl"><b>'+esc(g[1])+'</b> · '+g[2].map(esc).join(', ')+'</div></details>').join('')+'</div>',
   '<p class="ppnote">꼭 필요한 칸이 빈 행을 지워요.</p><ul class="hbar" id="missBars"></ul><p class="mathline">533 + 224 − 3 = <span class="hl">754</span>행 지움</p>',
   '<p class="ppnote">IQR로 동떨어진 값을 찾아요. <b>배수</b>를 움직여 보세요.</p><div class="ctrl"><label for="iqrK">IQR 배수</label><input type="range" id="iqrK" min="1" max="3" step="0.1" value="1.5"><output id="iqrKo" for="iqrK">1.5</output></div><div class="legend"><span><i class="sw" style="background:var(--ink-2)"></i>학생 분포</span><span><i class="sw" style="background:var(--c2)"></i>IQR 범위 밖</span><span><b style="color:var(--red)">×</b> 있을 수 없는 값(지움)</span></div><div class="iqr" id="iqrBox" aria-live="polite"></div><div class="memo"><span class="remember">이것만 기억해요</span><p><span class="hl">있을 수 있는 값은 남기고</span>, <span class="sq">있을 수 없는 값만</span> 지워요.</p></div><details class="groups" style="display:block"><summary>지운 '+BADROWS.length+'행 보기</summary><div class="tablebox"><table id="badTable"></table></div></details>',
   '<p class="ppnote">BMI를 계산하고, 연관분석용 <span class="hl">0/1 항목 12개</span>를 만들어요.</p><div class="tablebox"><table id="itemRules"></table></div>'];
  const NOTES=[
   '<div class="note bg"><span class="lab">전체 학년</span>초·중·고 모든 학년이 한 파일에 섞여 있어요.</div>',
   '<div class="note why"><span class="lab">왜?</span>고등학생 중 혈압을 잰 학년은 고1뿐이에요.</div>',
   '<div class="note why"><span class="lab">왜 빼나요?</span>쓰지 않는 열은 헷갈려요. 개인을 알아볼 수 있는 정보와 민감한 문항은 다루지 않아요.</div><div class="note"><span class="lab">가중치</span>전국 값을 추정할 때 쓰는 값이에요. 이 실습에서는 쓰지 않아요.</div>',
   '<div class="note why"><span class="lab">왜 지우나요?</span>전체의 약 '+pct(STEPS[3].removed/STEPS[2].rows,0)+'라 지워도 충분해요. 평균으로 채우면 없는 답을 지어내는 셈이에요.</div><div class="note bg"><span class="lab">533명</span>설문 8문항이 빈 533명은 같은 학생들이에요. 혈압도 빈 학생 3명이 겹쳐요.</div><div class="note tip"><span class="lab">빈칸 ≠ 결측치</span>다이어트 경험 칸의 빈칸은 “고르지 않음”이라 「아니오」로 바꿨어요.</div>',
   '<div class="note f"><span class="lab">사분위수 범위</span><div class="mathline"><i>IQR</i> = <i>Q</i>3 − <i>Q</i>1</div><div class="mathline"><span class="nw"><i>Q</i>1 − <b id="kk1">1.5</b> × <i>IQR</i></span> ~ <span class="nw"><i>Q</i>3 + <b id="kk2">1.5</b> × <i>IQR</i></span></div><span class="small">Q1 = 아래 25% 자리, Q3 = 위 25% 자리</span></div><div class="note warn"><span class="lab">IQR 밖 = 지운다? 아니에요</span>몸무게 100kg 넘는 고1도 실제로 있어요. 지우면 건강 분석에 가장 중요한 학생이 사라져요.</div><div class="note bg"><span class="lab">있을 수 없는 값 기준</span>몸무게 30kg 미만 · 키 130cm 미만 · 수축기 70 미만 또는 200 초과 · 이완기 30 미만 · 이완기 ≥ 수축기</div>',
   '<div class="note f"><span class="lab">BMI</span><div class="mathline">BMI = <span class="frac"><span>몸무게(kg)</span><span>(키(m))<sup>2</sup></span></span></div><span class="small">키(m)는 키(cm)를 100으로 나눈 값. 예: 61.0을 1.669의 제곱으로 나누면 21.9</span></div><div class="note bg"><span class="lab">비만판정</span>원본 데이터에 있던 판정(저체중·정상·과체중·비만, 성장도표 기준)을 그대로 썼어요.</div><div class="note warn"><span class="lab">혈압높음 130</span>이 활동에서 정한 기준이에요. 진단 기준이 아니에요.</div><div class="note tip"><span class="lab">코드 → 말</span>라면 1·2·3·4 → 먹지 않음·1~2번·3~5번·매일</div>'];
  $('ppTabs').innerHTML=PPLAB.map((l,i)=>'<button type="button" role="tab" id="ppt'+i+'" aria-controls="ppp'+i+'" aria-selected="'+(i===0)+'" tabindex="'+(i===0?0:-1)+'">'+l+'</button>').join('');
  $('ppPanels').innerHTML=P.map((p,i)=>'<div class="panel" role="tabpanel" id="ppp'+i+'" aria-labelledby="ppt'+i+'"'+(i?' hidden':'')+'>'+p+'</div>').join('');
  $('ppNotes').innerHTML='<svg class="arw" viewBox="0 0 28 22" aria-hidden="true"><path d="M26 4C18 2 10 6 4 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4 14l1-7M4 14l7-1" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>'+NOTES.map((n,i)=>'<div class="panel" data-step="'+i+'"'+(i?' hidden':'')+'>'+n+'</div>').join('');
  // dots & column strip
  let d='';for(let i=0;i<200;i++){const c=i%40,r=Math.floor(i/40);d+='<circle cx="'+(8+c*12.2)+'" cy="'+(8+r*12)+'" r="4.2"/>'}$('dots').innerHTML=d;
  const ci=new Set(KEEP.map(k=>META.raw_cols.indexOf(k)));let s='';for(let i=0;i<110;i++)s+='<rect x="'+(i*4)+'" y="2" width="3" height="18" rx="1" data-k="'+(ci.has(i)?1:0)+'"/>';for(let j=0;j<14;j++)s+='<rect x="'+(440+j*4)+'" y="2" width="3" height="18" rx="1" data-k="2"/>';$('colstrip').innerHTML=s;
  const by=STEPS[3].by,mx=Math.max(...Object.values(by));$('missBars').innerHTML=Object.keys(by).map(k=>'<li><span>'+esc(k)+'</span><span class="t"><span class="f" style="width:'+(by[k]/mx*100)+'%"></span></span><span class="v">'+fmtN(by[k])+'명</span></li>').join('');
  $('badTable').innerHTML='<thead><tr><th>성별</th><th class="n">키</th><th class="n">몸무게</th><th class="n">수축기</th><th class="n">이완기</th><th>지운 이유</th></tr></thead><tbody>'+BADROWS.map(b=>'<tr><td>'+b['성별']+'</td><td class="n">'+b['키']+'</td><td class="n'+(badHit('몸무게',b)?' bad':'')+'">'+b['몸무게']+'</td><td class="n'+(badHit('수축기혈압',b)?' bad':'')+'">'+b['수축기혈압']+'</td><td class="n'+(badHit('이완기혈압',b)?' bad':'')+'">'+b['이완기혈압']+'</td><td>'+esc(b['이유'])+'</td></tr>').join('')+'</tbody>';
  $('itemRules').innerHTML='<thead><tr><th>새 속성 (1이면)</th><th>조건 (아니면 0)</th></tr></thead><tbody>'+ITEMRULES.map(r=>'<tr><td><b>'+r[0]+'</b></td><td style="white-space:normal">'+r[1]+'</td></tr>').join('')+'</tbody>';
})();
const REMOVED=new Set([3,17,31,46,58,72,85,99,113,127,141,156,170,188]);
let ppStep=0,ppShown=STEPS[0].rows,ppTok=0;
function ppSet(i,focus){ppStep=i;const tabs=$('ppTabs').querySelectorAll('[role=tab]');tabs.forEach((t,j)=>{t.setAttribute('aria-selected',j===i);t.tabIndex=j===i?0:-1});if(focus)tabs[i].focus();
  document.querySelectorAll('#ppPanels>.panel').forEach((p,j)=>p.hidden=j!==i);document.querySelectorAll('#ppNotes>.panel').forEach((p,j)=>p.hidden=j!==i);
  const from=ppShown,to=STEPS[i].rows,tok=++ppTok;tween(600,e=>{if(tok!==ppTok)return;ppShown=Math.round(from+(to-from)*e);$('ppRows').textContent=fmtN(ppShown)});$('ppCols').textContent=STEPS[i].cols;
  $('dots').querySelectorAll('circle').forEach((c,j)=>{let fill='var(--ink)',op=1,tr='none';if(i===0){fill='var(--ink-3)';op=.45}if(i>=3&&REMOVED.has(j)){fill='var(--red)';op=i===3?.9:.12;tr='translateY(6px)'}if(i>=4&&j===7){fill='var(--red)';op=i===4?.9:.12;tr='translateY(6px) scale(.6)'}if(i===5&&op===1)fill='var(--clu)';c.style.fill=fill;c.style.opacity=op;c.style.transform=tr;c.style.transformBox='fill-box';c.style.transformOrigin='center'});
  $('colstrip').querySelectorAll('rect').forEach(r=>{const k=+r.dataset.k;let op=.8,fill='var(--ink-2)';if(k===2){op=i===5?1:0;fill='var(--clu)'}else if(i>=2){op=k?1:.12;fill=k?'var(--ink)':'var(--ink-3)'}r.style.opacity=op;r.style.fill=fill});
  $('dotCap').textContent=['점 하나 ≈ 55명. 아직은 전국 92,620명이 섞여 있어요.','점 하나 ≈ 55명 (고1 10,967명)','위 막대는 열 110개 → 16개만 남았어요.','빨간 점 ≈ 지운 754명','작은 빨간 점 = 지운 12명(점 하나보다 적어요)','초록 = 새 속성이 붙은 학생 · 위 막대에 새 열 14개'][i];
  if(i===4)drawIQR(true)}
$('ppTabs').addEventListener('click',e=>{const b=e.target.closest('[role=tab]');if(b)ppSet([...b.parentNode.children].indexOf(b))});
$('ppTabs').addEventListener('keydown',e=>{const n=PPLAB.length;let i=ppStep;if(e.key==='ArrowRight')i=(i+1)%n;else if(e.key==='ArrowLeft')i=(i+n-1)%n;else if(e.key==='Home')i=0;else if(e.key==='End')i=n-1;else return;e.preventDefault();ppSet(i,true)});
let iqrW=0,iqrRaf=0;
function drawIQR(force){const box=$('iqrBox'),cw=box.clientWidth;if(!cw)return;const Wd=Math.max(300,Math.floor(cw));if(!force&&Wd===iqrW)return;iqrW=Wd;const mult=+$('iqrK').value;$('iqrKo').textContent=f(mult,1);if($('kk1')){$('kk1').textContent=f(mult,1);$('kk2').textContent=f(mult,1)}
  const dom={'키':[130,200,10],'몸무게':[20,160,20],'수축기혈압':[0,200,20],'이완기혈압':[0,120,20]},unit={'키':'cm','몸무게':'kg','수축기혈압':'mmHg','이완기혈압':'mmHg'};let html='';
  for(const k in IQRMAP){const q=iqrCompute(k,mult),[d0,d1,st]=dom[k],vals=IQRVALS[k];const X=v=>14+(clamp(v,d0,d1)-d0)/(d1-d0)*(Wd-28);
    const nb=Wd>520?70:44,bins=new Array(nb).fill(0);for(const v of vals){if(v<d0||v>d1)continue;bins[Math.min(nb-1,Math.floor((v-d0)/(d1-d0)*nb))]++}
    const mx=Math.max(...bins),bw=(Wd-28)/nb,sc=v=>v?Math.max(1.5,Math.sqrt(v/mx)*46):0;
    let s='<svg viewBox="0 0 '+Wd+' 112" width="'+Wd+'" height="112" role="img" aria-label="'+k+' 분포, IQR 범위 '+f(q.lo,1)+'부터 '+f(q.hi,1)+'까지">';
    for(let i=0;i<nb;i++){if(!bins[i])continue;const x0=14+i*bw,c=d0+(i+.5)/nb*(d1-d0),out=c<q.lo||c>q.hi,a=sc(bins[i]);s+='<rect x="'+x0.toFixed(1)+'" y="'+(52-a).toFixed(1)+'" width="'+(bw-.6).toFixed(1)+'" height="'+a.toFixed(1)+'" fill="'+(out?'var(--c2)':'var(--ink-2)')+'" opacity="'+(out?1:.5)+'"/>'}
    s+='<line x1="'+X(q.lo)+'" x2="'+X(q.hi)+'" y1="68" y2="68" stroke="var(--ink)" stroke-width="1.5"/><rect x="'+X(q.q1)+'" y="60" width="'+(X(q.q3)-X(q.q1))+'" height="16" fill="var(--card)" stroke="var(--ink)" stroke-width="2"/>';
    for(const v of [q.lo,q.hi])if(v>=d0&&v<=d1)s+='<line x1="'+X(v)+'" x2="'+X(v)+'" y1="4" y2="80" stroke="var(--c2)" stroke-width="2" stroke-dasharray="4 3"/>';
    for(const b of BADROWS){if(!badHit(k,b))continue;const xx=X(b[k]);s+='<path d="M'+(xx-4)+' 84 l8 8 M'+(xx+4)+' 84 l-8 8" stroke="var(--red)" stroke-width="2"/>';if(b[k]>d1)s+='<text x="'+(Wd-10)+'" y="12" text-anchor="end" font-size="11" fill="var(--red)">'+b[k]+' (축 밖) ↘</text>'}
    for(let t=d0;t<=d1;t+=st)s+='<text x="'+X(t)+'" y="108" text-anchor="middle" font-size="11" fill="var(--ink-2)">'+t+'</text>';
    html+='<div class="row"><div class="rt"><b>'+k+' ('+unit[k]+')</b><span class="num">범위 '+f(q.lo,2)+' ~ '+f(q.hi,2)+' · IQR 밖 <span class="cnt">'+fmtN(q.outside)+'명</span> · 있을 수 없는 값 <span class="fix">'+q.fixed+'개</span></span></div>'+s+'</svg></div>'}
  box.innerHTML=html}
$('iqrK').addEventListener('input',()=>{if(!iqrRaf)iqrRaf=requestAnimationFrame(()=>{iqrRaf=0;drawIQR(true)})});
new ResizeObserver(()=>drawIQR()).observe($('iqrBox'));
ppSet(0);

/* ================= 4 clean table + copy ================= */
$('cleanRows').textContent=fmtN(N);$('cleanCols').textContent=HEADER.length;
function colLetter(j){return j<26?String.fromCharCode(65+j):String.fromCharCode(64+Math.floor(j/26),65+j%26)}
(function(){let h='<thead><tr>'+HEADER.map((c,j)=>'<th'+(j===0?' class="rowno"':'')+'>'+colLetter(j)+'<br>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>';
  for(let i=0;i<30;i++)h+='<tr>'+RAW[i].map((v,j)=>'<td class="'+(j===0?'rowno':'')+(isFinite(+v)&&v!==''?' n':'')+'">'+esc(v)+'</td>').join('')+'</tr>';$('cleanTable').innerHTML=h+'</tbody>'})();
function tsv(n){return LINES.slice(0,n+1).join('\n').replace(/,/g,'\t')}
function copyText(text,msgEl,fbHost,label){
  const ok=()=>{msgEl.textContent=label+' 복사했어요. A1 칸에 붙여 넣으세요.';fbHost.innerHTML=''};
  const fail=()=>{fbHost.innerHTML='<div class="copyfb"><p class="small">자동 복사가 막혀 있어요. 아래 칸이 선택되어 있으니 <kbd>Ctrl</kbd>+<kbd>C</kbd>(맥 <kbd>⌘</kbd>+<kbd>C</kbd>)를 누르세요.</p><textarea readonly aria-label="복사할 내용"></textarea></div>';const ta=fbHost.querySelector('textarea');ta.value=text;ta.focus();ta.select();msgEl.textContent=''};
  try{if(!navigator.clipboard||!navigator.clipboard.writeText){fail();return}navigator.clipboard.writeText(text).then(ok,fail)}catch(e){fail()}}
$('copyAll').addEventListener('click',()=>copyText(tsv(N),$('copyMsg'),$('copyFb'),fmtN(N)+'행을'));
$('copy1k').addEventListener('click',()=>copyText(tsv(1000),$('copyMsg'),$('copyFb'),'1,000행을'));
function gsPick(m){const b=$('gsSeg').querySelector('[data-n="'+m+'"]');if(b&&b.getAttribute('aria-pressed')!=='true')b.click()}
$('gsCopyAll').addEventListener('click',()=>{gsPick('full');copyText(tsv(N),$('gsCopyMsg'),$('gsCopyFb'),fmtN(N)+'행을')});
$('gsCopy1k').addEventListener('click',()=>{gsPick('1k');copyText(tsv(1000),$('gsCopyMsg'),$('gsCopyFb'),'1,000행을')});

/* ================= 6 regression (choose two attributes) ================= */
const eqHTML=(a,b)=>'<span class="math"><i>ŷ</i> = '+f(a,3)+'<i>x</i> '+(b<0?'−':'+')+' '+f(Math.abs(b),2)+'</span>';
const JB=new Float32Array(N);for(let i=0;i<N;i++)JB[i]=(rnd()-.5)*.9;
const ATTR={
 '키':{a:H,u:'cm',col:'C',x:[138,198],t:[140,150,160,170,180,190],h:[145,190],pr:[140,195,165],st:10,jit:0},
 '몸무게':{a:W,u:'kg',col:'D',x:[30,160],t:[40,60,80,100,120,140,160],h:[40,150],pr:[35,130,70],st:10,jit:0},
 'BMI':{a:BMI,u:'',col:'E',x:[10,52],t:[10,20,30,40,50],h:[15,45],pr:[14,45,22],st:5,jit:0},
 '수축기혈압':{a:SBP,u:'mmHg',col:'G',x:[70,190],t:[80,100,120,140,160,180],h:[80,180],pr:[80,180,110],st:10,jit:1},
 '이완기혈압':{a:DBP,u:'mmHg',col:'H',x:[30,106],t:[40,50,60,70,80,90,100],h:[40,100],pr:[40,100,65],st:10,jit:1}};
const MEAS=Object.keys(ATTR);
const FREQ={'먹지 않음':0,'1~2번':1,'3~5번':2,'매일':3};
const CODES=[['체형 생각','스스로생각한체형',{'매우 마름':1,'약간 마름':2,'보통':3,'약간 살찜':4,'매우 살찜':5},'매우 마름 1 · 약간 마름 2 · 보통 3 · 약간 살찜 4 · 매우 살찜 5'],
 ['운동','운동',{'거의 안 함':0,'1~2일':1,'3~4일':2,'5일 이상':3},'거의 안 함 0 · 1~2일 1 · 3~4일 2 · 5일 이상 3 (일주일에 하루 30분 이상)'],
 ['수면','수면',{'6시간 이내':1,'6~7시간':2,'7~8시간':3,'8시간 이상':4},'6시간 이내 1 · 6~7시간 2 · 7~8시간 3 · 8시간 이상 4'],
 ['아침식사','아침식사',{'거의 안 먹음':1,'대체로 안 먹음':2,'대체로 먹음':3,'거의 꼭 먹음':4},'거의 안 먹음 1 · 대체로 안 먹음 2 · 대체로 먹음 3 · 거의 꼭 먹음 4'],
 ['라면','라면',FREQ,'먹지 않음 0 · 1~2번 1 · 3~5번 2 · 매일 3 (일주일)'],['음료수','음료수',FREQ,'라면과 같아요'],['패스트푸드','패스트푸드',FREQ,'라면과 같아요'],
 ['게임','게임2시간이상',{'아니오':0,'예':1},'하루 2시간 이상 게임: 아니오 0 · 예 1'],['여학생','성별',{'남':0,'여':1},'남 0 · 여 1']];
CODES.forEach(c=>{const a=new Float64Array(N),col=COL[c[1]];for(let i=0;i<N;i++){const v=c[2][RAW[i][col]];a[i]=v===undefined?NaN:v}
  const vs=Object.values(c[2]),lo=Math.min(...vs),hi=Math.max(...vs),lab={};for(const k in c[2])lab[c[2][k]]=k;
  ATTR[c[0]]={a,u:'',src:c[1],map:c[2],lab,coded:1,x:[lo-.6,hi+.6],t:vs.slice().sort((p,q)=>p-q),h:[lo,hi],pr:[lo,hi,Math.round((lo+hi)/2)],st:1,jit:2}});
const ANAMES=Object.keys(ATTR),SURV=CODES.map(c=>c[0]);
const JBc=new Float32Array(N),JYc=new Float32Array(N);for(let i=0;i<N;i++){JBc[i]=JB[i]*.62;JYc[i]=JY[i]*.62}
const jitOf=(n,isX)=>{const j=ATTR[n].jit;return !j?null:j===1?(isX?JB:JY):(isX?JBc:JYc)};
const valLab=(n,v)=>{const A=ATTR[n];if(A.coded){const r=Math.round(v);return Math.abs(v-r)<1e-9&&A.lab[r]!==undefined?r+' ('+A.lab[r]+')':nf(v)}return uT(n,nf(v))};
const uSp=(n,v)=>v+(ATTR[n]&&ATTR[n].u?' '+ATTR[n].u:'');
const uT=(n,v)=>v+ATTR[n].u;
const axl=n=>n+(ATTR[n].u?' ('+ATTR[n].u+')':'');
const nf=v=>f(v,1).replace(/\.0$/,'');
const STRENGTH=r=>{const a=Math.abs(r);return a<.2?'거의 상관이 없어요':a<.4?'약한 상관이 있어요':a<.6?'상관이 있어요':a<.8?'강한 상관이 있어요':'매우 강한 상관이 있어요'};
const STRN=r=>{const a=Math.abs(r);return a<.2?'거의 상관없음':a<.4?'약한 상관':a<.6?'상관 있음':a<.8?'강한 상관':'매우 강한 상관'};
let rX='몸무게',rY='수축기혈압';
const RC={};const regOf=(x,y,g)=>{const k=x+'|'+y+'|'+g;return RC[k]||(RC[k]=linreg(ATTR[x].a,ATTR[y].a,GIDX[g]))};
const SC={};function sums(g){const k=rX+'|'+rY+'|'+g;if(SC[k])return SC[k];const X=ATTR[rX].a,Y=ATTR[rY].a;let n=0,sx=0,sy=0,sxx=0,sxy=0,syy=0;for(const i of GIDX[g]){const x=X[i],y=Y[i];n++;sx+=x;sy+=y;sxx+=x*x;sxy+=x*y;syy+=y*y}return SC[k]={n,sx,sy,sxx,sxy,syy}}
const sseLine=(a,b,g)=>{const s=sums(g);return s.syy-2*a*s.sxy-2*b*s.sy+a*a*s.sxx+2*a*b*s.sx+s.n*b*b};
const sseDirect=(a,b,idx)=>{const X=ATTR[rX].a,Y=ATTR[rY].a;let t=0;for(const i of idx){const e=Y[i]-(a*X[i]+b);t+=e*e}return t};
let XL=40,XR=150;
const regP=new Plot($('regPlot'),{x:[30,160],y:[70,190],xt:[40,60,80,100,120,140,160],yt:[80,100,120,140,160,180],xl:'몸무게 (kg)',yl:'수축기혈압 (mmHg)',aspect:.6,maxH:440});
let regG='all',regMode='fit';const regCur={a:REG.all.a,b:REG.all.b};const HND={L:110,R:110};let dragH=null,regNote='';
const SAMPLE={};for(const g in GIDX){const idx=GIDX[g],st=Math.floor(idx.length/40);SAMPLE[g]=Array.from({length:40},(_,j)=>idx[j*st+7])}
function regPaint(fade=true){const g=regG,X=ATTR[rX].a,Y=ATTR[rY].a,jx=jitOf(rX,1),jy=jitOf(rY,0);regP.setPaint((x,p)=>{const hi=g==='all'?null:(g==='f'?1:0);
  if(hi===null)paintPoints(x,p,ALL,X,Y,jx,jy,()=>[TOK.pt,1,3.2,TOK.alpha]);
  else{paintPoints(x,p,ALL,X,Y,jx,jy,i=>FEM[i]===hi?null:[TOK.faded,1,3,.14]);paintPoints(x,p,ALL,X,Y,jx,jy,i=>FEM[i]===hi?[TOK.reg,1,3.2,TOK.alpha+.05]:null)}},fade)}
regP.overlay=(x,p)=>{const X=ATTR[rX].a,Y=ATTR[rY].a;if(regMode==='fit'){const{a,b}=regCur;haloLine(x,p,a,b,TOK.reg,3);
    const xv=+$('regX').value,yv=a*xv+b,PX=p.sx(xv),PY=p.sy(yv);x.setLineDash([4,4]);x.strokeStyle=TOK.ink;x.lineWidth=1.2;x.beginPath();x.moveTo(PX,p.h-p.m.b);x.lineTo(PX,PY);x.lineTo(p.m.l,PY);x.stroke();x.setLineDash([]);
    x.fillStyle=TOK.reg;x.strokeStyle=TOK.surface;x.lineWidth=3;x.beginPath();x.arc(PX,PY,7,0,Math.PI*2);x.stroke();x.fill();
    x.font='700 14px "IBM Plex Sans KR",sans-serif';const right=PX>p.w-150;x.textAlign=right?'right':'left';x.textBaseline='bottom';const t='ŷ ≈ '+f(yv,1);x.lineWidth=4;x.strokeStyle=TOK.surface;x.strokeText(t,PX+(right?-10:10),PY-8);x.fillStyle=TOK.reg;x.fillText(t,PX+(right?-10:10),PY-8)}
  else{const a=(HND.R-HND.L)/(XR-XL),b=HND.L-a*XL;x.strokeStyle=TOK.red;x.globalAlpha=.75;x.lineWidth=1.6;for(const i of SAMPLE[regG]){const PX=p.sx(X[i]);x.beginPath();x.moveTo(PX,p.sy(Y[i]));x.lineTo(PX,p.sy(a*X[i]+b));x.stroke()}x.globalAlpha=1;
    for(const i of SAMPLE[regG]){x.fillStyle=TOK.ink;x.beginPath();x.arc(p.sx(X[i]),p.sy(Y[i]),3,0,Math.PI*2);x.fill()}
    haloLine(x,p,a,b,TOK.ink,3);for(const [hx,hy,key] of [[XL,HND.L,'L'],[XR,HND.R,'R']]){const PX=p.sx(hx),PY=p.sy(hy);x.fillStyle=TOK.reg;x.strokeStyle=TOK.surface;x.lineWidth=4;x.beginPath();x.arc(PX,PY,dragH===key?12:10,0,Math.PI*2);x.stroke();x.fill();x.strokeStyle=TOK.ink;x.lineWidth=1.5;x.stroke()}}};
const BODYA=['키','몸무게','BMI'],BPA=['수축기혈압','이완기혈압'],HAB=['운동','수면','아침식사','라면','음료수','패스트푸드','게임'];
const KIND=n=>BODYA.includes(n)?'body':BPA.includes(n)?'bp':HAB.includes(n)?'hab':n==='체형 생각'?'think':'sex';
function pairInfo(x,y){const kx=KIND(x),ky=KIND(y);
  if(ky==='sex')return{c:'rev',ic:'⇅',t:'거꾸로예요',m:'성별은 다른 속성 때문에 바뀌지 않아요. 성별은 x에 두세요.',swap:true};
  if(kx==='sex')return{c:'ok',ic:'✓',t:'자연스러운 방향이에요',m:'성별은 다른 속성에 영향을 줄 수는 있어도, 영향을 받지는 않아요. x가 0(남)과 1(여)뿐이라서 기울기 = 여학생 평균 − 남학생 평균이에요.'};
  if(kx==='bp'&&ky==='bp')return{c:'info',ic:'＝',t:'어느 쪽을 x로 해도 괜찮아요',m:'수축기혈압과 이완기혈압은 한 번 잴 때 함께 나오는 짝이에요. 어느 쪽이 영향을 준다고 하기 어려우니, 예측하고 싶은 쪽을 y로 두면 돼요.'};
  if(y==='BMI'&&BODYA.includes(x))return{c:'info',ic:'＝',t:'계산으로 이어진 관계예요',m:'BMI는 몸무게 ÷ (키(m))²로 계산한 값이에요. 관계가 있는 게 당연해서 새로 알게 되는 건 적어요.'+(x==='몸무게'?' 상관이 매우 강해서 거의 같은 정보예요.':' 키는 BMI 식에 들어가지만, 상관은 약해요.')};
  if(x==='BMI'&&BODYA.includes(y))return{c:'rev',ic:'⇅',t:'거꾸로예요',m:'BMI는 키와 몸무게로 계산한 값이에요. BMI가 키나 몸무게를 정하지는 않아요.',swap:true};
  if(x==='키'&&y==='몸무게')return{c:'ok',ic:'✓',t:'자연스러운 방향이에요',m:'키가 클수록 몸무게가 늘어나는 쪽이에요. 교과서도 키를 독립 변수, 몸무게를 종속 변수로 들었어요.'};
  if(x==='몸무게'&&y==='키')return{c:'rev',ic:'⇅',t:'거꾸로일 수 있어요',m:'몸무게가 늘어서 키가 크지는 않아요. 교과서처럼 키 → 몸무게가 자연스러워요.',swap:true};
  if(kx==='body'&&ky==='bp')return{c:'ok',ic:'✓',t:'자연스러운 방향이에요',m:'「몸이 크면 혈압은 어떨까?」처럼 몸 크기 → 혈압 방향으로 묻는 질문이에요.'};
  if(kx==='bp'&&ky==='body')return{c:'rev',ic:'⇅',t:'거꾸로일 수 있어요',m:'「혈압이 높아서 몸이 커졌다」고 보기는 어려워요. 몸 크기 → 혈압 방향이 더 자연스러워요.',swap:true};
  if(kx==='hab'&&(ky==='body'||ky==='bp'))return{c:'ok',ic:'✓',t:'자연스러운 방향이에요',m:'「생활 습관이 몸 상태와 관련 있을까?」를 묻는 질문이에요. 이 분석의 주제와 딱 맞아요.'};
  if((kx==='body'||kx==='bp')&&ky==='hab')return{c:'rev',ic:'⇅',t:'거꾸로일 수 있어요',m:'보통은 「습관 → 몸」 순서로 물어요. 몸 상태가 습관을 바꿀 수도 있지만, 그렇게 묻는 이유를 설명할 수 있어야 해요.',swap:true};
  if(kx==='body'&&ky==='think')return{c:'ok',ic:'✓',t:'자연스러운 방향이에요',m:'「실제 몸 → 스스로 생각하는 몸」을 묻는 질문이에요.'};
  if(kx==='think'&&ky==='body')return{c:'rev',ic:'⇅',t:'거꾸로예요',m:'살쪘다고 생각해서 키나 몸무게가 바뀌지는 않아요. 실제 몸 → 생각 방향이 자연스러워요.',swap:true};
  if(kx==='hab'&&ky==='hab')return{c:'info',ic:'＝',t:'어느 쪽이 먼저인지 정하기 어려워요',m:'두 습관은 함께 나타나는 짝이에요. 더 궁금한 쪽을 y로 두면 돼요.'};
  if(kx==='think'||ky==='think')return{c:'info',ic:'＝',t:'양쪽으로 다 생각할 수 있어요',m:'생각이 행동(습관)을 바꿀 수도, 행동이 생각을 바꿀 수도 있어요. 어떤 질문인지 먼저 정해 보세요.'};
  return{c:'info',ic:'＝',t:'질문을 먼저 정해 보세요',m:'어느 쪽이 영향을 주는지 정하기 어려운 짝이에요. 예측하고 싶은 쪽을 y로 두면 돼요.'}}
function dirText(){const P=pairInfo(rX,rY);const fb=$('dirFb');fb.className='dirfb '+P.c;
  const cn=[];if(ATTR[rX].coded||ATTR[rY].coded)cn.push('설문 답은 순서대로 붙인 번호라 점이 줄지어 모여요. 겹치지 않게 조금씩 흔들어 그렸어요.');if(rX==='여학생'||rY==='여학생')cn.push('성별이 들어간 조합은 「전체」로만 볼 수 있어요.');
  fb.innerHTML='<span class="ic" aria-hidden="true">'+P.ic+'</span><div>'+(regNote?'<div class="small" style="color:var(--ink-2)">'+regNote+'</div>':'')+'<div class="tt">'+P.t+'</div><div>'+P.m+'</div>'+(P.swap?'<div class="small">숫자만 보면 <i>x</i>와 <i>y</i>를 바꿔도 <i>r</i>과 <i>R</i>²는 같아요. 방향은 「무엇이 무엇에 영향을 줄까?」라는 질문으로 정해요.</div><div class="btnrow"><button type="button" class="acc" data-swap>x ⇅ y 바꾸기</button></div>':'')+cn.map(t=>'<div class="small muted">'+t+'</div>').join('')+'</div>';regNote='';return P}
function regText(){const R=regOf(rX,rY,regG),S=regOf(rY,rX,regG),ax=ATTR[rX],ay=ATTR[rY];
  $('regStats').innerHTML='<div class="bn"><span class="lab">기울기 a</span><span class="big num">'+f(R.a,3)+'</span></div><div class="bn"><span class="lab">상관계수 r</span><span class="big num">'+f(R.r,3)+'</span></div><div class="bn"><span class="lab">결정계수 R²</span><span class="big num">'+f(R.r2,3)+'</span></div><div class="bn"><span class="lab">학생 수</span><span class="big num" style="color:var(--ink)">'+fmtN(R.n)+'</span></div>';
  $('swapLine').innerHTML='<b><i>x</i>와 <i>y</i>를 바꾸면?</b> 기울기가 달라져요 ('+f(R.a,3)+' → '+f(S.a,3)+'). <i>r</i>과 <i>R</i>²는 그대로예요 ('+f(S.r,3)+', '+f(S.r2,3)+').';
  $('eqNote').innerHTML=eqHTML(R.a,R.b);
  $('slopeNote').innerHTML='<i>a</i> = 기울기: '+rX+' 1'+ax.u+'당 '+rY+' 변화';
  const up=R.a>=0;
  $('regMemo').innerHTML=rX+' <b>'+(ax.coded?'번호 1':uT(rX,ax.st))+'</b> ↑ → '+rY+' 약 <span class="hl">'+uSp(rY,f(Math.abs(R.a*ax.st),1))+'</span> '+(up?'↑':'↓')+' · 설명되는 비율 약 <span class="hl">'+pct(R.r2,0)+'</span>';
  $('regQ').textContent='「'+rX+'」 값이 큰 학생은 「'+rY+'」 값도 클까요?';
  $('regA').innerHTML='<span class="hl">'+(Math.abs(R.r)<.2?'':R.r>0?'양의 상관 · ':'음의 상관 · ')+STRENGTH(R.r)+'</span> (<span class="math"><i>r</i> = '+f(R.r,3)+'</span>). '+(Math.abs(R.r)>=.2?(R.r>0?'「'+rX+'」 값이 클수록 「'+rY+'」 값도 큰 편이에요. ':'「'+rX+'」 값이 클수록 「'+rY+'」 값은 <b>작은</b> 편이에요. '):'')+(R.r2<.3?'「'+rX+'」 하나로는 일부만 설명돼요.':'「'+rX+'」 하나로 꽤 많이 설명돼요.');
  $('regPlot').setAttribute('aria-label',rX+' · '+rY+' 산점도와 회귀선. 기울기 '+f(R.a,3)+', 결정계수 '+f(R.r2,3));
  predText();if(regMode==='draw')sseText()}
function predText(){const xv=+$('regX').value,R=regOf(rX,rY,regG);$('regXo').textContent=ATTR[rX].coded?nf(xv):uSp(rX,nf(xv));$('regPred').innerHTML=rX+' <b>'+valLab(rX,xv)+'</b> → 예상 '+rY+' <span class="hl" style="font-size:1.15rem">약 '+uSp(rY,f(R.a*xv+R.b,1))+'</span>'}
function sseText(){const a=(HND.R-HND.L)/(XR-XL),b=HND.L-a*XL,R=regOf(rX,rY,regG),mine=sseLine(a,b,regG),best=sseLine(R.a,R.b,regG),mx=Math.max(mine,best);
  $('hL').value=HND.L;$('hR').value=HND.R;$('hLo').textContent=f(HND.L,1);$('hRo').textContent=f(HND.R,1);
  $('sseBox').innerHTML='<span>내 직선</span><span class="t"><span class="f" style="width:'+(mine/mx*100)+'%;background:var(--ink)"></span></span><span class="v">'+fmtN(mine)+'</span><span>회귀선</span><span class="t"><span class="f" style="width:'+(best/mx*100)+'%;background:var(--reg)"></span></span><span class="v ink-r">'+fmtN(best)+'</span>';
  const ratio=mine/best;$('verdict').textContent=ratio<1.0005?'정답! 오차 제곱합이 가장 작은 직선이에요.':'오차 제곱합이 회귀선의 '+f(ratio,2)+'배예요.';return{mine,best}}
function setMode(m){regMode=m;$('regMode').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));$('regFit').hidden=m!=='fit';$('regDraw').hidden=m!=='draw';if(m==='draw')sseText();regP.request()}
function snapLine(animate){const R=regOf(rX,rY,regG),tL=R.a*XL+R.b,tR=R.a*XR+R.b,sL=HND.L,sR=HND.R;tween(animate?500:0,e=>{HND.L=sL+(tL-sL)*e;HND.R=sR+(tR-sR)*e;sseText();regP.request()})}
function chipsXY(){for(const[id,cur]of[['pickX',rX],['pickY',rY]])$(id).querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.n===cur));$('regEx').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.x===rX&&b.dataset.y===rY))}
function setPair(x,y,quiet){rX=x;rY=y;const ax=ATTR[x],ay=ATTR[y];
  Object.assign(regP.o,{x:ax.x,y:ay.x,xt:ax.t,yt:ay.t,xl:axl(x),yl:axl(y)});regP.dirty=true;
  XL=ax.h[0];XR=ax.h[1];const rg=$('regX');rg.min=ax.pr[0];rg.max=ax.pr[1];rg.step=ax.coded?1:.5;rg.value=ax.pr[2];
  const sexLock=x==='여학생'||y==='여학생';if(sexLock&&regG!=='all'){regG='all';$('regSeg').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.g==='all'))}
  $('regSeg').querySelectorAll('button').forEach(b=>{if(b.dataset.g!=='all'){b.disabled=sexLock;b.title=sexLock?'성별이 들어간 조합은 전체로만 봐요':''}});
  for(const k of ['hL','hR']){$(k).min=ay.x[0];$(k).max=ay.x[1]}HND.L=HND.R=ay.pr[2];
  $('hLl').textContent='왼쪽 점 ('+x+' '+valLab(x,XL)+')';$('hRl').textContent='오른쪽 점 ('+x+' '+valLab(x,XR)+')';$('regXl').textContent='「'+x+'」 값을 넣어 보세요';
  const R=regOf(x,y,regG);regCur.a=R.a;regCur.b=R.b;chipsXY();regPaint(!quiet);regText();const P=dirText();regP.request();if(typeof gsRerender==='function'&&!window.__noGs)gsRerender();return P}
$('pickX').innerHTML='<span class="cg">측정값</span>'+MEAS.map(n=>'<button type="button" data-n="'+n+'">'+n+'</button>').join('')+'<span class="cg">설문 답 (번호)</span>'+SURV.map(n=>'<button type="button" data-n="'+n+'" class="sv">'+n+'</button>').join('');
$('pickY').innerHTML=$('pickX').innerHTML;
const REGEX=[['몸무게','수축기혈압'],['키','몸무게'],['BMI','체형 생각'],['몸무게','체형 생각'],['BMI','수축기혈압'],['수축기혈압','이완기혈압'],['몸무게','이완기혈압'],['키','수축기혈압'],['음료수','패스트푸드'],['라면','패스트푸드'],['키','운동'],
 ['여학생','키'],['여학생','몸무게'],['여학생','운동'],['여학생','수축기혈압'],['여학생','수면'],['아침식사','음료수'],['아침식사','라면'],['아침식사','게임'],['키','체형 생각'],
 ['라면','BMI'],['운동','BMI'],['수면','수축기혈압'],['게임','수면'],['패스트푸드','몸무게'],['수축기혈압','몸무게']];
const regGroup=e=>{if(e[0]==='수축기혈압'&&e[1]==='몸무게')return 3;const r=regOf(e[0],e[1],'all').r;return r>=.2?0:r<0?1:2};
const REGG=[['함께 커져요','양의 상관 · r ≥ 0.2','pos'],['반대로 움직여요','음의 상관 · r < 0','neg'],['거의 따로 움직여요','0 ≤ r < 0.2','zero'],['거꾸로 고르면?','방향 연습','rev']];
let regExTab=0;
function regExRender(){const list=REGEX.filter(e=>regGroup(e)===regExTab).map(e=>[e,regOf(e[0],e[1],'all').r]).sort((p,q)=>regExTab===1?p[1]-q[1]:q[1]-p[1]);
  $('regExTabs').innerHTML=REGG.map((g,i)=>'<button type="button" role="tab" aria-selected="'+(i===regExTab)+'" tabindex="'+(i===regExTab?0:-1)+'" data-t="'+i+'" class="g-'+g[2]+'">'+g[0]+' <span class="small">'+REGEX.filter(e=>regGroup(e)===i).length+'</span></button>').join('');
  $('regEx').innerHTML='<p class="small muted" style="margin:0 0 6px">'+REGG[regExTab][1]+(regExTab===1?' · 뚜렷한 음의 상관은 대부분 성별(여학생 = 1)과의 짝이에요.':'')+'</p>'+list.map(([e,r])=>'<button type="button" class="combo" data-x="'+e[0]+'" data-y="'+e[1]+'" aria-pressed="false"><span>'+e[0]+' → '+e[1]+'</span><span class="rb '+(r<0?'n':'p')+'">r '+f(r,2)+'</span><span class="st">'+STRN(r)+'</span></button>').join('');chipsXY()}
$('regExTabs').addEventListener('click',e=>{const b=e.target.closest('[role=tab]');if(!b)return;regExTab=+b.dataset.t;regExRender();$('regExTabs').querySelector('[data-t="'+regExTab+'"]').focus()});
$('regExTabs').addEventListener('keydown',e=>{const n={ArrowRight:1,ArrowLeft:-1}[e.key];let t=null;if(n)t=(regExTab+n+4)%4;else if(e.key==='Home')t=0;else if(e.key==='End')t=3;if(t===null)return;e.preventDefault();regExTab=t;regExRender();$('regExTabs').querySelector('[data-t="'+t+'"]').focus()});
regExRender();
$('pickX').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const n=b.dataset.n;if(n===rX)return;if(n===rY){regNote='같은 속성을 x와 y에 함께 둘 수 없어서 둘을 바꿨어요.';setPair(n,rX)}else setPair(n,rY)});
$('pickY').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const n=b.dataset.n;if(n===rY)return;if(n===rX){regNote='같은 속성을 x와 y에 함께 둘 수 없어서 둘을 바꿨어요.';setPair(rY,n)}else setPair(rX,n)});
$('swapXY').onclick=()=>setPair(rY,rX);
$('dirFb').addEventListener('click',e=>{if(e.target.closest('[data-swap]')){setPair(rY,rX);$('swapXY').focus()}});
$('regEx').addEventListener('click',e=>{const b=e.target.closest('button.combo');if(b)setPair(b.dataset.x,b.dataset.y)});
$('regSeg').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;regG=b.dataset.g;$('regSeg').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));regPaint();regText();const s={a:regCur.a,b:regCur.b},t=regOf(rX,rY,regG);tween(450,e=>{regCur.a=s.a+(t.a-s.a)*e;regCur.b=s.b+(t.b-s.b)*e;regP.request()})});
$('regMode').addEventListener('click',e=>{const b=e.target.closest('button');if(b)setMode(b.dataset.m)});
$('regX').addEventListener('input',()=>{predText();regP.request()});
for(const k of ['L','R'])$('h'+k).addEventListener('input',e=>{HND[k]=+e.target.value;sseText();regP.request()});
$('snapBtn').onclick=()=>snapLine(true);$('resetLine').onclick=()=>{HND.L=HND.R=ATTR[rY].pr[2];sseText();regP.request()};
(function(){const cv=$('regPlot');let pend=null,raf=0;const pos=e=>{const r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
  cv.addEventListener('pointerdown',e=>{if(regMode!=='draw')return;const[px,py]=pos(e);for(const[k,hx]of[['L',XL],['R',XR]]){if(Math.hypot(px-regP.sx(hx),py-regP.sy(HND[k]))<22){dragH=k;try{cv.setPointerCapture(e.pointerId)}catch(_){}cv.classList.add('dragging');e.preventDefault();regP.request();return}}});
  cv.addEventListener('pointermove',e=>{if(!dragH)return;pend=pos(e);if(!raf)raf=requestAnimationFrame(()=>{raf=0;if(!pend||!dragH)return;const ya=ATTR[rY].x;HND[dragH]=clamp(Math.round(regP.iy(pend[1])*2)/2,ya[0],ya[1]);sseText();regP.render()})});
  const up=()=>{if(dragH){dragH=null;cv.classList.remove('dragging');regP.request()}};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up)})();
setPair('몸무게','수축기혈압',true);

/* ================= 5 heatmap ================= */
const goTo=id=>{const el=$(id);if(el)el.scrollIntoView({behavior:RM.matches?'auto':'smooth',block:'start'})};
const CV={};ANAMES.forEach(n=>CV[n]=ATTR[n].a);
const CSET={m:MEAS,all:ANAMES};
const CORR={};const corr=(a,b)=>{if(a===b)return 1;const k=a<b?a+'|'+b:b+'|'+a;return CORR[k]??(CORR[k]=linreg(CV[a],CV[b],ALL).r)};
const hex2=h=>{h=h.replace('#','');if(h.length===3)h=h.split('').map(c=>c+c).join('');return[0,2,4].map(i=>parseInt(h.slice(i,i+2),16))};
const mixc=(c1,c2,t)=>{const a=hex2(c1),b=hex2(c2);return'rgb('+a.map((v,i)=>Math.round(v+(b[i]-v)*t)).join(',')+')'};
const lum=rgb=>{const v=rgb.match(/\d+/g).map(x=>{x/=255;return x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4)});return .2126*v[0]+.7152*v[1]+.0722*v[2]};
const txtOn=rgb=>lum(rgb)<.3?'#ffffff':'#17213a';
const divCol=r=>mixc(TOK.mid,r>=0?TOK.pos:TOK.neg,Math.min(1,Math.abs(r)));
const seqCol=t=>mixc(TOK.seq0,TOK.seq1,clamp(t,0,1));
const CATMAP={'BMI':'비만판정','몸무게':'비만판정','수축기혈압':'혈압높음','이완기혈압':'혈압높음','체형 생각':'스스로생각한체형','운동':'운동','수면':'수면','아침식사':'아침식사','라면':'라면','음료수':'음료수','패스트푸드':'패스트푸드','게임':'게임2시간이상','여학생':'성별'};
let hmSet='m',hmSel=['몸무게','수축기혈압'],hmCut=0;
function hmRender(){const names=CSET[hmSet];
  let h='<table class="hm"><caption class="vh">상관계수 히트맵. 칸을 누르면 아래에 자세히 나와요.</caption><thead><tr><th></th>'+names.map(n=>'<th scope="col"'+(hmSel.includes(n)?' class="hlc"':'')+'>'+n+'</th>').join('')+'</tr></thead><tbody>';
  names.forEach(a=>{h+='<tr'+(hmSel.includes(a)?' class="hlr"':'')+'><th scope="row">'+a+'</th>';names.forEach(b=>{const r=corr(a,b),bg=divCol(r),same=a===b,on=hmSel[0]===a&&hmSel[1]===b;
    h+='<td><button type="button" data-a="'+a+'" data-b="'+b+'" aria-pressed="'+on+'"'+(same?' aria-disabled="true" tabindex="-1"':'')+' aria-label="'+a+' · '+b+', 상관계수 '+f(r,2)+'" class="'+(!same&&Math.abs(r)<hmCut?'dim':'')+'" style="background:'+bg+';color:'+txtOn(bg)+'">'+(same?'1':f(r,2))+'</button></td>'});h+='</tr>'});
  $('hmCorr').innerHTML=h+'</tbody></table>';
  $('hmScale').innerHTML='<span>−1 반대로</span><span class="bar" style="background:linear-gradient(90deg,'+TOK.neg+','+TOK.mid+','+TOK.pos+')"></span><span>+1 함께</span>';
  $('hmCuto').textContent=hmCut?'|r| < '+f(hmCut,1):'모두 보기';
  $('hmCodeNote').hidden=hmSet!=='all';hmDetail()}
function miniScatter(a,b){const n=260,st=Math.floor(N/n),Wd=300,Hd=150,pad=18;const A=CV[a],B=CV[b];let ax=[Infinity,-Infinity],bx=[Infinity,-Infinity];for(let i=0;i<N;i++){ax=[Math.min(ax[0],A[i]),Math.max(ax[1],A[i])];bx=[Math.min(bx[0],B[i]),Math.max(bx[1],B[i])]}
  const ja=[0,1,.55][ATTR[a].jit],jb=[0,1,.55][ATTR[b].jit];const sx=v=>pad+(v-ax[0])/((ax[1]-ax[0])||1)*(Wd-2*pad),sy=v=>Hd-pad-(v-bx[0])/((bx[1]-bx[0])||1)*(Hd-2*pad);
  let s='<svg class="mini-sc" viewBox="0 0 '+Wd+' '+Hd+'" aria-hidden="true"><path d="M'+pad+' '+(Hd-pad)+'H'+(Wd-pad)+'M'+pad+' '+pad+'V'+(Hd-pad)+'" stroke="var(--edge)" stroke-width="1.5" fill="none"/>';
  for(let j=0;j<n;j++){const i=j*st+3;s+='<circle cx="'+sx(A[i]+JB[i]*ja).toFixed(1)+'" cy="'+sy(B[i]+JY[i]*jb).toFixed(1)+'" r="2.4" fill="var(--hm)" opacity=".45"/>'}
  return s+'<text x="'+(Wd-pad)+'" y="'+(Hd-4)+'" text-anchor="end" font-size="11" fill="var(--ink-2)">'+esc(a)+' →</text><text x="'+(pad+2)+'" y="12" font-size="11" fill="var(--ink-2)">↑ '+esc(b)+'</text></svg>'}
function hmDetail(){const[a,b]=hmSel,r=corr(a,b);const sgn=r>=0;
  let words=Math.abs(r)<.2?'「'+a+'」 값과 「'+b+'」 값은 거의 따로 움직여요.':sgn?'「'+a+'」 값이 클수록 「'+b+'」 값도 큰 편이에요.':'「'+a+'」 값이 클수록 「'+b+'」 값은 작은 편이에요.';
  const extra=[];const has=(p,q)=>(a===p&&b===q)||(a===q&&b===p);
  if(has('몸무게','BMI'))extra.push('BMI는 몸무게로 계산하는 값이라 거의 같은 정보예요. 교과서 사과 데이터의 종경·횡경처럼 하나로 합쳐 쓸 수 있어요.');
  if(has('수축기혈압','이완기혈압'))extra.push('한 번 잴 때 함께 나오는 두 혈압이에요.');
  if(a==='여학생'||b==='여학생')extra.push('여학생 칸은 남 0, 여 1로 바꾼 값이에요. 음수이면 남학생 쪽 값이 더 큰 편이에요.');
  if(ATTR[a].coded||ATTR[b].coded)if(a!=='여학생'&&b!=='여학생')extra.push('설문 답을 순서대로 번호 매긴 값이라 대략적인 비교예요.');
  const zones=[-1,-.8,-.6,-.4,-.2,.2,.4,.6,.8,1];
  let ruler='<div class="ruler" style="background:linear-gradient(90deg,'+TOK.neg+','+TOK.mid+' 50%,'+TOK.pos+')" aria-hidden="true">'+zones.map(z=>'<span class="zone" style="left:'+((z+1)/2*100)+'%"></span><span class="tk" style="left:'+((z+1)/2*100)+'%">'+(z>0?'+':'')+(z===0?'0':f(z,1))+'</span>').join('')+'<span class="mk" style="left:'+((r+1)/2*100)+'%"></span></div>';
  const goReg=true,ca=CATMAP[a],cb=CATMAP[b],goCt=ca&&cb&&ca!==cb;
  $('hmDetail').innerHTML='<div class="row"><span class="big num">r = '+f(r,2)+'</span><span><b>'+a+' · '+b+'</b><br>'+(Math.abs(r)<.2?'':(sgn?'양의 상관 · ':'음의 상관 · '))+STRENGTH(r)+'</span></div>'+ruler+'<div class="grid2" style="align-items:center"><div>'+miniScatter(a,b)+'</div><div><p style="margin:0 0 6px">'+words+'</p>'+extra.map(t=>'<p class="small muted" style="margin:0 0 4px">'+t+'</p>').join('')+'</div></div>'+
   ((goReg||goCt)?'<div class="btnrow">'+(goReg?'<button type="button" class="acc" data-go="reg">이 두 속성으로 회귀분석 하기 →</button>':'')+(goCt?'<button type="button" data-go="ct">교차표로 자세히 →</button>':'')+'</div>':'')}
$('hmCorr').addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.getAttribute('aria-disabled')==='true')return;hmSel=[b.dataset.a,b.dataset.b];const keep=b.dataset.a+'|'+b.dataset.b;hmRender();const nb=$('hmCorr').querySelector('[data-a="'+hmSel[0]+'"][data-b="'+hmSel[1]+'"]');if(nb)nb.focus()});
$('hmCorr').addEventListener('keydown',e=>{const b=e.target.closest('button');if(!b)return;const names=CSET[hmSet],i=names.indexOf(b.dataset.a),j=names.indexOf(b.dataset.b),mv={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[e.key];if(!mv)return;e.preventDefault();const ni=clamp(i+mv[0],0,names.length-1),nj=clamp(j+mv[1],0,names.length-1);const t=$('hmCorr').querySelector('[data-a="'+names[ni]+'"][data-b="'+names[nj]+'"]');if(t)t.focus()});
$('hmDetail').addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(!b)return;const[a,c]=hmSel;if(b.dataset.go==='reg'){setPair(a,c);goTo('s5')}else{ctSet(CATMAP[a],CATMAP[c]);hmTab(1,true)}});
$('hmSet').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;hmSet=b.dataset.s;$('hmSet').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));if(!CSET[hmSet].includes(hmSel[0])||!CSET[hmSet].includes(hmSel[1]))hmSel=['몸무게','수축기혈압'];if(hmSet==='all'&&hmSel[0]==='몸무게'&&hmSel[1]==='수축기혈압')hmSel=['체형 생각','BMI'];hmRender()});
$('hmCut').addEventListener('input',e=>{hmCut=+e.target.value;$('hmCuto').textContent=hmCut?'|r| < '+f(hmCut,1):'모두 보기';$('hmCorr').querySelectorAll('button').forEach(b=>{if(b.getAttribute('aria-disabled')!=='true')b.classList.toggle('dim',Math.abs(corr(b.dataset.a,b.dataset.b))<hmCut)})});
$('hmCodes').innerHTML=CODES.map(c=>'<li><b>'+c[0]+'</b>: '+c[3]+'</li>').join('');
$('hmWB').textContent='r = '+f(corr('몸무게','BMI'),2);
/* tabs */
function hmTab(i,focus){const tabs=$('hmTabs').querySelectorAll('[role=tab]');tabs.forEach((t,j)=>{t.setAttribute('aria-selected',j===i);t.tabIndex=j===i?0:-1;$('hmP'+j).hidden=j!==i});if(i===2)dnP.resize(),dnP.request();if(focus){tabs[i].focus();goTo('sH')}}
$('hmTabs').addEventListener('click',e=>{const t=e.target.closest('[role=tab]');if(t)hmTab([...$('hmTabs').children].indexOf(t))});
$('hmTabs').addEventListener('keydown',e=>{const tabs=[...$('hmTabs').querySelectorAll('[role=tab]')],i=tabs.indexOf(document.activeElement);if(i<0)return;let n=null;if(e.key==='ArrowRight')n=(i+1)%3;else if(e.key==='ArrowLeft')n=(i+2)%3;else if(e.key==='Home')n=0;else if(e.key==='End')n=2;if(n===null)return;e.preventDefault();hmTab(n);tabs[n].focus()});
/* crosstab */
const CAT={'성별':['남','여'],'비만판정':['저체중','정상','과체중','비만'],'스스로생각한체형':['매우 마름','약간 마름','보통','약간 살찜','매우 살찜'],'라면':['먹지 않음','1~2번','3~5번','매일'],'음료수':['먹지 않음','1~2번','3~5번','매일'],'패스트푸드':['먹지 않음','1~2번','3~5번','매일'],
 '아침식사':['거의 안 먹음','대체로 안 먹음','대체로 먹음','거의 꼭 먹음'],'운동':['거의 안 함','1~2일','3~4일','5일 이상'],'수면':['6시간 이내','6~7시간','7~8시간','8시간 이상'],'게임2시간이상':['아니오','예'],'식단조절경험':['아니오','예'],'혈압높음':['아니오','예'],'군집':['군집1','군집2','군집3']};
const CATLAB={'혈압높음':'혈압높음 (130 이상)','군집':'군집 (7번 결과)','스스로생각한체형':'스스로 생각한 체형','운동':'운동 (하루 30분, 일주일)','라면':'라면 (일주일)','음료수':'음료수 (일주일)','패스트푸드':'패스트푸드 (일주일)','게임2시간이상':'게임 2시간 이상'};
const CATI={};for(const k in CAT){const a=new Uint8Array(N).fill(255),lv=CAT[k];for(let i=0;i<N;i++){const v=k==='혈압높음'?(SBP[i]>=130?'예':'아니오'):k==='군집'?'군집'+(LAB[i]+1):RAW[i][COL[k]];const j=lv.indexOf(v);a[i]=j<0?255:j}CATI[k]=a}
let ctR='비만판정',ctC='스스로생각한체형',ctM='row',ctSel=[1,3];
function ctCount(r,c,idx){const m=CAT[r].map(()=>new Array(CAT[c].length).fill(0)),a=CATI[r],b=CATI[c];if(idx){for(const i of idx)m[a[i]][b[i]]++}else for(let i=0;i<N;i++)m[a[i]][b[i]]++;return m}
function ctTable(r,c,mode,interactive,sel){const m=ctCount(r,c),rs=m.map(x=>x.reduce((p,q)=>p+q,0)),cs=CAT[c].map((_,j)=>m.reduce((p,x)=>p+x[j],0));const val=(i,j)=>mode==='n'?m[i][j]:m[i][j]/rs[i];let mx=0;m.forEach((x,i)=>x.forEach((_,j)=>mx=Math.max(mx,val(i,j))));
  let h='<table class="hm"><thead><tr><th class="corner">↓ '+esc(CATLAB[r]||r)+'<br>'+esc(CATLAB[c]||c)+' →</th>'+CAT[c].map((l,j)=>'<th scope="col"'+(sel&&sel[1]===j?' class="hlc"':'')+'>'+l+'</th>').join('')+'<th class="tot" scope="col">합계</th></tr></thead><tbody>';
  m.forEach((row,i)=>{h+='<tr'+(sel&&sel[0]===i?' class="hlr"':'')+'><th scope="row">'+CAT[r][i]+'</th>';row.forEach((n,j)=>{const v=val(i,j),bg=seqCol(mx?v/mx:0),txt=mode==='n'?fmtN(n):pct(v,1);
    h+='<td>'+(interactive?'<button type="button" data-i="'+i+'" data-j="'+j+'" aria-pressed="'+(!!sel&&sel[0]===i&&sel[1]===j)+'" aria-label="'+CAT[r][i]+' · '+CAT[c][j]+': '+fmtN(n)+'명, 가로줄 '+pct(n/rs[i],1)+'" style="background:'+bg+';color:'+txtOn(bg)+'">'+txt+'</button>':'<span class="cell" style="background:'+bg+';color:'+txtOn(bg)+'">'+txt+'</span>')+'</td>'});
    h+='<td class="tot">'+fmtN(rs[i])+'</td></tr>'});
  h+='<tr><th scope="row" class="tot">합계</th>'+cs.map(n=>'<td class="tot">'+fmtN(n)+'</td>').join('')+'<td class="tot">'+fmtN(N)+'</td></tr></tbody></table>';return{h,m,rs,cs,mx}}
function ctRender(){const T=ctTable(ctR,ctC,ctM,true,ctSel);$('ctGrid').innerHTML=T.h;
  $('ctR').value=ctR;$('ctC').value=ctC;$('ctMode').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===ctM));
  $('ctEx').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.r===ctR&&b.dataset.c===ctC));
  if(!ctSel){$('ctDetail').innerHTML='<span class="muted">칸을 눌러 보세요. 그 칸의 학생 수와 비율이 여기에 나와요.</span>';return}
  const[i,j]=ctSel,n=T.m[i][j],lr=CAT[ctR][i],lc=CAT[ctC][j];
  $('ctDetail').innerHTML='<div class="row"><span class="big num">'+fmtN(n)+'명</span><span>「'+ctR+' = '+lr+'」 그리고 「'+ctC+' = '+lc+'」</span></div><p style="margin:6px 0 0">「'+ctR+' = '+lr+'」 학생 <b>'+fmtN(T.rs[i])+'명</b> 중 <span class="hl">'+pct(n/T.rs[i],1)+'</span> · 전체 학생 중 '+pct(n/N,1)+'</p>'}
function ctSet(r,c){if(r===c)return;ctR=r;ctC=c;ctSel=null;ctRender()}
const ctOpts=Object.keys(CAT).map(k=>'<option value="'+k+'">'+(CATLAB[k]||k)+'</option>').join('');$('ctR').innerHTML=ctOpts;$('ctC').innerHTML=ctOpts;
const CTEX=[['비만판정','스스로생각한체형','몸 · 생각'],['성별','운동','성별 · 운동'],['게임2시간이상','수면','게임 · 수면'],['라면','패스트푸드','라면 · 패스트푸드'],['군집','성별','군집 · 성별']];
$('ctEx').innerHTML=CTEX.map(e=>'<button type="button" data-r="'+e[0]+'" data-c="'+e[1]+'" aria-pressed="false">'+e[2]+'</button>').join('');
$('ctEx').addEventListener('click',e=>{const b=e.target.closest('button');if(b)ctSet(b.dataset.r,b.dataset.c)});
$('ctR').addEventListener('change',e=>{const v=e.target.value;if(v===ctC){ctC=ctR}ctR=v;ctSel=null;ctRender()});
$('ctC').addEventListener('change',e=>{const v=e.target.value;if(v===ctR){ctR=ctC}ctC=v;ctSel=null;ctRender()});
$('ctSwap').onclick=()=>{[ctR,ctC]=[ctC,ctR];if(ctSel)ctSel=[ctSel[1],ctSel[0]];ctRender()};
$('ctMode').addEventListener('click',e=>{const b=e.target.closest('button');if(b){ctM=b.dataset.m;ctRender()}});
$('ctGrid').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;ctSel=[+b.dataset.i,+b.dataset.j];ctRender();const nb=$('ctGrid').querySelector('[data-i="'+ctSel[0]+'"][data-j="'+ctSel[1]+'"]');if(nb)nb.focus()});
/* density */
const dnP=new Plot($('dnPlot'),{x:[10,52],y:[70,190],xt:[10,20,30,40,50],yt:[80,100,120,140,160,180],xl:'BMI',yl:'수축기혈압 (mmHg)',aspect:.6,maxH:420});
let dnX='BMI',dnY='수축기혈압',dnB=24,dnMode='heat',DN=null,dnHov=-1;
function dnCompute(){const ax=ATTR[dnX],ay=ATTR[dnY],nb=dnB,cnt=new Int32Array(nb*nb),X=ax.a,Y=ay.a;let out=0;for(let i=0;i<N;i++){const bx=Math.floor((X[i]-ax.x[0])/(ax.x[1]-ax.x[0])*nb),by=Math.floor((Y[i]-ay.x[0])/(ay.x[1]-ay.x[0])*nb);if(bx<0||bx>=nb||by<0||by>=nb){out++;continue}cnt[by*nb+bx]++}
  let mx=0,mi=0;for(let k=0;k<cnt.length;k++)if(cnt[k]>mx){mx=cnt[k];mi=k}return DN={nb,cnt,mx,mi,out,ax,ay}}
const binTxt=(k)=>{const{nb,ax,ay}=DN,bx=k%nb,by=Math.floor(k/nb),w=(ax.x[1]-ax.x[0])/nb,hh=(ay.x[1]-ay.x[0])/nb;return dnX+' '+f(ax.x[0]+bx*w,1)+'~'+f(ax.x[0]+(bx+1)*w,1)+', '+dnY+' '+f(ay.x[0]+by*hh,1)+'~'+f(ay.x[0]+(by+1)*hh,1)};
function dnPaint(fade){const D=dnCompute();const ax=ATTR[dnX],ay=ATTR[dnY];Object.assign(dnP.o,{x:ax.x,y:ay.x,xt:ax.t,yt:ay.t,xl:axl(dnX),yl:axl(dnY)});dnP.dirty=true;
  dnP.setPaint((x,p)=>{if(dnMode==='dot'){paintPoints(x,p,ALL,ax.a,ay.a,ax.jit?JB:null,ay.jit?JY:null,()=>[TOK.pt,1,3.2,TOK.alpha]);return}
    const d=p.dpr,w=(ax.x[1]-ax.x[0])/D.nb,hh=(ay.x[1]-ay.x[0])/D.nb;for(let k=0;k<D.cnt.length;k++){const c=D.cnt[k];if(!c)continue;const bx=k%D.nb,by=Math.floor(k/D.nb);const x0=p.sx(ax.x[0]+bx*w),x1=p.sx(ax.x[0]+(bx+1)*w),y0=p.sy(ay.x[0]+(by+1)*hh),y1=p.sy(ay.x[0]+by*hh);x.fillStyle=seqCol(.12+.88*Math.sqrt(c/D.mx));x.fillRect(Math.round(x0*d),Math.round(y0*d),Math.max(1,Math.round((x1-x0)*d)-1),Math.max(1,Math.round((y1-y0)*d)-1))}},fade);
  $('dnBinso').textContent=D.nb+' × '+D.nb;
  $('dnScale').innerHTML=dnMode==='heat'?'<span>1명</span><span class="bar" style="background:linear-gradient(90deg,'+seqCol(.12)+','+seqCol(1)+')"></span><span>'+fmtN(D.mx)+'명 (가장 많은 칸)</span>':'';
  $('dnPlot').setAttribute('aria-label',dnX+' · '+dnY+' 밀도 히트맵. 가장 많이 몰린 칸: '+binTxt(D.mi)+', '+fmtN(D.mx)+'명');
  dnInfo()}
function dnInfo(){const k=dnHov>=0?dnHov:DN.mi,c=DN.cnt[k];$('dnInfo').innerHTML=(dnHov>=0?'<b>이 칸</b>: ':'<b>가장 많이 몰린 칸</b>: ')+binTxt(k)+' → <span class="hl">'+fmtN(c)+'명</span> (전체의 '+pct(c/N,1)+')'+(dnHov>=0?'':'<br><span class="small muted">그림 위에 마우스를 올리거나 눌러 보세요.</span>')}
dnP.overlay=(x,p)=>{if(dnMode!=='heat')return;const D=DN,ax=D.ax,ay=D.ay,w=(ax.x[1]-ax.x[0])/D.nb,hh=(ay.x[1]-ay.x[0])/D.nb;for(const[k,col,lw]of[[D.mi,TOK.ink,2],[dnHov,TOK.red,2.5]]){if(k<0)continue;const bx=k%D.nb,by=Math.floor(k/D.nb);x.strokeStyle=col;x.lineWidth=lw;x.strokeRect(p.sx(ax.x[0]+bx*w),p.sy(ay.x[0]+(by+1)*hh),p.sx(ax.x[0]+(bx+1)*w)-p.sx(ax.x[0]+bx*w),p.sy(ay.x[0]+by*hh)-p.sy(ay.x[0]+(by+1)*hh))}};
(function(){const cv=$('dnPlot');const pick=e=>{const r=cv.getBoundingClientRect(),vx=dnP.ix(e.clientX-r.left),vy=dnP.iy(e.clientY-r.top),ax=DN.ax,ay=DN.ay,bx=Math.floor((vx-ax.x[0])/(ax.x[1]-ax.x[0])*DN.nb),by=Math.floor((vy-ay.x[0])/(ay.x[1]-ay.x[0])*DN.nb);return(bx<0||by<0||bx>=DN.nb||by>=DN.nb)?-1:by*DN.nb+bx};
  let raf=0,last=null;cv.addEventListener('pointermove',e=>{last=e;if(!raf)raf=requestAnimationFrame(()=>{raf=0;if(dnMode!=='heat')return;const k=pick(last);if(k!==dnHov){dnHov=k;dnInfo();dnP.request()}})});
  cv.addEventListener('pointerdown',e=>{if(dnMode!=='heat')return;dnHov=pick(e);dnInfo();dnP.request()});
  cv.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'){dnHov=-1;dnInfo();dnP.request()}})})();
const dnOpts=MEAS.map(n=>'<option value="'+n+'">'+n+'</option>').join('');$('dnX').innerHTML=dnOpts;$('dnY').innerHTML=dnOpts;$('dnX').value=dnX;$('dnY').value=dnY;
$('dnX').addEventListener('change',e=>{const v=e.target.value;if(v===dnY){dnY=dnX;$('dnY').value=dnY}dnX=v;dnHov=-1;dnPaint(true)});
$('dnY').addEventListener('change',e=>{const v=e.target.value;if(v===dnX){dnX=dnY;$('dnX').value=dnX}dnY=v;dnHov=-1;dnPaint(true)});
$('dnBins').addEventListener('input',e=>{dnB=+e.target.value;dnHov=-1;dnPaint(false)});
$('dnMode').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;dnMode=b.dataset.m;$('dnMode').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));dnHov=-1;dnPaint(true)});
hmRender();ctRender();dnPaint(false);

/* ================= 6 clustering ================= */
$('zNote').textContent='BMI 평균 '+f(KM.mb,2)+', 표준편차 '+f(KM.sb,2)+' · 혈압 평균 '+f(KM.ms,2)+', 표준편차 '+f(KM.ss,2);
const kmP=new Plot($('kmPlot'),{x:[10,52],y:[70,190],xt:[10,20,30,40,50],yt:[80,100,120,140,160,180],xl:'BMI',yl:'수축기혈압 (mmHg)',aspect:.6,maxH:440});
const STARTS={};for(const k in DEFSTART)STARTS[k]=DEFSTART[k].map(p=>p.slice());
let kmK=3,KMV=kmeansZ(KM.zx,KM.zy,STARTS[3]),kmS=0,kmCen=KMV.states[0].c.map(KM.toReal),kmPlayT=0,kmDrag=-1,kmSel=0,kmPreset=true;
function kmPaint(fade){const lab=KMV.states[kmS].lab;kmP.setPaint((x,p)=>paintPoints(x,p,ALL,BMI,SBP,JX,JY,i=>[CCOL(lab[i]),lab[i]+1,4,TOK.alpha+.08]),fade)}
kmP.overlay=(x,p)=>{const k=kmK;if(kmDrag<0)for(let q=0;q<k;q++){x.strokeStyle=TOK.ink;x.lineWidth=1.3;x.beginPath();for(let s=0;s<=kmS;s++){const c=KM.toReal(KMV.states[s].c[q]);const X=p.sx(c[0]),Y=p.sy(c[1]);s?x.lineTo(X,Y):x.moveTo(X,Y)}x.stroke()}
  for(let q=0;q<k;q++)centerMark(x,p.sx(kmCen[q][0]),p.sy(kmCen[q][1]),q,{r:10,sel:document.activeElement===p.c&&q===kmSel||kmDrag===q})};
function kmRun(){KMV=kmeansZ(KM.zx,KM.zy,STARTS[kmK]);$('kmRange').max=KMV.moves;return KMV}
function kmGo(s,anim=true){s=clamp(s,0,KMV.moves);const from=kmCen.map(p=>p.slice()),to=KMV.states[s].c.map(KM.toReal);kmS=s;$('kmRange').value=s;$('kmRangeO').textContent=s+' / '+KMV.moves;kmPaint(anim);
  tween(anim?450:0,e=>{kmCen=to.map((t,k)=>{const fp=from[k]||t;return[fp[0]+(t[0]-fp[0])*e,fp[1]+(t[1]-fp[1])*e]});kmP.request()});kmStatus()}
function kmStatus(){const st=KMV.states[kmS],end=kmS===KMV.moves;const msg=kmS===0?'시작: 학생마다 가장 가까운 중심점의 군집에 넣었어요.':end?kmS+'번 옮기고 끝났어요! 더 이상 바뀌지 않아요.':kmS+'번째: 중심점을 평균 자리로 옮기고 다시 나눴어요.';
  $('kmStatus').innerHTML=(kmPreset&&kmK===3?'<b class="ink-c">구글 시트와 같은 시작점</b> · ':'<b>내가 정한 시작점</b> · ')+msg+'<div class="sizes">'+st.sizes.map((n,k)=>'<span style="--cc:var(--c'+(k+1)+')"><i class="mark s'+(k+1)+'"></i>군집'+(k+1)+' <b>'+fmtN(n)+'</b>명</span>').join('')+'<span>오차 제곱합 <b class="ink-c" style="font-size:1.15rem">'+f(st.sse,1)+'</b></span></div>';
  $('kmStep').disabled=end;$('kmEnd').disabled=end;drawElbow()}
function kmStop(){clearTimeout(kmPlayT);kmPlayT=0;$('kmPlay').setAttribute('aria-pressed','false');$('kmPlay').textContent='자동 재생'}
function kmSetK(k){kmStop();kmK=k;$('kmK').value=k;$('kmKo').textContent=k;kmPreset=k===3&&STARTS[3].every((p,i)=>p[0]===START[i][0]&&p[1]===START[i][1]);kmSel=Math.min(kmSel,k-1);kmRun();kmCen=KMV.states[0].c.map(KM.toReal);kmGo(0,false)}
function kmUsePreset(){STARTS[3]=START.map(p=>p.slice());kmSetK(3);kmPreset=true;kmStatus()}
function kmMoveStart(q,z,full){STARTS[kmK][q]=[clamp(z[0],-3,6.5),clamp(z[1],-3.6,7.6)];kmPreset=false;
  if(full){kmRun();kmCen=KMV.states[0].c.map(KM.toReal);kmGo(0,false)}else{KMV={states:[assign(KM.zx,KM.zy,STARTS[kmK])],moves:0};KMV.final=KMV.states[0];kmS=0;kmCen=KMV.states[0].c.map(KM.toReal);kmPaint(false);$('kmRange').max=0;$('kmRange').value=0;$('kmRangeO').textContent='0';kmStatus()}}
$('kmPreset').onclick=kmUsePreset;$('kmReset').onclick=()=>{kmStop();kmGo(0)};$('kmStep').onclick=()=>{kmStop();kmGo(kmS+1)};$('kmEnd').onclick=()=>{kmStop();kmGo(KMV.moves)};
$('kmRange').addEventListener('input',e=>{kmStop();kmGo(+e.target.value)});
$('kmK').addEventListener('input',e=>kmSetK(+e.target.value));
$('kmPlay').onclick=()=>{if(kmPlayT){kmStop();return}if(kmS>=KMV.moves)kmGo(0);$('kmPlay').setAttribute('aria-pressed','true');$('kmPlay').textContent='멈춤';const tick=()=>{if(kmS>=KMV.moves){kmStop();return}kmGo(kmS+1);kmPlayT=setTimeout(tick,700)};kmPlayT=setTimeout(tick,400)};
(function(){const cv=$('kmPlot');let pend=null,raf=0;const pos=e=>{const r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
  cv.addEventListener('pointerdown',e=>{const[px,py]=pos(e);let best=-1,bd=24;for(let q=0;q<kmK;q++){const d=Math.hypot(px-kmP.sx(kmCen[q][0]),py-kmP.sy(kmCen[q][1]));if(d<bd){bd=d;best=q}}if(best<0)return;kmStop();kmDrag=best;kmSel=best;try{cv.setPointerCapture(e.pointerId)}catch(_){}cv.classList.add('dragging');e.preventDefault();
    if(kmS!==0){kmMoveStart(best,KMV.states[0].c[best],false)}});
  cv.addEventListener('pointermove',e=>{if(kmDrag<0)return;pend=pos(e);if(!raf)raf=requestAnimationFrame(()=>{raf=0;if(kmDrag<0||!pend)return;kmMoveStart(kmDrag,KM.toZ([kmP.ix(pend[0]),kmP.iy(pend[1])]),false);kmP.render()})});
  const up=()=>{if(kmDrag<0)return;const q=kmDrag;kmDrag=-1;cv.classList.remove('dragging');kmMoveStart(q,STARTS[kmK][q],true)};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  cv.addEventListener('keydown',e=>{if(/^[1-5]$/.test(e.key)&&+e.key<=kmK){kmSel=+e.key-1;kmP.request();e.preventDefault();return}
    const st=e.shiftKey?.5:.1,d={ArrowLeft:[-st,0],ArrowRight:[st,0],ArrowUp:[0,st],ArrowDown:[0,-st]}[e.key];
    if(d){e.preventDefault();kmStop();const c=STARTS[kmK][kmSel];kmMoveStart(kmSel,[c[0]+d[0],c[1]+d[1]],true)}else if(e.key==='Enter'){e.preventDefault();kmGo(KMV.moves)}});
  cv.addEventListener('focus',()=>kmP.request());cv.addEventListener('blur',()=>kmP.request())})();
const PROF=['여학생','비만','혈압높음','살쪘다고생각','식단조절','운동거의안함','잠6시간이내','라면주3회이상','패스트푸드주3회이상'];
$('ccards').innerHTML=[0,1,2].map(k=>{const idx=CL[k],c=KM.toReal(KM.final.c[k]);return'<div class="ccard" style="--cc:var(--c'+(k+1)+')"><h4><i class="mark s'+(k+1)+'"></i>군집'+(k+1)+'</h4><div class="nm">'+CNAME[k]+'</div><div class="who num"><b class="big" style="font-size:1.6rem;color:var(--ink)">'+fmtN(idx.length)+'</b>명 · 중심 BMI '+f(c[0],1)+', 혈압 '+f(c[1],1)+'</div><ul class="bars">'+PROF.map(n=>{const v=rate(IT[n],idx),a=rate(IT[n],ALL);return'<li><span>'+n+'</span><span class="track"><span class="fill" style="width:'+v*100+'%"></span><span class="ref" style="left:'+a*100+'%"></span></span><span class="v">'+pct(v,1)+'</span></li>'}).join('')+'</ul></div>'}).join('');
let ELBOW=null,elbW=0;
function computeElbow(){ELBOW=[];for(let k=1;k<=6;k++){let best=Infinity;for(let r=0;r<4;r++)best=Math.min(best,kmeansPP(KM.zx,KM.zy,k,1000+k*17+r));if(k===3)best=Math.min(best,KM.final.sse);ELBOW.push(best)}drawElbow()}
function drawElbow(){if(!ELBOW)return;const v=ELBOW,Wd=Math.max(300,$('elbow').clientWidth-16),Hd=Wd<560?230:280,l=60,r=40,t=30,b=44,mx=Math.ceil(v[0]/5000)*5000;elbW=$('elbow').clientWidth;const X=k=>l+(k-1)/5*(Wd-l-r),Y=s=>t+(1-s/mx)*(Hd-t-b);
  const cur=KMV.final.sse;let s='<svg viewBox="0 0 '+Wd+' '+Hd+'" width="'+Wd+'" height="'+Hd+'" role="img" aria-label="k에 따른 오차 제곱합: '+v.map((x,i)=>'k='+(i+1)+' '+f(x,0)).join(', ')+'. 지금 결과 k='+kmK+' '+f(cur,0)+'">';
  for(let g=0;g<=mx;g+=5000)s+='<line x1="'+l+'" x2="'+(Wd-r)+'" y1="'+Y(g)+'" y2="'+Y(g)+'" stroke="var(--grid)"/><text x="'+(l-8)+'" y="'+(Y(g)+4)+'" text-anchor="end" font-size="12" fill="var(--ink-2)">'+fmtN(g)+'</text>';
  for(let k=1;k<=6;k++)s+='<text x="'+X(k)+'" y="'+(Hd-b+20)+'" text-anchor="middle" font-size="12" fill="'+(k===kmK?'var(--clu)':'var(--ink-2)')+'" font-weight="'+(k===kmK?700:400)+'">'+k+'</text>';
  s+='<text x="'+(Wd-r)+'" y="'+(Hd-4)+'" text-anchor="end" font-size="12" fill="var(--ink-2)">군집 수 k →</text><text x="4" y="14" font-size="12" fill="var(--ink-2)">↑ 오차 제곱합</text>';
  s+='<polyline fill="none" stroke="var(--clu)" stroke-width="2.5" points="'+v.map((x,i)=>X(i+1)+','+Y(x)).join(' ')+'"/>';
  v.forEach((x,i)=>{const k=i+1;s+='<circle cx="'+X(k)+'" cy="'+Y(x)+'" r="'+(k===kmK?7:4.5)+'" fill="'+(k===kmK?'var(--clu)':'var(--card)')+'" stroke="var(--clu)" stroke-width="2"/><text x="'+(X(k)+(k===1?10:6))+'" y="'+(Y(x)-11)+'" font-size="12" fill="var(--ink)" text-anchor="'+(k===1?'start':'middle')+'">'+fmtN(x)+'</text>'});
  const cx=X(kmK),cy=Y(cur);s+='<path d="M'+cx+' '+(cy-8)+'l8 8-8 8-8-8z" fill="none" stroke="var(--red)" stroke-width="2"/><text x="'+(cx+12)+'" y="'+(cy+18)+'" font-size="12" fill="var(--red)">이 시작점의 결과 '+fmtN(cur)+'</text>';
  $('elbow').innerHTML=s+'</svg><p class="cap">원 = k마다 시작 자리를 여러 번 바꿔 가장 작게 나온 값 · 빨간 마름모 = 지금 시작점으로 끝까지 계산한 결과</p>'}
new ResizeObserver(()=>{if(ELBOW&&$('elbow').clientWidth!==elbW)drawElbow()}).observe($('elbow'));
kmGo(0,false);

/* ================= 7 association ================= */
let selA=[IT['라면주3회이상']],selB=IT['패스트푸드주3회이상'];
$('pickA').innerHTML=ITEMS.map((n,i)=>'<button type="button" data-i="'+i+'" aria-pressed="false">'+esc(n)+'</button>').join('');
$('pickB').innerHTML=ITEMS.map((n,i)=>'<button type="button" data-i="'+i+'" aria-pressed="false">'+esc(n)+'</button>').join('');
$('exBtns').innerHTML=EX.map((e,i)=>'<button type="button" data-x="'+i+'" aria-pressed="false">'+e[0].join(' & ')+' → '+e[1]+'</button>').join('');
function ruleCalc(A,B){const am=A.reduce((m,k)=>m|1<<k,0),bb=1<<B,nA=F_ALL[am],nAB=F_ALL[am|bb],nB=F_ALL[bb];const s=nAB/N,c=nA?nAB/nA:0,sb=nB/N;return{nA,nAB,nB,s,c,sb,l:sb?c/sb:0}}
let BUILT=null;
function buildRule(){const A=selA,B=selB,r=ruleCalc(A,B);BUILT=r;
  $('pickA').querySelectorAll('button').forEach(b=>{const i=+b.dataset.i;b.setAttribute('aria-pressed',A.includes(i));b.disabled=i===B});
  $('pickB').querySelectorAll('button').forEach(b=>{const i=+b.dataset.i;b.setAttribute('aria-pressed',i===B);b.disabled=A.includes(i)});
  $('exBtns').querySelectorAll('button').forEach((b,i)=>{const e=EX[i];b.setAttribute('aria-pressed',e[1]===ITEMS[B]&&e[0].length===A.length&&e[0].every(n=>A.includes(IT[n])))});
  const pA=r.nA/N,pB=r.nB/N,pAB=r.nAB/N,off=pA-pAB;
  const put=(id,l,w)=>{const el=$(id);el.style.left=(l*100)+'%';el.style.width=Math.max(w*100,w>0?.4:0)+'%'};
  put('vA',0,pA);put('vAB1',off,pAB);put('vB',off,pB);put('vAB2',off,pAB);
  const an=A.map(k=>ITEMS[k]).join(' & '),bn=ITEMS[B];
  $('vLab').innerHTML='<b class="ink-a">A</b> '+esc(an)+' '+fmtN(r.nA)+'명 · <b>B</b> '+esc(bn)+' '+fmtN(r.nB)+'명 · 빗금 = 함께 <b>'+fmtN(r.nAB)+'</b>명 · 전체 '+fmtN(N)+'명';
  $('ruleBig').innerHTML='<div class="bn"><span class="lab">지지도</span><span class="big num">'+f(r.s,4)+'</span></div><div class="bn"><span class="lab">신뢰도</span><span class="big num">'+f(r.c,4)+'</span></div><div class="bn"><span class="lab">향상도</span><span class="big num">'+f(r.l,2)+'</span></div>';
  $('ruleSentence').innerHTML=r.nA?'A인 학생 중 <span class="hl">'+pct(r.c,1)+'</span>는 B도 있어요. B의 원래 비율은 '+pct(r.sb,1)+' → 향상도 <b class="ink-a">'+f(r.l,2)+'배</b>. '+(r.l>1.05?'함께 더 자주 나타나요.':r.l<0.95?'함께 덜 나타나요.':'거의 관계가 없어요.'):'A인 학생이 없어요.';
  $('fx1').textContent=fmtN(r.nAB);$('fx2').textContent=fmtN(N);$('fx3').textContent=f(r.s,4);$('fy1').textContent=fmtN(r.nAB);$('fy2').textContent=fmtN(r.nA);$('fy3').textContent=f(r.c,4);$('fz1').textContent=f(r.c,4);$('fz2').textContent=f(r.sb,4);$('fz3').textContent=f(r.l,2);
  return r}
$('pickA').addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;const i=+b.dataset.i;if(selA.includes(i)){if(selA.length>1)selA=selA.filter(x=>x!==i)}else{selA=[...selA,i];if(selA.length>2)selA=selA.slice(1)}buildRule()});
$('pickB').addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;selB=+b.dataset.i;buildRule()});
$('exBtns').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const x=EX[+b.dataset.x];selA=x[0].map(n=>IT[n]);selB=IT[x[1]];buildRule()});
buildRule();
$('qaLift').textContent='네, 함께 가요. 향상도 '+f(findRule(RULES_ALL,['라면주3회이상'],'패스트푸드주3회이상').l,2);
const EXKEYS=new Set(EX.map(e=>ruleName(findRule(RULES_ALL,e[0],e[1]))));
function liftCell(l,mx){return'<span class="lift"><span class="lt"><span class="lf" style="width:'+Math.min(100,l/mx*100)+'%"></span><span class="l1" style="left:'+(1/mx*100)+'%"></span></span>'+f(l,2)+'</span>'}
let ruleShow=10;
function ruleTable(){const ms=+$('minS').value,mc=+$('minC').value,q=$('ruleQ').value.trim(),so=$('ruleSort').value;$('minSo').textContent=f(ms,3);$('minCo').textContent=f(mc,2);
  let rs=RULES_ALL.filter(r=>r.s>=ms-1e-12&&r.c>=mc-1e-12&&(!q||ruleName(r).includes(q)));rs.sort((a,b)=>b[so]-a[so]||b.l-a.l);
  $('ruleCount').textContent='규칙 '+fmtN(rs.length)+'개 중 '+Math.min(ruleShow,rs.length)+'개';const show=rs.slice(0,ruleShow),mx=Math.max(3,...show.map(r=>r.l));
  $('ruleTable').innerHTML='<thead><tr><th>규칙 (A → B)</th><th class="n">지지도</th><th class="n">신뢰도</th><th>향상도</th><th class="n">함께 / A</th></tr></thead><tbody>'+(rs.length?show.map(r=>'<tr'+(EXKEYS.has(ruleName(r))?' class="ex"':'')+'><td>'+ruleHTML(r)+'</td><td class="n">'+f(r.s,4)+'</td><td class="n">'+f(r.c,4)+'</td><td>'+liftCell(r.l,mx)+'</td><td class="n">'+fmtN(r.nAB)+' / '+fmtN(r.nA)+'</td></tr>').join(''):'<tr><td colspan="5">조건에 맞는 규칙이 없어요. 기준을 낮춰 보세요.</td></tr>')+'</tbody>';
  $('ruleMore').hidden=rs.length<=ruleShow}
let rtRaf=0;const rtReq=()=>{ruleShow=10;if(!rtRaf)rtRaf=requestAnimationFrame(()=>{rtRaf=0;ruleTable()})};
['minS','minC','ruleQ','ruleSort'].forEach(id=>$(id).addEventListener('input',rtReq));$('ruleMore').onclick=()=>{ruleShow+=10;ruleTable()};ruleTable();

/* ================= 8 combined ================= */
$('cmbSeg').innerHTML=GROUPS.map((g,i)=>'<button type="button" data-i="'+i+'" aria-pressed="'+(i===0)+'">'+g.lab+'</button>').join('');
const cR=new Plot($('cmbReg'),{x:[30,160],y:[70,190],xt:[40,80,120,160],yt:[80,100,120,140,160,180],xl:'몸무게',yl:'수축기혈압',aspect:.8,maxH:360,minH:230,m:{l:40}});
const cC=new Plot($('cmbClu'),{x:[10,52],y:[70,190],xt:[10,20,30,40,50],yt:[80,100,120,140,160,180],xl:'BMI',yl:'수축기혈압',aspect:.8,maxH:360,minH:230,m:{l:40}});
let cG=0;const cLine={a:REG.all.a,b:REG.all.b};const INGROUP=new Uint8Array(N);let CMB=null;
function cmbCompute(gi){const g=GROUPS[gi],R=linreg(W,SBP,g.idx),sz=[0,0,0];for(const i of g.idx)sz[LAB[i]]++;const rs=mineRules(g.idx,{minS:.05,minC:.3}).sort((a,b)=>b.l-a.l).slice(0,6);return{g,R,sz,rs,fem:rate(IT['여학생'],g.idx),sbp:mean(SBP,g.idx)}}
function cmbSet(gi,first){cG=gi;const C=cmbCompute(gi),g=C.g;CMB=C;INGROUP.fill(0);for(const i of g.idx)INGROUP[i]=1;const all=gi===0;
  cR.setPaint((x,p)=>{if(!all)paintPoints(x,p,ALL,W,SBP,JX,JY,i=>INGROUP[i]?null:[TOK.faded,1,2.6,.12]);paintPoints(x,p,g.idx,W,SBP,JX,JY,()=>[TOK.reg,1,2.8,TOK.alpha])},!first);
  cC.setPaint((x,p)=>{if(!all)paintPoints(x,p,ALL,BMI,SBP,JX,JY,i=>INGROUP[i]?null:[TOK.faded,1,2.6,.12]);paintPoints(x,p,g.idx,BMI,SBP,JX,JY,i=>[CCOL(LAB[i]),LAB[i]+1,3.4,TOK.alpha+.06])},!first);
  const s={a:cLine.a,b:cLine.b};tween(first?0:450,e=>{cLine.a=s.a+(C.R.a-s.a)*e;cLine.b=s.b+(C.R.b-s.b)*e;cR.request()});
  $('cmbRegTxt').innerHTML=eqHTML(C.R.a,C.R.b)+' &nbsp;<span class="math"><i>R</i><sup>2</sup> = '+f(C.R.r2,3)+'</span> · '+fmtN(C.R.n)+'명';
  $('cmbCluTxt').innerHTML='<div class="sizes">'+C.sz.map((n,k)=>'<span style="--cc:var(--c'+(k+1)+')"><i class="mark s'+(k+1)+'"></i>군집'+(k+1)+' '+pct(n/g.idx.length,0)+'</span>').join('')+'</div>';
  const mx=Math.max(3,...C.rs.map(r=>r.l));
  $('cmbRules').innerHTML='<thead><tr><th>규칙 (A → B)</th><th class="n">지지도</th><th class="n">신뢰도</th><th>향상도</th></tr></thead><tbody>'+C.rs.map(r=>'<tr><td>'+ruleHTML(r)+'</td><td class="n">'+f(r.s,3)+'</td><td class="n">'+f(r.c,3)+'</td><td>'+liftCell(r.l,mx)+'</td></tr>').join('')+'</tbody>';
  const top=C.rs[0];
  $('cmbSum').innerHTML='<b style="font-size:1.05rem">'+g.lab+(g.key[0]==='c'?' · '+CNAME[+g.key[1]]:'')+'</b><br><span class="big" style="font-size:1.5rem;color:var(--ink)">'+fmtN(g.idx.length)+'</span>명 · 여학생 <b>'+pct(C.fem,1)+'</b> · 평균 혈압 <b>'+f(C.sbp,1)+'</b><br><span class="ink-r">회귀 기울기 <b>'+f(C.R.a,3)+'</b></span> · <span class="ink-c">가장 많은 군집: 군집'+(C.sz.indexOf(Math.max(...C.sz))+1)+'</span><br>'+(top?'<span class="ink-a">1등 규칙: '+esc(ruleName(top))+' (향상도 <b>'+f(top.l,2)+'</b>)</span>':'');
  $('cmbWhy').hidden=g.key[0]!=='c';
  $('cmbSeg').querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',i===gi))}
cR.overlay=(x,p)=>{haloLine(x,p,REG.all.a,REG.all.b,TOK['ink-2'],1.5,[6,5]);haloLine(x,p,cLine.a,cLine.b,TOK.reg,3)};
cC.overlay=(x,p)=>{for(let k=0;k<3;k++){const c=KM.toReal(KM.final.c[k]);centerMark(x,p.sx(c[0]),p.sy(c[1]),k,{r:8})}};
$('cmbSeg').addEventListener('click',e=>{const b=e.target.closest('button');if(b)cmbSet(+b.dataset.i)});
cmbSet(0,true);

/* ================= 10 insights ================= */
const ramR=findRule(RULES_ALL,['라면주3회이상'],'패스트푸드주3회이상');const crate=n=>[0,1,2].map(k=>rate(IT[n],CL[k]));
const WR=[0,1,2].map(k=>withinRule(CL[k],['살쪘다고생각'],'식단조절'));const FEMC=crate('여학생');
const tagR='<span class="tag t-reg">회귀</span>',tagC='<span class="tag t-clu">군집</span>',tagA='<span class="tag t-asc">연관</span>',tagH='<span class="tag t-hm">히트맵</span>';
function hbars(rows,max){const Wd=320,rh=26;let s='<svg viewBox="0 0 '+Wd+' '+(rows.length*rh+4)+'" width="'+Wd+'" role="img" aria-label="'+rows.map(r=>r[0]+' '+pct(r[1],1)).join(', ')+'">';rows.forEach((r,i)=>{const y=i*rh+4,w=Math.max(0,r[1]/max*(Wd-170));s+='<text x="0" y="'+(y+15)+'" font-size="12" fill="var(--ink-2)">'+r[0]+'</text><rect x="104" y="'+(y+4)+'" width="'+(Wd-170)+'" height="14" rx="3" fill="var(--shelf)"/><rect x="104" y="'+(y+4)+'" width="'+w.toFixed(1)+'" height="14" rx="3" fill="'+r[2]+'"/><text x="'+(Wd-58)+'" y="'+(y+15)+'" font-size="12" font-weight="700" fill="var(--ink)">'+pct(r[1],1)+'</text>'});return s+'</svg>'}
const NORM=sel(ALL,i=>RAW[i][COL['비만판정']]==='정상');const thinkR=idx=>rate(IT['살쪘다고생각'],idx);
const NI={n:NORM.length,all:thinkR(NORM),m:thinkR(sel(NORM,i=>!FEM[i])),f:thinkR(sel(NORM,i=>FEM[i])),nThink:Math.round(thinkR(NORM)*NORM.length)};
const OBESE=sel(ALL,i=>BIN[IT['비만']][i]);const OBN=1-thinkR(OBESE);
const exr=idx=>rate(IT['운동거의안함'],idx);
const EXR={all:exr(ALL),m:exr(MALE),f:exr(FEMALE),c:CL.map(exr),cm:CL.map(c=>exr(sel(c,i=>!FEM[i]))),cf:CL.map(c=>exr(sel(c,i=>FEM[i])))};
const P60={m:REG.m.a*60+REG.m.b,f:REG.f.a*60+REG.f.b};
const ev=(v,l,c)=>'<div style="--ec:var('+(c||'--ink')+')"><span class="v">'+v+'</span><span class="l">'+l+'</span></div>';
const INSIGHTS=[
 {tags:tagR,h:'몸무게는 혈압의 일부만 설명해요',q:'혈압이 학생마다 다른 정도 중 몸무게로 설명되는 비율은 몇 %일까요?',type:'pct',ans:REG.all.r2,big:'약 '+pct(REG.all.r2,0),
  evid:()=>ev('+'+f(REG.all.a*10,1),'몸무게 10kg ↑ → 수축기혈압 (mmHg)','--reg')+ev(f(REG.all.r,2),'상관계수 r · 상관이 있다','--reg')+ev(f(REG.all.r2,2),'결정계수 R² · 나머지 약 '+pct(1-REG.all.r2,0)+'는 다른 데서','--reg'),
  viz:()=>hbars([['몸무게로 설명',REG.all.r2,'var(--reg)'],['다른 것',1-REG.all.r2,'var(--ink-3)']],1),
  how:[[tagR,'몸무게(x) → 수축기혈압(y)으로 회귀선을 그었어요.'],[tagR,'결정계수 R² = '+f(REG.all.r2,2)+'. 1에서 멀어요.'],[tagR,'남녀를 나눠 보니, 같은 60kg이어도 예상 혈압이 달라요 (남 '+f(P60.m,1)+', 여 '+f(P60.f,1)+').']],
  so:'혈압을 잘 예측하려면 몸무게 말고 다른 속성(성별 등)도 함께 봐야 해요.',
  think:'6번에서 x를 키·BMI·이완기혈압으로 바꿔 보세요. 결정계수가 가장 큰 조합은 무엇인가요?',go:['6번에서 바꿔 보기',()=>goTo('s5')],
  side:'<div class="note warn"><span class="lab">원인은 아니에요</span>함께 움직인다는 것까지만 알 수 있어요.</div>'},
 {tags:tagC+tagR,h:'BMI와 혈압만 넣었는데 성별이 드러나요',q:'가장 마른 군집1에서 여학생은 몇 %일까요?',type:'pct',ans:FEMC[0],big:pct(FEMC[0],1),
  evid:()=>ev(pct(FEMC[0],0),'군집1 학생 중 여학생','--c1')+ev(pct(1-FEMC[1],0),'군집2 학생 중 남학생','--c2')+ev(f(mean(SBP,MALE)-mean(SBP,FEMALE),1),'남학생 평균 혈압이 더 높은 만큼 (mmHg)','--reg'),
  viz:()=>hbars([['군집1 여학생',FEMC[0],'var(--c1)'],['군집2 남학생',1-FEMC[1],'var(--c2)'],['전체 여학생',rate(IT['여학생'],ALL),'var(--ink-3)']],1),
  how:[[tagC,'BMI와 수축기혈압 두 개만 넣어 세 무리로 나눴어요. 성별은 넣지 않았어요.'],[tagC,'무리마다 여학생 비율을 세어 보니 전체('+pct(rate(IT['여학생'],ALL),0)+')와 크게 달랐어요.'],[tagR,'남학생 평균 혈압 '+f(mean(SBP,MALE),1)+', 여학생 '+f(mean(SBP,FEMALE),1)+' → 혈압으로 나누다 보니 성별도 함께 나뉜 것으로 보여요.']],
  so:'군집에 넣지 않은 속성이 결과 안에 숨어 있을 수 있어요. 군집 이름을 붙일 때 다른 속성도 확인해요.',
  think:'남학생만, 여학생만 따로 군집을 나누면 어떤 무리가 나올까요?',
  side:'<div class="note"><span class="lab">군집 이름</span>군집1~3 이름은 컴퓨터가 붙인 게 아니라 우리가 결과를 보고 붙인 거예요.</div>'},
 {tags:tagA+tagH+tagC,h:'라면과 패스트푸드는 함께 가지만, 몸과는 거의 상관없어요',q:'「라면주3회이상 → 패스트푸드주3회이상」의 향상도는 어느 쪽일까요?',type:'choice',choices:['1보다 작아요','약 1이에요','2보다 커요'],ans:2,big:'향상도 '+f(ramR.l,2),
  evid:()=>ev(f(ramR.l,2)+'배','라면을 자주 먹으면 패스트푸드도 자주 (향상도)','--asc')+ev('r '+f(corr('라면','패스트푸드'),2),'히트맵: 라면 · 패스트푸드 (약한 상관)','--hm')+ev('r '+f(corr('라면','BMI'),2),'히트맵: 라면 · BMI (거의 상관없음)','--hm'),
  viz:()=>hbars([0,1,2].map(k=>['군집'+(k+1)+' 라면 자주',crate('라면주3회이상')[k],'var(--c'+(k+1)+')']),.3)+'<p class="small">세 군집의 라면주3회이상 비율이 거의 같아요.</p>',
  how:[[tagA,'라면주3회이상 → 패스트푸드주3회이상: 향상도 '+f(ramR.l,2)+'. 함께 나타나는 편이에요.'],[tagH,'상관계수 히트맵에서 먹는 습관끼리는 연하게 빨갛지만, 키·몸무게·BMI·혈압 줄은 거의 회색이에요.'],[tagC,'군집별 라면주3회이상 비율도 '+crate('라면주3회이상').map(v=>pct(v,1)).join(' / ')+'로 거의 같아요.']],
  so:'이 설문의 식습관만으로는 비만이나 혈압을 설명하기 어려워요.',
  think:'설문은 「몇 번」만 묻고 「얼마나 많이」는 묻지 않아요. 양을 물었다면 결과가 달라졌을까요?',go:['히트맵에서 직접 보기',()=>{$('hmSet').querySelector('[data-s=all]').click();hmTab(0,true)}],
  side:'<div class="note why"><span class="lab">왜 세 분석이 필요했나요?</span>연관분석만 보면 「라면 → 패스트푸드」만 보여요. 히트맵과 군집을 함께 봐야 「몸과는 거의 상관없음」이 보여요.</div>'},
 {tags:tagH+tagA,h:'측정된 몸과 스스로 생각하는 몸이 달라요',q:'비만판정이 「정상」인 여학생 중 스스로 살쪘다고 생각하는 학생은 몇 %일까요?',type:'pct',ans:NI.f,big:pct(NI.f,1),
  evid:()=>ev(pct(NI.all,1),'정상 판정 '+fmtN(NI.n)+'명 중 「살쪘다」고 생각','--hm')+ev(pct(NI.f,0)+' : '+pct(NI.m,0),'정상 판정 여학생 : 남학생','--asc')+ev('r '+f(corr('체형 생각','BMI'),2),'히트맵: 체형 생각 · BMI (강한 상관이지만 1은 아님)','--hm'),
  viz:()=>'<div class="hmwrap" style="margin:0">'+ctTable('비만판정','스스로생각한체형','row',false,[1,3]).h+'</div><p class="small">가로줄마다 %예요. 「정상」 줄의 「약간 살찜」 칸을 보세요.</p>',
  how:[[tagH,'교차표 히트맵(비만판정 × 스스로 생각한 체형)에서 「정상」 줄에 「약간 살찜」 칸이 꽤 진해요.'],[tagA,'반대로 비만 → 살쪘다고생각 신뢰도는 '+f(findRule(RULES_ALL,['비만'],'살쪘다고생각').c,3)+'. 비만 판정 학생 중 '+pct(OBN,1)+'는 살쪘다고 생각하지 않아요.'],[tagH,'성별로 나눠 보니 정상 판정 여학생이 남학생보다 약 '+f(NI.f/NI.m,1)+'배 많이 「살쪘다」고 답했어요.']],
  so:'내 몸에 대한 생각은 측정값과 꼭 같지 않아요. 특히 여학생에게서 차이가 커요.',
  think:'이런 생각이 실제 행동(식단 조절)으로도 이어질까요? 다음 카드에서 확인해요.',go:['교차표 히트맵 열기',()=>{ctSet('비만판정','스스로생각한체형');ctSel=[1,3];ctRender();hmTab(1,true)}],
  side:'<div class="note"><span class="lab">비만판정</span>원본 데이터에 들어 있던 판정이에요. 「살쪘다고생각」은 학생이 스스로 고른 답이에요.</div>'},
 {tags:tagC+tagA,h:'마른 편 무리에서 「살쪘다」는 생각이 식단 조절로 더 이어져요',q:'군집1에서 살쪘다고 생각한 학생 중 식단 조절을 해 본 학생은 몇 %일까요?',type:'pct',ans:WR[0].c,big:pct(WR[0].c,1),
  evid:()=>ev(f(WR[0].c,3),'군집1 신뢰도 · 향상도 '+f(WR[0].l,2),'--c1')+ev(f(WR[1].c,3),'군집2 신뢰도 · 향상도 '+f(WR[1].l,2),'--c2')+ev(f(WR[2].c,3),'군집3 신뢰도 · 향상도 '+f(WR[2].l,2),'--c3'),
  viz:()=>hbars([0,1,2].map(k=>['군집'+(k+1),WR[k].c,'var(--c'+(k+1)+')']),1),
  how:[[tagC,'BMI와 혈압으로 세 무리를 나눴어요.'],[tagA,'무리마다 「살쪘다고생각 → 식단조절」 규칙을 따로 계산했어요.'],[tagC,'마른 편인 군집1에서 신뢰도와 향상도가 가장 높아요. 군집3에서는 향상도가 1에 가까워요.']],
  so:'같은 생각이라도 어떤 무리에 있느냐에 따라 행동으로 이어지는 정도가 달라요.',
  think:'군집3은 이미 많은 학생이 살쪘다고 생각해요('+pct(crate('살쪘다고생각')[2],0)+'). 그래서 향상도가 1에 가까운 걸까요?',
  side:'<div class="note warn"><span class="lab">좋다 · 나쁘다가 아니에요</span>식단 조절이 좋은지 나쁜지는 이 데이터로 알 수 없어요.</div>'},
 {tags:tagC+tagH,h:'운동을 안 하는 학생이 군집1에 많은 건, 성별 때문일 수 있어요',q:'여학생 중 「운동 거의 안 함」이라고 답한 학생은 몇 %일까요?',type:'pct',ans:EXR.f,big:pct(EXR.f,1),
  evid:()=>ev(pct(EXR.c[0],0)+' : '+pct(EXR.c[2],0),'운동 거의 안 함 · 군집1 : 군집3','--clu')+ev(pct(EXR.f,0)+' : '+pct(EXR.m,0),'히트맵(성별 × 운동): 여학생 : 남학생','--hm')+ev(pct(EXR.cf[0],0)+' : '+pct(EXR.cm[0],0),'군집1 안에서 여학생 : 남학생','--c1'),
  viz:()=>hbars([['군집1 남학생',EXR.cm[0],'var(--c1)'],['군집1 여학생',EXR.cf[0],'var(--c1)'],['군집3 남학생',EXR.cm[2],'var(--c3)'],['군집3 여학생',EXR.cf[2],'var(--c3)']],.7),
  how:[[tagC,'군집1에 「운동 거의 안 함」 학생이 '+pct(EXR.c[0],1)+'로 가장 많아 보여요.'],[tagH,'교차표 히트맵(성별 × 운동)을 보면 여학생 줄의 「거의 안 함」 칸이 훨씬 진해요.'],[tagC,'군집1 안에서 남녀를 나누면 남 '+pct(EXR.cm[0],1)+', 여 '+pct(EXR.cf[0],1)+'. 전체 남 '+pct(EXR.m,1)+', 여 '+pct(EXR.f,1)+'와 거의 같아요.']],
  so:'두 속성이 함께 나타나도, 그 뒤에 다른 속성(여기서는 성별)이 숨어 있을 수 있어요.',
  think:'잠6시간이내나 아침거의안먹음도 성별에 따라 다를까요? 교차표에서 성별과 짝지어 보세요.',go:['교차표에서 성별 × 운동 보기',()=>{ctSet('성별','운동');ctSel=[1,0];ctRender();hmTab(1,true)}],
  side:'<div class="note why"><span class="lab">숨은 속성</span>군집1은 여학생이 '+pct(FEMC[0],0)+'예요. 여학생이 운동을 덜 한다고 답해서, 군집1 전체 비율도 높아 보여요.</div>'}];
function guessDiff(ins,g){if(ins.type==='pct'){const d=Math.abs(g/100-ins.ans)*100;return{d,text:'내 예상 '+g+'% → 실제 '+pct(ins.ans,1)+' ('+f(d,1)+'%p 차이)'}}const ok=g===ins.ans;return{d:ok?0:1,text:ok?'맞혔어요!':'실제는 「'+ins.choices[ins.ans]+'」 — '+f(ramR.l,2)+'배예요.'}}
function insBody(s,i){return'<div class="ansline"><span class="big">'+s.big+'</span><span class="diff small"></span></div><div class="evid">'+s.evid()+'</div><div class="mini" id="insv'+i+'">'+s.viz()+'</div><p class="hand" style="margin:12px 0 0;font-size:1.2rem">어떻게 알았나요?</p><ol class="how">'+s.how.map(h=>'<li>'+h[0]+'<span>'+h[1]+'</span></li>').join('')+'</ol><p class="sowhat"><span class="lab">그래서?</span>'+s.so+'</p><p class="think"><span class="lab">더 생각해 보기</span>'+s.think+'</p>'+(s.go?'<button type="button" class="goto" data-go="'+i+'">'+s.go[0]+' →</button>':'')}
(function(){let h='';
  $('insList').innerHTML=INSIGHTS.map((s,i)=>'<li><a href="#ins'+i+'"><span class="no">'+(i+1)+'</span><span><b>'+s.h+'</b><span class="tg">'+s.tags+'</span></span></a></li>').join('');
  INSIGHTS.forEach((s,i)=>{h+='<div class="m"><article class="ins" id="ins'+i+'"><header><span class="no">'+(i+1)+'</span><div><div>'+s.tags+'</div><h3>'+s.h+'</h3></div></header><p class="qline"><b>예상해 보세요</b>'+s.q+'</p><div class="guess">'+(s.type==='pct'?'<input type="range" min="0" max="100" step="1" value="50" aria-label="내 예상(%)" data-g><output>50%</output>':'<span class="seg" role="group" aria-label="내 예상">'+s.choices.map((c,j)=>'<button type="button" data-c="'+j+'" aria-pressed="false">'+c+'</button>').join('')+'</span>')+'<button type="button" class="primary" data-ok>확인</button></div><div class="reveal" aria-live="polite">'+insBody(s,i)+'</div></article></div><div class="side">'+s.side+'</div>'});
  h+='<div class="m"><article class="ins open"><header><span class="no">!</span><div><div><span class="tag" style="color:var(--red)">주의</span></div><h3>해석할 때 조심할 점</h3></div></header><ul><li><span class="sq"><b>상관관계는 인과관계가 아니에요.</b></span> 함께 나타나도 원인이라고 할 수 없어요.</li><li>설문 답은 학생이 스스로 답한 값이에요.</li><li>표본 가중치(최종가중치)를 쓰지 않아 전국 평균과 다를 수 있어요.</li><li>「혈압높음」(130 이상)은 이 활동에서 정한 기준이에요.</li><li>설문 답을 숫자로 바꾼 상관계수는 대략적인 비교예요.</li></ul></article></div><div class="side"><div class="note warn"><span class="lab">빨간 펜</span>데이터는 「함께 나타난다」까지만 말해 줘요.</div></div>';
  $('insRows').innerHTML=h;
  INSIGHTS.forEach((s,i)=>{const card=$('ins'+i);let g=s.type==='pct'?50:-1;const rg=card.querySelector('[data-g]');if(rg)rg.addEventListener('input',()=>{g=+rg.value;rg.nextElementSibling.textContent=g+'%'});
    card.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{g=+b.dataset.c;card.querySelectorAll('[data-c]').forEach(x=>x.setAttribute('aria-pressed',x===b))});
    card.querySelector('[data-ok]').onclick=()=>{if(s.type==='choice'&&g<0){card.classList.add('open');card.querySelector('.diff').textContent='먼저 하나를 골라 주세요.';return}card.classList.add('open');card.querySelector('.diff').textContent=guessDiff(s,g).text};
    const gb=card.querySelector('[data-go]');if(gb)gb.onclick=s.go[1]})})();
function insRefresh(){INSIGHTS.forEach((s,i)=>{const v=$('insv'+i);if(v)v.innerHTML=s.viz()})}
$('revealAll').onclick=()=>{document.querySelectorAll('#insRows .ins').forEach(c=>{if(!c.classList.contains('open')){c.classList.add('open');const d=c.querySelector('.diff');if(d)d.textContent='답을 바로 봤어요.'}})};

/* ================= 10 Google Sheets ================= */
const GS={};
function gsCompute(mode){const n=mode==='1k'?1000:N,idx=range(n),L=n+1;const reg=linreg(W,SBP,idx),male=linreg(W,SBP,sel(idx,i=>!FEM[i]));const km=kmeansFixed(idx,START);
  const lab=new Uint8Array(N).fill(9);km.final.lab.forEach((v,j)=>lab[idx[j]]=v);const c0=sel(idx,i=>lab[i]===0),c2=sel(idx,i=>lab[i]===2);
  const cnt=(a,b)=>{let x=0;for(const i of idx)if(a.every(k=>BIN[IT[k]][i])&&(!b||BIN[IT[b]][i]))x++;return x};
  const ram=cnt(['라면주3회이상'],'패스트푸드주3회이상'),rA=cnt(['라면주3회이상']),ff=rate(IT['패스트푸드주3회이상'],idx);
  let firstStable=km.moves;for(let s=1;s<km.states.length;s++){if(km.states[s].sizes.every((v,k)=>v===km.final.sizes[k])){firstStable=s;break}}
  return{n,L,reg,male,km,ram,rA,ff,supR:rate(IT['라면주3회이상'],idx),obT:cnt(['비만'],'살쪘다고생각')/cnt(['비만']),tfD:cnt(['살쪘다고생각','여학생'],'식단조절')/cnt(['살쪘다고생각','여학생']),
   cWS:linreg(W,SBP,idx).r,cWB:linreg(W,BMI,idx).r,ctNS:ctCount('비만판정','스스로생각한체형',idx)[1][3],
   c0fem:rate(IT['여학생'],c0),c0rule:withinRule(c0,['살쪘다고생각'],'식단조절').c,c3slope:linreg(W,SBP,c2).a,firstStable}}
const code=fm=>'<div class="code"><code>'+esc(fm)+'</code><button type="button" class="cp" aria-label="수식 복사: '+esc(fm)+'">복사</button></div>';
const ex=t=>'<span class="exp">→ '+String(t).replace(/−(?=\d)/g,'-')+'</span>';
let gsOpen=0;
function gsRender(mode){const g=GS[mode]||(GS[mode]=gsCompute(mode)),L=g.L,n=g.n;
  const S='시트1!',rg=c=>S+c+'2:'+c+L,ab=c=>S+'$'+c+'$2:$'+c+'$'+L;
  $('gsNote').innerHTML=(mode==='1k'?'1,000행만 붙였다면 데이터는 2~1001행이에요. 수식을 모두 1001로 바꿔 두었어요. 값은 이 페이지(전체)와 조금 달라요.':'데이터는 2~10202행이에요(1행은 머리글).')+' 시트는 두 장을 써요: 데이터를 붙인 <b>「시트1」</b>, 결과를 모을 <b>「계산」</b>.';
  const km=g.km,cc=km.final.c.map(km.toReal);
  const grp=(t,cls,items)=>'<details class="gs" name="gs" style="--ac:var('+cls+')"><summary>'+t+'<span class="c">'+items.length+'단계</span></summary><ol class="gsteps">'+items.map(x=>'<li>'+x+'</li>').join('')+'</ol></details>';
  const at=(sh,cell)=>'<span class="cell">'+sh+' <b>'+cell+'</b></span>';
  let h=grp('준비: 데이터 붙여 넣고 시트 두 장 만들기','--ink',[
   '바로 위 <b>「'+(mode==='1k'?'1,000행만 복사':'전체 복사')+'」</b> 누르기 <span class="small muted">(4번에도 같은 버튼이 있어요)</span>',
   '주소창에 <b>sheets.new</b> → 새 스프레드시트. 아래쪽 시트 탭 이름이 <b>시트1</b>인지 확인 (이름을 바꾸면 수식의 「시트1!」도 같이 바꿔야 해요)',
   '<b>A1</b> 클릭 → 붙여 넣기 (<kbd>Ctrl</kbd>+<kbd>V</kbd> / <kbd>⌘</kbd>+<kbd>V</kbd>). CSV 파일이면 <span class="menu">파일 › 가져오기 › 업로드</span> → 「현재 시트 바꾸기」 '+ex('A~AD열, '+L+'행'),
   '<span class="menu">보기 › 고정 › 1행</span>',
   '<b>열 12개 추가</b>: 데이터가 AD열에서 끝나서 계산할 칸이 없어요. <b>S열</b> 머리를 누르고 <kbd>Shift</kbd>를 누른 채 <b>AD열</b> 머리 클릭(12개 선택) → 오른쪽 클릭 → <span class="menu">오른쪽에 열 12개 삽입</span> '+ex('AE~AP열이 생겨요'),
   '왼쪽 아래 <b>＋</b>(시트 추가) → 새 시트 탭을 두 번 눌러 이름을 <b>계산</b>으로 바꾸기. 결과 숫자는 모두 「계산」 시트에 써요.']);
  const ax=ATTR[rX],ay=ATTR[rY],XC=ax.coded?'AL':ax.col,YC=ay.coded?(ax.coded?'AM':'AL'):ay.col,sexP=rX==='여학생'||rY==='여학생',idxN=range(n),gr=linreg(ax.a,ay.a,idxN),gm=linreg(ax.a,ay.a,sel(idxN,i=>!FEM[i])),Xr=rg(XC),Yr=rg(YC),pv=ax.pr[2];
  h+=grp('히트맵','--hm',[
   '「계산」 시트에 표 머리 만들기: <b>B18~F18</b>에 키, 몸무게, BMI, 수축기혈압, 이완기혈압 · <b>A19~A23</b>에도 같은 순서로 (철자는 시트1의 1행 머리글과 똑같이)',
   at('계산','B19')+code(`=CORREL(INDEX(${S}$C$2:$H$${L},0,MATCH(B$18,${S}$C$1:$H$1,0)), INDEX(${S}$C$2:$H$${L},0,MATCH($A19,${S}$C$1:$H$1,0)))`)+'→ B19를 <b>F23</b>까지 채우기 '+ex('몸무게 · 수축기혈압 '+f(g.cWS,3)),
   '<b>B19:F23</b> 고르기 → <span class="menu">서식 › 조건부 서식</span> → <b>색상 스케일</b> → 최소값 파랑, 중간값 「숫자」 0 흰색, 최대값 빨강 '+ex('가장 진한 칸: 몸무게 · BMI '+f(g.cWB,2)),
   '교차표: 시트1에서 <span class="menu">삽입 › 피벗 테이블</span> → 「새 시트」 → 행 <b>비만판정</b>, 열 <b>스스로생각한체형</b>, 값 <b>번호</b> (요약 기준 COUNTA) '+ex('정상 · 약간 살찜 '+fmtN(g.ctNS)+'명'),
   '피벗 표의 숫자 칸을 고르고 같은 방법으로 <b>색상 스케일</b> (흰색 → 진한 색)']);
  const swf=(nm)=>{const A=ATTR[nm],src=colLetter(COL[A.src]);return'=SWITCH('+src+'2, '+Object.keys(A.map).map(k=>'"'+k+'", '+A.map[k]).join(', ')+')'};
  const prep=[];[[rX,XC],[rY,YC]].forEach(([nm,cc_])=>{if(ATTR[nm].coded)prep.push('<b>'+nm+'</b>는 글자로 된 설문 답이라 숫자 열을 먼저 만들어요. '+at('시트1',cc_+'1')+'에 「'+nm+'」, '+at('시트1',cc_+'2')+code(swf(nm))+'→ '+cc_+'2를 '+L+'행까지 채우기')});
  h+=grp('회귀분석 ('+rX+' → '+rY+')','--reg',[...prep,
   '6번에서 고른 속성으로 바뀌어요. x는 시트1의 <b>'+XC+'열</b>, y는 <b>'+YC+'열</b>이에요.',
   '시트1에서 <b>'+XC+'열</b> 머리 클릭 → <kbd>Ctrl</kbd>(<kbd>⌘</kbd>) 누른 채 <b>'+YC+'열</b> 머리 클릭 <span class="small muted">(왼쪽 열이 가로축이 돼요)</span>',
   '<span class="menu">삽입 › 차트</span> → 차트 유형 <b>분산형 차트</b>',
   '「맞춤설정」 › 계열 › <b>추세선</b> 체크, 유형 선형, 라벨 <b>방정식 사용</b>, <b>R² 표시</b> '+ex('y = '+f(gr.a,3)+'x '+(gr.b<0?'− ':'+ ')+f(Math.abs(gr.b),2)+', R² = '+f(gr.r2,3))+' <span class="small muted">(소수 자릿수는 다르게 보일 수 있어요)</span>',
   '「계산」 시트 A1~A6에 이름(기울기, y절편, 결정계수, 상관계수, 예측, 남학생만)을 쓰고 B열에 수식',
   at('계산','B1')+' 기울기'+code(`=SLOPE(${Yr}, ${Xr})`)+ex(f(gr.a,4)),
   at('계산','B2')+' y절편'+code(`=INTERCEPT(${Yr}, ${Xr})`)+ex(f(gr.b,2)),
   at('계산','B3')+' 결정계수'+code(`=RSQ(${Yr}, ${Xr})`)+ex(f(gr.r2,4)),
   at('계산','B4')+' 상관계수'+code(`=CORREL(${Xr}, ${Yr})`)+ex(f(gr.r,4)),
   at('계산','B5')+' '+rX+' '+uT(rX,pv)+' 예측'+code(`=B2+B1*${pv}`)+ex(f(gr.b+gr.a*pv,2)),
   ...(sexP?[]:[at('계산','B6')+' 남학생만 기울기'+code(`=SLOPE(FILTER(${Yr},${rg('B')}="남"), FILTER(${Xr},${rg('B')}="남"))`)+ex(f(gm.a,4))])]);
  h+=grp('군집분석 (k-평균, k = 3)','--clu',[
   '시트1의 새 열 머리: AE1 <b>zBMI</b>, AF1 <b>z혈압</b>, AG1~AI1 <b>거리1~3</b>, AJ1 <b>군집</b>, AK1 <b>최소거리</b>',
   at('시트1','AE2')+code(`=STANDARDIZE(E2, AVERAGE($E$2:$E$${L}), STDEV($E$2:$E$${L}))`)+at('시트1','AF2')+code(`=STANDARDIZE(G2, AVERAGE($G$2:$G$${L}), STDEV($G$2:$G$${L}))`),
   '「계산」 시트에 중심점 표 <b>D1:I4</b> — D1 <b>군집</b>, E1 <b>중심 zBMI</b>, F1 <b>중심 z혈압</b>, G1 <b>새 중심 zBMI</b>, H1 <b>새 중심 z혈압</b>, I1 <b>학생 수</b>. D2:D4 = 1, 2, 3 · E2:E4 = −0.5, −0.3, 2 · F2:F4 = −1, 0.6, 0.8 (빼기는 - 키)',
   '거리: '+at('시트1','AG2')+code('=($AE2-계산!$E$2)^2+($AF2-계산!$F$2)^2')+at('시트1','AH2')+code('=($AE2-계산!$E$3)^2+($AF2-계산!$F$3)^2')+at('시트1','AI2')+code('=($AE2-계산!$E$4)^2+($AF2-계산!$F$4)^2'),
   at('시트1','AJ2')+' 가장 가까운 중심점'+code('=MATCH(MIN(AG2:AI2), AG2:AI2, 0)')+at('시트1','AK2')+code('=MIN(AG2:AI2)'),
   '시트1의 <b>AE2:AK2</b>를 '+L+'행까지 채우기',
   at('계산','G2')+code(`=AVERAGEIF(${ab('AJ')}, D2, ${ab('AE')})`)+at('계산','H2')+code(`=AVERAGEIF(${ab('AJ')}, D2, ${ab('AF')})`)+at('계산','I2')+code(`=COUNTIF(${ab('AJ')}, D2)`)+'→ G2:I2를 4행까지 채우기 '+ex('학생 수 '+km.states[0].sizes.map(fmtN).join(' / ')),
   at('계산','D6')+'에 <b>오차 제곱합</b>, '+at('계산','E6')+code(`=SUM(${rg('AK')})`),
   '<b>되풀이</b>: 「계산」의 G2:H4 복사 → E2 클릭 → <span class="menu">편집 › 특수 붙여넣기 › 값만</span>',
   '학생 수가 안 바뀔 때까지 (약 '+g.firstStable+'~'+km.moves+'번) '+ex(km.final.sizes.map(fmtN).join(' / ')+' · 오차 제곱합 약 '+f(km.final.sse,1)),
   '원래 단위로: '+at('계산','J1')+' <b>BMI</b>, '+at('계산','J2')+code(`=E2*STDEV(${ab('E')})+AVERAGE(${ab('E')})`)+at('계산','K1')+' <b>혈압</b>, '+at('계산','K2')+code(`=F2*STDEV(${ab('G')})+AVERAGE(${ab('G')})`)+'→ J2:K2를 4행까지 '+ex('BMI '+cc.map(c=>f(c[0],2)).join(' / ')+' · 혈압 '+cc.map(c=>f(c[1],2)).join(' / ')),
   '색으로 그리기: 시트1 AN1~AP1 <b>군집1~3</b>, '+at('시트1','AN2')+code('=IF($AJ2=1,$G2,"")')+at('시트1','AO2')+code('=IF($AJ2=2,$G2,"")')+at('시트1','AP2')+code('=IF($AJ2=3,$G2,"")')+L+'행까지 채우고, E열 + AN:AP 골라 분산형 차트']);
  h+=grp('연관분석','--asc',[
   '「계산」 시트 A9~A15에 이름을 쓰고 B열에 수식 (S = 라면주3회이상, U = 패스트푸드주3회이상)',
   at('계산','B9')+' A의 지지도'+code(`=AVERAGE(${rg('S')})`)+ex(f(g.supR,4)),
   at('계산','B10')+' 둘 다 1'+code(`=COUNTIFS(${rg('S')},1,${rg('U')},1)`)+ex(fmtN(g.ram)),
   at('계산','B11')+' 지지도'+code(`=B10/${n}`)+ex(f(g.ram/n,4)),
   at('계산','B12')+' 신뢰도'+code(`=B10/COUNTIF(${rg('S')},1)`)+ex(f(g.ram/g.rA,4)),
   at('계산','B13')+' 향상도'+code(`=B12/AVERAGE(${rg('U')})`)+ex(f(g.ram/g.rA/g.ff,2)),
   at('계산','B14')+' 비만(AA) → 살쪘다고생각(Z)'+code(`=COUNTIFS(${rg('AA')},1,${rg('Z')},1)/COUNTIF(${rg('AA')},1)`)+ex(f(g.obT,4)),
   at('계산','B15')+' 살쪘다고생각 & 여학생 → 식단조절'+code(`=COUNTIFS(${rg('Z')},1,${rg('AD')},1,${rg('AC')},1)/COUNTIFS(${rg('Z')},1,${rg('AD')},1)`)+ex(f(g.tfD,4))]);
  h+=grp('세 가지를 한번에','--ink',[
   '군집분석을 먼저 끝내요(시트1 AJ열 = 군집). 「계산」 시트 A26~A28에 이름, B열에 수식',
   at('계산','B26')+' 군집1 여학생 비율'+code(`=AVERAGEIF(${rg('AJ')},1,${rg('AD')})`)+ex(f(g.c0fem,3)),
   at('계산','B27')+' 군집1 안 살쪘다고생각 → 식단조절 신뢰도'+code(`=COUNTIFS(${rg('AJ')},1,${rg('Z')},1,${rg('AC')},1)/COUNTIFS(${rg('AJ')},1,${rg('Z')},1)`)+ex(f(g.c0rule,3)),
   at('계산','B28')+' 군집3 안 회귀 기울기'+code(`=SLOPE(FILTER(${rg('G')},${rg('AJ')}=3),FILTER(${rg('D')},${rg('AJ')}=3))`)+ex(f(g.c3slope,4))]);
  $('gsBody').innerHTML=h;const ds=$('gsBody').querySelectorAll('details');if(ds[gsOpen])ds[gsOpen].open=true;
  ds.forEach((d,i)=>d.addEventListener('toggle',()=>{if(d.open){gsOpen=i;ds.forEach(o=>{if(o!==d)o.open=false})}}))}
$('gsBody').addEventListener('click',e=>{const b=e.target.closest('button.cp');if(!b)return;const t=b.previousElementSibling.textContent;let fb=b.parentNode.nextElementSibling;if(!fb||!fb.classList.contains('fbh')){fb=document.createElement('div');fb.className='fbh';b.parentNode.after(fb)}
  const done=()=>{b.textContent='복사됨';setTimeout(()=>b.textContent='복사',1400)};
  const fail=()=>{fb.innerHTML='<div class="copyfb"><p class="small">자동 복사가 막혀 있어요. <kbd>Ctrl</kbd>+<kbd>C</kbd>로 복사하세요.</p><textarea readonly style="height:56px" aria-label="복사할 수식"></textarea></div>';const ta=fb.querySelector('textarea');ta.value=t;ta.focus();ta.select()};
  try{navigator.clipboard.writeText(t).then(done,fail)}catch(err){fail()}});
var gsMode='full';var gsRerender=()=>gsRender(gsMode);
$('gsSeg').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;$('gsSeg').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));gsMode=b.dataset.n;gsRender(gsMode)});
gsRender('full');

/* ================= 12 report ================= */
const R2of=(x,y)=>regOf(x,y,'all').r2;
const habR=(xs,ys)=>{let lo=1,hi=-1;for(const a of xs)for(const b of ys){const r=corr(a,b);lo=Math.min(lo,r);hi=Math.max(hi,r)}return[lo,hi]};
const FOOD=['라면','음료수','패스트푸드'];
const ffPair=[Math.min(corr('라면','음료수'),corr('라면','패스트푸드'),corr('음료수','패스트푸드')),Math.max(corr('라면','음료수'),corr('라면','패스트푸드'),corr('음료수','패스트푸드'))];
const ffBody=habR(FOOD,['몸무게','BMI','수축기혈압']);
const rObT=findRule(RULES_ALL,['비만'],'살쪘다고생각');
const RP=[
 {t:'몸무게만으로 혈압을 설명할 수 있을까?',why:'「몸무게가 늘면 혈압이 오른다」는 말을 데이터로 확인하고, 무엇이 더 필요한지 찾아요.',tags:tagH+tagR+tagC,
  attrs:['몸무게','키','BMI','수축기혈압','성별'],
  tryb:[['히트맵: 혈압 줄 보기',()=>{$('hmSet').querySelector('[data-s=m]').click();hmSel=['몸무게','수축기혈압'];hmRender();hmTab(0,true)}],['회귀: 몸무게 → 수축기혈압',()=>{setPair('몸무게','수축기혈압');goTo('s5')}],['회귀: 여학생 → 수축기혈압',()=>{setPair('여학생','수축기혈압');goTo('s5')}],['한번에: 남학생 · 여학생',()=>{cmbSet(4);goTo('s8')}]],
  ex:()=>[
   ['질문: 몸무게가 많이 나가는 고1 학생은 혈압도 높을까? 몸무게만으로 혈압을 얼마나 설명할 수 있을까?','이유: 혈압은 건강검사에서 꼭 재는 값이고, 몸무게와 관련 있다는 말을 자주 들음.'],
   ['교육부 「학생건강검사 표본조사 원시자료」(공공데이터포털), 고1 '+fmtN(N)+'명','쓴 속성: 몸무게·키·BMI·수축기혈압(측정값), 성별'],
   ['고1만 고름 → 주제에 맞는 16개 속성만 남김','혈압 빈칸이 있는 행 제외, 있을 수 없는 값(이완기혈압 742 등) '+BADROWS.length+'행 제외'],
   ['상관계수 히트맵: 수축기혈압과 상관이 가장 큰 측정값은 몸무게(r = '+f(corr('몸무게','수축기혈압'),2)+', 상관이 있다)','키 '+f(corr('키','수축기혈압'),2)+', BMI '+f(corr('BMI','수축기혈압'),2)+' · 여학생 줄은 '+f(corr('여학생','수축기혈압'),2)+'(음의 상관)'],
   ['회귀(몸무게 → 수축기혈압): ŷ = '+f(REG.all.a,3)+'x + '+f(REG.all.b,2)+', R² = '+f(REG.all.r2,3),'x를 바꾸면 R²: 키 '+f(R2of('키','수축기혈압'),2)+', BMI '+f(R2of('BMI','수축기혈압'),2)+' → 몸무게가 가장 큼','남녀를 나누니 같은 60kg에서 예상 혈압 남 '+f(P60.m,1)+', 여 '+f(P60.f,1),'군집(BMI·혈압만 넣음): 군집1의 여학생 '+pct(FEMC[0],0)]],
  ins:()=>({obs:'몸무게는 수축기혈압 차이의 약 '+pct(REG.all.r2,0)+'만 설명함.',link:'회귀를 남녀로 나누고 군집 결과를 함께 보니, 같은 몸무게여도 남학생 혈압이 더 높고 군집도 성별을 따라 나뉨.',know:'고1의 혈압은 몸무게 하나보다 「몸무게 + 성별」로 볼 때 더 잘 이해됨. 몸무게만 보고 혈압을 판단하면 안 됨.',use:'건강검사 결과를 안내할 때 성별에 따라 다른 설명이 필요함.',lim:'상관 ≠ 인과. 혈압은 한 번 잰 값. 나머지 약 '+pct(1-REG.all.r2,0)+'는 이 데이터에 없는 다른 원인일 수 있음.'}),
  sheet:['11번 「히트맵」: 계산 시트에 CORREL 표 + 색상 스케일','11번 「회귀분석」: 6번에서 몸무게 → 수축기혈압을 고르고 SLOPE · RSQ · 남학생만','6번에서 키 → 수축기혈압, BMI → 수축기혈압으로 바꿔 RSQ 비교']},
 {t:'정상 체중인데 「살쪘다」고 생각하는 학생은 얼마나 될까?',why:'측정한 몸과 스스로 생각하는 몸의 차이를 찾고, 그 생각이 행동으로 이어지는지 봐요.',tags:tagH+tagA+tagC,
  attrs:['비만판정','스스로생각한체형','성별','식단조절경험'],
  tryb:[['교차표: 비만판정 × 체형',()=>{ctSet('비만판정','스스로생각한체형');ctSel=[1,3];ctRender();hmTab(1,true)}],['연관: 비만 → 살쪘다고생각',()=>{selA=[IT['비만']];selB=IT['살쪘다고생각'];buildRule();goTo('s7')}],['한번에: 군집1',()=>{cmbSet(1);goTo('s8')}]],
  ex:()=>[
   ['질문: 측정한 몸과 스스로 생각하는 몸은 얼마나 다를까? 그 생각은 식단 조절로 이어질까?','이유: 친구들이 「살쪘다」는 말을 자주 하는데, 실제 몸과 얼마나 맞는지 궁금함.'],
   ['교육부 학생건강검사 원시자료, 고1 '+fmtN(N)+'명','쓴 속성: 비만판정(원본 판정), 스스로 생각한 체형 · 식단 조절 경험(설문), 성별'],
   ['전처리는 1번 보고서와 같음','0/1 항목 새로 만듦: 살쪘다고생각(약간 살찜 · 매우 살찜 = 1), 식단조절'],
   ['교차표 히트맵(비만판정 × 스스로 생각한 체형, 가로줄 %): 「정상」 줄의 「약간 살찜」 칸이 꽤 진함','정상 판정 '+fmtN(NI.n)+'명 중 살쪘다고 답한 학생 '+pct(NI.all,1)+' (여 '+pct(NI.f,1)+', 남 '+pct(NI.m,1)+')'],
   ['연관: 비만 → 살쪘다고생각 신뢰도 '+f(rObT.c,3)+' (비만 판정 중 '+pct(OBN,1)+'는 살쪘다고 생각하지 않음)','군집마다 연관: 살쪘다고생각 → 식단조절 신뢰도 군집1 '+f(WR[0].c,3)+'(향상도 '+f(WR[0].l,2)+'), 군집3 '+f(WR[2].c,3)+'(향상도 '+f(WR[2].l,2)+')']],
  ins:()=>({obs:'정상 판정 학생 5명 중 1명꼴로 스스로 살쪘다고 생각함. 여학생은 '+pct(NI.f,0)+'.',link:'군집마다 연관 규칙을 따로 구하니, 마른 편 무리(군집1)에서 이 생각이 식단 조절로 가장 강하게 이어짐.',know:'몸에 대한 생각과 실제 몸의 차이는 마른 편 학생에게서 행동으로 더 많이 이어짐. 체형 인식은 비만 학생만의 문제가 아님.',use:'건강 수업의 「내 몸 바로 보기」 활동을 마른 편 학생까지 포함해 진행.',lim:'설문은 스스로 답한 값. 식단 조절이 좋은지 나쁜지는 이 데이터로 알 수 없음. 개인을 판단하는 데 쓰지 않기.'}),
  sheet:['11번 「히트맵」: 피벗 테이블(비만판정 × 스스로생각한체형) + 색상 스케일','11번 「연관분석」: 비만(AA) → 살쪘다고생각(Z) 신뢰도','11번 「세 가지를 한번에」: 군집1 안 살쪘다고생각 → 식단조절 신뢰도']},
 {t:'라면·패스트푸드를 자주 먹으면 몸에도 나타날까?',why:'함께 먹는 간식 습관을 찾고, 그 습관이 몸 상태와 관련 있는지 확인해요.',tags:tagA+tagH+tagR+tagC,
  attrs:['라면','음료수','패스트푸드','BMI','몸무게'],
  tryb:[['연관: 라면 → 패스트푸드',()=>{selA=[IT['라면주3회이상']];selB=IT['패스트푸드주3회이상'];buildRule();goTo('s7')}],['히트맵: 설문 답 넣기',()=>{$('hmSet').querySelector('[data-s=all]').click();hmSel=['라면','BMI'];hmRender();hmTab(0,true)}],['회귀: 라면 → BMI',()=>{setPair('라면','BMI');goTo('s5')}]],
  ex:()=>[
   ['질문: 라면·음료수·패스트푸드를 자주 먹는 습관은 함께 나타날까? 이 습관은 BMI·몸무게와 관련 있을까?','이유: 간식을 자주 먹으면 살이 찐다는 말이 사실인지 데이터로 확인하고 싶음.'],
   ['교육부 학생건강검사 원시자료, 고1 '+fmtN(N)+'명','쓴 속성: 라면·음료수·패스트푸드(일주일에 먹는 횟수, 설문), BMI·몸무게(측정값)'],
   ['전처리는 1번 보고서와 같음','설문 답을 두 가지로 바꿈: 연관분석용 0/1(주 3회 이상 = 1), 히트맵·회귀용 번호(먹지 않음 0 ~ 매일 3)'],
   ['히트맵(설문 답 포함 14개): 라면·음료수·패스트푸드끼리 r '+f(ffPair[0],2)+' ~ '+f(ffPair[1],2)+' (약한 상관)','세 습관과 몸무게·BMI·수축기혈압은 r '+f(ffBody[0],2)+' ~ '+f(ffBody[1],2)+' (거의 상관없음)'],
   ['연관: 라면주3회이상 → 패스트푸드주3회이상 지지도 '+f(ramR.s,3)+', 신뢰도 '+f(ramR.c,3)+', 향상도 '+f(ramR.l,2),'회귀(라면 번호 → BMI): 기울기 '+f(regOf('라면','BMI','all').a,3)+', R² '+f(R2of('라면','BMI'),3),'군집별 라면주3회이상 '+crate('라면주3회이상').map(v=>pct(v,1)).join(' / ')]],
  ins:()=>({obs:'자주 먹는 간식끼리는 함께 나타남(향상도 '+f(ramR.l,2)+').',link:'히트맵 · 회귀 · 군집으로 몸 상태와 연결해 보니 관계가 거의 보이지 않음.',know:'이 설문의 「먹는 횟수」만으로는 몸 상태를 설명할 수 없음. 식습관과 몸의 관계를 알려면 「양」이나 「열량」 같은 다른 데이터가 필요함. 데이터의 한계를 발견한 것도 새로운 지식임.',use:'설문을 만들 때 횟수뿐 아니라 양을 묻도록 제안. 간식 습관 캠페인은 세 가지를 묶어서 진행.',lim:'「관계없음」이 「건강에 괜찮음」이라는 뜻은 아님. 표본 가중치를 쓰지 않음.'}),
  sheet:['11번 「연관분석」: COUNTIFS로 라면 → 패스트푸드 지지도 · 신뢰도 · 향상도','6번에서 라면 → BMI를 고르면 11번에 숫자 열(SWITCH) 수식이 나와요','11번 「히트맵」 CORREL 표에 숫자로 바꾼 라면 열 추가']},
 {t:'반대로 움직이는 속성: 운동을 거의 안 하는 학생은 누구일까?',why:'음의 상관을 읽고, 겉으로 보이는 관계 뒤에 숨은 속성이 있는지 찾아요.',tags:tagH+tagR+tagC,
  attrs:['성별','운동','키','BMI','수축기혈압'],
  tryb:[['히트맵: 여학생 줄',()=>{$('hmSet').querySelector('[data-s=all]').click();hmSel=['여학생','운동'];hmRender();hmTab(0,true)}],['회귀: 여학생 → 운동',()=>{setPair('여학생','운동');goTo('s5')}],['교차표: 성별 × 운동',()=>{ctSet('성별','운동');ctSel=[1,0];ctRender();hmTab(1,true)}],['통찰 6 보기',()=>goTo('ins5')]],
  ex:()=>[
   ['질문: 운동을 거의 안 하는 학생은 어떤 학생일까? 마른 편 학생이 운동을 덜 하는 걸까?','이유: 군집분석에서 마른 편 무리(군집1)에 운동을 안 하는 학생이 많아 보였음.'],
   ['교육부 학생건강검사 원시자료, 고1 '+fmtN(N)+'명','쓴 속성: 운동(일주일에 하루 30분 이상 운동한 날, 설문), 성별, 군집 결과(BMI · 수축기혈압)'],
   ['전처리는 1번 보고서와 같음','운동 답을 번호로 바꿈(거의 안 함 0 ~ 5일 이상 3), 성별을 여학생 0/1로 바꿈'],
   ['히트맵 여학생 줄은 대부분 파랑(음의 상관): 키 '+f(corr('여학생','키'),2)+', 몸무게 '+f(corr('여학생','몸무게'),2)+', 운동 '+f(corr('여학생','운동'),2),'교차표(성별 × 운동): 「거의 안 함」 여학생 '+pct(EXR.f,1)+', 남학생 '+pct(EXR.m,1)],
   ['회귀(여학생 → 운동 번호): 기울기 '+f(regOf('여학생','운동','all').a,3)+' → 여학생의 운동 번호 평균이 그만큼 낮음, r = '+f(corr('여학생','운동'),2),'군집: 운동 거의 안 함 군집1 '+pct(EXR.c[0],1)+', 군집3 '+pct(EXR.c[2],1),'군집1 안에서 남녀를 나누면 남 '+pct(EXR.cm[0],1)+', 여 '+pct(EXR.cf[0],1)+' → 전체 남녀 비율과 거의 같음']],
  ins:()=>({obs:'운동을 거의 안 하는 학생은 마른 편 무리(군집1)에 많아 보임.',link:'히트맵의 음의 상관과 교차표로 성별을 함께 보니, 군집1에 여학생이 많아서 생긴 차이였음.',know:'「마른 학생이 운동을 덜 한다」보다 「여학생이 운동을 덜 한다고 답한다」가 더 정확함. 겉으로 보이는 관계 뒤에 숨은 속성(성별)이 있음.',use:'학교 체육 · 동아리에서 여학생이 참여하기 쉬운 운동 프로그램을 제안.',lim:'운동은 스스로 답한 값. 왜 덜 하는지(시간, 시설, 흥미)는 이 데이터에 없음 → 추가 설문 필요. 성별로 개인을 단정하지 않기.'}),
  sheet:['11번 「히트맵」: 피벗 테이블(성별 × 운동) + 색상 스케일','6번에서 여학생 → 운동을 고르면 11번에 숫자 열 수식과 SLOPE가 나와요','군집분석을 끝낸 뒤 =AVERAGEIF(시트1!AJ2:AJ10202, 1, 시트1!W2:W10202)로 군집1의 「운동 거의 안 함」 비율 (W열 = 운동거의안함)']}];
const RSTEP=[['문제 정의하기','궁금한 질문을 한 문장으로 써요. 왜 궁금한지, 데이터로 답할 수 있는 질문인지도 적어요.'],
 ['데이터 수집 및 특성 파악하기','데이터 출처와 학생 수, 이번에 쓸 속성과 그 뜻(측정값인지 설문 답인지)을 써요.'],
 ['데이터 전처리하기','결측치 · 이상치를 어떻게 처리했는지, 왜 이 속성만 남겼는지 써요.'],
 ['탐색적 데이터 분석하기','히트맵 · 산점도 · 교차표로 처음 보인 패턴을 써요. 그림을 1개 이상 넣어요.'],
 ['데이터 모델링하기','어떤 분석(회귀 · 군집 · 연관)을 왜 골랐는지, 결과 숫자는 무엇인지 써요.'],
 ['결과 해석 및 공유하기','아래 다섯 칸을 채워요. 「새 지식」이 이 보고서의 결론이에요.']];
const IKEYS=[['obs','관찰','한 분석에서 본 것'],['link','연결','다른 분석을 합쳐 보니'],['know','새 지식','그래서 새로 알게 된 것'],['use','활용','어디에 쓸 수 있을까'],['lim','한계','이 데이터로는 모르는 것 · 윤리']];
let rpI=0,rpEx=true;
function rpRender(){const R=RP[rpI],E=R.ex(),I=R.ins();
  $('rpTabs').innerHTML=RP.map((r,i)=>'<button type="button" role="tab" id="rpT'+i+'" aria-controls="rpPanel" aria-selected="'+(i===rpI)+'" tabindex="'+(i===rpI?0:-1)+'" data-i="'+i+'">보고서 '+(i+1)+'</button>').join('');
  $('rpPanel').setAttribute('aria-labelledby','rpT'+rpI);$('rpPanel').classList.toggle('noex',!rpEx);
  $('rpPanel').innerHTML='<div class="rphead"><span class="rpn">추천 보고서 '+(rpI+1)+'</span><div>'+R.tags+'</div><h4>'+R.t+'</h4><p class="why">'+R.why+'</p></div>'+
   '<dl class="rpmeta"><dt>쓸 속성</dt><dd>'+R.attrs.map(a=>'<span class="chip">'+a+'</span>').join('')+'</dd></dl>'+
   '<p class="small" style="margin:6px 0 0"><b>이 페이지에서 바로 해 보기</b></p><div class="rptry">'+R.tryb.map((b,i)=>'<button type="button" data-try="'+i+'">'+b[0]+' →</button>').join('')+'</div>'+
   '<div class="rpbar"><div class="seg" role="group" aria-label="예시 보기"><button type="button" data-ex="1" aria-pressed="'+rpEx+'">예시까지 보기</button><button type="button" data-ex="0" aria-pressed="'+(!rpEx)+'">쓰는 법만</button></div><button type="button" data-copy="0">빈 틀 복사</button><button type="button" data-copy="1">예시 포함 복사</button><span class="flash" id="rpMsg" role="status" aria-live="polite"></span></div><div id="rpFb"></div>'+
   '<ol class="rpsteps">'+RSTEP.map((s,k)=>'<li><div><h5>'+s[0]+'</h5><p class="gd">'+s[1]+'</p>'+(k<5?'<div class="exm"><ul>'+E[k].map(t=>'<li>'+t+'</li>').join('')+'</ul></div>':'<div class="insbox">'+IKEYS.map(q=>'<div class="'+(q[0]==='know'?'new':'')+'"><span class="k">'+q[1]+'</span><span><span class="small muted">'+q[2]+'</span><span class="v exm-in">'+(rpEx?'<br>'+I[q[0]]:'')+'</span></span></div>').join('')+'</div>')+'</div></li>').join('')+'</ol>'+
   '<div class="rpsheet"><b>구글 시트로 확인할 것</b><ul>'+R.sheet.map(t=>'<li>'+t+'</li>').join('')+'</ul></div>'}
function rpText(withEx){const R=RP[rpI],E=R.ex(),I=R.ins();const strip=h=>h.replace(/<[^>]+>/g,'');let t='[보고서] '+strip(R.t)+'\n\n';
  RSTEP.forEach((s,k)=>{t+=(k+1)+'. '+s[0]+'\n'+(k<5?(withEx?E[k].map(x=>'- '+strip(x)).join('\n'):'- ')+'\n\n':IKEYS.map(q=>'- '+q[1]+': '+(withEx?strip(I[q[0]]):'')).join('\n')+'\n')});return t.trim()+'\n'}
$('rpTabs').addEventListener('click',e=>{const b=e.target.closest('[role=tab]');if(!b)return;rpI=+b.dataset.i;rpRender();$('rpT'+rpI).focus()});
$('rpTabs').addEventListener('keydown',e=>{const n={ArrowRight:1,ArrowLeft:-1}[e.key];let t=null;if(n)t=(rpI+n+RP.length)%RP.length;else if(e.key==='Home')t=0;else if(e.key==='End')t=RP.length-1;if(t===null)return;e.preventDefault();rpI=t;rpRender();$('rpT'+t).focus()});
$('rpPanel').addEventListener('click',e=>{const t=e.target.closest('[data-try]');if(t){RP[rpI].tryb[+t.dataset.try][1]();return}
  const x=e.target.closest('[data-ex]');if(x){rpEx=x.dataset.ex==='1';rpRender();$('rpPanel').querySelector('[data-ex="'+x.dataset.ex+'"]').focus();return}
  const c=e.target.closest('[data-copy]');if(c)copyText(rpText(c.dataset.copy==='1'),$('rpMsg'),$('rpFb'),'보고서 틀을')});
(function(){$('vsR').textContent=f(REG.all.r,2);$('vsR2').textContent=pct(REG.all.r2,0);
  $('vsq').addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b||b.getAttribute('aria-disabled')==='true')return;const ok=b.dataset.v==='b';
    $('vsq').querySelectorAll('[data-v]').forEach(x=>{x.setAttribute('aria-pressed',x===b);x.classList.remove('right','wrong');x.setAttribute('aria-disabled','true')});b.classList.add(ok?'right':'wrong');
    $('vsr').innerHTML=(ok?'<b style="color:var(--ok)">정답!</b> ':'<b style="color:var(--red)">B가 통찰이에요.</b> ')+'A는 숫자 하나를 읽은 <b>데이터 설명</b>이에요. B는 회귀를 남녀로 나눈 결과까지 <b>합쳐서</b> 「무엇을 함께 봐야 하는지」라는 <span class="hl">새 지식</span>과 쓸모를 말해요.'})})();
const RCHK=['데이터로 답할 수 있는 질문을 한 문장으로 썼어요','데이터 출처와 학생 수를 밝혔어요','결측치 · 이상치를 어떻게 처리했는지 썼어요','히트맵이나 산점도 같은 그림으로 패턴을 확인했어요','분석 방법을 고른 이유와 결과 숫자를 썼어요','상관과 인과를 구분해서 썼어요','분석 결과를 활용하는 방안을 썼어요','개인을 비난하거나 단정하지 않도록 윤리를 생각했어요','두 가지 이상의 분석을 합쳤어요','데이터 설명이 아니라 새로운 통찰 · 새로운 지식으로 결론을 지었어요'];
$('rpCheck').innerHTML='<div class="prog"><span class="t"><span class="f" id="rpProgF" style="width:0"></span></span><span id="rpProg" aria-live="polite">0 / '+RCHK.length+'</span></div>'+RCHK.map((t,i)=>'<label'+(i>=RCHK.length-2?' class="key"':'')+'><input type="checkbox" data-c="'+i+'"><span>'+t+'</span></label>').join('');
$('rpCheck').addEventListener('change',()=>{const n=$('rpCheck').querySelectorAll('input:checked').length;$('rpProg').textContent=n+' / '+RCHK.length+(n===RCHK.length?' · 제출 준비 끝!':'');$('rpProgF').style.width=(n/RCHK.length*100)+'%'});
rpRender();

/* ================= keyword summary cards ================= */
const SV_='<svg viewBox="0 0 160 90" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const tx=(x,y,t,o={})=>'<text x="'+x+'" y="'+y+'" font-size="'+(o.s||11)+'" text-anchor="'+(o.a||'middle')+'" font-weight="'+(o.w||700)+'" fill="'+(o.c||'currentColor')+'" stroke="none"'+(o.it?' font-style="italic" font-family="STIX Two Text,serif"':'')+'>'+t+'</text>';
const soft=(d,op)=>'<path d="'+d+'" fill="currentColor" opacity="'+(op||.18)+'" stroke="none"/>';
const gridP=(x,y,w,h,r,c)=>{let d='M'+x+' '+y+'h'+w+'v'+h+'h'+(-w)+'z';for(let i=1;i<r;i++)d+='M'+x+' '+(y+h*i/r)+'h'+w;for(let j=1;j<c;j++)d+='M'+(x+w*j/c)+' '+y+'v'+h;return'<path d="'+d+'"/>'};
const dot=(x,y,r,op)=>'<circle cx="'+x+'" cy="'+y+'" r="'+(r||2.6)+'" fill="currentColor" stroke="none"'+(op!=null?' opacity="'+op+'"':'')+'/>';
const person=(x,y,s)=>{s=s||1;return'<circle cx="'+x+'" cy="'+(y-5*s)+'" r="'+(3*s)+'" fill="currentColor" stroke="none"/><path d="M'+(x-5*s)+' '+(y+5*s)+'q'+(5*s)+' '+(-9*s)+' '+(10*s)+' 0" fill="currentColor" stroke="none"/>'};
const arrowR=(x1,y,x2)=>'<path d="M'+x1+' '+y+'H'+x2+'M'+(x2-5)+' '+(y-4)+'l5 4-5 4"/>';
const SCAT=[[22,70],[30,62],[36,66],[44,55],[50,58],[58,48],[64,52],[72,42],[80,45],[88,36],[96,40],[104,30]];
const PIC={
 topic:()=>'<rect x="8" y="8" width="144" height="24" rx="12" fill="currentColor" fill-opacity=".14"/>'+tx(80,24,'몸 상태 ↔ 생활 습관 ↔ 생각',{s:10})+'<rect x="8" y="44" width="44" height="38" rx="6" stroke="var(--reg)"/>'+tx(30,67,'몸',{s:11,c:'var(--reg)'})+'<rect x="58" y="44" width="44" height="38" rx="6" stroke="var(--asc)"/>'+tx(80,67,'습관',{s:11,c:'var(--asc)'})+'<rect x="108" y="44" width="44" height="38" rx="6" stroke="var(--clu)"/>'+tx(130,67,'생각',{s:11,c:'var(--clu)'}),
 steps6:()=>[0,1,2,3,4,5].map(i=>'<circle cx="'+(16+i*25.6)+'" cy="40" r="10" fill="currentColor" fill-opacity="'+(i===5?1:.18)+'"/>'+tx(16+i*25.6,44,i+1,{s:10,c:i===5?'var(--card)':'currentColor'})).join('')+'<path d="M26 40h5.6M51.6 40h5.6M77.2 40h5.6M102.8 40h5.6M128.4 40h5.6"/>'+tx(144,70,'결론 = 새 지식',{s:10,a:'end'}),
 insight:()=>'<rect x="8" y="14" width="40" height="26" rx="6"/>'+tx(28,31,'관찰',{s:10})+'<rect x="60" y="14" width="40" height="26" rx="6"/>'+tx(80,31,'연결',{s:10})+'<rect x="112" y="10" width="42" height="34" rx="6" fill="var(--hl-g)" stroke="var(--clu)" stroke-width="2.4"/>'+tx(133,31,'새 지식',{s:10,c:'var(--ink)'})+'<path d="M48 27h12M100 27h12"/>'+tx(80,70,'설명 → 통찰',{s:11}),
 limit:()=>'<rect x="22" y="12" width="80" height="64" rx="6"/>'+tx(62,40,'데이터',{s:11})+tx(62,56,'로 아는 것',{s:9,w:500})+'<rect x="108" y="24" width="40" height="40" rx="6" stroke-dasharray="4 3"/>'+tx(128,48,'?',{s:16}),
 raw:()=>gridP(30,10,112,70,5,4)+soft('M30 10h112v14H30z',.25)+[1,2,3,4].map(r=>person(43,10+14*r+7,.8)).join('')+tx(86,21,'키 · 몸무게 · 혈압 …',{s:9})+'<path d="M146 31l8 0M150 27l4 4-4 4" stroke-width="1.6"/>'+tx(18,52,'한 줄',{s:9})+tx(18,63,'= 1명',{s:9}),
 sample:()=>{let s='<circle cx="58" cy="45" r="36" stroke-dasharray="4 4"/>';for(let i=0;i<34;i++){const a=i*2.4,r=8+((i*7)%27);s+=dot(58+Math.cos(a)*r,45+Math.sin(a)*r,2.4,i%5===0?1:.22)}return s+arrowR(98,45,118)+[0,1,2,3,4,5,6].map(i=>dot(126+(i%3)*10,32+Math.floor(i/3)*12,3)).join('')+tx(136,80,'일부만',{s:10})},
 many:()=>gridP(10,28,34,34,3,3)+arrowR(48,45,62)+[['히트맵',8],['회귀',30],['군집',52],['연관',74]].map(([t,y],i)=>'<rect x="68" y="'+(y)+'" width="86" height="16" rx="8"/>'+tx(111,y+12,t,{s:10})).join(''),
 blank:()=>gridP(14,12,132,64,4,5)+'<rect x="68" y="30" width="23" height="14" fill="var(--blank)" stroke-dasharray="3 2"/><rect x="117" y="46" width="24" height="14" fill="var(--blank)" stroke-dasharray="3 2"/>'+tx(80,41,'?',{s:12})+tx(129,57,'?',{s:12}),
 codebook:()=>'<rect x="10" y="22" width="40" height="46" rx="6"/>'+tx(30,52,'2',{s:24})+arrowR(56,45,78)+'<rect x="84" y="14" width="66" height="62" rx="4"/>'+soft('M84 14h66v14H84z',.25)+tx(117,25,'코드북',{s:10})+tx(90,44,'1 = 먹지 않음',{s:9,a:'start',w:500})+tx(90,58,'2 = 1~2번',{s:9,a:'start'})+tx(90,72,'3 = 3~5번',{s:9,a:'start',w:500}),
 bad:()=>'<rect x="14" y="20" width="132" height="44" rx="6"/>'+tx(48,40,'이완기혈압',{s:10,w:500})+tx(48,56,'742',{s:16,c:'var(--red)'})+'<path d="M28 44l40 16M68 44l-40 16" stroke="var(--red)" stroke-width="2.4"/>'+tx(110,40,'사람에게',{s:10,w:500})+tx(110,56,'나올 수 없어요',{s:10,w:500}),
 funnel:()=>'<path d="M14 12h76l-26 30v26l-24 10V42z"/>'+soft('M14 12h76l-26 30v26l-24 10V42z',.14)+tx(52,26,'92,620행',{s:10})+arrowR(96,45,112)+tx(136,42,'10,201행',{s:12})+tx(136,58,'30열',{s:12}),
 dropRow:()=>gridP(14,14,112,60,4,4)+'<rect x="70" y="29" width="28" height="15" fill="var(--blank)" stroke-dasharray="3 2"/><path d="M8 36.5h126" stroke="var(--red)" stroke-width="2.6"/>'+tx(146,41,'빼기',{s:10,c:'var(--red)'}),
 iqr:()=>'<path d="M20 50h22M98 50h22M20 42v16M120 42v16"/><rect x="42" y="38" width="56" height="24" rx="2"/>'+soft('M42 38h56v24H42z',.2)+'<path d="M66 38v24"/>'+dot(140,50,3.4)+dot(150,50,3.4)+tx(70,30,'IQR (Q1~Q3)',{s:9})+tx(145,36,'동떨어진',{s:8,w:500})+tx(145,72,'값',{s:8,w:500})+tx(31,75,'1.5배',{s:8,w:500})+tx(109,75,'1.5배',{s:8,w:500}),
 derive:()=>'<rect x="10" y="20" width="26" height="50" rx="3"/>'+tx(23,48,'키',{s:10})+'<rect x="40" y="20" width="26" height="50" rx="3"/>'+tx(53,42,'몸',{s:10})+tx(53,55,'무게',{s:10})+arrowR(72,45,90)+'<rect x="96" y="20" width="26" height="50" rx="3" fill="currentColor" fill-opacity=".2"/>'+tx(109,48,'BMI',{s:9})+'<rect x="126" y="20" width="26" height="50" rx="3" fill="currentColor" fill-opacity=".2"/>'+tx(139,48,'0/1',{s:10}),
 tidy:()=>gridP(14,12,132,64,5,4)+soft('M14 12h132v12.8H14z',.25)+tx(80,22,'속성 →',{s:9})+'<path d="M8 30v40M5 66l3 4 3-4" stroke-width="1.6"/>',
 types:()=>'<rect x="16" y="12" width="56" height="66" rx="4"/>'+tx(44,28,'키',{s:10})+tx(44,46,'167.5',{s:11,w:500})+tx(44,62,'172.0',{s:11,w:500})+'<rect x="88" y="12" width="56" height="66" rx="4" fill="currentColor" fill-opacity=".14"/>'+tx(116,28,'비만',{s:10})+tx(116,46,'0',{s:13})+tx(116,62,'1',{s:13}),
 paste:()=>'<rect x="14" y="18" width="38" height="52" rx="4"/><rect x="24" y="12" width="18" height="10" rx="3"/>'+arrowR(58,45,80)+gridP(88,14,62,62,4,3)+'<rect x="88" y="14" width="20.7" height="15.5" fill="currentColor" fill-opacity=".3"/>'+tx(98,25,'A1',{s:8}),
 heat:()=>{let s='';const v=[[.9,.5,.2,.1],[.5,.95,.3,.2],[.2,.3,.8,.6],[.1,.2,.6,.9]];v.forEach((r,i)=>r.forEach((x,j)=>{s+='<rect x="'+(40+j*20)+'" y="'+(6+i*20)+'" width="18" height="18" rx="3" fill="currentColor" fill-opacity="'+x+'" stroke="none"/>'}));return s+tx(22,48,'진할수록',{s:9,w:500})+tx(22,60,'큰 값',{s:9,w:500})+tx(140,48,'한눈에',{s:9,w:500})},
 rcoef:()=>{const g=(ox,pts)=>pts.map(([x,y])=>dot(ox+x,y,2.2)).join('');return g(8,[[2,60],[8,52],[14,46],[20,40],[26,32],[32,26]])+g(60,[[2,40],[10,58],[14,30],[22,50],[28,36],[34,56]])+g(112,[[2,26],[8,32],[14,40],[20,46],[26,52],[32,60]])+tx(25,80,'r ≈ +1',{s:10,it:1})+tx(77,80,'r ≈ 0',{s:10,it:1})+tx(129,80,'r ≈ −1',{s:10,it:1})},
 cross:()=>gridP(50,16,96,60,3,4)+[[0,0,.2],[1,0,.9],[2,0,.3],[3,0,.1],[0,1,.6],[1,1,.4],[2,1,.2],[3,1,.1],[0,2,.1],[1,2,.3],[2,2,.7],[3,2,.5]].map(([j,i,o])=>'<rect x="'+(51+j*24)+'" y="'+(17+i*20)+'" width="22" height="18" fill="currentColor" fill-opacity="'+o+'" stroke="none"/>').join('')+tx(26,30,'범주 1',{s:9,w:500})+tx(26,50,'범주 2',{s:9,w:500})+tx(26,70,'범주 3',{s:9,w:500})+tx(98,11,'다른 범주 →',{s:9,w:500}),
 density:()=>{let s='';for(let i=0;i<40;i++){const a=i*2.4,r=3+(i*5)%18;s+=dot(36+Math.cos(a)*r,45+Math.sin(a)*r*.8,2.2,.5)}s+=arrowR(66,45,84);const v=[[.1,.2,.1],[.3,.9,.4],[.1,.4,.2]];v.forEach((r,i)=>r.forEach((x,j)=>{s+='<rect x="'+(92+j*20)+'" y="'+(16+i*20)+'" width="19" height="19" fill="currentColor" fill-opacity="'+x+'" stroke="none"/>'}));return s+tx(122,84,'칸마다 몇 명?',{s:9,w:500})},
 xy:()=>'<rect x="8" y="26" width="52" height="38" rx="8"/>'+tx(34,42,'x',{s:14,it:1})+tx(34,57,'주는 쪽',{s:9,w:500})+arrowR(64,45,94)+tx(79,36,'영향',{s:9,w:500})+'<rect x="100" y="26" width="52" height="38" rx="8" fill="currentColor" fill-opacity=".16"/>'+tx(126,42,'y',{s:14,it:1})+tx(126,57,'받는 쪽',{s:9,w:500}),
 regline:()=>SCAT.map(([x,y],i)=>(i%3===0?'<path d="M'+x+' '+y+'V'+(80-0.5*x-6).toFixed(1)+'" stroke="var(--red)" stroke-width="1.5"/>':'')+dot(x,y,2.6)).join('')+'<path d="M12 '+(80-6-6)+'L120 '+(80-60-6)+'" stroke-width="2.6"/>'+tx(140,30,'ŷ',{s:16,it:1})+tx(140,50,'예측',{s:9,w:500}),
 r2:()=>'<rect x="12" y="34" width="136" height="22" rx="4"/><rect x="12" y="34" width="28" height="22" rx="4" fill="currentColor" stroke="none"/>'+tx(26,26,'20%',{s:11})+tx(94,26,'다른 이유 80%',{s:10,w:500})+tx(26,72,'x로 설명',{s:9,w:500}),
 nocause:()=>'<circle cx="28" cy="45" r="16"/>'+tx(28,49,'A',{s:12})+'<circle cx="132" cy="45" r="16"/>'+tx(132,49,'B',{s:12})+'<path d="M48 40h64M48 52h64" stroke-dasharray="4 4"/>'+tx(80,30,'함께 움직여요',{s:9,w:500})+tx(80,74,'원인? 알 수 없어요',{s:9,c:'var(--red)'}),
 swap:()=>'<rect x="10" y="20" width="50" height="22" rx="6"/>'+tx(35,35,'x',{s:12,it:1})+'<rect x="100" y="20" width="50" height="22" rx="6"/>'+tx(125,35,'y',{s:12,it:1})+'<path d="M64 26h32M90 21l6 5-6 5M96 38H64M70 33l-6 5 6 5"/>'+tx(80,64,'기울기는 바뀌고',{s:10,w:500})+tx(80,80,'r · R²는 그대로',{s:10}),
 zscale:()=>'<path d="M14 16v62M30 16v62" stroke-width="1.5"/><rect x="14" y="16" width="16" height="62" fill="currentColor" fill-opacity=".14"/>'+tx(22,12,'혈압',{s:8,w:500})+'<rect x="40" y="56" width="16" height="22" fill="currentColor" fill-opacity=".14"/>'+tx(48,52,'BMI',{s:8,w:500})+arrowR(66,47,88)+'<rect x="98" y="34" width="16" height="30" fill="currentColor" fill-opacity=".14"/><rect x="124" y="34" width="16" height="30" fill="currentColor" fill-opacity=".14"/><path d="M92 49h54" stroke-dasharray="3 3"/>'+tx(119,80,'같은 눈금',{s:9,w:500}),
 kmeans:()=>{let s='';[[30,30],[38,24],[34,40],[26,38],[44,34]].forEach(p=>s+=dot(p[0],p[1],2.6,.45));[[110,58],[118,64],[124,54],[112,68],[128,62]].forEach(p=>s+=dot(p[0],p[1],2.6,.45));return s+'<path d="M70 70L40 34" stroke-dasharray="4 3"/><path d="M44 40l-4-6 7 1"/><path d="M80 24l36 32" stroke-dasharray="4 3"/><path d="M110 54l6 2-2-6"/>'+'<path d="M66 66l8 8M74 66l-8 8M76 20l8 8M84 20l-8 8" stroke-width="2.6"/>'+tx(80,88,'평균 자리로 이동',{s:9,w:500})},
 clusters:()=>'<ellipse cx="34" cy="56" rx="22" ry="16" fill="var(--c1)" fill-opacity=".3" stroke="var(--c1)"/><ellipse cx="80" cy="36" rx="22" ry="16" fill="var(--c2)" fill-opacity=".3" stroke="var(--c2)"/><ellipse cx="126" cy="54" rx="22" ry="16" fill="var(--c3)" fill-opacity=".3" stroke="var(--c3)"/>'+tx(34,60,'1',{s:12,c:'var(--ink)'})+tx(80,40,'2',{s:12,c:'var(--ink)'})+tx(126,58,'3',{s:12,c:'var(--ink)'}),
 elbow:()=>'<path d="M14 10v66h136" stroke-width="1.5"/><path d="M20 14C30 44 40 56 56 62S110 68 146 70"/>'+dot(56,62,5)+tx(70,52,'꺾이는 곳',{s:9,a:'start',w:500})+tx(150,86,'k →',{s:9,a:'end',w:500}),
 support:()=>'<rect x="10" y="12" width="140" height="66" rx="6"/><circle cx="66" cy="45" r="22"/><circle cx="94" cy="45" r="22"/>'+soft('M80 27.4a22 22 0 010 35.2a22 22 0 010-35.2z',.5)+tx(54,48,'A',{s:11})+tx(106,48,'B',{s:11})+tx(30,26,'전체',{s:9,w:500}),
 confidence:()=>'<circle cx="60" cy="45" r="32"/>'+soft('M60 45V13A32 32 0 0 1 88 60z',.45)+tx(60,82,'A인 학생',{s:9,w:500})+tx(108,40,'그중',{s:9,a:'start',w:500})+tx(108,54,'B도 있음',{s:9,a:'start'}),
 lift:()=>'<path d="M14 76h132" stroke-width="1.5"/><rect x="32" y="56" width="30" height="20" fill="currentColor" fill-opacity=".3"/><rect x="98" y="22" width="30" height="54" fill="currentColor"/>'+tx(47,50,'원래',{s:9,w:500})+tx(113,16,'A일 때',{s:9,w:500})+'<path d="M66 50q20-26 28-18" stroke-dasharray="3 3"/>'+tx(80,30,'몇 배?',{s:10}),
 binary:()=>gridP(20,14,120,62,4,4)+[['라면',0],['비만',1]].map(([t,c])=>tx(35+c*30,26,t,{s:8,w:500})).join('')+[[1,0],[0,1],[1,1]].map((r,i)=>r.map((v,j)=>tx(35+j*30,42+i*15.5,v,{s:11})).join('')).join('')+tx(110,42,'1 = 예',{s:9,w:500})+tx(110,58,'0 = 아니오',{s:9,w:500}),
 lenses:()=>'<circle cx="24" cy="45" r="14" fill="currentColor" fill-opacity=".2"/>'+person(24,47,1)+'<path d="M40 45l30-24M40 45h30M40 45l30 24"/><rect x="74" y="12" width="76" height="18" rx="9" stroke="var(--reg)"/>'+tx(112,25,'회귀',{s:10,c:'var(--reg)'})+'<rect x="74" y="36" width="76" height="18" rx="9" stroke="var(--clu)"/>'+tx(112,49,'군집',{s:10,c:'var(--clu)'})+'<rect x="74" y="60" width="76" height="18" rx="9" stroke="var(--asc)"/>'+tx(112,73,'연관',{s:10,c:'var(--asc)'}),
 groupslope:()=>'<path d="M14 76L146 18" stroke-dasharray="5 4" stroke-width="1.5"/>'+tx(150,14,'전체',{s:8,a:'end',w:500})+'<ellipse cx="60" cy="58" rx="30" ry="14" fill="currentColor" fill-opacity=".14" stroke="none"/><path d="M32 62L88 54" stroke-width="2.6"/>'+tx(60,86,'무리 안: 더 평평',{s:9,w:500}),
 puzzle:()=>'<path d="M14 24h34a8 8 0 0116 0h18v20a8 8 0 010 16v20H14z" fill="var(--reg)" fill-opacity=".2" stroke="var(--reg)"/><path d="M82 24h22a8 8 0 0016 0h26v56H82V60a8 8 0 000-16z" fill="var(--clu)" fill-opacity=".2" stroke="var(--clu)"/>'+tx(46,58,'회귀',{s:10,c:'var(--ink)'})+tx(114,58,'군집',{s:10,c:'var(--ink)'}),
 hidden:()=>'<circle cx="28" cy="58" r="14"/>'+tx(28,62,'A',{s:11})+'<circle cx="132" cy="58" r="14"/>'+tx(132,62,'B',{s:11})+'<path d="M42 58h76" stroke-dasharray="4 4"/><circle cx="80" cy="20" r="14" stroke-dasharray="3 3" fill="currentColor" fill-opacity=".14"/>'+tx(80,24,'?',{s:13})+'<path d="M70 30L38 48M90 30l32 18"/>'+tx(80,86,'숨은 속성',{s:9,w:500}),
 guess:()=>'<path d="M16 50a22 18 0 1144 0a22 18 0 01-30 16l-12 8 4-12a18 18 0 01-6-12z" fill="currentColor" fill-opacity=".12"/>'+tx(38,52,'50%?',{s:11})+arrowR(70,45,90)+'<rect x="98" y="26" width="18" height="50" fill="currentColor" fill-opacity=".3"/><rect x="122" y="52" width="18" height="24" fill="currentColor"/>'+tx(107,20,'예상',{s:8,w:500})+tx(131,46,'실제',{s:8,w:500}),
 fx:()=>'<rect x="10" y="22" width="88" height="22" rx="4"/>'+tx(16,37,'=SLOPE(G, D)',{s:10,a:'start',w:500})+arrowR(102,33,122)+'<rect x="126" y="22" width="28" height="22" rx="4" fill="var(--hl)" stroke="none"/>'+tx(140,37,'0.30',{s:9,c:'var(--ink)'})+tx(54,68,'함수 하나로 계산',{s:9,w:500}),
 colorscale:()=>gridP(14,16,90,60,3,3)+[[0,0,.9],[1,0,.3],[2,0,.6],[0,1,.2],[1,1,.95],[2,1,.4],[0,2,.5],[1,2,.1],[2,2,.8]].map(([j,i,o])=>'<rect x="'+(15+j*30)+'" y="'+(17+i*20)+'" width="28" height="18" fill="currentColor" fill-opacity="'+o+'" stroke="none"/>').join('')+tx(132,38,'조건부',{s:9,w:500})+tx(132,52,'서식',{s:9,w:500})+tx(132,66,'색상 스케일',{s:8,w:500}),
 countifs:()=>gridP(12,14,70,62,4,2)+[0,1,2,3].map(i=>tx(29.5,29+i*15.5,i%2?'1':'0',{s:10,w:500})+tx(64.5,29+i*15.5,i<2?'1':'0',{s:10,w:500})).join('')+'<rect x="12" y="29.5" width="70" height="15.5" fill="var(--hl)" stroke="none" opacity=".7"/>'+arrowR(88,45,106)+tx(132,50,'1명',{s:14})};
const KW={
 s1:{c:[['raw','원시자료','가공하지 않은 처음 그대로의 표예요. 한 줄이 학생 한 명이에요.',()=>'고1 '+fmtN(STEPS[1].rows)+'명 × '+STEPS[1].cols+'개 속성'],
   ['sample','표본조사','전국 학생 전부가 아니라 골라 뽑은 학교만 조사했어요. 그래서 전국 평균과 조금 다를 수 있어요.',()=>'전체 '+fmtN(STEPS[0].rows)+'명 중 고1만 사용'],
   ['many','한 데이터, 여러 분석','같은 표라도 보는 방법을 바꾸면 다른 사실이 보여요.',()=>'히트맵 · 회귀 · 군집 · 연관'],
   ['topic','분석 주제','주제를 먼저 정해야 어떤 속성을 남기고 뺄지 정할 수 있어요.',()=>'몸 상태 × 생활 습관 × 체형 생각']],
  ox:[['이 데이터는 우리나라 고1 학생 전체를 조사한 것이다.',false,'골라 뽑은 학교만 조사한 표본조사예요.'],['원시자료에서 한 줄은 학생 한 명이다.',true,'한 줄에 학생 한 명의 검진·설문 결과가 들어 있어요.']]},
 s2:{c:[['blank','빈칸 (결측치 후보)','값이 없는 칸이에요. 지우기 전에 왜 비었는지 먼저 생각해요.',()=>'고2 · 고3은 혈압 칸이 모두 비어 있어요'],
   ['codebook','숫자 코드와 코드북','설문 답은 숫자로 적혀 있어요. 숫자의 뜻은 코드북을 봐야 알아요.',()=>'라면 2 = 일주일에 1~2번'],
   ['bad','있을 수 없는 값','사람에게 나올 수 없는 값은 입력 실수로 봐요.',()=>'수축기혈압 10, 이완기혈압 742']],
  ox:[['빈칸은 모두 0으로 채우면 된다.',false,'0은 「값이 0」이라는 뜻이 돼요. 빈칸은 이유를 보고 지우거나 따로 다뤄요.'],['원본 그대로는 바로 분석하기 어렵다.',true,'코드, 빈칸, 이상한 값을 먼저 다듬어야 해요.']]},
 s3:{c:[['funnel','전처리','분석할 수 있게 행과 열을 고르고 다듬는 과정이에요.',()=>'행 '+fmtN(STEPS[0].rows)+' → '+fmtN(N)+', 열 '+STEPS[0].cols+' → '+HEADER.length],
   ['dropRow','결측치 처리','꼭 필요한 칸이 빈 학생(행)은 뺐어요.',()=>fmtN(STEPS[3].removed)+'명 제외'],
   ['iqr','이상치와 IQR','Q1~Q3 폭(IQR)의 1.5배 밖이면 동떨어진 값으로 표시해요. 있을 수 없는 값만 지웠어요.',()=>fmtN(BADROWS.length)+'행 삭제'],
   ['derive','새 속성 만들기','있는 속성으로 계산해 새 속성을 만들어요.',()=>'BMI, 0/1 항목 '+ITEMS.length+'개']],
  ox:[['IQR 밖에 있는 값은 모두 지워야 한다.',false,'키가 아주 큰 학생처럼 실제로 있는 값일 수 있어요. 이 페이지는 있을 수 없는 값만 지웠어요.'],['BMI는 키와 몸무게로 만든 새 속성이다.',true,'BMI = 몸무게 ÷ (키(m))²']]},
 s4:{c:[['tidy','깔끔한 표','한 행 = 학생, 한 열 = 속성이에요. 빈칸이 없어요.',()=>fmtN(N)+'행 × '+HEADER.length+'열'],
   ['types','숫자 속성 · 0/1 속성','키·혈압은 숫자 그대로 두고, 설문 답은 0/1 항목으로도 만들었어요.',()=>'측정값 C~H열, 0/1 항목 S~AD열'],
   ['paste','시트로 옮기기','복사해서 A1에 붙이면 실습 준비가 끝나요.',()=>'11번에서 따라 해요']],
  ox:[['전처리 후 데이터에는 빈칸이 없다.',true,'결측치가 있던 행은 3단계에서 뺐어요.'],['0/1 항목에서 1은 「그렇다」를 뜻한다.',true,'예: 비만 = 1이면 비만 판정이에요.']]},
 sH:{c:[['heat','히트맵','숫자를 색의 진하기로 바꿔서 많은 칸을 한눈에 비교해요.',()=>'진한 칸 = 관계가 큰 짝'],
   ['rcoef','상관계수 r','−1~1 사이 값이에요. 절댓값이 1에 가까울수록 함께 움직여요.',()=>'몸무게 · BMI '+f(corr('몸무게','BMI'),2)+' (매우 강한 상관)'],
   ['cross','교차표 히트맵','범주형 속성 두 개를 가로·세로에 놓고 학생 수를 세요.',()=>'정상 판정 중 「약간 살찜」 '+fmtN(ctCount('비만판정','스스로생각한체형')[1][3])+'명'],
   ['density','밀도 히트맵','점이 겹칠 때 바닥을 칸으로 나눠 학생 수를 색으로 칠해요.',()=>'가장 많은 칸 '+fmtN(dnCompute().mx)+'명']],
  ox:[['r = −0.7이면 거의 상관이 없다.',false,'절댓값 0.7은 강한 상관이에요. 음수는 반대로 움직인다는 뜻이에요.'],['히트맵에서 진한 칸은 원인과 결과를 뜻한다.',false,'함께 움직인다는 것까지만 알려 줘요.']]},
 s5:{c:[['xy','독립 변수 · 종속 변수','영향을 주는 속성이 독립 변수(x), 영향을 받는 속성이 종속 변수(y)예요.',()=>'몸무게(x) → 수축기혈압(y)'],
   ['regline','회귀선','오차 제곱합이 가장 작은 직선이에요. 새 x 값으로 y를 예측해요.',()=>'ŷ = '+f(REG.all.a,3)+'x + '+f(REG.all.b,2)],
   ['r2','결정계수 R²','y가 학생마다 다른 정도 중 x로 설명되는 비율이에요.',()=>f(REG.all.r2,3)+' → 약 '+pct(REG.all.r2,0)],
   ['swap','x와 y 바꾸기','기울기는 달라지지만 r과 R²는 같아요. 방향은 질문으로 정해요.',()=>'기울기 '+f(REG.all.a,3)+' ↔ '+f(regOf('수축기혈압','몸무게','all').a,3)]],
  ox:[['x와 y를 바꾸면 결정계수도 바뀐다.',false,'결정계수와 상관계수는 그대로예요. 기울기만 달라져요.'],['회귀선은 모든 점을 지나는 직선이다.',false,'점과의 오차 제곱합이 가장 작은 직선이에요. 대부분의 점은 선 밖에 있어요.']]},
 s6:{c:[['zscale','표준화','단위가 다른 속성을 평균 0, 표준편차 1로 맞춰요.',()=>'BMI 13~50, 혈압 76~187 → 같은 눈금'],
   ['kmeans','k-평균 반복','가까운 중심점으로 나누고, 평균 자리로 옮기기를 되풀이해요.',()=>KM.moves+'번 옮기고 끝'],
   ['clusters','군집','비슷한 학생끼리 묶여요. 정답은 없고, 결과를 보고 해석해요.',()=>KM.final.sizes.map(fmtN).join(' / ')+'명'],
   ['elbow','k 고르기','오차 제곱합이 줄어드는 폭이 갑자기 작아지는 곳을 골라요.',()=>'여기서는 k = 3']],
  ox:[['시작 중심점이 달라도 결과는 언제나 똑같다.',false,'시작 자리에 따라 결과가 조금 달라질 수 있어요.'],['군집분석은 미리 정한 정답 이름표 없이 묶는다.',true,'군집 이름은 결과를 보고 우리가 붙여요.']]},
 s7:{c:[['support','지지도','전체 학생 중 A와 B가 함께 있는 비율이에요.',()=>'라면 & 패스트푸드 '+f(ramR.s,3)],
   ['confidence','신뢰도','A가 있는 학생 중 B도 있는 비율이에요.',()=>'라면 → 패스트푸드 '+f(ramR.c,3)],
   ['lift','향상도','신뢰도가 B의 원래 비율의 몇 배인지예요. 1보다 크면 함께 더 자주 나타나요.',()=>f(ramR.l,2)+'배'],
   ['binary','0/1 항목','있으면 1, 없으면 0. 학생 한 명이 장바구니 하나예요.',()=>ITEMS.length+'개 항목']],
  ox:[['향상도가 1이면 두 항목은 서로 관계가 없다.',true,'A가 있든 없든 B가 나타나는 비율이 같다는 뜻이에요.'],['신뢰도가 높으면 향상도도 언제나 높다.',false,'B가 원래 아주 흔하면 신뢰도가 높아도 향상도는 1에 가까울 수 있어요.']]},
 s8:{c:[['lenses','같은 학생, 세 관점','한 무리를 회귀·군집·연관으로 동시에 봐요.',()=>'무리 '+GROUPS.length+'개 중 골라 보기'],
   ['groupslope','무리마다 달라지는 결과','전체에서 보이던 관계가 무리 안에서는 약해지기도 해요.',()=>'기울기 전체 '+f(REG.all.a,3)+' · 군집3 안 '+f(linreg(W,SBP,CL[2]).a,3)]],
  ox:[['한 무리 안에서도 전체와 같은 기울기가 나온다.',false,'무리를 고르면 기울기와 규칙이 달라져요.']]},
 s9:{c:[['puzzle','합쳐 보기','한 분석으로는 안 보이던 것이 합치면 보여요.',()=>'군집 + 연관 → 마른 편 무리의 식단 조절'],
   ['hidden','숨은 속성','함께 나타나는 두 속성 뒤에 다른 속성이 숨어 있을 수 있어요.',()=>'운동 거의 안 함 ← 성별'],
   ['guess','예상 → 확인','내 예상과 데이터의 차이가 새로운 질문이 돼요.',()=>'정상 판정 여학생 '+pct(NI.f,0)+'가 「살쪘다」']],
  ox:[['두 속성이 함께 나타나면 하나가 다른 하나의 원인이다.',false,'상관관계는 인과관계가 아니에요. 숨은 속성이 있을 수도 있어요.']]},
sR:{c:[['insight','설명과 통찰','숫자를 읽는 것은 설명이에요. 분석을 합쳐 새로 알게 된 것을 말해야 통찰이에요.',()=>'몸무게 + 성별로 혈압 보기'],
   ['steps6','보고서 6단계','문제 정의에서 시작해 결과 해석으로 끝나요. 마지막 단계의 결론이 새 지식이에요.',()=>'교과서 데이터 과학 프로젝트 단계'],
   ['hidden','숨은 속성','결론을 쓰기 전에 다른 속성이 숨어 있지 않은지 확인해요.',()=>'운동 거의 안 함 ← 성별'],
   ['limit','한계 쓰기','이 데이터로 모르는 것을 밝히는 것도 결론의 일부예요.',()=>'먹는 「양」은 설문에 없어요']],
  ox:[['결론에는 상관계수 숫자만 정확히 적으면 충분하다.',false,'숫자를 읽는 건 설명이에요. 여러 분석을 합쳐 새로 알게 된 것을 써야 해요.'],['「이 데이터로는 알 수 없다」는 것을 발견한 것도 새로운 지식이 될 수 있다.',true,'더 필요한 데이터가 무엇인지 알게 되는 것도 통찰이에요.']]},
 s10:{c:[['fx','SLOPE · RSQ · CORREL','기울기 · 결정계수 · 상관계수를 함수 하나로 구해요.',()=>'=SLOPE(y범위, x범위)'],
   ['colorscale','색상 스케일','조건부 서식으로 숫자 칸에 색을 입히면 히트맵이 돼요.',()=>'서식 › 조건부 서식'],
   ['zscale','STANDARDIZE · AVERAGEIF','표준화한 값과 군집별 평균(새 중심점)을 구해요.',()=>'k-평균을 손으로 되풀이'],
   ['countifs','COUNTIFS','조건에 맞는 학생 수를 세요. 지지도·신뢰도의 재료예요.',()=>'라면 = 1 그리고 패스트푸드 = 1']],
  ox:[['한국어 구글 시트에서는 함수 안 구분 기호로 쉼표(,)를 쓴다.',true,'한국어 설정에서도 쉼표예요.']]}};
function kwRender(){document.querySelectorAll('.kw[data-kw]').forEach(el=>{const K=KW[el.dataset.kw];if(!K)return;
  el.innerHTML='<p class="hand">키워드 요약</p><ul>'+K.c.map(c=>'<li><div class="pic">'+SV_+PIC[c[0]]()+'</svg></div><div class="tx"><b>'+c[1]+'</b><p>'+c[2]+'</p><p class="ex"><span>이 데이터</span>'+c[3]()+'</p></div></li>').join('')+'</ul>'+
   (K.ox?'<div class="ox"><p class="hand">OX로 확인해요</p>'+K.ox.map((q,i)=>'<div class="oxq" data-a="'+(q[1]?'O':'X')+'"><span class="st">'+q[0]+'</span><span class="bt" role="group" aria-label="O 또는 X 고르기"><button type="button" data-v="O" aria-pressed="false">O</button><button type="button" data-v="X" aria-pressed="false">X</button></span><p class="why" aria-live="polite"><b></b>'+q[2]+'</p></div>').join('')+'</div>':'')})}
document.addEventListener('click',e=>{const b=e.target.closest('.oxq button');if(!b)return;const q=b.closest('.oxq');if(q.classList.contains('done'))return;const ok=b.dataset.v===q.dataset.a;b.setAttribute('aria-pressed','true');b.classList.add(ok?'right':'wrong');q.classList.add('done');q.querySelectorAll('button').forEach(x=>x.setAttribute('aria-disabled','true'));const w=q.querySelector('.why b');w.textContent=ok?'정답!':'정답은 '+q.dataset.a+'.';w.style.color=ok?'var(--ok)':'var(--red)'});
kwRender();

/* ================= theme / fonts ================= */
function refresh(){readTokens();SPR.clear();regPaint(false);kmPaint(false);cmbSet(cG,true);hmRender();ctRender();dnPaint(false);insRefresh();PLOTS.forEach(p=>{p.dirty=true;p.request()})}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',refresh);
new MutationObserver(refresh).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>PLOTS.forEach(p=>p.request()));

/* ================= self-test ================= */
function selftest(){
  if(!ELBOW)computeElbow();
  const T=[],near=(a,b,t)=>Math.abs(a-b)<=t+1e-9;const ck=(name,pass,detail)=>T.push({name,pass:!!pass,detail});
  ck('학생 수 10,201명, 속성 30개',N===10201&&HEADER.length===30,N+' / '+HEADER.length);
  let bmiOk=true;for(let i=0;i<N;i++)if(Math.abs(BMI[i]-W[i]/((H[i]/100)**2))>0.05+1e-9){bmiOk=false;break}
  ck('BMI 칸이 키와 몸무게로 다시 계산한 값과 같아요 (모든 학생)',bmiOk,'');
  let bpOk=true;for(let i=0;i<N;i++)if(BIN[IT['혈압높음']][i]!==(SBP[i]>=130?1:0)){bpOk=false;break}
  ck('혈압높음 = 수축기혈압 130 이상 (모든 학생)',bpOk,'');
  const chk01=(it,col,vals)=>{for(let i=0;i<N;i++)if(BIN[IT[it]][i]!==(vals.includes(RAW[i][COL[col]])?1:0))return false;return true};
  ck('0/1 항목이 설문 답과 맞아요',chk01('라면주3회이상','라면',['3~5번','매일'])&&chk01('패스트푸드주3회이상','패스트푸드',['3~5번','매일'])&&chk01('음료수주3회이상','음료수',['3~5번','매일'])&&chk01('아침거의안먹음','아침식사',['대체로 안 먹음','거의 안 먹음'])&&chk01('운동거의안함','운동',['거의 안 함'])&&chk01('잠6시간이내','수면',['6시간 이내'])&&chk01('살쪘다고생각','스스로생각한체형',['약간 살찜','매우 살찜'])&&chk01('비만','비만판정',['비만'])&&chk01('식단조절','식단조절경험',['예'])&&chk01('여학생','성별',['여'])&&chk01('게임2시간이상_예','게임2시간이상',['예']),'');
  const st=STEPS.map(s=>s.rows);ck('전처리 단계 행 수 92,620 → 10,967 → 10,213 → 10,201',st[0]===92620&&st[1]===10967&&st[3]===10213&&st[3]===st[2]-STEPS[3].removed&&STEPS[3].removed===754&&st[4]===st[3]-BADROWS.length&&BADROWS.length===12&&st[5]===N,st.join(' → '));
  const flat=CGROUPS.flatMap(g=>g[2]);ck('남긴 16개 + 뺀 94개 = 원본 110개 (빠짐·겹침 없음)',KEEP.length===16&&flat.length===110&&new Set(flat).size===110&&META.raw_cols.every(c=>flat.includes(c)),flat.length+'');
  ppSet(5);const ppOk=+$('ppCols').textContent===30;ppSet(0);ck('전처리 단계 버튼: 마지막 단계에서 속성 30개',ppOk,'');
  let iqrOk=true;const iqrD=[];for(const k in META.iqr){const q=iqrCompute(k,1.5),e=META.iqr[k];if(IQRVALS[k].length!==10213||!near(q.q1,e.q1,.01)||!near(q.q3,e.q3,.01)||!near(q.lo,e.lo,.01)||!near(q.hi,e.hi,.01)||q.outside!==e.outside)iqrOk=false;iqrD.push(k+' '+q.outside)}
  ck('IQR 배수 1.5일 때 범위와 범위 밖 학생 수가 미리 계산한 값과 같아요',iqrOk,iqrD.join(', '));
  let mono=true;for(const k in META.iqr){let prev=Infinity;for(let m=1;m<=3.001;m+=.1){const o=iqrCompute(k,m).outside;if(o>prev)mono=false;prev=o}}
  ck('IQR 배수를 키우면 범위 밖 학생 수가 줄거나 같아요',mono,'');
  const fixedN=Object.keys(META.iqr).reduce((s,k)=>s+iqrCompute(k,1.5).fixed,0);ck('있을 수 없는 값 표시가 지운 12행과 맞아요',BADROWS.every(b=>Object.keys(IQRMAP).some(k=>badHit(k,b))),fixedN+'칸');
  ck('원본 표의 빈칸·이상한 값 세기',RAWCOUNT.blank>0&&RAWCOUNT.badRows===5,'빈칸 '+RAWCOUNT.blank+', 이상한 값 '+RAWCOUNT.bad+'칸 / '+RAWCOUNT.badRows+'행');
  const R=REG;ck('회귀(전체): 기울기 0.3038, 절편 90.299, r 0.4507, R² 0.2031',near(R.all.a,.3038,.001)&&near(R.all.b,90.299,.001)&&near(R.all.r,.4507,.001)&&near(R.all.r2,.2031,.001)&&R.all.n===10201,[R.all.a,R.all.b,R.all.r,R.all.r2].map(v=>f(v,4)).join(', '));
  ck('회귀(남): 0.2445, 95.766, r 0.3838',near(R.m.a,.2445,.001)&&near(R.m.b,95.766,.001)&&near(R.m.r,.3838,.001),[R.m.a,R.m.b,R.m.r].map(v=>f(v,4)).join(', '));
  ck('회귀(여): 0.2859, 89.889, r 0.3423',near(R.f.a,.2859,.001)&&near(R.f.b,89.889,.001)&&near(R.f.r,.3423,.001),[R.f.a,R.f.b,R.f.r].map(v=>f(v,4)).join(', '));
  ck('키 → 몸무게: 1.0676, −114.675, r 0.5601',near(R.hw.a,1.0676,.001)&&near(R.hw.b,-114.675,.001)&&near(R.hw.r,.5601,.001),[R.hw.a,R.hw.b,R.hw.r].map(v=>f(v,4)).join(', '));
  ck('70kg 학생 예상 혈압 약 111.56',near(R.all.a*70+R.all.b,111.56,.01),f(R.all.a*70+R.all.b,3));
  ck('평균 수축기혈압 남 113.02, 여 106.20',near(mean(SBP,MALE),113.02,.01)&&near(mean(SBP,FEMALE),106.20,.01),f(mean(SBP,MALE),2)+' / '+f(mean(SBP,FEMALE),2));
  let lineOk=true;const lineD=[];const saveG=regG,saveH={...HND};for(const g of ['all','m','f']){regG=g;HND.L=100;HND.R=130;snapLine(false);const r=sseText(),direct=sseDirect(REG[g].a,REG[g].b,GIDX[g]);
    const worse=sseLine(REG[g].a+.01,REG[g].b,g)>r.best&&sseLine(REG[g].a,REG[g].b+.5,g)>r.best;if(Math.abs(r.mine-r.best)>1e-6*r.best||Math.abs(r.best-direct)>1e-6*direct||!worse)lineOk=false;lineD.push(g+' '+fmtN(direct))}
  regG=saveG;Object.assign(HND,saveH);sseText();
  ck('내 직선을 “가장 좋은 직선”에 맞추면 오차 제곱합이 회귀선과 같고, 조금만 바꿔도 커져요',lineOk,lineD.join(', '));
  ck('BMI 평균 22.7258·표준편차 4.5550, 혈압 평균 109.7921·표준편차 10.5260',near(KM.mb,22.7258,.001)&&near(KM.sb,4.555,.001)&&near(KM.ms,109.7921,.001)&&near(KM.ss,10.526,.001),[KM.mb,KM.sb,KM.ms,KM.ss].map(v=>f(v,4)).join(', '));
  const sz=KM.final.sizes;ck('k-평균 군집 크기 3,737 / 4,608 / 1,856',sz[0]===3737&&sz[1]===4608&&sz[2]===1856,sz.join(' / '));
  ck('오차 제곱합 약 8021.1',near(KM.final.sse,8021.1,.05),f(KM.final.sse,3));
  const cr=KM.final.c.map(KM.toReal);ck('중심점 (20.64, 99.20), (21.40, 114.69), (30.22, 118.95)',near(cr[0][0],20.64,.01)&&near(cr[0][1],99.20,.01)&&near(cr[1][0],21.40,.01)&&near(cr[1][1],114.69,.01)&&near(cr[2][0],30.22,.01)&&near(cr[2][1],118.95,.01),cr.map(c=>'('+f(c[0],2)+', '+f(c[1],2)+')').join(' '));
  ck('중심점을 12번 옮기면 끝나요',KM.moves===12,KM.moves+'');
  kmSetK(3);kmMoveStart(0,[1.0,2.0],true);kmMoveStart(2,[-1,-1.5],true);kmGo(KMV.moves,false);const moved=KMV.final.sizes.join(' / ');kmUsePreset();kmGo(KMV.moves,false);const back=KMV.final.sizes;
  ck('중심점을 끌어 옮겼다가 「구글 시트와 같은 시작점」으로 돌아오면 3,737 / 4,608 / 1,856',back[0]===3737&&back[1]===4608&&back[2]===1856&&KMV.moves===12,'옮겼을 때 '+moved);
  kmSetK(4);const k4=KMV.final.sizes.reduce((a,b)=>a+b,0);kmUsePreset();kmGo(0,false);ck('군집 수 k를 바꿔도 모든 학생이 한 군집에 들어가요',k4===N,'k=4 합계 '+k4);
  const pr=(k,n,v)=>near(rate(IT[n],CL[k]),v,.002);
  ck('군집1: 여학생 0.653, 살쪘다고생각 0.256, 운동거의안함 0.431, 잠6시간이내 0.397',pr(0,'여학생',.653)&&pr(0,'살쪘다고생각',.256)&&pr(0,'운동거의안함',.431)&&pr(0,'잠6시간이내',.397),'');
  ck('군집2: 여학생 0.400, 살쪘다고생각 0.267',pr(1,'여학생',.400)&&pr(1,'살쪘다고생각',.267),'');
  ck('군집3: 비만 0.920, 혈압높음 0.149, 살쪘다고생각 0.860, 여학생 0.291',pr(2,'비만',.920)&&pr(2,'혈압높음',.149)&&pr(2,'살쪘다고생각',.860)&&pr(2,'여학생',.291),'');
  ck('군집별 라면주3회이상 0.140 / 0.156 / 0.153',pr(0,'라면주3회이상',.140)&&pr(1,'라면주3회이상',.156)&&pr(2,'라면주3회이상',.153),'');
  ck('군집별 패스트푸드주3회이상 0.112 / 0.106 / 0.117',pr(0,'패스트푸드주3회이상',.112)&&pr(1,'패스트푸드주3회이상',.106)&&pr(2,'패스트푸드주3회이상',.117),'');
  ck('군집 안 규칙 살쪘다고생각 → 식단조절: 신뢰도 0.635 / 0.554 / 0.546, 향상도 1.64 / 1.62 / 1.07',near(WR[0].c,.635,.002)&&near(WR[1].c,.554,.002)&&near(WR[2].c,.546,.002)&&near(WR[0].l,1.64,.01)&&near(WR[1].l,1.62,.01)&&near(WR[2].l,1.07,.01),WR.map(w=>f(w.c,4)+'('+f(w.l,3)+')').join(' / '));
  const r1=findRule(RULES_ALL,['라면주3회이상'],'패스트푸드주3회이상'),r2=findRule(RULES_ALL,['비만'],'살쪘다고생각'),r3=findRule(RULES_ALL,['살쪘다고생각','여학생'],'식단조절');
  ck('라면주3회이상 → 패스트푸드주3회이상: 0.0373, 0.2485, 2.252, 380/1,529',near(r1.s,.0373,.002)&&near(r1.c,.2485,.002)&&near(r1.l,2.252,.001)&&r1.nAB===380&&r1.nA===1529,f(r1.s,4)+', '+f(r1.c,4)+', '+f(r1.l,3));
  ck('비만 → 살쪘다고생각: 0.1691, 0.877, 2.364, 1,725/1,967',near(r2.s,.1691,.002)&&near(r2.c,.877,.002)&&near(r2.l,2.364,.001)&&r2.nAB===1725&&r2.nA===1967,f(r2.s,4)+', '+f(r2.c,4)+', '+f(r2.l,3));
  ck('살쪘다고생각 & 여학생 → 식단조절: 0.1294, 0.6687, 1.72, 1,320/1,974',near(r3.s,.1294,.002)&&near(r3.c,.6687,.002)&&near(r3.l,1.72,.01)&&r3.nAB===1320&&r3.nA===1974,f(r3.s,4)+', '+f(r3.c,4)+', '+f(r3.l,3));
  const saveA=selA,saveB=selB;selA=[IT['비만']];selB=IT['살쪘다고생각'];buildRule();selA=[IT['라면주3회이상']];selB=IT['패스트푸드주3회이상'];const b1=buildRule();
  ck('규칙 만들기에서 라면 → 패스트푸드를 고르면 0.0373 / 0.2485 / 2.252',near(b1.s,.0373,.0001)&&near(b1.c,.2485,.0001)&&near(b1.l,2.252,.001)&&$('fx1').textContent==='380'&&$('fy2').textContent==='1,529',f(b1.s,4)+', '+f(b1.c,4)+', '+f(b1.l,3));
  selA=saveA;selB=saveB;buildRule();
  const sp={'라면주3회이상':.1499,'패스트푸드주3회이상':.1104,'비만':.1928,'살쪘다고생각':.371,'식단조절':.3888,'여학생':.4732};
  ck('항목 지지도 (라면 0.1499, 패스트푸드 0.1104, 비만 0.1928 …)',Object.keys(sp).every(k=>near(rate(IT[k],ALL),sp[k],.002)),Object.keys(sp).map(k=>f(rate(IT[k],ALL),4)).join(', '));
  let topOk=true;for(const e of META.rules_top){const r=findRule(RULES_ALL,e.A,e.B);if(!r||r.nAB!==e.nAB||r.nA!==e.nA||!near(r.l,e.l,.001)){topOk=false;break}}
  ck('향상도 상위 규칙 '+META.rules_top.length+'개가 미리 계산한 값과 같아요',topOk,'');
  const c1=cmbCompute(1);ck('세 가지를 한번에: 군집1 고르면 여학생 65.3%, 학생 3,737명',near(c1.fem,.653,.002)&&c1.g.idx.length===3737&&c1.sz[0]===3737,pct(c1.fem,1));
  ck('정상·저체중 7,101명 중 18.62%가 살쪘다고 생각 (남 10.49%, 여 26.39%), 그중 58.25% 식단 조절',INS.n===7101&&near(INS.think,.1862,.002)&&near(INS.m,.1049,.002)&&near(INS.f,.2639,.002)&&near(INS.diet,.5825,.002),[INS.think,INS.m,INS.f,INS.diet].map(v=>f(v,4)).join(', '));
  const gd=guessDiff(INSIGHTS[0],50);ck('예상해 보기: 50%로 예상하면 결정계수와 29.7%p 차이',near(gd.d,29.7,.1),gd.text);
  ck('군집 수를 늘리면 오차 제곱합이 줄어요 (k = 1~6)',ELBOW.every((v,i)=>i===0||v<ELBOW[i-1])&&ELBOW[2]<=8021.2,ELBOW.map(v=>f(v,1)).join(', '));
  const t=tsv(N).split('\n');ck('전체 복사: 머리글 + 10,201행, 줄마다 30칸',t.length===10202&&t.every(l=>l.split('\t').length===30)&&t[0].startsWith('번호\t성별'),t.length+'줄');
  const t1=tsv(1000).split('\n');ck('1,000행 복사: 머리글 + 1,000행',t1.length===1001&&t1.every(l=>l.split('\t').length===30),t1.length+'줄');
  const g1=GS['1k']||(GS['1k']=gsCompute('1k'));ck('1,000행으로도 군집이 끝까지 계산돼요',g1.km.final.sizes.reduce((a,b)=>a+b,0)===1000,g1.km.final.sizes.join(' / '));
  const gF=GS.full;ck('시트 안내의 값 = 이 페이지의 값',gF.km.final.sizes.join()===KM.final.sizes.join()&&gF.ram===380&&near(gF.reg.a,REG.all.a,1e-12),'');

  /* --- v3: 속성 고르기 · 히트맵 · 통찰 · 키워드 --- */
  window.__noGs=true;const P0=[rX,rY];let pairOk=true,pairBad=[];const NP=ANAMES.length*(ANAMES.length-1);
  for(const a of ANAMES)for(const b of ANAMES){if(a===b)continue;const R=regOf(a,b,'all'),S=regOf(b,a,'all');if(!isFinite(R.a)||!isFinite(R.b)||Math.abs(R.r-S.r)>1e-9||Math.abs(R.r2-S.r2)>1e-9){pairOk=false;pairBad.push(a+'→'+b)}}
  ck('속성 '+ANAMES.length+'개로 만드는 '+NP+'가지 조합 모두 계산되고, x와 y를 바꿔도 상관계수·결정계수가 같아요',pairOk,pairBad.join(', '));
  setPair('키','몸무게',true);const hw=regOf('키','몸무게','all');
  ck('속성 고르기에서 키 → 몸무게를 고르면 1.0676, −114.675, r 0.5601',near(hw.a,REG.hw.a,1e-9)&&near(hw.b,REG.hw.b,1e-9)&&$('regStats').textContent.includes(f(REG.hw.a,3)),f(hw.a,4)+', '+f(hw.b,3));
  let l2=true;for(const g of ['all','f']){regG=g;snapLine(false);const r=sseText(),R=regOf('키','몸무게',g),d=sseDirect(R.a,R.b,GIDX[g]);if(Math.abs(r.mine-r.best)>1e-6*r.best||Math.abs(r.best-d)>1e-6*d||!(sseLine(R.a+.01,R.b,g)>r.best))l2=false}regG='all';
  ck('키 → 몸무게에서도 「가장 좋은 직선」의 오차 제곱합이 회귀선과 같아요',l2,'');
  const fbRev=setPair('수축기혈압','몸무게',true),fbOk=setPair('몸무게','수축기혈압',true),fbSym=setPair('수축기혈압','이완기혈압',true),fbCalc=setPair('몸무게','BMI',true);
  ck('방향 안내: 몸무게 → 혈압은 자연스러움, 혈압 → 몸무게는 거꾸로, 두 혈압은 어느 쪽이든, BMI는 계산 관계',fbOk.c==='ok'&&fbRev.c==='rev'&&fbRev.swap&&fbSym.c==='info'&&fbCalc.c==='info','');
  setPair('몸무게','수축기혈압',true);$('pickY').querySelector('[data-n="몸무게"]').click();const sw=rX==='수축기혈압'&&rY==='몸무게';
  ck('x와 같은 속성을 y로 고르면 둘이 바뀌어요',sw,rX+' → '+rY);
  let txtOk=true;for(const a of ANAMES)for(const b of ANAMES){if(a===b)continue;setPair(a,b,true);const t=$('regQ').textContent+$('regA').textContent+$('dirFb').textContent+$('regMemo').textContent+$('swapLine').textContent+$('slopeNote').textContent+$('regPred').textContent;if(/undefined|NaN|null/.test(t)||!t.includes(a)||!t.includes(b))txtOk=false}
  ck(NP+'가지 조합 모두 안내 문장에 두 속성 이름이 들어가고 빈 값이 없어요',txtOk,'');window.__noGs=false;
  setPair(P0[0],P0[1],true);setPair('몸무게','수축기혈압',true);
  let cOk=true,cMax=0;const allN=CSET.all;for(const a of allN){for(let i=0;i<N;i++)if(!isFinite(CV[a][i])){cOk=false;break}for(const b of allN){const r=corr(a,b);if(Math.abs(r)>1+1e-12||Math.abs(r-corr(b,a))>1e-12)cOk=false;if(a!==b)cMax=Math.max(cMax,Math.abs(r))}}
  ck('상관계수 히트맵 14 × 14: 빈 값 없음, 대각선 1, 위아래 대칭',cOk&&corr('키','키')===1,'');
  ck('히트맵 값: 몸무게 · BMI 0.92, 몸무게 · 수축기혈압 = 회귀의 r, 키 · 여학생 −0.72',near(corr('몸무게','BMI'),.92,.01)&&near(corr('몸무게','수축기혈압'),REG.all.r,1e-9)&&near(corr('키','여학생'),-.72,.01)&&near(cMax,corr('몸무게','BMI'),1e-12),[corr('몸무게','BMI'),corr('키','여학생')].map(v=>f(v,3)).join(', '));
  ck('히트맵 값: 체형 생각 · BMI 0.66, 라면 · 패스트푸드 0.26, 라면 · BMI 거의 0',near(corr('체형 생각','BMI'),.66,.01)&&near(corr('라면','패스트푸드'),.26,.01)&&Math.abs(corr('라면','BMI'))<.05,[corr('체형 생각','BMI'),corr('라면','패스트푸드'),corr('라면','BMI')].map(v=>f(v,3)).join(', '));
  let ctOk=true;const ks=Object.keys(CAT);for(const k of ks){for(let i=0;i<N;i++)if(CATI[k][i]===255){ctOk=false;break}}for(const a of ks)for(const b of ks){if(a===b)continue;const m=ctCount(a,b);if(m.flat().reduce((p,q)=>p+q,0)!==N)ctOk=false}
  ck('교차표 히트맵: 어떤 두 속성을 골라도 칸을 모두 더하면 '+fmtN(N)+'명',ctOk,ks.length+'개 속성');
  const ctm=ctCount('비만판정','스스로생각한체형');ck('교차표: 정상 · 약간 살찜 1,220명, 비만 · 매우 살찜 767명',ctm[1][3]===1220&&ctm[3][4]===767,ctm[1][3]+' / '+ctm[3][4]);
  const svX=dnX,svY=dnY,svB=dnB;let dnOk=true;for(const a of MEAS)for(const b of MEAS){if(a===b)continue;dnX=a;dnY=b;for(const nb of [8,48]){dnB=nb;const D=dnCompute();if(D.out!==0||D.cnt.reduce((p,q)=>p+q,0)!==N)dnOk=false}}dnX=svX;dnY=svY;dnB=svB;dnCompute();
  ck('밀도 히트맵: 어떤 두 속성, 어떤 칸 수에서도 모든 학생이 한 칸에 들어가요',dnOk,'');
  ck('통찰 4: 정상 판정 6,683명 중 19.7%가 살쪘다고 생각 (여 28.1%, 남 11.0%), 비만 판정 중 12.3%는 아니라고 생각',NI.n===6683&&near(NI.all,.1968,.002)&&near(NI.f,.2808,.002)&&near(NI.m,.1095,.002)&&near(OBN,.123,.002),[NI.all,NI.f,NI.m,OBN].map(v=>f(v,4)).join(', '));
  ck('통찰 6: 운동 거의 안 함 여 51.0%, 남 24.0%, 군집1 안에서도 남녀 차이가 전체와 비슷해요',near(EXR.f,.5103,.002)&&near(EXR.m,.2400,.002)&&Math.abs(EXR.cf[0]-EXR.f)<.05&&Math.abs(EXR.cm[0]-EXR.m)<.05&&EXR.c[0]>EXR.c[2],[EXR.c[0],EXR.cf[0],EXR.cm[0]].map(v=>f(v,3)).join(', '));
  ck('통찰 1: 같은 60kg일 때 예상 혈압 남 110.4, 여 107.0',near(P60.m,110.4,.1)&&near(P60.f,107.0,.1),f(P60.m,2)+' / '+f(P60.f,2));
  ck('묶음 안 기울기(군집3)가 전체보다 작아요',linreg(W,SBP,CL[2]).a<REG.all.a,f(linreg(W,SBP,CL[2]).a,3));
  const kws=[...document.querySelectorAll('.kw[data-kw]')],kwTxt=kws.map(k=>k.textContent).join('');
  ck('키워드 요약 '+kws.length+'곳 모두 그림 카드 2장 이상, 빈 값 없음',kws.length===12&&kws.every(k=>k.querySelectorAll('li .pic svg').length>=2)&&!/undefined|NaN/.test(kwTxt),kws.map(k=>k.querySelectorAll('li').length).join(' '));
  const oq=document.querySelector('.oxq');const wrong=oq.querySelector('[data-v="'+(oq.dataset.a==='O'?'X':'O')+'"]');wrong.click();const oxOk=oq.classList.contains('done')&&wrong.classList.contains('wrong')&&oq.querySelector('[data-v="'+oq.dataset.a+'"]').getAttribute('aria-disabled')==='true';
  oq.classList.remove('done');oq.querySelectorAll('button').forEach(b=>{b.removeAttribute('aria-disabled');b.setAttribute('aria-pressed','false');b.classList.remove('right','wrong')});
  ck('OX 확인: 고르면 정답 여부와 이유가 나오고, 더 누를 수 없어요',oxOk,'');
  const gsF=GS.full;ck('시트 안내 히트맵 값: 몸무게 · 수축기혈압 상관, 정상 · 약간 살찜 1,220',near(gsF.cWS,REG.all.r,1e-12)&&gsF.ctNS===1220,'');
  const gsTxt=$('gsBody').textContent;ck('시트 안내가 고른 두 속성(몸무게 D열, 수축기혈압 G열)을 따라가요',gsTxt.includes('=SLOPE(시트1!G2:G10202, 시트1!D2:D10202)')&&gsTxt.includes('B19')&&gsTxt.includes('열 12개'),'');

  /* --- v4: 주제 · 음의 상관 조합 · 보고서 --- */
  const mF=mean(H,FEMALE),mM=mean(H,MALE),fk=regOf('여학생','키','all');
  ck('음의 상관: 여학생 → 키 r −0.72, 기울기 = 여학생 평균 키 − 남학생 평균 키',near(fk.r,-.724,.002)&&near(fk.a,mF-mM,1e-9),'r '+f(fk.r,3)+', 기울기 '+f(fk.a,2));
  const gN=REGEX.filter(e=>regGroup(e)===1),gP=REGEX.filter(e=>regGroup(e)===0),gZ=REGEX.filter(e=>regGroup(e)===2);
  ck('조합 묶음: 음의 상관 '+gN.length+'개(모두 r < 0), 양의 상관 '+gP.length+'개(모두 r ≥ 0.2), 거의 상관없음 '+gZ.length+'개',gN.length>=8&&gN.every(e=>regOf(e[0],e[1],'all').r<0)&&gP.length>=10&&gP.every(e=>regOf(e[0],e[1],'all').r>=.2)&&gZ.every(e=>{const r=regOf(e[0],e[1],'all').r;return r>=0&&r<.2}),'');
  let cOK=true;for(const n of SURV){const A=ATTR[n].a;for(let i=0;i<N;i++)if(!isFinite(A[i])){cOK=false;break}}
  ck('설문 답 9개를 번호로 바꿀 때 빈 값이 없어요',cOK,'');
  setPair('여학생','키',true);const lock=[...$('regSeg').querySelectorAll('button')].filter(b=>b.dataset.g!=='all').every(b=>b.disabled)&&regG==='all';setPair('몸무게','수축기혈압',true);const unlock=[...$('regSeg').querySelectorAll('button')].every(b=>!b.disabled);
  ck('성별이 들어간 조합은 「전체」로만 보고, 다른 조합에서는 남녀 버튼이 다시 켜져요',lock&&unlock,'');
  setPair('라면','BMI');const gsl=$('gsBody').textContent;setPair('몸무게','수축기혈압');
  ck('설문 답을 고르면 시트 안내에 숫자 열 만드는 수식(SWITCH)이 나와요',gsl.includes('=SWITCH(I2, "먹지 않음", 0')&&gsl.includes('AL2'),'');
  let rpOk=true;const svI=rpI,svE=rpEx;for(let i=0;i<RP.length;i++){rpI=i;rpEx=true;rpRender();const t=$('rpPanel').textContent+rpText(true)+rpText(false);if(/undefined|NaN|null/.test(t)||$('rpPanel').querySelectorAll('.rpsteps>li').length!==6||$('rpPanel').querySelectorAll('.insbox>div').length!==5)rpOk=false}rpI=svI;rpEx=svE;rpRender();
  ck('보고서 '+RP.length+'가지 모두 6단계 + 통찰 5칸, 빈 값 없음',RP.length===4&&rpOk,'');
  ck('보고서 4의 숫자: 여학생 → 운동 기울기 = 여학생 평균 − 남학생 평균',near(regOf('여학생','운동','all').a,mean(ATTR['운동'].a,FEMALE)-mean(ATTR['운동'].a,MALE),1e-9),f(regOf('여학생','운동','all').a,3));
  const vb=$('vsq').querySelector('[data-v=b]');vb.click();const vsOk=vb.classList.contains('right')&&$('vsr').textContent.includes('정답');$('vsq').querySelectorAll('[data-v]').forEach(x=>{x.removeAttribute('aria-disabled');x.setAttribute('aria-pressed','false');x.classList.remove('right','wrong')});$('vsr').textContent='';
  ck('설명 vs 통찰 문제: B를 고르면 정답 설명이 나와요',vsOk,'');
  const cbs=$('rpCheck').querySelectorAll('input');cbs.forEach(c=>c.checked=true);$('rpCheck').dispatchEvent(new Event('change'));const prOk=$('rpProg').textContent.startsWith(cbs.length+' / ');cbs.forEach(c=>c.checked=false);$('rpCheck').dispatchEvent(new Event('change'));
  ck('제출 전 점검: 모두 고르면 '+cbs.length+' / '+cbs.length,prOk&&cbs.length===10,'');
  ck('주제 카드와 전처리 그룹: 「주제에 맞음 · 확장 활동」 묶음이 따로 있어요',!!document.querySelector('#s1 .topic')&&CGROUPS.some(g=>g[3]==='fit'&&g[2].includes('과일')),'');

  let colOk=true;const bad=[];const svM=gsMode;for(const md of ['full','1k'])for(const pr of [['몸무게','수축기혈압'],['라면','BMI'],['아침식사','음료수'],['여학생','운동']]){window.__noGs=true;setPair(pr[0],pr[1],true);window.__noGs=false;gsRender(md);
    const codes=[...$('gsBody').querySelectorAll('code')].map(c=>c.textContent).join(' ')+' '+$('gsBody').textContent;
    for(const m of codes.matchAll(/(^|[^가-힣A-Z!])(\$?)([A-Z]{1,2})\$?\d/g)){const c=m[3];const idx=c.length===1?c.charCodeAt(0)-65:(c.charCodeAt(0)-64)*26+c.charCodeAt(1)-65;if(idx>41){colOk=false;bad.push(c)}}
    for(const m of codes.matchAll(/계산!\$?([A-Z]+)\$?(\d+)/g)){if(m[1].length>1||+m[2]>40){colOk=false;bad.push('계산!'+m[1]+m[2])}}}
  window.__noGs=true;setPair('몸무게','수축기혈압',true);window.__noGs=false;gsRender(svM);
  ck('시트 안내가 시트1은 AP열(AD + 추가한 12열)까지, 계산 시트는 A~K열만 써요',colOk,[...new Set(bad)].join(', '));
  const gsc1=$('gsSeg').querySelector('[data-n=full]').getAttribute('aria-pressed');gsPick('1k');const gsc2=$('gsSeg').querySelector('[data-n="1k"]').getAttribute('aria-pressed')==='true'&&$('gsBody').textContent.includes('1001');$('gsSeg').querySelector('[data-n=full]').click();
  ck('구글 시트 칸에서 1,000행을 고르면 아래 수식도 1,000행용으로 바뀌어요',gsc1==='true'&&gsc2&&$('gsBody').textContent.includes('10202'),'');
  const pass=T.filter(x=>x.pass).length,all=pass===T.length;
  console.log('SELFTEST '+pass+'/'+T.length+' '+(all?'PASS':'FAIL'));T.filter(x=>!x.pass).forEach(x=>console.warn('FAIL: '+x.name+' '+x.detail));
  document.documentElement.dataset.selftest=all?'pass':'fail';
  $('stSum').innerHTML='<span class="'+(all?'pass':'fail')+'">'+pass+' / '+T.length+' 통과</span>';
  $('stList').innerHTML=T.map(x=>'<li><span class="'+(x.pass?'pass':'fail')+'">'+(x.pass?'통과':'실패')+'</span> '+esc(x.name)+(x.detail?' <span class="muted">('+esc(x.detail)+')</span>':'')+'</li>').join('');
}
setTimeout(()=>{computeElbow();selftest()},30);
window.__perf={regP,kmP,setMode,drawIQR,buildRule,kmMoveStart};
})();
