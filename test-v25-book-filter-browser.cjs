'use strict';
// Isolated local browser, including the Android source tree without a signed host.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=fs.realpathSync(process.argv[2]||__dirname),origin='http://127.0.0.1:37219';
const android=fs.existsSync(path.join(dir,'v25/memory-fold.js')),key='paper:v25:memory:1:guest';
const seed=['GEN','JHN','EXO','ROM','JHN','GEN','REV','EXO','MAL','MAT','ACT'].map((code,i)=>({code,ref:'1:'+(i+1),count:0}));
const shots=process.env.BOOK_FILTER_SHOTS;
const api='https://book-filter-test.supabase.co',user={id:'27426463-0000-0000-0000-000000000001',email:'book@example.test'};
const writes=[],notes=[['GEN'],['MAL'],['MAT'],['REV'],['EXO','JHN'],['PSA']].map((books,i)=>{
  const refs=books.map(code=>[code,1,1,1]),created=Date.UTC(2026,10,28-i);
  return {id:'N:'+i,text:'合成笔记'+i,refs,anchorObjects:refs,times:{created,updated:created,days:[]}};
});
async function mockAccount(r,u){
  const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'apikey,authorization,content-type','access-control-allow-methods':'POST,OPTIONS'};
  const send=json=>r.fulfill({headers,json});
  if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
  if(u.pathname.endsWith('/verify'))return send({access_token:'a',refresh_token:'a',expires_in:3600,user});
  if(u.pathname.includes('paper_v25_note_list'))return send(notes.map(n=>({
    note_key:n.id,refs:n.refs,anchor_objects:n.refs,body:n.text,revision:1})));
  if(u.pathname.includes('paper_v25_note_write'))writes.push(u.pathname);
  return send({});
}
async function seedGuest(page){
  await page.goto(origin+'/setup');
  await page.evaluate(items=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('brb-local-study',1);
    req.onupgradeneeded=()=>{req.result.createObjectStore('notes');req.result.createObjectStore('restore');};
    req.onsuccess=()=>{
      const tx=req.result.transaction(['notes'],'readwrite');
      for(const item of items)tx.objectStore('notes').put(JSON.stringify(item),'paper-bible-v25-private-notes-v1:guest:'+encodeURIComponent(item.id));
      tx.oncomplete=()=>{req.result.close();resolve();};tx.onabort=reject;
    };
    req.onerror=reject;
  }),notes);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
  try{
    async function isolated(touch){
      const ctx=await browser.newContext({viewport:{width:320,height:655},hasTouch:touch,isMobile:touch,
        locale:'zh-CN',serviceWorkers:'block',reducedMotion:'reduce'});
      await ctx.route('**/*',r=>{
        const req=r.request(),u=new URL(req.url());
        if(!android&&u.origin===api)return mockAccount(r,u);
        if(u.origin!==origin||req.method()!=='GET')return r.abort();
        if(u.pathname==='/setup')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixture</title>'});
        if(!android&&u.pathname==='/v25/account-config.js')return r.fulfill({contentType:'text/javascript',body:
          'window.V25_ACCOUNT_CONFIG='+JSON.stringify({url:api,publishableKey:'sb_publishable_demo',notesOrigin:origin,pagesIsolationVerified:true,noteReanchorEnabled:true,noteSpanEnabled:true})});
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
    const boot=async(width,height,setup=false)=>{
      page=await ctx.newPage();page.setDefaultTimeout(7500);
      page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
      await page.setViewportSize({width,height});
      if(setup&&android)await seedGuest(page);
      await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:90000});
      await page.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready'&&
        !document.querySelector('#stage[data-v25-opening],#stage[data-v25-foreedge-phase]'),null,{timeout:90000});
    };
    const back=async()=>android?page.evaluate(()=>V25OverlayBack.back()):page.keyboard.press('Escape');
    let touch=true;
    const press=locator=>touch?locator.tap():locator.click();
    const directory=(bar,panel)=>{
      const opener=$(bar+' [data-scope=books]'),clear=$(bar+' [data-scope=clear]'),list=$(panel);
      const all=list.locator('[data-scope=all]'),group=name=>list.locator('[data-group="'+name+'"]'),
        book=code=>list.locator('[data-book="'+code+'"]');
      async function state(label='全部书卷'){
        assert.equal(await opener.innerText(),label);
        assert.equal(await opener.getAttribute('aria-expanded'),'false');
        assert.equal(await clear.isVisible(),label!=='全部书卷');
        if(label!=='全部书卷')assert.equal(await clear.getAttribute('aria-label'),'清除书卷筛选');
        assert.ok(!await list.isVisible());
      }
      async function open(){
        await press(opener);await list.waitFor();
        assert.equal(await opener.getAttribute('aria-expanded'),'true');
        assert.equal(await list.getAttribute('data-kind'),'books');
        assert.equal(await list.locator('[aria-pressed=true]').count(),1);
      }
      async function pick(target,label){
        await open();await press(target);await state(label);
      }
      async function dismiss(){
        const editing=await page.evaluate(()=>document.activeElement.id==='vf-input');
        await back();await list.waitFor({state:'hidden'});
        if(editing)assert.ok(await $('#vf-input').evaluate(el=>document.activeElement===el),'dismiss preserves the phone caret');
        else assert.ok(await opener.evaluate(el=>document.activeElement===el),'dismiss restores the invoking control');
      }
      async function reset(){
        await press(clear);await state();
      }
      return {opener,clear,list,all,group,book,state,open,pick,dismiss,reset};
    };
    const compareHome=()=>$('#v25-book-directory-groups button').evaluateAll(items=>items.map(b=>[b.dataset.book,b.title,b.textContent]));
    const pose=()=>$('#stage').evaluate(n=>['book','spread','x','y','scale'].map(k=>n.dataset[k]));
    async function grid(d,selected=d.all){
      const {list}=d;
      assert.equal(await list.locator('.v25-book-grid').count(),1);
      const entries=await list.locator('button[data-book]').evaluateAll(items=>items.map(b=>[b.dataset.book,b.getAttribute('aria-label')]));
      assert.deepEqual(entries,home.map(([code])=>[code,bookNames[code]]),'same canonical order and 66 unique books as the home directory');
      assert.deepEqual(await list.locator('button[data-group]').evaluateAll(items=>items.map(b=>b.dataset.group).sort()),
        ['旧约','摩西五经','历史书','诗歌智慧书','大先知书','小先知书','新约','四福音书','使徒行传','保罗书信','希伯来书','普通书信','启示录'].sort());
      for(const [testament,n] of [['旧约',39],['新约',27]]){
        assert.equal(await d.group(testament).getAttribute('aria-label'),testament+'全部 '+n+' 卷');
      }
      for(const [name,code] of [['使徒行传','ACT'],['希伯来书','HEB'],['启示录','REV']]){
        assert.equal(await d.group(name).getAttribute('data-book'),code,'one control for a one-book category');
      }
      assert.equal(await selected.getAttribute('aria-pressed'),'true');
      assert.ok(await list.evaluate(n=>n.clientHeight>0&&n.scrollWidth<=n.clientWidth+1&&
        [...n.querySelectorAll('button')].every(b=>b.getBoundingClientRect().width>0&&b.scrollWidth<=b.clientWidth+1)),
        'directory fits without clipped controls or horizontal scrolling');
      assert.equal(await list.locator('select').count(),0);
    }
    await boot(320,655);
    await page.evaluate(()=>PaperImmersion.showChrome());
    await tap('.rh-toggle[aria-controls=verse-finder]');
    await $('#v25-book-directory-groups').waitFor();
    const home=await compareHome(),bookNames=await page.evaluate(()=>Object.fromEntries(BIBLE_SOURCE.books.map(b=>[b.code,b.name])));
    assert.equal(home.length,66);assert.equal(new Set(home.map(([code])=>code)).size,66);
    assert.equal(await $('#v25-book-directory-groups [data-palette]').count(),11);
    assert.equal(await $('#v25-book-directory-groups [data-group],#v25-book-directory-groups [data-scope]').count(),0);
    const startPose=await pose(),finder=directory('#vf-scopes','#vf-groups');
    const search=async query=>{await $('#vf-input').fill(query);await tap('#vf-force-keyword');};
    assert.ok(!await finder.opener.isVisible());
    await $('#vf-input').fill('约3:16');await $('#vf-context').waitFor();
    assert.ok(!await finder.opener.isVisible(),'an address is not a keyword search');
    await search('神');await finder.state();
    await finder.open();await grid(finder);await photo('search');
    await press(finder.group('旧约'));await finder.state('旧约');
    assert.match(await $('#vf-list button strong').first().innerText(),/^创世记/);
    await finder.open();await grid(finder,finder.group('旧约'));await photo('search-categories');
    await press(finder.group('新约'));await finder.state('新约');
    assert.match(await $('#vf-list button strong').first().innerText(),/^马太福音/);
    await search('太初有道');await finder.pick(finder.group('旧约'),'旧约');await $('#vf-widen-search').waitFor();
    assert.equal(await $('#vf-list button').count(),0);
    await finder.pick(finder.group('新约'),'新约');
    assert.match(await $('#vf-list button strong').first().innerText(),/^约翰福音/);
    await search('神');await finder.pick(finder.group('摩西五经'),'摩西五经');
    await finder.open();await finder.dismiss();await finder.state('摩西五经');
    await finder.pick(finder.book('REV'),'启示录');
    assert.match(await $('#vf-list button strong').first().innerText(),/^启示录/);
    await finder.reset();
    assert.equal(await $('#vf-input').inputValue(),'神');
    assert.match(await $('#vf-list button strong').first().innerText(),/^创世记/);
    assert.deepEqual(await pose(),startPose,'filtering does not move the main reader');
    await tap('#vf-clear');await $('#v25-book-directory-groups').waitFor();
    assert.deepEqual(await compareHome(),home,'filtering does not alter the navigation directory');
    await tap('.vf-dismiss');
    await page.evaluate(()=>PaperImmersion.showChrome());
    await tap('.rh-more');await tap('#memory-more [aria-controls=memory-deck]');
    const deck='.mc-list .mc-item',titles=()=>$('.mc-caption strong').allTextContents();
    assert.equal(await $(deck).count(),seed.length);
    let cards=directory('.mw-scope','.mw-choices');
    const cardGroup=name=>cards.pick(cards.group(name),name);
    await cards.state();
    await cardGroup('新约');
    const nt=await titles();assert.equal(nt.length,6);
    assert.ok(nt.some(t=>t.startsWith('马太福音'))&&nt.some(t=>t.startsWith('启示录')));
    await cards.open();await photo('categories');await grid(cards,cards.group('新约'));await cards.dismiss();
    assert.deepEqual(await titles(),nt);
    await cardGroup('旧约');
    const ot=await titles();assert.equal(ot.length,5);
    assert.ok(ot.some(t=>t.startsWith('创世记'))&&ot.some(t=>t.startsWith('玛拉基书')));
    await cardGroup('使徒行传');
    assert.equal((await titles()).length,1);assert.match((await titles())[0],/^使徒行传/);
    await cardGroup('新约');assert.deepEqual(await titles(),nt);
    await $(deck).first().tap();await tap('.mw-nav [data-float]');
    const preview=$('#memory-deck #v25-scripture-preview');
    await require('./tools/check-v25-reading-preview.cjs')(page,preview,[320,680,812,1024,320,812],655);
    await photo('fold-memory');
    await page.setViewportSize({width:320,height:655});
    await back();await preview.waitFor({state:'hidden'});
    await cardGroup('摩西五经');
    assert.equal(await $(deck).count(),4);assert.equal(await $(deck+'[aria-pressed=true]').count(),0);
    assert.ok(await $('.mw-nav [data-edit]').isDisabled());
    await $(deck).first().tap();await cards.open();
    await grid(cards,cards.group('摩西五经'));await photo('deck');
    await page.setViewportSize({width:844,height:350});
    await tap('.mw-choices [data-book=GEN]');
    assert.equal(await $(deck).count(),2);assert.equal(await $(deck+'[aria-pressed=true]').count(),1);
    await cards.open();await grid(cards,cards.book('GEN'));await cards.dismiss();
    await cardGroup('旧约');
    await tap('#memory-deck [data-total]');await tap('#mw-options [data-value=walk]');
    await tap('#mw-options [data-limit="3"]');await tap('#mw-options [data-done]');
    const draw=await titles();
    assert.equal(new Set(draw).size,3);assert.ok(draw.every(s=>/^(创世记|出埃及记|玛拉基书)/.test(s)));
    assert.match(await $('#memory-deck [data-total]').innerText(),/共 5 张 · 随机 3 张/);
    await page.setViewportSize({width:830,height:844});
    await page.waitForTimeout(1400);
    if(android){
      await page.close();await boot(412,844);
      await $('#memory-deck[open]').waitFor();
      cards=directory('.mw-scope','.mw-choices');
    }else await page.setViewportSize({width:390,height:844});
    assert.deepEqual(await titles(),draw);
    await cards.state('旧约');
    await photo('draw');
    await $(deck).first().press('Shift+F10');await tap('.mw-manage [data-pin]');
    const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    assert.equal(saved.length,seed.length);
    const outside=r=>!['GEN','EXO','MAL'].includes(r.code);
    assert.deepEqual(saved.filter(outside),seed.filter(outside));
    await cards.pick(cards.book('PSA'),'诗篇');
    assert.ok(await $('.mc-empty').isVisible());assert.ok(await $('.mw-nav [data-cards]').isDisabled());
    await cards.reset();assert.equal(await $(deck).count(),3);
    assert.match(await $('#memory-deck [data-total]').innerText(),/共 11 张/);
    assert.equal(await $('#memory-deck select, #verse-finder select').count(),0);

    // New isolated guest vault on Android; a synthetic account on the web.
    await ctx.close();ctx=await isolated(true);
    await boot(390,844,true);await page.evaluate(()=>PaperImmersion.showChrome());
    await tap('.rh-more');await tap('#memory-more [aria-controls=note-library]');
    if(!android){
      await tap('.nl-login');await $('#paper-account-email').fill(user.email);
      await $('#paper-account-send button[type=submit]').click();await $('#paper-account-code').fill('123456');
      await $('#paper-account-verify button[type=submit]').click();await $('#paper-account-enable').waitFor();
      await $('#paper-account-close').click();
    }
    const library=directory('.nl-scope','.nl-choices'),rows=$('.nl-row');
    await rows.nth(notes.length-1).waitFor({state:'attached'});
    const noteTexts=async()=> (await rows.allTextContents()).map(s=>s.match(/合成笔记\d+/)?.[0]).sort();
    const expected=ids=>ids.map(i=>notes[i].text);
    await library.state();await library.open();await grid(library);await photo('notebook');
    await library.dismiss();assert.equal(await rows.count(),notes.length);
    await library.pick(library.group('旧约'),'旧约');
    assert.deepEqual(await noteTexts(),expected([0,1,4,5]));
    await library.pick(library.group('新约'),'新约');
    assert.deepEqual(await noteTexts(),expected([2,3,4]));
    await library.pick(library.group('摩西五经'),'摩西五经');
    assert.deepEqual(await noteTexts(),expected([0,4]));
    await library.pick(library.book('JHN'),'约翰福音');
    assert.deepEqual(await noteTexts(),expected([4]),'a secondary association counts once');
    await library.open();await grid(library,library.book('JHN'));await library.dismiss();
    await rows.first().tap();await tap('.nl-page [aria-label="编辑笔记"]');
    await tap('.nl-page .study-notes__anchor-head .study-notes__search-toggle');
    await $('.nl-page .study-notes__ref-input').fill('太初有道');await tap('.nl-page .study-notes__keyword');
    const related=directory('#note-library #vf-scopes','#note-library #vf-groups');
    await related.opener.waitFor();await related.state();await related.open();
    await grid(related);await photo('association');await related.dismiss();
    await related.pick(related.group('旧约'),'旧约');
    assert.equal(await $('#vf-list button').count(),0);
    await related.pick(related.group('四福音书'),'四福音书');
    assert.match(await $('#vf-list button strong').first().innerText(),/^约翰福音/);
    await related.pick(related.book('JHN'),'约翰福音');await related.reset();
    assert.equal(await $('#vf-input').inputValue(),'太初有道');
    await tap('#vf-close');
    assert.equal(await $('.nl-page .study-notes__ref-input').inputValue(),'太初有道');
    await tap('.nl-page .study-notes__anchor-head .study-notes__search-toggle');
    await back();await $('.nl-page .study-notes__view').waitFor();await back();
    await library.opener.waitFor();await library.state('约翰福音');
    assert.deepEqual(await noteTexts(),expected([4]));
    await library.pick(library.book('ISA'),'以赛亚书');assert.equal(await rows.count(),0);
    await library.reset();assert.equal(await rows.count(),notes.length);
    await library.pick(library.book('PSA'),'诗篇');await library.pick(library.all,'全部书卷');
    assert.equal(await rows.count(),notes.length);assert.equal(await $('#note-library select').count(),0);
    assert.deepEqual(writes,[],'navigating filters never changes an association');

    if(!android){
      await ctx.close();touch=false;ctx=await isolated(false);await boot(1280,840);
      await page.keyboard.press('Control+k');
      await $('#vf-input').fill('神');await $('#vf-force-keyword').click();
      const pc=directory('#vf-scopes','#vf-groups');
      await pc.open();await grid(pc);await press(pc.group('旧约'));
      assert.match(await $('#vf-list button strong').first().innerText(),/^创世记/);
      await pc.open();await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
      await pc.state('新约');
      assert.match(await $('#vf-list button strong').first().innerText(),/^马太福音/);
      await pc.open();await grid(pc,pc.group('新约'));
      if(shots)await $('#verse-finder').screenshot({path:path.join(shots,'pc-categories.png')});
      await pc.dismiss();await pc.state('新约');
      await pc.pick(pc.book('JHN'),'约翰福音');
      assert.match(await $('#vf-list button strong').first().innerText(),/^约翰福音/);
      await pc.reset();
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',android?'Android 模拟':'手机及 PC 网页','统一书卷目录：66 卷、两约和分类、单卷、清除、返回、首页隔离、笔记关联、换屏、随机卡组、选中状态、置顶保护、空范围恢复');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
