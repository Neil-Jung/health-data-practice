// node check.mjs <dir> <file> <width> [extraJS]  -> prints selftest result, failures, h-scroll, console
const port=9339,[,,T,file,Wa,extra]=process.argv;const W=+(Wa||1280);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let tabs;for(let i=0;i<60;i++){try{tabs=await (await fetch(`http://127.0.0.1:${port}/json`)).json();break}catch(e){await sleep(200)}}
const page=tabs.find(t=>t.type==='page');const ws=new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r=>ws.onopen=r);let id=0;const pend={};const logs=[];
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend[m.id]){pend[m.id](m);delete pend[m.id]}else if(m.method==='Runtime.consoleAPICalled')logs.push(m.params.type+': '+m.params.args.map(a=>a.value).join(' '));else if(m.method==='Runtime.exceptionThrown')logs.push('EXC: '+(m.params.exceptionDetails.exception?.description||'').slice(0,500)+' @'+m.params.exceptionDetails.lineNumber)};
const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
const ev=async(expr)=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});return r.result?.result?.value??JSON.stringify(r.result?.exceptionDetails||r).slice(0,300)};
await send('Runtime.enable');await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride',{width:W,height:900,deviceScaleFactor:1,mobile:W<600});
await send('Page.navigate',{url:'file://'+T+'/'+file});await sleep(7000);
console.log('selftest',await ev('document.documentElement.dataset.selftest'));
console.log(await ev('document.getElementById("stSum").textContent'));
console.log(await ev('[...document.querySelectorAll("#stList li")].filter(l=>l.querySelector(".fail")).map(l=>l.textContent).join("\\n")'));
console.log('hscroll',await ev('document.documentElement.scrollWidth+" / "+innerWidth'));
if(extra)console.log(await ev(extra));
console.log(logs.join('\n'));
process.exit(0);
