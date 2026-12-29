'use strict';
// Offline browser host test. All documents and clipboard data are synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fs.realpathSync(path.join(__dirname,'..')),origin='https://reader.test';
const out=path.resolve(process.argv[2]);
fs.mkdirSync(out,{recursive:true});
async function run(browser,width){
  const mobile=width<700;
  const ctx=await browser.newContext({viewport:{width,height:820},isMobile:mobile,hasTouch:mobile,
    locale:'zh-CN',reducedMotion:'reduce',serviceWorkers:'block'});
  const errors=[],outside=[],files=new Set();
  await ctx.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==origin||req.method()!=='GET'||req.url().includes('sample-key-556')){
      outside.push(u.origin+u.pathname);return route.abort();
    }
    const item=decodeURIComponent(u.pathname.slice(1))||'index.html';
    const file=path.resolve(root,item);
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.realpathSync(file).startsWith(root+path.sep))
      return route.fulfill({status:404,body:''});
    files.add(item);
    return route.fulfill({path:file});
  });
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  const p=await ctx.newPage(),$=s=>p.locator(s),inside=s=>p.frameLocator('#seeverse-frame').locator(s);
  const refs=inside('#article .ref'),reader=$('#seeverse-reader[open]'),picker=$('#sv-context-picker[open]');
  const panel=reader.locator('.compare-slip[data-kind=seeverse]:not([hidden])');
  const tap=async s=>{const b=typeof s==='string'?$(s):s;if(mobile)await b.tap();else await b.click();await p.waitForTimeout(240);};
  const shot=name=>p.screenshot({path:path.join(out,width+'-'+name+'.png')});
  const store=()=>p.evaluate(()=>localStorage.getItem('seeverse:last:1:aio:guest'));
  const clip=text=>p.evaluate(t=>window.clip=t,text);
  const article='主经文：罗马书8:1–10\n\n另参约翰福音3:16。\n\n第3节说。第3节又说。\n\n在本章（8:4）。\n\n西 1:19、2:9。\n\n'+'sample-key-556 阅读文字。\n\n'.repeat(40);
  p.on('pageerror',err=>{errors.push(err.message);console.error(err.message);});
  p.setDefaultTimeout(12500);
  try{
    await p.addInitScript(()=>{
      if(top===self&&location.origin!=='null'){
        localStorage.setItem('paper:v25:first-guide:1','seen');
        localStorage.setItem('seeverse:last:1:aio:mock','unrelated');
        window.reads=0;window.clip=null;window.copies=[];
      }
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        async readText(){top.reads++;if(top.clip===null)throw Error('denied');return top.clip;},
        async writeText(text){top.copies.push(text);},
        async write(items){top.copies.push(await (await items[0].getType('text/plain')).text());}
      }});
    });
    await p.goto(origin+'/?curl=off&ref=GEN.3:6',{waitUntil:'domcontentloaded'});
    await $('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:90000});
    assert.equal(await p.evaluate(()=>window.PAPER_ANDROID===true),false);
    const enter=async()=>{
      await p.evaluate(()=>PaperImmersion.showChrome());await p.waitForTimeout(300);
      await tap('.rh-more');await shot('menu');
      await tap('#memory-more [aria-controls=seeverse-reader]');
      await reader.waitFor();
      await reader.locator('.mw-nav:not([inert])').waitFor();
    };
    assert.deepEqual([...files].filter(n=>n.startsWith('seeverse-web-')),[]);
    await enter();await shot('sample');
    assert.equal(await p.evaluate(()=>window.reads),0);
    assert.equal(await refs.count(),5);
    assert.match(await inside('#article').innerText(),/复制文章正文/);
    assert.equal(await reader.locator('#sv-more').isVisible(),false);
    assert(!files.has('seeverse-web-cuv.js'));
    const manual=reader.locator('#sv-manual-paste[open]');
    await clip('https://www.7marks.life/article/140');await tap('#sv-paste');
    await manual.waitFor();assert.match(await manual.innerText(),/粘贴文章正文/);
    await tap(manual.locator('button'));assert.equal(await store(),null);
    await clip(null);await tap('#sv-paste');await manual.waitFor();
    await manual.locator('textarea').evaluate((el,text)=>{
      const data=new DataTransfer();data.setData('text/plain',text);
      el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,cancelable:true,bubbles:true}));
    },article);
    await tap('#sv-paste-accept');assert.equal(await store(),article);
    await clip('取消不替换');await tap('#sv-paste');await tap('#sv-paste-cancel');
    assert.equal(await store(),article);assert.equal(await inside('#paper').evaluate(e=>e.style.touchAction),'');
    const title=panel.locator('.compare-slip__title[data-switch-location]');
    const active=async id=>{
      await panel.waitFor();assert.equal(await picker.count(),0);
      const cited=panel.locator('[data-cited]');
      assert.deepEqual(await cited.evaluateAll(es=>es.map(e=>e.dataset.verseId)),[id]);
      assert.equal(await cited.first().evaluate(e=>getComputedStyle(e).textDecorationLine),'underline');
    };
    await tap(refs.nth(2));await active('ROM.8:3');await shot('verse');
    const before=await panel.boundingBox();
    await tap(title);await picker.waitFor();await shot('recommend');
    await tap('#sv-context-cancel');await active('ROM.8:3');await tap(title);
    await tap('#sv-context-options [data-book="42"][data-ch="3"]');await active('JHN.3:3');
    await tap(title);await tap('#sv-context-books [data-book="0"]');await shot('books');
    await tap('#sv-context-chapters [data-ch="1"]');await active('GEN.1:3');
    assert.deepEqual(await panel.boundingBox(),before);
    assert.match(await refs.nth(3).getAttribute('aria-label'),/罗马书 8:3/);
    const dismiss=()=>tap(panel.locator('[aria-label="关闭经文浮窗"]'));
    await dismiss();await tap(refs.nth(4));await tap(title);
    assert(await $('#sv-context-books [data-book="61"]').isDisabled());
    await tap('#sv-context-books [data-book="0"]');await active('GEN.8:4');await dismiss();
    await tap(refs.nth(5));await tap(refs.nth(6));await shot('pair');
    assert.equal(await panel.count(),2);
    const drawn=await panel.locator('[data-cited]').evaluateAll(els=>els.filter(e=>
      getComputedStyle(e).textDecorationLine==='underline').map(e=>e.dataset.verseId));
    assert.deepEqual([...new Set(drawn)].sort(),['COL.1:19','COL.2:9']);
    await tap(panel.last().locator('[aria-label="关闭经文浮窗"]'));await dismiss();
    await tap('#inline-mode');await inside('.inline-verse').nth(2).waitFor({state:'attached'});
    assert.match(await inside('.inline-verse').nth(2).innerText(),/要有光/);
    await tap('#copy-all');assert.match(await p.evaluate(()=>window.copies.at(-1)),/要有光/);
    await tap('#popup-mode');await tap(refs.nth(2));await active('GEN.1:3');
    await tap(panel.locator('[data-action=jump]'));await $('#seeverse-return').waitFor();
    await tap('#seeverse-return');await reader.waitFor();
    await tap(refs.nth(2));await active('GEN.1:3');await dismiss();
    await tap('#seeverse-close');await reader.waitFor({state:'detached'});
    await enter();
    await tap(refs.nth(2));await active('ROM.8:3');await dismiss();
    assert.equal(await store(),article);
    assert.equal(await p.evaluate(()=>localStorage.getItem('seeverse:last:1:aio:mock')),'unrelated');
    assert.equal(await p.evaluate(()=>window.reads),3);
    await tap('#clear');await tap('#sv-clear-accept');
    const empty=await inside('#article').innerText();
    assert.match(empty,/正文/);assert.doesNotMatch(empty,/网址|链接/);
    assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
    console.log('PASS',width,'no automatic paste; URL guard; context, pair, inline, copy, jump and return');
  }catch(e){await shot('failure');console.error({outside,errors,files:[...files].filter(n=>n.startsWith('seeverse-web'))});throw e;}
  finally{await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  try{for(const w of [360,1200])await run(browser,w);}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
