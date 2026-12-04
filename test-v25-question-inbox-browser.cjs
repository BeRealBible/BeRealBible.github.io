'use strict';
// No live mode: all origins, including the apparent Pages/RPC/result URLs,
// are served from this checkout or by mocks. Chrome is offline as a second
// independent barrier. Never use a person's browser, credentials, or drafts.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const site='https://berealbible.github.io',api='https://hynbvjhzzavlyavhymva.supabase.co',rpc=api+'/rest/v1/rpc/paper_v25_submit_question';
const key='sb_publishable_offline_inbox_fixture_only',selectors={form:'form.paper-search-form',slip:'.compare-slip[data-citation="ACT.7:56"]:not([hidden])'};
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.ttf':'font/ttf','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png'};
const draft='  仅作测试：这里的「光」指什么？\n\n  请对照前文，逐字保留。🌱  ',second='  合成重试！\n这一行也须原样保留。  ',denied='合成拒绝：此条应未保存。';
const hostnames=['www.google.com','metaso.cn','chat.baidu.com','so.qq.com'],uuid=/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
async function eventually(predicate,label){for(let i=0;i<120;i++){if(await predicate())return;await new Promise(r=>setTimeout(r,25));}throw Error(label);}
async function run(browser,mobile,enabled=true,signed=false){
  const ctx=await browser.newContext({offline:true,serviceWorkers:'block',viewport:{width:mobile?390:1280,height:850},hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'});
  const posts=[],providers=[],external=[],unsafe=[],rows=new Map(),errors=[];
  const cookie='SYNTHETIC_ID_NEVER_SEND',trail='SYNTHETIC_READING_TRAIL_NEVER_SEND';
  const person={id:'b9d37357-0000-4000-8000-000000000055',email:'fixture-reader@example.test',access:'SYNTHETIC_SIGNED_IN_ACCESS',refresh:'SYNTHETIC_REFRESH',expiry:Date.now()/1000+3600};
  let hold,release,loseResponse=false,deny=false;const gates=()=>{hold=new Promise(r=>release=r);};
  const cors={'access-control-allow-origin':site,'access-control-allow-methods':'POST,OPTIONS','access-control-allow-headers':'apikey,authorization,content-type,prefer'};
  try{
    await ctx.addCookies([{name:'fixture_user',value:cookie,url:api,sameSite:'None',secure:true}]);
    await ctx.addInitScript(({site,api,trail,person,signed})=>{if(location.origin===site){
      localStorage.setItem('paper:v25:first-guide:1','seen');localStorage.setItem('fixture:reading-trail',trail);
      if(signed)localStorage.setItem('paper:v25:account:remembered:'+new URL(api).hostname,JSON.stringify({session:person,enabled:false,epoch:'af751641-0000-4000-8000-000000000099'}));
    }}, {site,api,trail,person,signed});
    // There is intentionally NO route.continue/fallback/fetch anywhere.
    await ctx.route('**/*',async route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.href===rpc){
        if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
        const post={body:req.postDataJSON(),headers:await req.allHeaders(),method:req.method(),url:req.url()};
        posts.push(post);const gate=hold;if(gate)await gate;
        if(deny){deny=false;return route.fulfill({status:403,headers:cors,contentType:'application/json',body:'{"error":"fixture denied"}'});}
        // Model an idempotent server including a server-side commit whose
        // response is lost on the return trip: retry must use the same id.
        if(!rows.has(post.body.submission_id))rows.set(post.body.submission_id,post.body.question_text);
        if(loseResponse){loseResponse=false;return route.abort('failed');}
        return route.fulfill({status:204,headers:cors});
      }
      if(hostnames.includes(u.hostname)&&req.isNavigationRequest()&&req.method()==='GET'){
        providers.push(u);return route.fulfill({status:200,contentType:'text/html',body:'<title>Offline synthetic search result</title>'});
      }
      const rest=u.pathname+' '+[...u.searchParams.values()].join(' ')+' '+(req.postData()||'');
      if(['仅作测试','合成重试','合成拒绝',trail,cookie].some(marker=>rest.includes(marker)))unsafe.push(['unexpected data sink',req.method()]);
      // Normal read-only test-account calls are separate from the inbox.
      if(signed&&u.origin===api&&['/auth/v1/user','/rest/v1/rpc/paper_v25_note_list'].includes(u.pathname)){
        if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
        const body=u.pathname==='/auth/v1/user'&&req.method()==='GET'?{id:person.id,email:person.email,user_metadata:{}}:
          u.pathname.endsWith('note_list')&&req.method()==='POST'&&req.postData()==='{}'?[]:null;
        if(body!==null)return route.fulfill({headers:cors,json:body});
      }
      if(u.origin!==site){external.push([u.origin+u.pathname,req.method()]);return route.abort();}
      if(req.method()!=='GET'){unsafe.push([u.pathname,req.method()]);return route.abort();}
      if(u.pathname==='/v25/account-config.js')return route.fulfill({contentType:mime['.js'],body:'window.V25_ACCOUNT_CONFIG=Object.freeze('+JSON.stringify({url:api,publishableKey:key,notesOrigin:site,pagesIsolationVerified:true})+');'});
      const file=path.resolve(__dirname,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
      if(!file.startsWith(__dirname+path.sep))return route.abort();
      try{let body=await fs.readFile(file);
        if(u.pathname==='/'||u.pathname==='/index.html'){
          const s=body.toString('utf8'),pattern=/<script\b(?=[^>]*\bid=["']paper-question-inbox["'])[^>]*>/i;
          assert.match(s,pattern,'real production HTML must declare the inbox module');
          const tag=s.match(pattern)[0];assert.match(tag,/\bdata-enabled=["'](?:true|false)["']/);
          body=Buffer.from(s.replace(pattern,tag.replace(/\bdata-enabled=["'](?:true|false)["']/,'data-enabled="'+enabled+'"')));
        }
        return route.fulfill({contentType:mime[path.extname(file)]||'application/octet-stream',body});
      }catch(err){if(err.code==='ENOENT')return route.fulfill({status:404,body:'Missing fixture resource'});throw err;}
    });
    const pg=await ctx.newPage();pg.on('pageerror',e=>errors.push(e.message));
    await pg.goto(site+'/?ref=ACT.7:56&curl=off');await pg.locator('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:90000});
    const form=pg.locator(selectors.form+':visible'),field=form.locator('textarea'),action=form.locator('.paper-engine-split button[type=submit]');
    const picker=form.locator('.paper-engine-trigger');
    async function open(){
      let source;
      if(mobile){if(!await pg.locator(selectors.slip).count())assert.ok(await pg.evaluate(()=>V25ScriptureWindows.open({code:'ACT',ref:'7:56'})));
        const slip=pg.locator(selectors.slip);await slip.locator('.compare-slip__scroll').press('Shift+Space');source=slip;
      }else{await pg.locator('#fit-book').evaluate(b=>b.click());const words=pg.locator('#stage .paper text[data-role=body][data-ref="7:56"]');
        const crossing=()=>words.evaluateAll(ns=>{for(const n of ns){const r=n.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;if(n.contains(document.elementFromPoint(x,y)))return {x,y};}});
        await eventually(crossing,'could not hit actual Acts 7:56 on desktop');const {x,y}=await crossing();
        await pg.mouse.move(x,y);await pg.mouse.down();await pg.waitForTimeout(580);await pg.mouse.up();source=pg.locator('#stage');
      }
      await source.locator('.paper-selection-tools [data-search]:visible').click();await field.waitFor();
    }
    async function openResult(action,question,host){
      const [tab]=await Promise.all([ctx.waitForEvent('page',{timeout:6000}),action()]);
      await tab.waitForURL(u=>u.hostname===host);await tab.waitForLoadState();const u=new URL(tab.url());
      const q=u.searchParams.get('q')||u.searchParams.get('query');assert.ok(q.includes('使徒行传 7:56')&&q.endsWith(question.trim()),'external result uses the selected scripture and current question');
      assert.ok(![trail,cookie,...posts.map(p=>p.body.submission_id)].some(id=>u.href.includes(id)),'the provider must not receive the site submission ID or other private identifiers');
      assert.equal(await tab.evaluate(()=>opener),null);await tab.close();await pg.bringToFront();return u;
    }
    async function noHistory(){for(const role of ['button','tab','tabpanel','link','menuitem'])assert.equal(await pg.getByRole(role,{name:/提问历史|提问记录|搜索问题记录|查看已提交的问题/}).count(),0);
      assert.equal(await pg.locator('[data-chapter-count=history],[data-question-id],.study-questions__list').count(),0);}
    await open();await field.fill(draft);
    assert.equal(await action.count(),1);assert.equal(await action.innerText(),'Google 搜索');
    assert.equal(await form.locator('.paper-search-actions button').count(),3,'one action, cancel and an engine menu');
    const uniqueCaution=async()=>{
      assert.equal((await form.locator('label').innerText()).trim(),'想问这段经文什么？','the input label must have no extra caption');
      assert.equal(await form.locator('.paper-search-caption-note').count(),0);
      assert.equal(await form.locator('.paper-search-caution').innerText(),'AI搜索引擎的回答可能偏向广义福音派观点，并有可能出现错误，请谨慎参考。');
      assert.deepEqual(await form.locator('small:visible').allInnerTexts(),['AI搜索引擎的回答可能偏向广义福音派观点，并有可能出现错误，请谨慎参考。'],'exactly one ordinary always-visible explanation');
      assert.doesNotMatch(await form.innerText(),/提交给本站|仅搜索|完整问题将保存|本站保存问题原文|发给|发送给|请勿填写姓名/);
    };
    await uniqueCaution();
    assert.equal((await form.getAttribute('data-question-inbox'))!==null,enabled);
    if(!enabled){
      await openResult(()=>action.click(),draft,'www.google.com');
      assert.equal(posts.length,0);assert.deepEqual(unsafe,[]);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);return;
    }
    assert.equal(await field.inputValue(),draft);
    if(signed){
      assert.equal(await pg.evaluate(()=>V25Account.notesScope),new URL(api).hostname+':'+person.id,'the simulated reader must really be signed into the account');
      await openResult(()=>action.click(),draft,'www.google.com');await eventually(()=>rows.size===1,'missing signed-reader submission');
      assert.equal(posts.length,1);const p=posts[0];assert.deepEqual(Object.keys(p.body).sort(),['question_text','submission_id']);
      assert.equal(p.body.question_text,draft);assert.match(p.body.submission_id,uuid);
      assert.ok(!p.headers.referer&&!p.headers.cookie&&!p.headers.authorization);
      for(const marker of [cookie,trail,person.email,person.id,person.access,person.refresh])assert.ok(!JSON.stringify(p).includes(marker),'inbox must never identify even a signed-in reader');
      assert.deepEqual(unsafe,[]);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);return;
    }
    await picker.click();await pg.getByRole('menuitemradio',{name:'秘塔 AI 搜索'}).click();
    await uniqueCaution();assert.equal(await action.innerText(),'秘塔 AI 搜索');assert.equal(providers.length,0);assert.equal(posts.length,0);await noHistory();
    await form.getByRole('button',{name:'取消',exact:true}).click();assert.equal(posts.length,0);assert.equal(providers.length,0);
    await open();await field.fill(draft);
    // Neither a synthetic click nor a generic form submit is a reader gesture.
    await action.evaluate(b=>b.click());await form.evaluate(f=>f.requestSubmit());await field.press('Enter');
    await field.dispatchEvent('compositionstart');await field.press('Control+Enter');await field.dispatchEvent('compositionend');
    await pg.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
    assert.equal(posts.length,0);assert.equal(providers.length,0);await field.fill(draft);
    gates();await openResult(()=>field.press('Control+Enter'),draft,'metaso.cn');await eventually(()=>posts.length===1,'shortcut must submit once');
    assert.equal(await action.isEnabled(),true,'inbox latency cannot disable the search action');
    assert.equal(await form.locator('.paper-inbox-status:visible').count(),0,'no normal pending paragraph');
    await picker.click();await pg.getByRole('menuitemradio',{name:'Google'}).click();assert.equal(posts.length,1);
    await openResult(()=>action.click(),draft,'www.google.com');assert.equal(posts.length,1,'a new engine must still work while the same question is pending');
    hold=null;release();await eventually(()=>rows.size===1,'pending question not stored');
    await openResult(()=>action.press('Enter'),draft,'www.google.com');assert.equal(posts.length,1,'do not submit an already saved, unchanged draft');
    assert.equal(await form.locator('.paper-inbox-status:visible').count(),0,'no redundant success notice');
    await field.fill(second);loseResponse=true;
    await openResult(()=>action.press('Space'),second,'www.google.com');await eventually(async()=>/未能确认问题是否已保存/.test(await form.innerText()),'lost acknowledgement falsely treated as a success');
    assert.equal(await field.inputValue(),second);assert.equal(posts.length,2);
    await picker.click();await pg.getByRole('menuitemradio',{name:'秘塔 AI 搜索'}).click();assert.equal(posts.length,2,'no automatic retry on changing engines');
    await openResult(()=>action.click(),second,'metaso.cn');
    await eventually(async()=>!(await form.locator('.paper-inbox-status').isVisible()),'stale error after retry');
    assert.equal(posts.length,3);assert.equal(rows.size,2);assert.deepEqual([...rows.values()],[draft,second]);
    assert.equal(posts[1].body.submission_id,posts[2].body.submission_id);assert.notEqual(posts[0].body.submission_id,posts[1].body.submission_id);
    await field.fill(denied);deny=true;await openResult(()=>action.click(),denied,'metaso.cn');
    await eventually(async()=>/未能确认问题是否已保存/.test(await form.innerText()),'HTTP rejection must not masquerade as success');
    assert.equal(posts.length,4);assert.equal(rows.size,2);
    for(const [n,p] of posts.entries()){
      assert.equal(p.url,rpc);assert.equal(p.method,'POST');assert.deepEqual(Object.keys(p.body).sort(),['question_text','submission_id']);
      assert.match(p.body.submission_id,uuid);assert.equal(p.body.question_text,[draft,second,second,denied][n]);
      assert.equal(p.headers.apikey,key);assert.ok(!p.headers.authorization||p.headers.authorization==='Bearer '+key);
      assert.ok(!p.headers.cookie&&!p.headers.referer);assert.ok(!JSON.stringify(p).includes(cookie)&&!JSON.stringify(p).includes(trail));
    }
    const long='文'.repeat(4001);await field.fill(long);assert.equal(await field.inputValue(),long,'do not silently truncate');
    await openResult(()=>action.click(),long,'metaso.cn');assert.match(await form.innerText(),/4000/);assert.equal(posts.length,4,'long questions must search without truncation or a site POST');
    await form.getByRole('button',{name:'取消',exact:true}).click();
    await pg.goto(site+'/?ref=ACT.7:1&curl=off');await pg.locator('html[data-rule-layout=ready]').waitFor({state:'attached'});await noHistory();
    await pg.locator('#stage [data-chapter-total="ACT.7"]').first().press('Enter');
    const panel=pg.locator('.compare-slip[data-kind=study]:not([hidden])');await panel.waitFor();
    assert.deepEqual(await panel.getByRole('tab').allTextContents(),['笔记','问答'],'even after a saved submission, readers have no question inbox/history viewer');
    await noHistory();
    assert.ok(!await pg.evaluate(markers=>[localStorage,sessionStorage].some(st=>Object.values(st).some(v=>markers.some(m=>v.includes(m)))),['仅作测试','合成重试','合成拒绝']),'do not store an inspectable local reader inbox, including JSON-escaped multiline drafts');
    assert.equal(posts.length,4);assert.deepEqual(unsafe,[]);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  }finally{if(hold)release();await ctx.close();}
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{
  for(const [mobile,enabled,signed=false] of [[false,false],[false,true],[true,true],[false,true,true]]){await run(browser,mobile,enabled,signed);console.log('PASS fully intercepted '+(mobile?'touch/float':'desktop/paper')+' flag='+enabled+' signed='+signed);}
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
