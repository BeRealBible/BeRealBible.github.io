/* Optional public-URL smoke: isolated ephemeral browser; no production accounts or write requests. */
'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=new URL(process.argv[2]||'https://berealbible.github.io/beta/');
if(!base.pathname.endsWith('/beta/'))throw Error('Pass the beta directory URL, not a production reader');
(async()=>{const browser=await chromium.launch(process.env.BROWSER_EXE?{executablePath:process.env.BROWSER_EXE}:{channel:'chrome'});try{
 for(const phone of [false,true]){
  const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1440,height:900},hasTouch:phone,isMobile:phone});
  const pg=await ctx.newPage(),errors=[],outside=[];pg.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',r=>{const req=r.request(),s=req.url();if(/^https?:/.test(s)&&(!s.startsWith(base.href)||!['GET','HEAD'].includes(req.method()))){outside.push(s);return r.abort();}return r.continue();});
  await pg.addInitScript(()=>{if(self===top)localStorage.setItem('paper-beta-isolation-canary','unrelated');});
  let f;
  async function opened(code){
   const cf=pg.frames().find(n=>n.parentFrame());if(!cf)await pg.waitForEvent('frameattached',{timeout:10000});
   f=pg.frames().find(n=>n.parentFrame());await f.waitForFunction(expected=>document.documentElement.dataset.ruleLayout==='ready'&&document.querySelector('#stage')?.dataset.book===expected,code,{timeout:80000});
   const values=await f.evaluate(()=>({opaque:window.origin==='null',canary:localStorage.getItem('paper-beta-isolation-canary'),configured:Boolean(window.V25_ACCOUNT_CONFIG?.url)}));
   assert.deepEqual(values,{opaque:true,canary:null,configured:false});
  }
  await pg.goto(base.href+'?ref=GEN.1:1',{waitUntil:'domcontentloaded'});await opened('GEN');
  const getText=()=>f.locator('#left-paper').textContent();assert.match(await getText(),/旧约全书/);
  await pg.evaluate(()=>{location.hash='MAT.1:1'});await pg.waitForTimeout(200);await opened('MAT');
  assert.match(await getText(),/新约全书/);
  assert.equal(await pg.evaluate(()=>localStorage.getItem('paper-beta-isolation-canary')),'unrelated');
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);console.log('PASS',phone?'phone viewport':'desktop',base.href,'real title spreads / hash re-entry / isolation');await ctx.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
