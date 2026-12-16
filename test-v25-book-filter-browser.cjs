'use strict';
// Isolated local browser, including the Android source tree without a signed host.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=fs.realpathSync(process.argv[2]||__dirname),origin='https://book-filter.reader.invalid';
const android=fs.existsSync(path.join(dir,'v25/memory-fold.js')),key='paper:v25:memory:1:guest';
const seed=['GEN','JHN','EXO','ROM','JHN','GEN','REV','EXO','MAL','MAT','ACT'].map((code,i)=>({code,ref:'1:'+(i+1),count:0}));
const shots=process.env.BOOK_FILTER_SHOTS;
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
  try{
    async function isolated(touch){
      const ctx=await browser.newContext({viewport:{width:320,height:655},hasTouch:touch,isMobile:touch,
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
      return ctx;
    }
    let ctx=await isolated(true);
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
    const groups=async panel=>{
      const options=$(panel+' .v25-book-options'),items=options.locator('[data-group]');
      assert.equal(await items.count(),13);
      assert.ok(await items.evaluateAll(nodes=>nodes.every(n=>{
        const style=getComputedStyle(n),box=n.getBoundingClientRect();
        return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.backgroundImage==='none'&&
          box.height>=32&&box.height<=36&&n.scrollWidth<=n.clientWidth+1;
      })),'书卷分类无底色，紧凑而可点');
      const columns=await options.evaluate(list=>[...list.children].map(col=>[...col.children].map(n=>n.dataset.group)));
      assert.deepEqual(columns,[['旧约','摩西五经','历史书','诗歌智慧书','大先知书','小先知书'],
        ['新约','四福音书','使徒行传','保罗书信','希伯来书','普通书信','启示录']]);
      await items.first().press('ArrowRight');
      assert.equal(await options.locator('button:focus').getAttribute('data-group'),'新约');
      await page.keyboard.press('ArrowDown');
      assert.equal(await options.locator('button:focus').getAttribute('data-group'),'四福音书');
    };
    const grid=async(panel,home)=>{
      const list=$(panel+' .v25-book-directory__groups');
      assert.deepEqual(await list.locator('button').evaluateAll(items=>items.map(b=>[b.dataset.book,b.textContent])),home);
      const sizes=await list.evaluate(n=>[getComputedStyle(n).gridTemplateColumns.split(' ').length,
        ...new Set([...n.querySelectorAll('button')].map(b=>getComputedStyle(b).fontSize))]);
      assert.deepEqual(sizes,[6,'16px']);
      assert.equal(await list.locator('[data-palette]').count(),11);
      assert.ok(await list.evaluate(n=>new Set([...n.querySelectorAll('button')].map(b=>getComputedStyle(b).backgroundColor)).size>=5),
        '书卷目录的分类色块保留');
      assert.equal(await $(panel).evaluate(n=>n.scrollWidth<=n.clientWidth+1&&n.clientHeight>=32),true);
      assert.ok(await $(panel).evaluate(n=>n.scrollHeight<=n.clientHeight+1),'常规竖屏一次可见全部 66 卷');
      await list.locator('button').first().press('ArrowDown');
      assert.equal(await list.locator('button:focus').getAttribute('data-book'),home[6][0]);
    };
    await boot(320,655);
    await page.evaluate(()=>PaperImmersion.showChrome());
    await tap('.rh-toggle[aria-controls=verse-finder]');
    const home=await $('#v25-book-directory-groups button').evaluateAll(items=>items.map(b=>[b.dataset.book,b.textContent]));
    assert.equal(home.length,66);assert.equal(new Set(home.map(([code])=>code)).size,66);
    const range=async(trigger,panel,name)=>{await tap(trigger);await tap(panel+' [data-group="'+name+'"]');};
    const searchGroup=name=>range('#vf-group','#vf-groups',name);
    const search=async query=>{await $('#vf-input').fill(query);await tap('#vf-force-keyword');};
    await search('神');
    await tap('#vf-group');await groups('#vf-groups');await tap('#vf-groups [data-group=旧约]');
    assert.match(await $('#vf-list button strong').first().innerText(),/^创世记/);
    await tap('#vf-group');assert.equal(await $('#vf-groups [aria-pressed=true]').getAttribute('data-group'),'旧约');
    await photo('search-categories');await tap('#vf-groups [data-group=新约]');
    assert.match(await $('#vf-list button strong').first().innerText(),/^马太福音/);
    await search('太初有道');await searchGroup('旧约');await $('#vf-widen-search').waitFor();
    assert.equal(await $('#vf-list button').count(),0);
    await searchGroup('新约');
    assert.match(await $('#vf-list button strong').first().innerText(),/^约翰福音/);
    await search('神');await searchGroup('摩西五经');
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
    const cardGroup=name=>range('.mw-scope [data-scope=groups]','.mw-choices',name);
    await cardGroup('新约');
    const nt=await titles();assert.equal(nt.length,6);
    assert.ok(nt.some(t=>t.startsWith('马太福音'))&&nt.some(t=>t.startsWith('启示录')));
    await tap('.mw-scope [data-scope=groups]');await photo('categories');
    await groups('.mw-choices');await back();await $('.mw-choices').waitFor({state:'hidden'});
    assert.deepEqual(await titles(),nt);
    await cardGroup('旧约');
    const ot=await titles();assert.equal(ot.length,5);
    assert.ok(ot.some(t=>t.startsWith('创世记'))&&ot.some(t=>t.startsWith('玛拉基书')));
    await cardGroup('新约');assert.deepEqual(await titles(),nt);
    await $(deck).first().tap();await cardGroup('摩西五经');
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
    await cardGroup('旧约');
    await tap('[data-total]');await tap('.mw-menu [data-value=walk]');
    await tap('.mw-menu [data-limit="3"]');await tap('.mw-menu [data-done]');
    const draw=await titles();
    assert.equal(new Set(draw).size,3);assert.ok(draw.every(s=>/^(创世记|出埃及记|玛拉基书)/.test(s)));
    assert.match(await $('[data-total]').innerText(),/共 5 张 · 随机 3 张/);
    await page.setViewportSize({width:830,height:844});
    await page.waitForTimeout(1400);
    if(android){
      await page.close();await boot(412,844);
      await $('#memory-deck[open]').waitFor();
    }else await page.setViewportSize({width:390,height:844});
    assert.deepEqual(await titles(),draw);
    assert.equal(await $('.mw-scope [data-scope=groups]').innerText(),'旧约');
    await photo('draw');
    await $(deck).first().press('Shift+F10');await tap('.mw-manage [data-pin]');
    const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    assert.equal(saved.length,seed.length);
    const outside=r=>!['GEN','EXO','MAL'].includes(r.code);
    assert.deepEqual(saved.filter(outside),seed.filter(outside));
    await tap('.mw-scope [data-scope=books]');await tap('.mw-choices [data-book=PSA]');
    assert.ok(await $('.mc-empty').isVisible());assert.ok(await $('.mw-nav [data-cards]').isDisabled());
    await tap('.mw-scope [data-scope=all]');assert.equal(await $(deck).count(),3);
    assert.match(await $('[data-total]').innerText(),/共 11 张/);
    assert.equal(await $('#memory-deck select, #verse-finder select').count(),0);
    if(!android){
      await ctx.close();ctx=await isolated(false);await boot(1280,840);
      await page.keyboard.press('Control+k');
      await $('#vf-input').fill('神');await $('#vf-force-keyword').click();
      await $('#vf-group').click();await groups('#vf-groups');
      await $('#vf-groups [data-group=旧约]').click();
      assert.match(await $('#vf-list button strong').first().innerText(),/^创世记/);
      await $('#vf-group').click();await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
      assert.equal(await $('#vf-group').innerText(),'新约');
      assert.match(await $('#vf-list button strong').first().innerText(),/^马太福音/);
      await $('#vf-group').click();
      if(shots)await $('#verse-finder').screenshot({path:path.join(shots,'pc-categories.png')});
      await back();await $('#vf-groups').waitFor({state:'hidden'});
      assert.equal(await $('#vf-group').innerText(),'新约');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',android?'Android 模拟':'手机及 PC 网页','目录 66 格、两约跨范围与分类筛选、返回、换屏、随机卡组、选中状态、置顶保护、空范围恢复');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
