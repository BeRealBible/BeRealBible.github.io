'use strict';
// Hold the first scripture JavaScript (not just the page packs): the REAL
// first board has to be visible while the rest of the defer queue is blocked.
// Then let a late texture decode; the chosen bitmap must not be replaced.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=path.resolve(process.env.OPENING_ASSET_ROOT||__dirname),o='https://cover.test';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{
 for(const [w,h,mobile,late] of [[390,844,true,true],[844,420,true,false],[1200,840,false,false]]){
  const c=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});try{
   let open,skin,jsSeen=false,skinSeen=false;const hold=new Promise(r=>open=r),holdSkin=new Promise(r=>skin=r);
   await c.route('**/*',async r=>{const u=new URL(r.request().url()),n=decodeURIComponent(u.pathname.slice(1)),file=path.resolve(base,n);
    if(u.origin!==o||!file.startsWith(base+path.sep)||!fs.existsSync(file))return r.abort();
    if(n==='data/bible-source.js'){jsSeen=true;await hold}
    if(n==='v25/binding-goatskin.webp'){skinSeen=true;if(late)await holdSkin}
    await r.fulfill({body:fs.readFileSync(file),contentType:types[path.extname(file)]||'application/octet-stream'});
   });
   await c.addInitScript(()=>{localStorage.setItem('paper:v25:first-guide:1','seen');window.usedStartupFace=0;
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(source,...args){if(source.id==='v25-cold-cover')window.usedStartupFace++;return draw.call(this,source,...args)};
   });
   const p=await c.newPage();await p.goto(o+'/index.html#GEN.41:51',{waitUntil:'commit'});
   await p.waitForFunction(()=>{const f=document.querySelector('#v25-cold-cover');return f&&f.width===496&&getComputedStyle(f).visibility==='visible'});
   assert.ok(jsSeen);assert.equal(await p.locator('#stage[data-spread]').count(),0,'the board must appear before data');
   const pixels=()=>p.locator('#v25-cold-cover').evaluate(e=>e.toDataURL());let early=await pixels();
   if(late){assert.ok(skinSeen);skin();await p.evaluate(async()=>{const im=new Image();im.src=document.querySelector('#v25-binding-grain').href;await im.decode()});assert.equal(await pixels(),early,'late skin changed an already-visible board');}
   open();await p.waitForSelector('html[data-rule-layout="ready"]',{state:'attached',timeout:90000});
   await p.waitForFunction(()=>window.usedStartupFace>0,null,{timeout:10000});assert.equal(await pixels(),early,'handoff changed artwork');
   console.log('one visible cold-start face '+w+'x'+h+(late?' (delayed data + late texture)':' (delayed data)'));
  }finally{await c.close()}
 }
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
