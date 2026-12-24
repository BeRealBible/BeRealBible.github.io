'use strict';
// node test-v25-search-return-browser.cjs [asset directory | production URL]
// Real windows and the real reader. Mock all RPCs and search-result pages,
// including in production mode. Only same-origin static assets may go out.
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
  const url=new URL(entry),calls=[],errors=[],inbox=[],unsafeSiteRequests=[];
  const official=url.origin==='https://berealbible.github.io',rpc='https://hynbvjhzzavlyavhymva.supabase.co/rest/v1/rpc/paper_v25_submit_question';
  const cors={'access-control-allow-origin':url.origin,'access-control-allow-methods':'POST,OPTIONS','access-control-allow-headers':'apikey,content-type'};
  try{
    await ctx.route('**/*',r=>{
      const req=r.request(),u=new URL(req.url());
      // Do not continue, fetch, or forward ANY RPC/preflight to the real server.
      if(u.href===rpc){
        if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
        if(req.method()!=='POST'){unsafeSiteRequests.push('unexpected RPC method');return r.abort();}
        inbox.push(req.postDataJSON());return r.fulfill({status:204,headers:cors});
      }
      if(u.origin===url.origin){
        if(!remote&&req.method()==='GET'&&!u.search&&
           ['/android/status-bar/visible','/android/status-bar/hidden','/android/qap-cache','/android/qap-refresh'].includes(u.pathname))
          return r.fulfill({json:{state:'unchanged'}});
        // Only public reader assets can go to the server, never a question.
        // The two external result navigations below are fixtures as before.
        let location;try{location=decodeURIComponent(u.pathname)+' '+[...u.searchParams.values()].join(' ');}catch{location=u.href;}
        if(!['GET','HEAD'].includes(req.method())||/\/(?:rest|functions|auth)\/v1\//.test(u.pathname)||
          !(u.pathname===url.pathname||/\.(?:html?|js|css|json|woff2?|ttf|svg|webp|png|jpe?g|ico|bin|wasm|gz)$/i.test(u.pathname))||
          draft.split('\n').some(line=>location.includes(line))||u.searchParams.has('q')||u.searchParams.has('query')){
          unsafeSiteRequests.push(req.method());return r.abort();}
        return r.continue();
      }
      if(['www.google.com','metaso.cn'].includes(u.hostname)&&req.isNavigationRequest()&&req.method()==='GET'){
        calls.push(u.hostname);return r.fulfill({contentType:'text/html',body:'<title>Fixture search result</title>'});}
      unsafeSiteRequests.push('unexpected network destination or method');return r.abort();
    });
    const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{try{localStorage.setItem('paper:v25:first-guide:1','seen');}catch{}});
    if(kind==='footnote')url.searchParams.set('pdf','958');
    else url.searchParams.set('ref','ACT.7:56');
    url.searchParams.set('curl','off');
    await page.goto(url.href);await page.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:90000});
    let text;
    if(kind==='paper'){await page.evaluate(()=>document.querySelector('#fit-book').click());await page.waitForTimeout(350);
      text=page.locator('#stage .paper text[data-role=body][data-ref="7:56"]');}
    else if(kind==='footnote'){
      await page.evaluate(()=>document.querySelector('#fit-book').click());await page.waitForTimeout(350);
      const cue=page.locator('[data-note-page="958"][data-note-ordinal="1"]').first();
      await cue.click();await page.locator('#v25-citation-choice button').nth(1).click();
      text=page.locator('#v25-scripture-preview .compare-slip__verse[data-cited]');
      await text.first().scrollIntoViewIfNeeded();
    }
    else if(kind==='citation'||kind==='lookup'){
      if(kind==='citation')assert.ok(await page.evaluate(ref=>V25ScriptureWindows.openCitation(
        {locations:[{code:'ACT',ref}]},{anchor:document.querySelector('#right-paper')}),ref));
      else{
        await page.keyboard.press('Control+k');await page.locator('#vf-input').fill('徒7:56');
        await page.locator('#vf-context [data-ref="7:56"]').click();
      }
      const preview=kind==='lookup'?'.compare-slip[data-kind="search"]:not([hidden])':'#v25-scripture-preview';
      text=page.locator(preview+' .compare-slip__verse[data-ref="7:56"]');
      await text.first().scrollIntoViewIfNeeded();
    }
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
    await hold();await (mobile?search.tap():search.click());
    const form=page.getByRole('search',{name:'搜索所选经文'}),field=form.locator('textarea'),picker=form.locator('.paper-engine-trigger');
    assert.equal(await form.locator('.paper-search-actions button').count(),3,'only one action, cancel and engine menu');
    assert.equal(await form.locator('.paper-engine-split button[type=submit]').count(),1);
    const uniqueCaution=async()=>{
      assert.equal((await form.locator('label').innerText()).trim(),'想问这段经文什么？','the input label must have no extra caption');
      assert.equal(await form.locator('.paper-search-caption-note').count(),0);
      assert.equal(await form.locator('.paper-search-caution').innerText(),'AI搜索引擎的回答可能偏向广义福音派观点，并有可能出现错误，请谨慎参考。');
      assert.deepEqual(await form.locator('small:visible').allInnerTexts(),['AI搜索引擎的回答可能偏向广义福音派观点，并有可能出现错误，请谨慎参考。'],'exactly one ordinary always-visible explanation');
      assert.doesNotMatch(await form.innerText(),/提交给本站|仅搜索|完整问题将保存|本站保存问题原文|发给|发送给|请勿填写姓名/);
    };
    await uniqueCaution();
    if(mobile&&await page.locator('html[data-phone-finder]').count()){
      const actionHeight=await form.locator('.paper-engine-split').evaluate(el=>el.getBoundingClientRect().height);
      assert.ok(actionHeight>=34&&actionHeight<=38,'compact split action, got '+actionHeight);
      assert.ok(await field.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=16));
    }
    const inboxMode=(await form.getAttribute('data-question-inbox'))!==null;
    if(official)assert.ok(inboxMode,'public root must use the single-action inbox, not a legacy or disabled fallback');
    await field.fill(draft);assert.equal(calls.length,0);assert.equal(inbox.length,0);
    await field.evaluate(el=>window.__returnProbe=el); // prove same live form, not just matching text
    const urlAtStart=page.url(),book=await page.locator('#stage').getAttribute('data-spread');
    async function submit(name,host,first){
      const action=form.getByRole('button',{name,exact:true});
      if(inboxMode)assert.ok((await picker.getAttribute('aria-label')).includes(host==='www.google.com'?'Google':'秘塔'));
      const promise=ctx.waitForEvent('page',{timeout:6000}).catch(()=>null);
      await (mobile?action.tap():action.click());const result=await promise;
      assert.ok(result,kind+' '+width+' 搜索未打开窗口，提问框仍在：'+await form.isVisible());
      await result.waitForURL(u=>u.hostname===host);await result.waitForLoadState();
      const u=new URL(result.url()),q=u.searchParams.get('q');
      assert.equal(u.protocol,'https:');assert.match(q,kind==='footnote'?/利未记 .*和合本/:/使徒行传 7:56 和合本/);assert.ok(q.endsWith(draft));
      assert.equal(await result.evaluate(()=>window.opener),null);
      await result.bringToFront();await away();await result.close();await page.bringToFront();
      assert.equal(page.url(),urlAtStart);assert.equal(await page.locator('#stage').getAttribute('data-spread'),book);
      assert.ok(await form.isVisible());assert.equal(await field.inputValue(),draft);
      assert.ok(await field.evaluate(el=>el===window.__returnProbe));assert.ok(await action.isVisible());
      if(inboxMode){assert.equal(inbox.length,1);assert.deepEqual(Object.keys(inbox[0]).sort(),['question_text','submission_id']);assert.equal(inbox[0].question_text,draft);}
      else assert.equal(inbox.length,0);
      if(first&&evidence)await page.screenshot({path:path.join(evidence,width+'-'+kind+'-return.png')});return q;
    }
    const a=await submit('秘塔 AI 搜索','metaso.cn',true);await picker.click();const menu=page.getByRole('menu',{name:'提问引擎'});
    assert.equal(await menu.getByRole('menuitemradio').count(),4);await menu.getByRole('menuitemradio',{name:'Google'}).click();
    await uniqueCaution();assert.deepEqual(calls,['metaso.cn']);assert.equal(await submit('Google 搜索','www.google.com',false),a);
    await form.getByRole('button',{name:'取消',exact:true}).click();await form.waitFor({state:'detached'});
    await away();assert.equal(await form.count(),0);assert.equal(ctx.pages().length,1);assert.deepEqual(calls,['metaso.cn','www.google.com']);assert.deepEqual(errors,[]);
    await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
    assert.equal(inbox.length,inboxMode?1:0,'changing engine with the unchanged question must not duplicate the submission');
    assert.deepEqual(unsafeSiteRequests,[],'the public site must receive only safe, read-only asset requests');
    return {width,kind,searchMode:inboxMode?'原引擎单按钮+私有收件':'原引擎单按钮',locallyInterceptedPosts:inbox.length,actualExternalWindows:calls,retainedQuoteAndDraft:true,explicitCancel:true,androidHost:await page.evaluate(()=>!!window.PAPER_ANDROID)};
  }finally{await ctx.close();}
}
(async()=>{let server,browser;const results=[];try{
  if(evidence)await fs.mkdir(evidence,{recursive:true});
  server=remote?null:await fixture();const entry=remote?target:'http://127.0.0.1:'+server.address().port+'/';
  browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  for(const width of [1280,390])for(const kind of ['citation','footnote','lookup','float','paper']){
    if(process.env.SEARCH_CASE && kind!==process.env.SEARCH_CASE)continue;
    const r=await run(browser,entry,width,kind);results.push(r);console.log('PASS',JSON.stringify(r));}
  if(evidence)await fs.writeFile(path.join(evidence,'report.json'),JSON.stringify({target,results},null,2));
}finally{await browser?.close();server?.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
