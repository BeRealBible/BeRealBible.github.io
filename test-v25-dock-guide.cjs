'use strict';
// node test-v25-dock-guide.cjs web|android <isolated local guest snapshot> <evidence directory>
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const [host,folder,output]=process.argv.slice(2),dir=path.resolve(folder);
const native=host==='android',origin='https://dock-guide.invalid';
assert.ok(host==='web'||native);
assert.doesNotMatch(fs.readFileSync(path.join(dir,'index.html'),'utf8'),/src="v25\/(?:account|note-sync|question-inbox)/);
const profiles=native?[['android',412,915,2.625]]:[['pc',1440,900,1],['phone',390,844,2.75]];
const results=[];
async function check(browser,[id,width,height,dpr]){
  const touch=id!=='pc',ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:dpr,
    hasTouch:touch,isMobile:touch,reducedMotion:'reduce',serviceWorkers:'block'});
  const row={id,errors:[]};results.push(row);
  try{
    await ctx.route('**/*',r=>{
      const url=new URL(r.request().url());
      if(url.origin!==origin||r.request().method()!=='GET'){row.errors.push(url.origin);return r.abort();}
      if(native&&url.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unavailable'}});
      const file=path.resolve(dir,url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1)));
      if(!file.startsWith(dir+path.sep)||!fs.existsSync(file))return r.fulfill({status:404,body:''});
      return r.fulfill({path:file});
    });
    const page=await ctx.newPage(),cdp=touch&&await ctx.newCDPSession(page);
    page.on('pageerror',e=>row.errors.push(e.message));
    page.setDefaultTimeout(8000);
    await page.goto(origin+'/?ref=GEN.1:1',{waitUntil:'domcontentloaded'});
    await page.waitForSelector('html[data-rule-layout="ready"] #stage[data-reader-bound="true"]:not([data-v25-opening])',{timeout:45000});
    const stage=page.locator('#stage'),guide=page.locator('#paper-guide'),finder=page.locator('#verse-finder');
    const tap=el=>touch?el.tap():el.click();
    const shot=name=>page.screenshot({path:path.join(output,id+'-'+name+'.png'),scale:'css',animations:'disabled'});
    await tap(guide.locator('[data-act=next]'));
    row.guide=await guide.locator('strong').innerText();
    assert.equal(await page.evaluate(()=>!!window.PAPER_ANDROID),native);
    assert.equal(await page.evaluate(()=>document.documentElement.hasAttribute('data-pc-finder')),!touch);
    assert.equal(await page.evaluate(()=>document.documentElement.hasAttribute('data-phone-finder')),touch);
    assert.equal(row.guide,'底栏：目录与搜索、历史');
    assert.match(await guide.locator('.pg-body p').innerText(),/坐标或关键词/);
    await shot('history');
    // Isolate the two input contracts from the installed host. No marker means
    // separate tools; either combined marker uses the same instructions.
    row.contract=await guide.evaluate(el=>{
      const root=document.documentElement,had=n=>root.hasAttribute(n);
      const pc=had('data-pc-finder'),phone=had('data-phone-finder');
      const render=(desktop,mobile)=>{
        el.querySelector('[data-act=back]').click();
        root.toggleAttribute('data-pc-finder',desktop);root.toggleAttribute('data-phone-finder',mobile);
        el.querySelector('[data-act=next]').click();
        return el.querySelector('strong').textContent;
      };
      try{return [render(false,false),render(true,false),render(false,true)];}
      finally{root.toggleAttribute('data-pc-finder',pc);root.toggleAttribute('data-phone-finder',phone);}
    });
    await tap(guide.locator('[data-act=skip]'));
    await page.keyboard.press('Control+k');await finder.waitFor();
    await page.locator('#vf-input').blur();
    const point=await stage.evaluate(el=>{
      window.tapLog=[];
      V25PaperDock.onTap(el,target=>tapLog.push(el.contains(target)));
      el.addEventListener('pointerdown',e=>{window.lastId=e.pointerId;},true);
      // Stay clear of the page-turn rim and the phone's bottom sheet.
      for(let y=150;y<innerHeight-85;y+=32)for(let x=100;x<innerWidth-60;x+=30){
        const target=document.elementFromPoint(x,y);
        if(el.contains(target)&&target.closest('#left-paper,#right-paper')&&
          !target.closest('button,a,[data-footnote-anchor],[data-chapter-total]'))return {x,y};
      }
    });
    assert.ok(point,'need exposed paper outside the actual finder');row.point=point;
    const {x,y}=point;
    const send=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    const down=async()=>{if(touch)await send('touchStart',[point]);else{await page.mouse.move(x,y);await page.mouse.down();}};
    const move=dy=>touch?send('touchMove',[{x,y:y+dy}]):page.mouse.move(x,y+dy);
    const up=()=>touch?send('touchEnd'):page.mouse.up();
    const state=async()=>({calls:await page.evaluate(()=>tapLog.slice()),open:await finder.isVisible()});
    const quiet={calls:[],open:true};
    await down();await move(29);
    await page.waitForSelector('#stage.dragging');
    await move(0);await up();
    assert.deepEqual(row.returnedDrag=await state(),quiet,'returning from a drag is not a tap');
    await down();
    if(touch)await send('touchCancel');
    else{
      await stage.evaluate(el=>el.dispatchEvent(new PointerEvent('pointercancel',{pointerId:lastId,bubbles:true})));
      await up();
    }
    assert.deepEqual(row.cancelled=await state(),quiet,'cancellation must not dismiss the finder');
    if(touch){
      await send('touchStart',[{x,y,id:1},{x:x+24,y,id:2}]);await up();
      assert.deepEqual(row.multi=await state(),quiet,'two fingers are not a tap');
    }
    if(native){
      // Native paper accepts a direct pan at >4 px, inside the dock's 6 px slop.
      await down();await move(5);await page.waitForSelector('#stage.dragging');await up();
      assert.deepEqual(row.fivePixelPan=await state(),quiet,'5 px native pan should leave the finder open');
    }
    // Model a reader that has already accepted a short stroke inside the
    // dock's 6 CSS px tap slop. Keep the real pointerup capture ordering.
    await down();await stage.evaluate(el=>el.classList.add('dragging'));await up();
    row.claimed=await state();
    await shot('claimed');
    assert.deepEqual(row.claimed,quiet,'reader claimed the drag; do not treat release as an outside tap');
    assert.equal(await stage.evaluate(el=>el.classList.contains('dragging')),false);
    await down();await up();
    assert.deepEqual(row.tap=await state(),{calls:[true],open:false},'the next real tap dismisses exactly once');
    assert.deepEqual(row.contract,['底栏：定位、目录、历史',row.guide,row.guide]);
    assert.deepEqual(row.errors,[]);
    row.passed=true;
  }catch(e){row.failure=e.stack;}
  finally{await ctx.close();}
}
(async()=>{
  fs.mkdirSync(output,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
  try{for(const profile of profiles)await check(browser,profile);}
  finally{await browser.close();}
  fs.writeFileSync(path.join(output,host+'.json'),JSON.stringify(results,null,2));
  for(const row of results)console.log(row.id,row.passed?'PASS':row.failure,row.errors);
  if(results.some(row=>!row.passed))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
