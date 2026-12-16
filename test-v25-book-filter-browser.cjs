'use strict';
// Isolated local browser, including the Android source tree without a signed host.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=fs.realpathSync(process.argv[2]||__dirname),origin='https://book-filter.reader.invalid';
const android=fs.existsSync(path.join(dir,'v25/memory-fold.js')),key='paper:v25:memory:1:guest';
const seed=['GEN','JHN','EXO','ROM','JHN','GEN','REV','EXO'].map((code,i)=>({code,ref:'1:'+(i+1),count:0}));
const shots=process.env.BOOK_FILTER_SHOTS;
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
  try{
    const ctx=await browser.newContext({viewport:{width:320,height:655},hasTouch:true,isMobile:true,
      locale:'zh-CN',serviceWorkers:'block',reducedMotion:'reduce'});
    await ctx.route('**/*',r=>{
      const req=r.request(),u=new URL(req.url());
      if(u.origin!==origin||req.method()!=='GET')return r.abort();
      if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unavailable'}});
      const p=path.resolve(dir,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
      if(!p.startsWith(dir+path.sep)||!fs.existsSync(p)||!fs.realpathSync(p).startsWith(dir+path.sep))
        return r.fulfill({status:404,body:''});
      return r.fulfill({path:p});
    });
    await ctx.routeWebSocket('**/*',ws=>ws.close());
    await ctx.addInitScript(({key,seed,android})=>{
      if(android)window.PAPER_ANDROID=true;
      localStorage.setItem('paper:v25:first-guide:1','seen');
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(seed));
    },{key,seed,android});
    let page;
    const errors=[],$=s=>page.locator(s),tap=s=>$(s).tap();
    const photo=async name=>shots&&page.screenshot({path:path.join(shots,(android?'android-':'web-')+name+'.png')});
    const boot=async(width,height)=>{
      page=await ctx.newPage();page.setDefaultTimeout(7500);
      page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
      await page.setViewportSize({width,height});
      await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:90000});
      await page.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready'&&
        !document.querySelector('#stage[data-v25-opening],#stage[data-v25-foreedge-phase]'),null,{timeout:90000});
    };
    const back=async()=>android?page.evaluate(()=>V25OverlayBack.back()):page.keyboard.press('Escape');
    const grid=async(panel,home)=>{
      const list=$(panel+' .v25-book-directory__groups');
      assert.deepEqual(await list.locator('button').evaluateAll(items=>items.map(b=>[b.dataset.book,b.textContent])),home);
      const sizes=await list.evaluate(n=>[getComputedStyle(n).gridTemplateColumns.split(' ').length,
        ...new Set([...n.querySelectorAll('button')].map(b=>getComputedStyle(b).fontSize))]);
      assert.deepEqual(sizes,[6,'16px']);
      assert.equal(await $(panel).evaluate(n=>n.scrollWidth<=n.clientWidth+1&&n.clientHeight>=32),true);
      assert.ok(await $(panel).evaluate(n=>n.scrollHeight<=n.clientHeight+1),'常规竖屏一次可见全部 66 卷');
      await list.locator('button').first().press('ArrowDown');
      assert.equal(await list.locator('button:focus').getAttribute('data-book'),home[6][0]);
    };
    await boot(320,655);
    await page.evaluate(()=>PaperImmersion.showChrome());
    await tap('.rh-toggle[aria-controls=verse-finder]');
    const home=await $('#v25-book-directory-groups button').evaluateAll(items=>items.map(b=>[b.dataset.book,b.textContent]));
    assert.equal(home.length,66);
    await $('#vf-input').fill('神');await tap('#vf-force-keyword');
    await tap('#vf-group');assert.equal(await $('#vf-groups [data-group]').count(),11);
    await tap('#vf-groups [data-group=摩西五经]');
    await tap('#vf-pick-book');await grid('#vf-groups',home);await photo('search');
    await back();await $('#vf-groups').waitFor({state:'hidden'});
    assert.equal(await $('#vf-group').innerText(),'摩西五经');
    await tap('#vf-pick-book');await tap('#vf-groups [data-book=REV]');
    assert.equal(await $('#vf-pick-book').innerText(),'启示录');
    assert.match(await $('#vf-list button strong').first().innerText(),/^启示录/);
    await tap('.vf-dismiss');
    await page.evaluate(()=>PaperImmersion.showChrome());
    await tap('.rh-more');await tap('#memory-more [aria-controls=memory-deck]');
    const deck='.mc-list .mc-item',titles=()=>$('.mc-caption strong').allTextContents();
    assert.equal(await $(deck).count(),seed.length);
    await $(deck).nth(1).tap();await tap('.mw-scope [data-scope=groups]');
    await photo('categories');await tap('.mw-choices [data-group=摩西五经]');
    assert.equal(await $(deck).count(),4);assert.equal(await $(deck+'[aria-pressed=true]').count(),0);
    assert.ok(await $('.mw-nav [data-edit]').isDisabled());
    await $(deck).first().tap();await tap('.mw-scope [data-scope=books]');
    await grid('.mw-choices',home);await photo('deck');
    await page.setViewportSize({width:844,height:350});
    await tap('.mw-choices [data-book=GEN]');
    assert.equal(await $(deck).count(),2);assert.equal(await $(deck+'[aria-pressed=true]').count(),1);
    await tap('.mw-scope [data-scope=books]');
    assert.equal(await $('.mw-choices [aria-current=true]').getAttribute('data-book'),'GEN');
    await back();await $('.mw-choices').waitFor({state:'hidden'});
    await tap('.mw-scope [data-scope=groups]');await tap('.mw-choices [data-group=摩西五经]');
    await tap('[data-total]');await tap('.mw-menu [data-value=walk]');
    await tap('.mw-menu [data-limit="3"]');await tap('.mw-menu [data-done]');
    const draw=await titles();
    assert.equal(new Set(draw).size,3);assert.ok(draw.every(s=>/^(创世记|出埃及记)/.test(s)));
    assert.match(await $('[data-total]').innerText(),/共 4 张 · 随机 3 张/);
    await page.setViewportSize({width:830,height:844});
    await page.waitForTimeout(1400);
    if(android){
      await page.close();await boot(412,844);
      await $('#memory-deck[open]').waitFor();
    }else await page.setViewportSize({width:390,height:844});
    assert.deepEqual(await titles(),draw);
    assert.equal(await $('.mw-scope [data-scope=groups]').innerText(),'摩西五经');
    await photo('draw');
    await $(deck).first().press('Shift+F10');await tap('.mw-manage [data-pin]');
    const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    assert.equal(saved.length,seed.length);
    const outside=r=>!['GEN','EXO'].includes(r.code);
    assert.deepEqual(saved.filter(outside),seed.filter(outside));
    await tap('.mw-scope [data-scope=books]');await tap('.mw-choices [data-book=PSA]');
    assert.ok(await $('.mc-empty').isVisible());assert.ok(await $('.mw-nav [data-cards]').isDisabled());
    await tap('.mw-scope [data-scope=all]');assert.equal(await $(deck).count(),3);
    assert.match(await $('[data-total]').innerText(),/共 8 张/);
    assert.equal(await $('#memory-deck select, #verse-finder select').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS',android?'Android 模拟':'手机网页','目录 66 格、两级筛选、返回、换屏、随机卡组、选中状态、置顶保护、空范围恢复');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
