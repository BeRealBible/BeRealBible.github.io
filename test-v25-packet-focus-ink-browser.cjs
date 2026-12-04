'use strict';
// Directory -> real reader transaction; step ONLY its RAF. The scene is
// captured by Chromium at device resolution, then compared with the original
// destination print at the identical camera. No mocks of glyphs or artwork.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{PNG}=require('pngjs');
const root=path.resolve(process.env.OPENING_ASSET_ROOT||__dirname),live=process.argv[2],entry=(()=>{const u=new URL(live||'https://reader.test/index.html');u.searchParams.set('motion','full');return u.href;})(),W=390,H=844,D=3,out=process.env.PACKET_INK_FRAMES;
const types={'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2','.ttf':'font/ttf','.svg':'image/svg+xml'};
const ease=t=>(t=Math.min(1,Math.max(0,t)),t*t*(3-2*t)),mix=(a,b,k)=>a+k*(b-a);
function camera(a,b,t,w,h){const s=Math.exp(mix(Math.log(a.scale),Math.log(b.scale),t));return {scale:s,
  x:w/2-s*mix((w/2-a.x)/a.scale,(w/2-b.x)/b.scale,t),y:h/2-s*mix((h/2-a.y)/a.scale,(h/2-b.y)/b.scale,t)};}
function time(a,b,w,h,inwards){
  const m=Math.sqrt(a.scale*b.scale),pan=Math.hypot(((w/2-a.x)/a.scale-(w/2-b.x)/b.scale)*m/w,((h/2-a.y)/a.scale-(h/2-b.y)/b.scale)*m/h);
  return Math.round(160+Math.min(1,Math.abs(Math.log2(b.scale/a.scale))+.8*pan)*(inwards?760:440));}
function compare(a,b,l,t,r,bt){
  let ga=0,gb=0,aa=0,bb=0,n=0,ia=0,ib=0;const v=(im,x,y)=>230-im.data[(y*im.width+x)*4+1];
  for(let y=t;y<bt-1;y++)for(let x=l;x<r-1;x++){
    const u=v(a,x,y),z=v(b,x,y);ga+=(v(a,x+1,y)-u)**2+(v(a,x,y+1)-u)**2;gb+=(v(b,x+1,y)-z)**2+(v(b,x,y+1)-z)**2;
    aa+=Math.max(0,u)**2;bb+=Math.max(0,z)**2;n++;ia+=u>32;ib+=z>32;
  }
  let corr=-1;for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){
    let a0=0,b0=0,xx=0,yy=0,xy=0,k=0;for(let y=t+5;y<bt-5;y+=7)for(let x=l+5;x<r-5;x+=7){const u=v(a,x,y),z=v(b,x+dx,y+dy);a0+=u;b0+=z;xx+=u*u;yy+=z*z;xy+=u*z;k++;}
    corr=Math.max(corr,(xy-a0*b0/k)/Math.sqrt((xx-a0*a0/k)*(yy-b0*b0/k)));}
  return {edge:+((ga/aa)/(gb/bb)).toFixed(3),correlation:+corr.toFixed(3),ink:+(ia/n).toFixed(3),staticInk:+(ib/n).toFixed(3)};}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{
const ctx=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:W,height:H},deviceScaleFactor:D,serviceWorkers:'block',reducedMotion:'reduce'});
await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(r.request().method()!=='GET'||u.origin!==new URL(entry).origin)return r.abort();
  if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unchanged'}});
  const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
  if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.abort();
  if(live)return r.continue();return r.fulfill({path:f,contentType:types[path.extname(f)]||'application/octet-stream'});});
await ctx.addInitScript(()=>{
 localStorage.setItem('paper:v25:first-guide:1','seen');const p=window.packetProbe={};
 function wrap(key,fn){Object.defineProperty(window,key,{configurable:true,set(v){Object.defineProperty(window,key,{value:fn(v),configurable:true,writable:true});}});}
 wrap('mountVerseFinder',orig=>o=>{p.navigate=o.navigate;return orig(o);});
 wrap('V25PacketJump',api=>({...api,create(stage,o){const ctr=api.create(stage,o);return {...ctr,start(args){
   const q=new Map(),raf=requestAnimationFrame,caf=cancelAnimationFrame;let id=-100,clock=0;
   const owned=fn=>{window.requestAnimationFrame=cb=>(q.set(--id,cb),id);window.cancelAnimationFrame=i=>i<=-100?q.delete(i):caf.call(window,i);
     try{return fn();}finally{window.requestAnimationFrame=raf;window.cancelAnimationFrame=caf;}};
   p.bin=args.block;p.a=o.pose();p.commits=p.cancels=0;p.b=null;
   p.advance=ms=>{clock+=ms;const jobs=[...q.values()];q.clear();owned(()=>jobs.forEach(cb=>cb(clock)));};
   p.active=()=>q.size>0;
   return owned(()=>ctr.start({...args,onFinish(){p.commits++;args.onFinish();p.b=o.pose();},onCancel(){p.cancels++;args.onCancel();}}));
 }}}}));});
