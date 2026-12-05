'use strict';
// Fresh public guest only. Usage: node opening-smoke.cjs https://berealbible.github.io/beta/ [--phone]
const A=require('node:assert/strict'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.argv[2]),phone=process.argv.includes('--phone');
A.ok(['http:','https:'].includes(base.protocol)&&base.pathname==='/beta/'&&!base.username&&!base.password);
async function main(){
 const browser=await chromium.launch(process.env.BROWSER_EXE?{executablePath:process.env.BROWSER_EXE}:{channel:'chrome'});
 try{
  const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1440,height:900},isMobile:phone,hasTouch:phone});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  // Slow only the first edition payload, to observe the complete first open
  // without changing animation timing or installing code in a signed-in page.
  let release;const gate=new Promise(ok=>release=ok);
  await ctx.route('**/paper-pages/*',async r=>{await gate;await r.continue();});
  const url=new URL(base);if(phone)url.searchParams.set('ref','MAT.1:1');
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  const rf=page.frameLocator('iframe');await rf.locator('#v25-cold-cover').waitFor({state:'attached',timeout:85000});
  const frame=page.frames().find(f=>f.parentFrame()===page.mainFrame());
  await frame.waitForFunction(()=>document.querySelector('#v25-cold-cover')?.style.visibility==='visible',null,{timeout:85000});
  const pf=()=>document.querySelector('#v25-cold-cover').toDataURL();
  A.equal((await frame.evaluate(pf))===(await page.evaluate(pf)),true,'outer and real reader must share the actual cover pixels');
  await frame.evaluate(()=>{
   const stage=document.querySelector('#stage'),out=window.openingTrace=[];
   function sample(){const p=stage.dataset.v25ForeedgePhase;if(p&&out.at(-1)?.phase!==p)out.push({phase:p,book:stage.dataset.book,spread:stage.dataset.spread,title:document.querySelector('#left-paper [data-v25-title-leaf]')?.textContent});}
   new MutationObserver(sample).observe(stage,{attributes:true,attributeFilter:['data-v25-foreedge-phase']});sample();
  });
  release();
  await frame.waitForFunction(()=>window.openingTrace.some(x=>x.phase==='focus')&&!document.querySelector('.v25-foreedge-film')&&document.documentElement.dataset.ruleLayout==='ready',null,{timeout:85000});
  const trace=await frame.evaluate(()=>window.openingTrace);
  A.deepEqual(trace.map(x=>x.phase),['cover','unfold','flat','focus']);
  const book=phone?'MAT':'GEN';A.ok(trace.every(x=>x.book===book&&x.spread===trace[0].spread&&x.title===(phone?'新约全书':'旧约全书')));
  A.deepEqual(errors,[]);console.log(JSON.stringify({device:phone?'mobile-viewport':'desktop',book,trace}));
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
