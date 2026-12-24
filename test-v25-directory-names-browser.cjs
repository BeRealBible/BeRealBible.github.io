'use strict';
// node test-v25-directory-names-browser.cjs <web or merged Android root> <evidence directory>
// Local assets and synthetic choices only. No server, service account or browser profile.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fs.realpathSync(process.argv[2]),out=path.resolve(process.argv[3]),origin='http://127.0.0.1:37512';
const android=fs.existsSync(path.join(root,'v25/memory-fold.js')),key='paper:v25:directory-names:1';
const profiles=[[320,690,true],[844,390,true]];
if(!android)profiles.push([1280,840,false],[520,570,false]);
fs.mkdirSync(out,{recursive:true});

async function run(browser,[width,height,touch]){
  const tag=(android?'android':touch?'phone':'pc')+'-'+width,errors=[];
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,
    serviceWorkers:'block',locale:'zh-CN',reducedMotion:'reduce'});
  await ctx.addInitScript(()=>localStorage.setItem('paper:v25:first-guide:1','seen'));
  await ctx.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url());
    if(req.method()!=='GET'||u.origin!==origin){errors.push('nonlocal request');return route.abort();}
    if(u.pathname.startsWith('/android/'))return route.fulfill({json:{state:'unavailable'}});
    if(u.pathname==='/v25/account-config.js')return route.fulfill({contentType:'text/javascript',body:'window.V25_ACCOUNT_CONFIG={};'});
    const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
    if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.realpathSync(f).startsWith(root+path.sep)||!fs.statSync(f).isFile())
      return route.fulfill({status:404,body:''});
    return route.fulfill({path:f});
  });
  await ctx.routeWebSocket('**/*',ws=>{errors.push('socket');ws.close();});
  const page=await ctx.newPage(),$=s=>page.locator(s),grid=$('#v25-book-directory-groups'),input=$('#vf-input');
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(7000);
  const act=el=>touch?el.tap():el.click(),shot=label=>page.screenshot({path:path.join(out,tag+'-'+label+'.png')});
  const show=async()=>{
    await page.goto(origin+'/?curl=off&ref=GEN.4:1',{waitUntil:'domcontentloaded',timeout:45000});
    await page.waitForSelector('html:is([data-rule-layout=ready],[data-rule-layout=unavailable])',{state:'attached',timeout:45000});
    assert.equal(await $('html').getAttribute('data-rule-layout'),'ready',JSON.stringify(errors));
    await page.evaluate(()=>PaperImmersion.showChrome());
    await act(page.getByRole('button',{name:'目录与搜索',exact:true}));await grid.waitFor();
    assert.ok(await page.locator(touch?'html[data-phone-finder]':'html[data-pc-finder]').count());
    assert.ok(await input.evaluate(el=>el===document.activeElement));
  };
  const pose=()=>$('#stage').evaluate(el=>[...['spread','book','x','y','scale'].map(k=>el.dataset[k]),
    PAPER_READER_STORAGE.getItem('paper-bible-v25-compare-trails-v1')]);
  const check=async kind=>{
    assert.deepEqual(await $('#vf-form [data-book-names-choice]:visible').allInnerTexts(),['简称','全称']);
    assert.equal(await $('#vf-form [data-book-names-choice][aria-pressed=true]').getAttribute('data-book-names-choice'),kind);
    const info=await grid.evaluate((list,kind)=>{
      const scroll=list.parentElement,books=[...list.querySelectorAll('button[data-book]')],source=V25OriginalData.books;
      const tops=books.map(b=>b.getBoundingClientRect().top),columns=tops.filter(y=>y===tops[0]).length;
      const bad=books.filter((b,i)=>{
        const name=b.querySelector('.v25-book-directory__name'),range=document.createRange();
        range.selectNodeContents(name);
        const r=b.getBoundingClientRect(),s=range.getBoundingClientRect(),book=source[i];
        return b.dataset.book!==book.code||b.getAttribute('aria-label')!==book.name||
          name.innerText.replace(/\s/g,'')!==(kind==='full'?book.name:book.short)||
          !s.width||s.left<r.left-1||s.right>r.right+1||s.top<r.top-1||s.bottom>r.bottom+1;
      });
      return {bad:bad.map(b=>b.dataset.book),books:books.length,columns,rows:new Set(tops).size,
        scroll:scroll.scrollHeight>scroll.clientHeight+1,wide:scroll.scrollWidth>scroll.clientWidth+1,
        current:books.filter(b=>b.getAttribute('aria-current')==='true').map(b=>b.dataset.book)};
    },kind);
    const n=kind==='full'?3:6;
    const {scroll,...metrics}=info;
    if(kind==='full')assert.ok(scroll,'all titles remain reachable in a scrollable panel');
    assert.deepEqual(metrics,{bad:[],books:66,columns:n,rows:66/n,wide:false,current:['GEN']});
  };
  try{
    await show();const initial=await pose(),target=await grid.locator('[data-book="2KI"]').elementHandle();
    await shot('short');await check('short');
    await act($('[data-book-names-choice=full]'));await check('full');await shot('full');
    await input.fill('  ');await input.evaluate(el=>el.setSelectionRange(1,1));
    await act($('[data-book-names-choice=short]'));await check('short');
    await act($('[data-book-names-choice=full]'));await check('full');
    assert.deepEqual(await input.evaluate(el=>[el.value,document.activeElement===el,el.selectionStart,el.selectionEnd]),['  ',true,1,1]);
    assert.ok(await target.evaluate(el=>el.isConnected));
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),'full');
    await input.fill('约3:16');assert.equal(await $('.v25-book-names:visible').count(),0);
    await input.fill('');await check('full');assert.deepEqual(await pose(),initial);
    await act(page.getByRole('button',{name:'关闭目录与搜索',exact:true}));await grid.waitFor({state:'hidden'});
    await show();await check('full');const before=await pose();
    if(!touch){
      await page.keyboard.press('ArrowDown');
      assert.equal(await page.evaluate(()=>document.activeElement.dataset.book),'GEN');
      await page.keyboard.press('ArrowDown');
      assert.equal(await page.evaluate(()=>document.activeElement.dataset.book),'NUM');
      for(const keyName of ['ArrowRight','ArrowRight','ArrowDown','ArrowDown'])await page.keyboard.press(keyName);
      assert.equal(await page.evaluate(()=>document.activeElement.dataset.book),'2KI');
      await page.keyboard.press('Enter');
    }else await act(grid.locator('[data-book="2KI"]'));
    const sheet=$('.edge-chapters:not([hidden])');await sheet.waitFor();
    assert.equal(await sheet.locator('.edge-chapters__title').innerText(),'列王纪下');
    assert.equal(await sheet.locator('.edge-chapters__book[aria-pressed=true]').evaluate(b=>V25OriginalData.books[b.dataset.book].code),'2KI');
    assert.ok(!await grid.isVisible());
    const after=await pose();assert.deepEqual(after.slice(0,2),before.slice(0,2));assert.equal(after.at(-1),before.at(-1));
    assert.deepEqual(errors,[]);
    console.log('PASS',tag,'short 6×11; full 3×22; 66 names; retained input, buttons and reload; exact shared cut; unchanged history');
  }catch(e){await shot('failure').catch(()=>{});throw e;}finally{await ctx.close();}
}

