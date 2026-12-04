'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),root=__dirname;
const host='https://motion-check.test',mime={'.json':'application/json','.js':'text/javascript','.html':'text/html','.css':'text/css','.woff2':'font/woff2','.ttf':'font/ttf','.svg':'image/svg+xml','.webp':'image/webp'};
async function run(b,mode){
 const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:mode==='reduce'?'reduce':'no-preference'});
 const seen=[],posts=[];await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==host||r.request().method()!=='GET'){if(r.request().method()!=='GET')posts.push(u.origin);return r.abort();}
   if(u.pathname.endsWith('/motion-check.js'))seen.push(u.pathname);const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
   return f.startsWith(root+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f,contentType:mime[path.extname(f)]||'application/octet-stream'}):r.abort();});
 await ctx.addInitScript(()=>{let samples=0,copied='';
   const raf=window.requestAnimationFrame;window.requestAnimationFrame=fn=>raf.call(window,fn.toString().includes('active!==a||stopped')?(ts=>{samples++;fn(ts);}):fn);
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{copied=t;}}});
   window.testMotionCheck={count:()=>samples,copied:()=>copied};});
 try{
   const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(host+'/'+(mode==='off'?'':mode==='zero'?'?motioncheck=0':'?motioncheck=1'));
   await p.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready'&&!document.querySelector('#stage[data-v25-opening]'),null,{timeout:60000});
   const panel=p.locator('#v25-motion-check'),count=()=>p.evaluate(()=>testMotionCheck.count()),quiet=async()=>{const a=await count();await p.waitForTimeout(180);assert.equal(await count(),a);};
   if(['off','zero'].includes(mode)){assert.equal(await panel.count(),0);assert.deepEqual(seen,[]);assert.equal(await count(),0);}
   else{
     assert.equal(seen.length,1);await panel.locator('summary').click();const report=()=>panel.locator('pre').textContent();
     assert.match(await report(),/打开网址至书页就绪：\d+ms/);
     if(mode==='reduce')assert.match(await report(),/开书：未检测到/);
     else{assert.ok(await count()>2);assert.match(await report(),/开书：已结束.*P95 \d+ms/);}
     await quiet();
     if(mode==='back')await p.evaluate(()=>{Object.defineProperty(document,'hidden',{get:()=>true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
     else if(mode==='close')await panel.getByRole('button',{name:'关闭自检'}).click();
     const before=await count();
     await p.evaluate(()=>{document.querySelector('#location-button').click();document.querySelector('#book-picker-opening [data-opening="page"]').click();
       document.querySelector('#book-picker-books').children[BIBLE_DATA.books.findIndex(b=>b.code==='JHN')].click();
       [...document.querySelector('#book-picker-chapters').children].find(el=>el.textContent==='第 3 章').click();});
     if(mode==='back'||mode==='close'){
       await p.waitForTimeout(600);
       assert.equal(await count(),before,'must not sample after close/background');
       if(mode==='back')assert.match(await report(),/退到后台/);else assert.equal(await panel.count(),0);
     }else{
       await p.waitForFunction(()=>document.querySelector('#v25-motion-check pre')?.textContent.includes('本次测量已完成'));
       const s=await report();assert.match(s,mode==='reduce'?/直接切换/:/跨章\/卷：已结束.*P95 \d+ms/);assert.doesNotMatch(s,/JHN|约翰福音|创世记|3:16|GEN/);
       await panel.getByRole('button',{name:'复制结果'}).click();assert.equal(await p.evaluate(()=>testMotionCheck.copied()),s);await quiet();
       await panel.getByRole('button',{name:'关闭自检'}).click();assert.equal(await panel.count(),0);
     }
   }
   assert.deepEqual(posts,[]);assert.deepEqual(errors,[]);console.log('PASS',mode,'optional loads',seen.length,'RAF callbacks',await count());
 }finally{await ctx.close();}
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{for(const mode of ['off','zero','on','reduce','close','back'])await run(b,mode);}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
