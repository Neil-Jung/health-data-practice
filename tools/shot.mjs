// node shot.mjs <dir> <file> <width> <prefix> <sel1|sel2> [setupJS]
import fs from 'fs';
const port=9339,[,,T,file,Wa,prefix,selector,setup]=process.argv;const W=+Wa;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let tabs;for(let i=0;i<60;i++){try{tabs=await (await fetch(`http://127.0.0.1:${port}/json`)).json();break}catch(e){await sleep(200)}}
const page=tabs.find(t=>t.type==='page');const ws=new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r=>ws.onopen=r);let id=0;const pend={};
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend[m.id]){pend[m.id](m);delete pend[m.id]}else if(m.method==='Runtime.exceptionThrown')console.log('EXC',m.params.exceptionDetails.exception?.description?.slice(0,300))};
const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
const ev=async(expr)=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});return r.result?.result?.value};
await send('Runtime.enable');await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride',{width:W,height:1000,deviceScaleFactor:1,mobile:W<600});
await send('Page.navigate',{url:'file://'+T+'/'+file});await sleep(6500);
if(setup){await ev(setup);await sleep(900)}
let k=0;
for(const s of selector.split('|')){const r=await ev(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(!e)return null;const b=e.getBoundingClientRect();return{y:b.top+scrollY,h:b.height}})()`);
  if(!r){console.log('missing',s);continue}
  let y=r.y,end=r.y+r.h;while(y<end){const h=Math.min(1800,end-y);const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y,width:W,height:h,scale:1}});fs.writeFileSync(`${T}/${prefix}_${k++}.png`,Buffer.from(shot.result.data,'base64'));y+=h}}
console.log('shots',k);process.exit(0);
