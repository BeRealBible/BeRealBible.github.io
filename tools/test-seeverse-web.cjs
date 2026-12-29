'use strict';
// Offline browser host test. All documents and clipboard data are synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fs.realpathSync(path.join(__dirname,'..')),origin='https://berealbible.github.io';
// The read-only reader shares the project's host, NOT the account client.
// Both origins are intercepted locally; no requests leave this context.
const service='https://hynbvjhzzavlyavhymva.supabase.co';
const base=service+'/functions/v1/seeverse-article/v1';
const endpoint=base+'/7marks/',publicEndpoint=base+'/article';
const publicAddress=id=>'https://example.org/read?id='+id;
const out=path.resolve(process.argv[2]);
fs.mkdirSync(out,{recursive:true});
async function run(browser,width){
  const mobile=width<700;
  const ctx=await browser.newContext({viewport:{width,height:820},isMobile:mobile,hasTouch:mobile,
    locale:'zh-CN',reducedMotion:'reduce',serviceWorkers:'block'});
  const errors=[],outside=[],files=new Set(),requests=[],scroll=[];
  let release,releasePublic;
  const delayed=new Promise(resolve=>{release=resolve;});
  const delayedPublic=new Promise(resolve=>{releasePublic=resolve;});
  const body='<main><h1>示例讲章</h1><div class="article-content">'+
    '<nav>忽略导航</nav><script>top.badArticle=true</script><img src="https://other.invalid/x">'+
    '<p>主经文：罗马书8:1–10</p><p>第3节说。</p><p>阅读练习。'+'阅读正文。'.repeat(20)+
    '</p><aside>忽略推荐</aside></div></main>';
  await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin===service){
      if(req.method()==='OPTIONS'&&req.url()===publicEndpoint)
        return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':origin,
          'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type'}});
      requests.push({url:req.url(),method:req.method(),headers:await req.allHeaders(),body:req.postData()});
      if(req.url()===publicEndpoint){
        const address=req.postDataJSON()?.url;
        if(address===publicAddress(11))await delayedPublic;
        const data=address===publicAddress(12)?{kind:'error',code:'blocked'}:
          {kind:'html',data:body.replace('示例讲章',address===publicAddress(11)?'旧请求':'公开讲章')};
        return route.fulfill({contentType:'application/json',headers:{'Access-Control-Allow-Origin':origin},
          body:JSON.stringify(data)});
      }
      const id=u.pathname.split('/').at(-1);
      if(id==='141')await delayed;
      if(id==='142')return route.abort();
      const data=id==='143'?{kind:'error',code:'blocked'}:
        {kind:'html',data:id==='144'?'<main>短</main>':body};
      return route.fulfill({contentType:'application/json',headers:{'Access-Control-Allow-Origin':origin},
        body:JSON.stringify(data)});
    }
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
    assert.equal(await p.evaluate(()=>window.V25_ACCOUNT_CONFIG?.url),service);
    assert(await p.evaluate(()=>!!window.V25Account));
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
    const sample=await inside('#article').innerText();
    assert.match(sample,/粘贴文章网址，确认后直接阅读。也可以粘贴文章正文。/);
    assert.match(sample,/公开链接.*取文服务.*保留原文/);assert.doesNotMatch(sample,/7Marks/);
    assert.equal(await inside('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
      .then(s=>s.match(/connect-src ([^;]+)/)[1]),endpoint+' '+publicEndpoint);
    // A different path on the same service must be blocked before dispatch.
    assert(await inside('#paper').evaluate(async(el,url)=>{
      try{await fetch(url,{credentials:'omit'});return false;}catch{return true;}
    },publicEndpoint+'/extra'));
    assert.equal(requests.length,0);
    assert.equal(await reader.locator('#sv-more').isVisible(),false);
    assert(!files.has('seeverse-web-cuv.js'));
    await tap('#sv-settings');
    const info=$('#sv-preview-info'),tip=$('#sv-preview-tip'),setting=$('#sv-chapter-preview');
    assert.equal(await reader.locator('label[for=sv-chapter-preview]').innerText(),'整章或多章引用最多展示：');
    assert.deepEqual(await setting.locator('option').allTextContents(),['前 1 节','前 2 节','前 5 节','前 10 节']);
    assert.equal(await setting.inputValue(),'2');
    assert(await tip.isHidden());
    if(mobile){
      await tap(info);
    }else{
      await info.hover();assert(await tip.isVisible());
      await setting.hover();assert(await tip.isHidden());
      await info.focus();
    }
    assert(await tip.isVisible());
    assert.equal(await info.getAttribute('aria-expanded'),'true');
    assert(await $('#sv-options').evaluate(n=>n.scrollWidth<=n.clientWidth&&n.getBoundingClientRect().left>=0));
    await shot('chapter-help');
    if(mobile)await tap(info);else await p.keyboard.press('Escape');
    await tip.waitFor({state:'hidden'});assert(await setting.isVisible());
    await tap('#sv-settings');
    const manual=reader.locator('#sv-manual-paste[open]');
    await clip('https://other.invalid/article/140');await tap('#sv-paste');
    await manual.waitFor();assert.match(await manual.innerText(),/粘贴文章正文/);
    await tap(manual.locator('button'));assert.equal(await store(),null);
    const manualPaste=async value=>{
      await clip(null);await tap('#sv-paste');await manual.waitFor();
      await manual.locator('textarea').evaluate((el,text)=>{
        const data=new DataTransfer();data.setData('text/plain',text);
        el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,cancelable:true,bubbles:true}));
      },value);
    };
    await manualPaste(article);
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
    const sizes=()=>panel.evaluateAll(els=>els.map(el=>getComputedStyle(el.querySelector('.compare-slip__paragraph')).fontSize));
    const articleSize=()=>inside('#article').evaluate(el=>getComputedStyle(el).fontSize);
    const initialArticleSize=await articleSize();
    assert.deepEqual(await sizes(),['18px']);
    await tap(panel.getByRole('button',{name:'放大浮窗字号'}));
    assert.deepEqual(await sizes(),['19px']);await active('ROM.8:3');
    assert.equal(await articleSize(),initialArticleSize);
    assert.deepEqual(await panel.boundingBox(),before);
    await shot('larger');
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
    assert.deepEqual(await sizes(),['19px','19px']);
    await tap(panel.last().getByRole('button',{name:'缩小浮窗字号'}));
    assert.deepEqual(await sizes(),['18px','18px']);
    await tap(panel.last().getByRole('button',{name:'放大浮窗字号'}));
    assert.deepEqual(await sizes(),['19px','19px']);
    const drawn=await panel.locator('[data-cited]').evaluateAll(els=>els.filter(e=>
      getComputedStyle(e).textDecorationLine==='underline').map(e=>e.dataset.verseId));
    assert.deepEqual([...new Set(drawn)].sort(),['COL.1:19','COL.2:9']);
    await tap(panel.last().locator('[aria-label="关闭经文浮窗"]'));await dismiss();
    await tap('#inline-mode');await inside('.inline-verse').nth(2).waitFor({state:'attached'});
    assert.match(await inside('.inline-verse').nth(2).innerText(),/要有光/);
    assert(await inside('.inline-verse sup').first().evaluate(n=>{
      const style=getComputedStyle(n);
      return style.fontSize===getComputedStyle(n.parentElement).fontSize&&
        style.fontWeight==='600'&&style.verticalAlign==='baseline';
    }));
    await shot('inline-numbers');
    await tap('#copy-all');assert.match(await p.evaluate(()=>window.copies.at(-1)),/要有光/);
    await tap('#popup-mode');await tap(refs.nth(2));await active('GEN.1:3');
    await tap(panel.locator('[data-action=jump]'));await $('#seeverse-return').waitFor();
    await tap('#seeverse-return');await reader.waitFor();
    await tap(refs.nth(2));await active('GEN.1:3');await dismiss();
    await tap('#seeverse-close');await reader.waitFor({state:'detached'});
    // compare.js reuses this physical preview across readers. The next
    // non-SeeVerse owner must not inherit controls or the chosen font.
    assert(await p.evaluate(()=>window.V25ScriptureWindows.openPreview(
      [{code:'JHN',ref:'3:16'}],{kind:'memory',label:'背经',focus:true})));
    const memory=$('.compare-slip[data-kind=memory]:not([hidden])');
    await memory.waitFor();
    assert.equal(await memory.locator('.slip-type').count(),0);
    assert.equal(await memory.getAttribute('data-slip-font'),null);
    await tap(memory.locator('[aria-label="关闭经文浮窗"]'));
    assert.equal(await $('#verse-finder .slip-type').count(),0);
    await enter();
    await tap(refs.nth(2));await active('ROM.8:3');
    assert.deepEqual(await sizes(),['19px']);
    await tap(panel.locator('[data-action=pin]'));await $('#seeverse-return').waitFor();
    const fixed=$('.compare-slip[data-role=fixed]:not([hidden])');
    await fixed.first().waitFor();
    assert.equal(await fixed.locator('.slip-type').count(),0);
    assert.equal(await fixed.first().getAttribute('data-slip-font'),null);
    await tap('#seeverse-return');await reader.waitFor();
    assert.equal(await store(),article);
    assert.equal(await p.evaluate(()=>localStorage.getItem('seeverse:last:1:aio:mock')),'unrelated');
    assert.equal(await p.evaluate(()=>window.reads),3);
    assert.equal(requests.length,0);
    const paper=inside('#paper'),urlBox=reader.locator('#sv-url-input[open]');
    const cdp=mobile?await ctx.newCDPSession(p):null;
    async function retained(reason){
      await urlBox.waitFor({state:'detached'});
      assert.equal(await store(),article);
      assert.equal(await paper.evaluate(e=>e.style.touchAction),'');
      const b=await paper.boundingBox(),x=b.x+b.width*.65,y=b.y+b.height/2;
      if(mobile){
        const send=(type,yy)=>cdp.send('Input.dispatchTouchEvent',
          {type,touchPoints:type==='touchEnd'?[]:[{x,y:yy,id:2}]});
        await send('touchStart',y+110);
        for(let i=1;i<=11;i++){await send('touchMove',y+110-20*i);await p.waitForTimeout(20);}
        await p.waitForTimeout(90);await send('touchEnd');
      }else{await p.mouse.move(x,y);await p.mouse.wheel(0,260);}
      await p.waitForTimeout(330);
      const offset=await paper.evaluate(el=>el.scrollTop);
      assert(offset>40,'reader must scroll after '+reason);
      scroll.push({reason,offset});
      await paper.evaluate(el=>el.scrollTop=0);
    }
    for(const url of ['https://example.org/read?token=sample-key-556','https://localhost/read',
      'https://7marks.life/other/../article/140','http://7marks.life/article/140',
      'https://7marks.life/article/0140','https://7marks.life/article/1234567890']){
      await clip(url);await tap('#sv-paste');await manual.waitFor();await tap(manual.locator('button'));
    }
    await clip('正文中的 https://7marks.life/article/140 或 https://example.org/read?id=123 不应联网。');
    await tap('#sv-paste');await tap('#sv-paste-cancel');
    async function offerPublic(id,manual=false){
      const raw=(manual?'':'http://')+'example.org/read?utm_source=sample-key-556&id='+id+'#private';
      const count=requests.length;
      if(manual)await manualPaste(raw);
      else{await clip(raw);await tap('#sv-paste');}
      await urlBox.waitFor();
      assert.equal(await urlBox.locator('bdi').textContent(),publicAddress(id));
      assert.doesNotMatch(await urlBox.innerText(),/sample-key-556|private|7Marks/);
      assert.match(await urlBox.innerText(),/公开链接.*完整网址.*取文服务/);
      await $('#sv-url-accept').evaluate(el=>el.click()); // no programmatic approval
      assert.equal(requests.length,count);
    }
    await offerPublic('123'.repeat(150));
    assert(await urlBox.locator('bdi').evaluate(el=>{
      const start=el.scrollTop;el.scrollTop=el.scrollHeight;
      return el.scrollTop>start&&el.scrollWidth<=el.clientWidth+1;
    }));
    await tap(urlBox.locator('button').first());await retained('public-cancel');
    assert.equal(requests.length,0);
    await offerPublic(11);await tap('#sv-url-accept');await shot('public-pending');
    assert.equal(await store(),article);
    await tap(urlBox.locator('button').first());await retained('public-abort');
    await offerPublic(12);await tap('#sv-url-accept');await retained('public-error');
    assert.equal(requests.length,2);
    async function offer(id,manual=false){
      const value='https://'+(manual?'www.':'')+'7marks.life/article/'+id+'?token=sample-key-556#private';
      const n=requests.length;
      if(manual)await manualPaste(value);
      else{await clip(value);await tap('#sv-paste');}
      await urlBox.waitFor();
      assert.equal(await urlBox.locator('bdi').innerText(),'https://www.7marks.life/article/'+id);
      assert.doesNotMatch(await urlBox.innerText(),/sample-key-556|private/);
      await $('#sv-url-accept').evaluate(el=>el.click()); // untrusted
      assert.equal(requests.length,n);
    }
    await offer(140);await shot('url-confirm');
    await tap(urlBox.locator('button').first());await retained('cancel');
    assert.equal(requests.length,2);
    await offer(141);await tap('#sv-url-accept');assert.equal(await store(),article);
    await shot('url-pending');await tap(urlBox.locator('button').first());release();
    await retained('abort');
    for(const id of [142,143,144]){
      await offer(id);await tap('#sv-url-accept');await retained('failure-'+id);
    }
    await offer(140,true);await tap('#sv-url-accept');await urlBox.waitFor({state:'detached'});
    assert.match(await store(),/^# 示例讲章[\s\S]*阅读正文/);
    assert.doesNotMatch(await store(),/忽略|badArticle|other.invalid/);
    assert.equal(await p.evaluate(()=>window.badArticle),undefined);
    await shot('url-success');await tap(refs.nth(1));await active('ROM.8:3');await dismiss();
    await offerPublic(123,true);await shot('public-confirm');
    await clip('这不是确认时预览的网址。');
    await tap('#sv-url-accept');await urlBox.waitFor({state:'detached'});
    assert.match(await store(),/^# 公开讲章[\s\S]*阅读正文/);
    releasePublic();await p.waitForTimeout(300);
    assert.match(await store(),/^# 公开讲章/,'an older cancelled request cannot replace this article');
    await shot('public-success');await tap(refs.nth(1));await active('ROM.8:3');await dismiss();
    assert.deepEqual(requests.map(r=>r.url),[publicEndpoint,publicEndpoint,
      ...[141,142,143,144,140].map(id=>endpoint+id),publicEndpoint]);
    const submitted=[];
    for(const request of requests){
      if(request.url===publicEndpoint){
        assert.equal(request.method,'POST');assert.match(request.headers['content-type'],/^application\/json/);
        submitted.push(JSON.parse(request.body));
      }else{assert.equal(request.method,'GET');assert.equal(request.body,null);}
      assert.equal(request.headers.origin,origin);
      for(const h of ['referer','cookie','authorization','apikey','x-client-info'])assert(!request.headers[h]);
    }
    assert.deepEqual(submitted,[11,12,123].map(id=>({url:publicAddress(id)})));
    await tap('#clear');await tap('#sv-clear-accept');
    const empty=await inside('#article').innerText();
    assert.match(empty,/文章网址或正文/);assert.doesNotMatch(empty,/7Marks/);
    assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
    fs.writeFileSync(path.join(out,width+'-results.json'),JSON.stringify({width,scroll,errors,outside,
      requests:requests.map(({url,method})=>({url,method}))},null,2));
    console.log('PASS',width,'consent, GET id / POST approved URL, manual, scroll recovery; context, pair, inline, copy, jump, scoped font and pin');
  }catch(e){await shot('failure');console.error({outside,errors,files:[...files].filter(n=>n.startsWith('seeverse-web'))});throw e;}
  finally{release();releasePublic();await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  try{for(const w of [360,1200])await run(browser,w);}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
