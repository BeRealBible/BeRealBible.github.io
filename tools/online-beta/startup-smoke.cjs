'use strict';
// If any non-target paper is required, the first open times out. A fresh guest
// context with no extension, private profile, real account or legacy marks.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),A=require('node:assert/strict');
const url=new URL(process.argv[2]||'https://berealbible.github.io/beta/');
A.ok(['https:','http:'].includes(url.protocol)&&url.pathname==='/beta/'&&!url.username&&!url.password);
const zoom=process.argv.includes('--zoom');
url.search=zoom?'':'?ref=1SA.2:1';const expected=8; // this printed edition: spread 266, 32 physical faces per packet
async function run(){
 const b=await chromium.launch(process.env.BROWSER_EXE?{executablePath:process.env.BROWSER_EXE}:{channel:'chrome'});
 try{
  const ctx=await b.newContext({isMobile:true,hasTouch:true,viewport:{width:390,height:844},deviceScaleFactor:2.75}),page=await ctx.newPage(),seen=[],errs=[];
  if(zoom)await ctx.addInitScript(()=>{if(top!==self)return;localStorage.setItem('paper-bible:online-beta:v1:guest',JSON.stringify({'paper:v25:first-guide:1':'seen','paper-bible-position-v1:physical-821d':JSON.stringify({spread:266,page:267,bookCode:'1SA',zoom:12,centerX:605,centerY:257,focus:'custom'})}));});
  page.on('pageerror',e=>errs.push(e.message));
  await ctx.route('**/paper-pages/*',async r=>{
    const p=new URL(r.request().url()).pathname.match(/\/part-(\d+)-[0-9a-f]+\.json$/);A.ok(p,'versioned paper pack');
    seen.push(+p[1]);if(+p[1]!==expected)return r.abort('blockedbyclient');await r.continue();
  });
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  const loc=page.frameLocator('iframe').locator('#stage[data-v25-foreedge-phase="unfold"]');
  await loc.waitFor({state:'attached',timeout:85000});
  A.equal(await loc.getAttribute('data-book'),'1SA');
  A.equal(Number(await loc.getAttribute('data-spread')),266);
  A.deepEqual(seen,[expected]);
  const f=page.frames().find(x=>x.parentFrame());
  if(zoom)A.ok(await f.evaluate(()=>parseFloat(getComputedStyle(document.querySelector('#book')).zoom)<.55),'unfold must draw for the actual small book, not for its future close-up');
  await f.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready'&&!document.querySelector('.v25-foreedge-film'));
  A.equal(await f.locator('#right-paper svg text').count()>10,true);
  if(zoom)A.ok(Number(await f.locator('#stage').getAttribute('data-scale'))>3,'saved close-up must be restored after focus');
  A.deepEqual(errs,[]);console.log('PASS: Samuel spread 266 began unfolding with only its own paper bundle, no other book required.');
 }finally{await b.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
