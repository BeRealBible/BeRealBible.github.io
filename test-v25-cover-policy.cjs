'use strict';
// node test-v25-cover-policy.cjs web|android <guest snapshot> <evidence dir>
// Use the same Android browser UA on both surfaces: it cannot grant host policy.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const [host,folder,out]=process.argv.slice(2),native=host==='android';
const root=fs.realpathSync(folder),origin='https://cold-cover.invalid';
assert.ok(host==='web'||native);
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
assert.equal(html.includes('src="android-host.js'),native);
assert.doesNotMatch(html,/src="v25\/(?:account|note-sync|question-inbox)/);

function probe(mode){
  localStorage.setItem('paper:v25:first-guide:1','seen');
  if(mode!=='tap'){
    localStorage.setItem('paper:v25:memory:1:guest',JSON.stringify([{code:'JHN',ref:'3:16',count:0}]));
    localStorage.setItem('paper:v25:destination:1',JSON.stringify({surface:'deck',linked:false,
      scope:mode==='resume'?'guest':'wrong-scope',when:Date.now(),state:{order:'recent',limit:0,bookScope:'all'}}));
  }
  const phases=window.phases=[];
  new MutationObserver(()=>{
    const phase=document.querySelector('#stage')?.dataset.v25ForeedgePhase;
    if(phase&&phase!==phases.at(-1))phases.push(phase);
  }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-v25-foreedge-phase']});
}
async function run(browser,mode){
  const ctx=await browser.newContext({viewport:{width:412,height:915},isMobile:true,hasTouch:true,
    serviceWorkers:'block',userAgent:'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/135 Mobile Safari/537.36'});
  const errors=[];let release;
  const wait=new Promise(resolve=>release=resolve);
  try{
    await ctx.addInitScript(probe,mode);
    await ctx.route('**/*',async r=>{
      const req=r.request(),url=new URL(req.url());
      if(url.origin!==origin||req.method()!=='GET'){errors.push(url.origin);return r.abort();}
      if(native&&url.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unavailable'}});
      if(url.pathname==='/data/bible-source.js')await wait;
      const file=path.resolve(root,decodeURIComponent(url.pathname.slice(1))||'index.html');
      if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.realpathSync(file).startsWith(root+path.sep))
        return r.fulfill({status:404,body:''});
      return r.fulfill({path:file});
    });
    const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/',{waitUntil:'commit'});
    const face=page.locator('#v25-cold-cover');
    await page.waitForFunction(()=>!!window.V25OpeningCover);
    await page.evaluate(()=>window.V25MemoryFold?.ready);
    assert.equal(await page.evaluate(()=>window.PAPER_ANDROID===true),native);
    const state=()=>page.evaluate(()=>({
      painted:document.querySelector('#v25-cold-cover').style.visibility==='visible',
      signaled:document.documentElement.hasAttribute('data-cold-board'),
      handoff:document.documentElement.hasAttribute('data-memory-handoff'),
      skipped:window.V25OpeningCover.skipped??null
    }));
    if(mode==='tap'){
      await face.waitFor({state:'visible'});
      const cdp=await ctx.newCDPSession(page),p={x:206,y:456,id:1};
      const send=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      await send('touchStart',p);await send('touchCancel');
      await send('touchStart',p);await send('touchMove',{...p,y:490});await send('touchEnd');
      await send('touchStart',p,{...p,id:2,x:230});await send('touchEnd');
      await send('touchStart',p);await page.waitForTimeout(550);await send('touchEnd');
      assert.deepEqual(await state(),{painted:true,signaled:native,handoff:false,skipped:native?false:null});
      assert.equal(await page.evaluate(()=>visualViewport.scale),1);
    }else{
      assert.equal(await page.evaluate(()=>window.V25MemoryFold.pending),true);
      assert.deepEqual(await state(),{painted:false,signaled:false,handoff:true,skipped:false});
    }
    assert.equal(await page.locator('#stage[data-reader-bound]').count(),0);
    await page.touchscreen.tap(206,456);
    const before=await state();
    assert.equal(before.skipped,native?mode==='tap':null,'only a visible opted-in cold board accepts the early tap');
    await page.screenshot({path:path.join(out,host+'-'+mode+'-cold.png')});
    release();
    await page.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready'&&
      document.querySelector('#stage[data-reader-bound="true"] .paper svg[data-pdf]')&&
      !document.querySelector('[data-v25-opening],.v25-foreedge-film'),null,{timeout:45000});
    const after=await state(),phases=await page.evaluate(()=>window.phases);
    assert.equal(after.handoff,false);
    assert.equal(await page.locator('#memory-deck[open]').count(),Number(mode==='resume'));
    if(mode==='resume'){
      const item=page.locator('#memory-deck[open] .mc-item').first();
      await item.waitFor({state:'visible'});
      assert.match(await item.innerText(),/约翰福音\s*3:16/);
    }
    assert.equal(after.painted,mode!=='resume');
    assert.deepEqual(phases,!native||mode==='rejected'?['cover','unfold','flat','focus']:[]);
    assert.deepEqual(errors,[]);
    await page.evaluate(()=>document.fonts.ready.then(()=>new Promise(ok=>requestAnimationFrame(ok))));
    await page.screenshot({path:path.join(out,host+'-'+mode+'-live.png')});
    console.log('PASS',host,mode,JSON.stringify({before,after,phases}));
  }finally{release();await ctx.close();}
}
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  try{for(const mode of native?['tap','resume','rejected']:['tap'])await run(browser,mode);}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
