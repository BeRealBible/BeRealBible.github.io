'use strict';
// node test-v25-search-return-browser.cjs [asset directory | production URL]
// Real windows and the real reader; fulfill provider navigations locally.
// No personal drafts, live provider queries, cloud accounts or clipboard.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path');
const target=process.argv[2]||__dirname,evidence=process.env.SEARCH_RETURN_EVIDENCE;
const remote=/^https?:\/\//.test(target),root=remote?null:path.resolve(target);
const mime={'.html':'text/html; charset=UTF-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.ttf':'font/ttf','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
const draft='这节经文的背景是什么？\n请说明上下文。',ref='7:56';
async function fixture(){
  const server=http.createServer(async(req,res)=>{try{
    let n=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(n==='/')n='/index.html';
    if(n.startsWith('/android/')){res.writeHead(200,{'Content-Type':'application/json'});res.end('{"state":"unchanged"}');return;}
    const f=path.resolve(root,'.'+n);if(!f.startsWith(root+path.sep))throw Error();
    const b=await fs.readFile(f);res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'});res.end(b);
  }catch{res.writeHead(404);res.end();}});
  await new Promise((ok,bad)=>server.once('error',bad).listen(0,'127.0.0.1',ok));return server;
}
async function run(browser,entry,width,kind){
  const mobile=width===390,ctx=await browser.newContext({viewport:{width,height:840},hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce',serviceWorkers:'block'});
  const url=new URL(entry),calls=[],errors=[],inboxAttempts=new Set(),unsafeSiteRequests=[];
  const toInbox=req=>/\/paper_v25_submit_question\/?$/i.test(new URL(req.url()).pathname);
  ctx.on('request',req=>{if(toInbox(req))inboxAttempts.add(req);});
  try{
    await ctx.route('**/*',r=>{
      const req=r.request(),u=new URL(req.url());
      // This test is also run against Pages: abort before transmission, and
      // FAIL even for an attempted inbox call (including CORS preflight).
      if(toInbox(req)){inboxAttempts.add(req);return r.abort();}
      if(u.origin===url.origin){
        // Only public reader assets can go to the server, never a question.
        // The two external result navigations below are fixtures as before.
        let location;try{location=decodeURIComponent(u.pathname)+' '+[...u.searchParams.values()].join(' ');}catch{location=u.href;}
        if(!['GET','HEAD'].includes(req.method())||/\/(?:rest|functions)\/v1\//.test(u.pathname)||
          draft.split('\n').some(line=>location.includes(line))||u.searchParams.has('q')||u.searchParams.has('query')){
          unsafeSiteRequests.push(req.method());return r.abort();}
        return r.continue();
      }
      if(['www.google.com','metaso.cn'].includes(u.hostname)&&req.isNavigationRequest()){
        calls.push(u.hostname);return r.fulfill({contentType:'text/html',body:'<title>Fixture search result</title>'});}
      return r.abort();
    });
    const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{try{localStorage.setItem('paper:v25:first-guide:1','seen');}catch{}});
    url.searchParams.set('ref','ACT.7:56');url.searchParams.set('curl','off');
    await page.goto(url.href);await page.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:90000});
    let text;
    if(kind==='paper'){await page.evaluate(()=>document.querySelector('#fit-book').click());await page.waitForTimeout(350);
      text=page.locator('#stage .paper text[data-role=body][data-ref="7:56"]');}
    else{assert.ok(await page.evaluate(ref=>V25ScriptureWindows.open({code:'ACT',ref}),ref));
      text=page.locator('.compare-slip:not([hidden]) .compare-slip__verse[data-ref="7:56"]');await text.first().scrollIntoViewIfNeeded();}
    const xy=await text.evaluateAll(ns=>{for(const el of ns)for(const r of el.getClientRects()){
      const x=(r.left+r.right)/2,y=(r.top+r.bottom)/2;if(r.width>1&&el.contains(document.elementFromPoint(x,y)))return {x,y};}throw Error('No visible verse');});
    const cdp=mobile?await ctx.newCDPSession(page):null;
    const hold=async()=>{if(cdp){await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[xy]});
      await page.waitForTimeout(530);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
      else{await page.mouse.move(xy.x,xy.y);await page.mouse.down();await page.waitForTimeout(530);await page.mouse.up();}};
    const away=()=>page.evaluate(()=>{window.dispatchEvent(new Event('blur'));Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'));});
    const search=page.locator('.paper-selection-tools [data-search]:visible');
    await hold();await search.waitFor();await away();assert.equal(await search.count(),0,'ordinary selection still clears');
    await hold();await search.click();
    const form=page.getByRole('search',{name:'搜索所选经文'}),field=form.locator('textarea'),picker=form.locator('.paper-engine-trigger');
    const only=form.getByRole('button',{name:'仅搜索',exact:true}),share=form.getByRole('button',{name:'提交给本站并搜索',exact:true});
    const inboxMode=await only.count()===1;
    if(inboxMode){assert.ok(await share.isVisible());assert.equal(await only.getAttribute('type'),'submit');}
    else assert.equal(await share.count(),0,'never fall back to a site-submission button');
    await field.fill(draft);assert.equal(calls.length,0);
    await field.evaluate(el=>window.__returnProbe=el); // prove same live form, not just matching text
    const urlAtStart=page.url(),book=await page.locator('#stage').getAttribute('data-spread');
    async function submit(name,host,first){
      const action=inboxMode?only:form.getByRole('button',{name,exact:true});
      if(inboxMode)assert.ok((await picker.getAttribute('aria-label')).includes(host==='www.google.com'?'Google':'秘塔'));
      const promise=ctx.waitForEvent('page',{timeout:10000});
      await action.click();const result=await promise;
      await result.waitForURL(u=>u.hostname===host);await result.waitForLoadState();
      const u=new URL(result.url()),q=u.searchParams.get('q');
      assert.equal(u.protocol,'https:');assert.match(q,/使徒行传 7:56 和合本/);assert.ok(q.endsWith(draft));
      assert.equal(await result.evaluate(()=>window.opener),null);
      await result.bringToFront();await away();await result.close();await page.bringToFront();
      assert.equal(page.url(),urlAtStart);assert.equal(await page.locator('#stage').getAttribute('data-spread'),book);
      assert.ok(await form.isVisible());assert.equal(await field.inputValue(),draft);
      assert.ok(await field.evaluate(el=>el===window.__returnProbe));assert.ok(await action.isVisible());
      assert.equal(inboxAttempts.size,0,'external-only search attempted a site inbox request');
      if(first&&evidence)await page.screenshot({path:path.join(evidence,width+'-'+kind+'-return.png')});return q;
    }
    const a=await submit('Google 搜索','www.google.com',true);await picker.click();const menu=page.getByRole('menu',{name:'提问引擎'});
    assert.equal(await menu.getByRole('menuitemradio').count(),4);await menu.getByRole('menuitemradio',{name:'秘塔 AI 搜索'}).click();
    assert.deepEqual(calls,['www.google.com']);assert.equal(await submit('秘塔 AI 搜索','metaso.cn',false),a);
    await form.getByRole('button',{name:'取消',exact:true}).click();await form.waitFor({state:'detached'});
    await away();assert.equal(await form.count(),0);assert.equal(ctx.pages().length,1);assert.deepEqual(calls,['www.google.com','metaso.cn']);assert.deepEqual(errors,[]);
    await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
    assert.equal(inboxAttempts.size,0,'an inbox request was attempted during this external-search-only regression');
    assert.deepEqual(unsafeSiteRequests,[],'the public site must receive only safe, read-only asset requests');
    return {width,kind,searchMode:inboxMode?'仅搜索':'旧引擎按钮',inboxAttempts:inboxAttempts.size,actualExternalWindows:calls,retainedQuoteAndDraft:true,explicitCancel:true,androidHost:await page.evaluate(()=>!!window.PAPER_ANDROID)};
  }finally{await ctx.close();}
}
(async()=>{let server,browser;const results=[];try{
  if(evidence)await fs.mkdir(evidence,{recursive:true});
  server=remote?null:await fixture();const entry=remote?target:'http://127.0.0.1:'+server.address().port+'/';
  browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  for(const width of [1280,390])for(const kind of ['paper','float']){const r=await run(browser,entry,width,kind);results.push(r);console.log('PASS',JSON.stringify(r));}
  if(evidence)await fs.writeFile(path.join(evidence,'report.json'),JSON.stringify({target,results},null,2));
}finally{await browser?.close();server?.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