async function options(browser){
  // A label-aware caller may render a count without changing menu identity;
  // a plain caller (e.g. note type) still sees just the text.
  const page=await browser.newPage({serviceWorkers:'block'});
  try{
    await page.setContent('<section><div id="bar"></div><button id="label"></button><button id="kind"></button><div id="panel"></div></section>');
    await page.addScriptTag({path:path.join(root,'v25/book-filter.js')});
    const result=await page.evaluate(()=>{
      window.V25OverlayBack={register(){}};
      window.V25OriginalData={books:[]};
      const button=id=>document.getElementById(id),panel=button('panel'),events=[];
      const picker=V25BookFilter.mount({bar:button('bar'),panel,parent:panel.parentElement});
      const options=[['all','全部标签',3],['test','#合成',2],['none','无标签',0]];
      for(const kind of ['label','kind']){
        picker.menu({button:button(kind),label:kind,options,value:()=>'all',onChange:id=>events.push(id),
          render:kind==='kind'?undefined:(item,[,text,n])=>{
            const count=document.createElement('small');count.textContent=n+' 篇';item.append(text,count);
          }});
        button(kind).click();events.push([...panel.querySelectorAll('button')].map(el=>el.textContent));
        panel.querySelector('[data-value="test"]').click();events.push(panel.hidden);
      }
      return events;
    });
    assert.deepEqual(result,[['全部标签3 篇','#合成2 篇','无标签0 篇'],'test',true,['全部标签','#合成','无标签'],'test',true]);
    console.log('PASS optional label counts, zero, unmodified ids and default plain items');
  }finally{await page.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE,args:['--disable-background-networking']});
  try{
    for(const profile of [...profiles,null]){
      try{if(profile)await run(browser,profile);else await options(browser);}
      catch(error){console.error(profile,error);process.exitCode=1;}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
