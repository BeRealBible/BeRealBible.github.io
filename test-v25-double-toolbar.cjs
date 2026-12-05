'use strict';
// The test uses real browser pointer events through the reader arbiter, not
// a synthetic dblclick handler. At least one verse must actually be hit.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const remote=process.argv[2],base=new URL(remote||'https://reader.test/index.html');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml'};
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{
 for(const touch of [true,false]){
  const ctx=await b.newContext({hasTouch:touch,isMobile:touch,viewport:touch?{width:390,height:844}:{width:1140,height:840},reducedMotion:touch?'no-preference':'reduce',serviceWorkers:'block'});
  try{
   await ctx.addInitScript(()=>localStorage.setItem('paper:v25:first-guide:1','seen'));
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base.origin||r.request().method()!=='GET')return r.abort();
    if(remote)return r.continue();const f=path.resolve(__dirname,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
    return f.startsWith(__dirname+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f,contentType:mime[path.extname(f)]||'application/octet-stream'}):r.abort();});
   const p=await ctx.newPage();await p.goto(base.href);await p.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready'&&!document.querySelector('#stage[data-v25-opening]'),null,{timeout:60000});
   const vis=()=>p.locator('html').getAttribute('data-reader-chrome'),hide=()=>p.evaluate(()=>PaperImmersion.hideChrome());
   const tap=async({x,y})=>touch?p.touchscreen.tap(x,y):p.mouse.click(x,y),blank={x:8,y:18};
   const pair=async(pos)=>{await tap(pos);await p.waitForTimeout(90);await tap(pos);};
   const verse=await p.evaluate(()=>{for(const n of document.querySelectorAll('#right-paper svg text[data-role]')){
     const r=n.getBoundingClientRect();const x=Math.round(r.left+r.width*.47),y=Math.round(r.top+r.height*.5);
     if(y>100&&y<innerHeight-180&&x>45&&x<innerWidth-50&&n.dataset.role==='body'&&n.contains(document.elementFromPoint(x,y)))return {x,y};}
    throw Error('no actual verse found');});
   await hide();await pair(verse);assert.equal(await vis(),'visible','double tap on scripture shows the shelf');
   assert.equal(await p.locator('#stage').getAttribute('data-last-gesture'),'toolbar-double-tap');
   await p.waitForTimeout(390);await p.evaluate(()=>{window.chromeHides=0;addEventListener('paper-reader-chrome-hidden',()=>window.chromeHides++);});
   await pair(blank);await p.waitForTimeout(390);assert.equal(await vis(),'visible');assert.equal(await p.evaluate(()=>window.chromeHides),0,'never blink an open shelf');
   await hide();await pair(blank);assert.equal(await vis(),'visible','two blank taps do not toggle off');
   await p.waitForTimeout(390);await tap(blank);await p.waitForTimeout(410);assert.equal(await vis(),'hidden','single blank still hides');
   await tap(verse);await p.waitForTimeout(385);assert.equal(await vis(),'hidden','single verse is not a shelf tap');
   assert.equal(await p.locator('#stage').getAttribute('data-last-gesture'),'text-tap');
   await tap(blank);assert.equal(await vis(),'visible','single blank still shows');
   await hide();await p.waitForTimeout(380);const cd=await ctx.newCDPSession(p);
   if(touch){
    const point=(d,id)=>({x:verse.x+d,y:verse.y,id});
    await cd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(0,1)]});
    await cd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(0,1),point(20,2)]});
    await cd.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(-10,1),point(32,2)]});
    await cd.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});assert.equal(await vis(),'hidden','pinch is not a double tap');
   }else{await p.mouse.move(verse.x,verse.y);await p.mouse.down();await p.waitForTimeout(475);await p.mouse.up();assert.equal(await vis(),'hidden','a long hold is not a double tap');}
   console.log('PASS',touch?'touch':'mouse','verse/blank double tap shows once; single taps and alternate gestures preserved');
  }finally{await ctx.close();}
 }
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