const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(entry+'#GEN.3:6');
await page.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready');await page.evaluate(()=>{const s=document.getElementById('stage');
 window.PaperImmersion?.hideChrome();window.dispatchEvent(new CustomEvent('v25-paper-zoom',{detail:{factor:2.8/Number(s.dataset.scale),x:195,y:390}}));});
await page.emulateMedia({reducedMotion:'no-preference'});
const start=()=>page.evaluate(()=>{const q=packetProbe,d=document.getElementById('stage').dataset;const n=V25OriginalData.lookup('JHN','3:16');
 q.navigate(n,{bookCode:'JHN',ref:'3:16'});for(let i=0;i<5;i++)q.advance(0);return {n,a:q.a,block:q.bin,from:d.book,spread:+d.spread};});
const first=await start();assert.equal(first.from,'GEN');await page.evaluate(()=>{for(let i=0;i<21;i++)packetProbe.advance(16);});
await page.keyboard.press('Escape');assert.ok(await page.evaluate(()=>packetProbe.cancels===1&&!packetProbe.commits&&document.querySelector('#stage').dataset.book==='GEN'&&!document.querySelector('.v25-packet-view, #book[data-v25-ink-camera]')),'cancel before landing restores source');
const s=await start(),a=s.a,{w,h}=a,scale=Math.min((w-16)/1040,(h-16)/775,1);
const wide={scale,x:w/2-480*scale,y:h/2-362*scale};const land=time(a,wide,w,h,false)+680+840*Math.sqrt(s.block.movingSheets/s.block.totalSheets);
let elapsed=0;const advance=async t=>{const dt=t-elapsed;await page.evaluate(dt=>{for(let d=dt;d>.0001;d-=Math.min(16,d))packetProbe.advance(Math.min(16,d));},dt);elapsed=t;};
await advance(land+5);const b=await page.evaluate(()=>packetProbe.b);assert.ok(b&&b.scale>1.5,'zoomed destination committed underneath the film');
const settle=time(wide,b,w,h,true),samples=[];for(const k of [.27,.59,.86]){await advance(land+settle*k);
 samples.push({k,f:camera(wide,b,ease(k),w,h),buf:await page.screenshot({scale:'device'})});}
await advance(land+settle+300);const book=await page.evaluate(()=>({code:document.getElementById('stage').dataset.book,
  ref:document.querySelector('#stage text[data-role=body][data-ref="3:16"]')?.textContent,
  n:+document.getElementById('stage').dataset.spread,commits:packetProbe.commits,surface:!!document.querySelector('.v25-packet-view'),
  lingering:document.getElementById('book').hasAttribute('data-v25-ink-camera')}));
assert.ok(book.ref&&book.code==='JHN'&&book.n===(s.n&~1)&&book.commits===1&&!book.surface&&!book.lingering,JSON.stringify(book));
if(out)fs.mkdirSync(out,{recursive:true});const metrics=[];
for(const {k,f,buf} of samples){
 const paper=await page.evaluate(({f,side})=>{const b=document.getElementById('book');Object.assign(b.style,{zoom:String(f.scale),transform:'none',left:f.x/f.scale+'px',top:f.y/f.scale+'px'});
   const r=b.querySelector(side?'#right-paper>svg':'#left-paper>svg').getBoundingClientRect();return {x:r.x,y:r.y};},{f,side:s.n%2});
 const ref=await page.screenshot({scale:'device'}),l=Math.ceil(D*Math.max(W*.06,paper.x+35*f.scale)),r=Math.floor(D*Math.min(W*.94,paper.x+450*f.scale));
 const t=Math.ceil(D*Math.max(H*.12,paper.y+75*f.scale)),bt=Math.floor(D*Math.min(H*.78,paper.y+650*f.scale));assert.ok(r-l>155&&bt-t>220,'enough scripture visible');
 const m={phase:k,scale:f.scale,...compare(PNG.sync.read(buf),PNG.sync.read(ref),l,t,r,bt)};metrics.push(m);
 if(out){fs.writeFileSync(path.join(out,'packet-'+k+'-moving.png'),buf);fs.writeFileSync(path.join(out,'packet-'+k+'-static.png'),ref);}
}console.log('PACKET GEN -> JHN.3:16',JSON.stringify({book,metrics}));
if(out)fs.writeFileSync(path.join(out,'packet-focus.json'),JSON.stringify({book,metrics},null,2));
assert.ok(metrics.every(m=>m.ink>.025&&m.staticInk>.025&&m.edge>.76&&m.correlation>.70),'same destination glyphs must already be sharp during settling');
assert.deepEqual(errors,[]);await ctx.close();
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
