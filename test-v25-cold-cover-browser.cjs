'use strict';
// Hold the first scripture JavaScript (not just the page packs): the REAL
// first board has to be visible while the rest of the defer queue is blocked.
// Then let a late texture decode; the chosen bitmap must not be replaced.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=path.resolve(process.env.OPENING_ASSET_ROOT||__dirname),entry=process.argv[2],o=entry?new URL(entry).origin:'https://cover.test';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{
 for(const [w,h,mobile,late] of [[390,844,true,true],[844,420,true,false],[1200,840,false,false]]){
  const c=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});try{
   let open,skin,jsSeen=false,skinSeen=false;const hold=new Promise(r=>open=r),holdSkin=new Promise(r=>skin=r);
   await c.route('**/*',async r=>{const u=new URL(r.request().url()),n=decodeURIComponent(u.pathname.slice(1)),file=path.resolve(base,n);
    if(r.request().method()!=='GET'||u.origin!==o||!file.startsWith(base+path.sep)||!fs.existsSync(file))return r.abort();
    if(n==='data/bible-source.js'){jsSeen=true;await hold}
    if(n==='v25/binding-goatskin.webp'){skinSeen=true;if(late)await holdSkin}
    if(entry)return r.continue(); // only known, same-origin static reader files; never forward any RPC
    await r.fulfill({body:fs.readFileSync(file),contentType:types[path.extname(file)]||'application/octet-stream'});
   });
   await c.addInitScript(()=>{localStorage.setItem('paper:v25:first-guide:1','seen');window.usedStartupFace=0;
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(source,...args){if(source.id==='v25-cold-cover')window.usedStartupFace++;return draw.call(this,source,...args)};
   });
   const p=await c.newPage(),pageURL=new URL('/index.html',o);if(entry)pageURL.search=new URL(entry).search;
   pageURL.searchParams.set('motion','full');
   pageURL.hash=late&&mobile?'LUK.12:34':'GEN.41:51';await p.goto(pageURL.href,{waitUntil:'commit'});
   await p.waitForFunction(()=>{const f=document.querySelector('#v25-cold-cover');return f&&f.width===496&&getComputedStyle(f).visibility==='visible'});
   assert.ok(jsSeen);assert.equal(await p.locator('#stage[data-spread]').count(),0,'the board must appear before data');
   const pixels=()=>p.locator('#v25-cold-cover').evaluate(e=>e.toDataURL());let early=await pixels();
   if(late){assert.ok(skinSeen);skin();await p.evaluate(async()=>{const im=new Image();im.src=document.querySelector('#v25-binding-grain').href;await im.decode()});assert.equal(await pixels(),early,'late skin changed an already-visible board');}
   let input,mark,point;
   if(late&&mobile){
    input=await c.newCDPSession(p);
    const box=await p.locator('#v25-cold-cover').boundingBox(),cx=box.x+box.width/2,cy=box.y+box.height/2;
    point=(offset,id)=>({x:cx+offset,y:cy,id});
    const send=(name,touchPoints)=>input.send('Input.dispatchTouchEvent',{type:name,touchPoints});
    const browserZoom=await p.evaluate(()=>visualViewport.scale);
    await send('touchStart',[point(-20,1),point(20,2)]);
    for(const d of [27,38,49,64,82,99]){await send('touchMove',[point(-d,1),point(d,2)]);await p.waitForTimeout(20);}
    await send('touchEnd',[]);
    const actual=await p.evaluate(()=>visualViewport.scale);
    assert.ok(Math.abs(actual-browserZoom)<.01,'pinching the still-loading cover changed browser zoom: '+browserZoom+' -> '+actual);
    await send('touchStart',[point(-40,3)]); // keep one finger down across the boot/reader boundary
    mark=()=>p.locator('#stage').evaluate(el=>[el.dataset.spread,el.dataset.x,el.dataset.y,el.dataset.scale]);
   }
   open();await p.waitForSelector('html[data-rule-layout="ready"]',{state:'attached',timeout:90000});
   await p.waitForFunction(()=>window.usedStartupFace>0,null,{timeout:10000});assert.equal(await pixels(),early,'handoff changed artwork');
   if(input){
    await p.waitForFunction(()=>!document.querySelector('#stage').hasAttribute('data-v25-opening'),null,{timeout:20000});
    const before=await mark(),send=(type,touchPoints)=>input.send('Input.dispatchTouchEvent',{type,touchPoints});
    await send('touchStart',[point(-40,3),point(35,4)]);
    await send('touchMove',[point(-80,3),point(85,4)]);
    await send('touchEnd',[]);await p.waitForTimeout(400);
    assert.deepEqual(await mark(),before,'an unfinished cover gesture must not move the reading camera or change spread');
    await send('touchStart',[point(-35,5),point(35,6)]);
    for(const d of [42,54,69,82])await send('touchMove',[point(-d,5),point(d,6)]);
    await send('touchEnd',[]);
    assert.ok(+(await mark())[3]>+before[3]*1.1,'after release, a fresh pinch zooms the book without a reload');
    assert.equal(await p.evaluate(()=>visualViewport.scale),1);
    console.log('cold cover pinch: browser zoom unchanged; unfinished gesture discarded; fresh pinch zooms only book');
   }
   console.log('one visible cold-start face '+w+'x'+h+(late?' (delayed data + late texture)':' (delayed data)'));
  }finally{await c.close()}
 }
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
