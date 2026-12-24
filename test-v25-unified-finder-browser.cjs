'use strict';
// node test-v25-unified-finder-browser.cjs [web tree] [merged Android assets/web] [pc,phone,android,small]
// node test-v25-unified-finder-browser.cjs --android <merged Android assets/web>
// Without arguments, test the web checkout containing this script.
// Only synthetic sessions and an isolated IndexedDB. All requests are fulfilled or blocked locally.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const [web=__dirname,app,which=web==='--android'?'android':app?'pc,phone,android,small':'pc,phone,small']=process.argv.slice(2);
if(web==='--android')assert.ok(app&&which==='android','pass the merged Android assets/web folder');
const profiles={pc:[1366,870],phone:[390,844],android:[412,915],small:[320,680]};
const origin='http://127.0.0.1:37219',api='https://finder-fixture.supabase.co';
const config={url:api,publishableKey:'sb_publishable_demo',notesOrigin:origin,pagesIsolationVerified:true,noteReanchorEnabled:true,noteSpanEnabled:true};
const user={id:'27426463-0000-0000-0000-000000000001',email:'one@example.test',user_metadata:{}};
const examples=[
  ['写给哥哥的一句话。安静等候，带着盼望去听。私稿甲舟',['JHN',3,16,17]],
  ['玻璃蜻蜓带着盼望。私稿乙舟',['GEN',1,1,1]],
  ['私稿丙舟：只挂整章的一段。',['JHN',3]],
  ['私稿丁舟：另一卷书，约定明早再读。',['1CO',13,4,7]]
].map(([text,anchor],i)=>{
  const t=Date.UTC(2026,10,28-i);
  return {id:'N:'+(500+i),text,refs:[anchor],anchorObjects:[anchor],times:{created:t,updated:t,days:[]}};
});
const sentinels=['私稿甲舟','私稿乙舟','私稿丙舟','私稿丁舟','玻璃蜻蜓','纸船不存在'];
const rows=examples.map(n=>({note_key:n.id,body:n.text,refs:n.refs,anchor_objects:n.anchorObjects,revision:1}));
async function run(browser,name,cold=false){
  const [width,height]=profiles[name],android=name==='android',touch=name!=='pc';
  const dir=fs.realpathSync(android?app:web);
  assert.equal(fs.existsSync(path.join(dir,'android-host.js')),android,'use merged app assets only for Android');
  const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,locale:'zh-CN',serviceWorkers:'block',reducedMotion:'reduce',acceptDownloads:false});
  const issues=[];
  let detail='init',page,logoutCalls=0,accountChecks=0,notesCalls=0;
  let release;
  const firstSync=new Promise(done=>{release=done;});
  const route=async r=>{
    const req=r.request(),u=new URL(req.url());
    let payload=req.url()+' '+(req.postData()||'');
    try{payload=decodeURIComponent(payload);}catch{}
    if([...sentinels,'哥','盼望','安静','约 3 16'].some(word=>payload.includes(word)))issues.push('query or private content in request');
    if((!android||cold)&&u.origin===api){
      const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'apikey,authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'};
      const send=json=>r.fulfill({headers,json});
      if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
      if(u.pathname.endsWith('/otp'))return send({});
      if(u.pathname.endsWith('/verify')){accountChecks++;return send({access_token:'fixture',refresh_token:'fixture',expires_in:3600,user});}
      if(u.pathname.endsWith('/logout')){logoutCalls++;return send({});}
      if(u.pathname.endsWith('/user'))return send(user);
      if(u.pathname.includes('paper_v25_note_list')||android&&u.pathname.endsWith('/paper_v25_notes')){
        notesCalls++;
        if(cold)await firstSync;
        if(u.searchParams.get('select')==='note_key,revision')return send(rows.map(({note_key,revision})=>({note_key,revision})));
        return send(rows);
      }
      if(u.pathname.includes('paper_v25_note_write'))issues.push('unexpected note write');
      if(u.pathname.endsWith('/paper_v25_sync'))return send({});
      if(!u.pathname.includes('paper_v25_note_'))issues.push('unexpected mock RPC: '+u.pathname);
      return send({});
    }
    if(u.origin!==origin||req.method()!=='GET'){issues.push('nonlocal request');return r.abort();}
    if(u.pathname==='/setup')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>guest</title>'});
    if(android&&u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unavailable'}});
    if(u.pathname==='/v25/account-config.js')return r.fulfill({contentType:'text/javascript',body:'window.V25_ACCOUNT_CONFIG='+JSON.stringify(android&&!cold?{}:config)});
    const f=path.resolve(dir,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
    if(!f.startsWith(dir+path.sep)||!fs.existsSync(f)||!fs.realpathSync(f).startsWith(dir+path.sep)||!fs.statSync(f).isFile()){
      if(u.pathname!=='/favicon.ico')issues.push('missing asset '+u.pathname.slice(0,96));
      return r.fulfill({status:404,body:''});
    }
    return r.fulfill({path:f});
  };
  await ctx.route('**/*',route);
  await ctx.routeWebSocket('**/*',ws=>{issues.push('unexpected socket');ws.close();});
  await ctx.addInitScript(words=>{
    if(window!==top)return;
    const orig=Storage.prototype.setItem;
    window.__finderLeaks=0;
    Storage.prototype.setItem=function(k,v){
      if(this===sessionStorage&&words.some(w=>String(v).includes(w)))window.__finderLeaks++;
      return orig.call(this,k,v);
    };
  },sentinels);
  const appBoot=async p=>{
    p.setDefaultTimeout(7500);
    p.on('pageerror',e=>issues.push(e.message.slice(0,180)));
    await p.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:60000});
    await p.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:60000});
    await p.evaluate(()=>PaperImmersion.showChrome());
  };
  try{
    page=await ctx.newPage();await page.goto(origin+'/setup');
    await page.evaluate(async ({android,examples,scope})=>{
      localStorage.setItem('paper:v25:first-guide:1','seen');
      if(android){
        await new Promise((ok,no)=>{
          const q=indexedDB.open('brb-local-study',1);
          q.onupgradeneeded=()=>{q.result.createObjectStore('notes');q.result.createObjectStore('restore');};
          q.onsuccess=()=>{
            const tx=q.result.transaction(['notes'],'readwrite');
            for(const n of examples)tx.objectStore('notes').put(JSON.stringify(n),'paper-bible-v25-private-notes-v1:guest:'+encodeURIComponent(n.id));
            tx.oncomplete=()=>{q.result.close();ok();};tx.onabort=no;
          };q.onerror=no;
        });
      }else for(const n of examples){
        const key='paper-bible-v25-private-notes-v1:'+encodeURIComponent(scope)+':'+encodeURIComponent(n.id);
        localStorage.setItem(key,JSON.stringify(n));
      }
    },{android,examples:cold?[]:examples,scope:new URL(api).hostname+':'+user.id});
    await appBoot(page);
    const $=selector=>page.locator(selector),act=locator=>touch?locator.tap():locator.click(),tap=s=>act($(s));
    const input=$('#vf-input'),results=$('#vf-list'),order=$('#vf-order');
    const pose=()=>$('#stage').evaluate(e=>['spread','x','y','scale'].map(k=>e.dataset[k]));
    const initial=await pose();
    const checkPrivate=async()=>{
      const leaks=await page.evaluate(words=>{
        const storage=JSON.stringify(sessionStorage);return (window.__finderLeaks||0)+words.filter(w=>storage.includes(w)).length;
      },sentinels);
      assert.equal(leaks,0,'note text must never enter sessionStorage');
      assert.deepEqual(issues,[]);
    };
    const mode=async id=>{
      const s='#vf-mode #vf-'+id;
      await page.waitForSelector(s+'[aria-pressed=true]');
      assert.equal(await $('#vf-mode [aria-pressed=true]').count(),1);
      const bounds=await $('#vf-mode').evaluate(m=>{
        const box=m.closest('#verse-finder').getBoundingClientRect();
        const faults=[...m.querySelectorAll('button')].filter(b=>{
          const r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
          return r.width<20||r.height<18||r.left<box.left-1||r.right>box.right+1||!b.contains(hit);
        }).map(b=>b.id);
        return {faults,overflow:box.left< -1||box.right>innerWidth+1};
      });
      assert.deepEqual(bounds,{faults:[],overflow:false},'visible, clickable controls at '+width);
    };
    const showFinder=async()=>{
      await page.evaluate(()=>PaperImmersion.showChrome());
      await act(page.getByRole('button',{name:'目录与搜索',exact:true}));await input.waitFor();
    };
    const signIn=async()=>{
      await page.evaluate(()=>V25Account.openDialog());
      detail='local-signin';
      await $('#paper-account-email').fill(user.email);await tap('#paper-account-send button[type=submit]');
      await $('#paper-account-code').fill('123456');await tap('#paper-account-verify button[type=submit]');
      await $('#paper-account-enable').waitFor();await tap('#paper-account-close');
      assert.equal(accountChecks,1);
    };
    const signOutElsewhere=async()=>{
      detail='scope-clear';
      const sibling=await ctx.newPage();await appBoot(sibling);
      await sibling.evaluate(()=>V25Account.openDialog());
      await act(sibling.locator('#paper-account-logout'));
      await page.waitForFunction(()=>!V25Account.notesScope);
      await page.waitForFunction(()=>!document.querySelector('#vf-list').textContent.includes('私稿'));
      assert.equal(await $('#note-library:has-text("私稿")').count(),0);
      await sibling.close();await page.bringToFront();
      assert.equal(await input.inputValue(),'','account switch must clear the private query');
      assert.ok(notesCalls>0&&logoutCalls===1,'mock account was not exercised');
    };
    if(cold){
      // No cached rows. The delta-capable Android store is locally usable
      // before the account's first response; that does not establish a zero.
      await signIn();await showFinder();
      detail='first-sync-pending';
      await input.fill('哥');await mode('locate');
      await $('#vf-force-keyword .vf-count[data-total="296"]').waitFor();
      assert.ok(notesCalls>0,'the first account list request is in flight');
      assert.deepEqual(await $('#vf-mode button .vf-count').allTextContents(),['2','99+','…']);
      await tap('#vf-notes');await mode('notes');
      assert.equal(await $('#vf-notes .vf-count').textContent(),'…');
      assert.ok(await $('#vf-assist-copy').isVisible());
      assert.match(await $('#vf-assist-copy').textContent(),/正在读取笔记/);
      release();
      await $('#vf-notes .vf-count[data-total="2"]').waitFor();
      assert.equal(await $('#vf-list > button').count(),2);
      detail='private-query-mode-switch';
      await input.fill('私稿甲舟');await $('#vf-notes .vf-count[data-total="1"]').waitFor();
      await tap('#vf-force-keyword');await mode('force-keyword');
      await $('#vf-notes .vf-count[data-total="1"]').waitFor();
      assert.equal(await input.inputValue(),'私稿甲舟','the private query survives a mode switch in memory only');
      await checkPrivate();
      assert.ok(await page.evaluate(()=>!Object.keys(JSON.parse(sessionStorage.getItem('paper:v25:slip:1')||'{}').trails||{}).some(k=>k.startsWith('notes:'))));
      await signOutElsewhere();await checkPrivate();
      console.log('PASS',name,'empty cache, first sync, private query across tabs and logout');
      return;
    }
    detail='keyword-switch';
    await showFinder();assert.equal(await $('#vf-mode').isVisible(),false);
    await input.fill('哥');
    await mode('locate');
    for(const name of ['locate','force-keyword','notes'])assert.ok(await $('#vf-mode #vf-'+name).isVisible(),name);
    assert.deepEqual((await $('#vf-list .vf-address-candidate strong').allTextContents()).map(s=>s.split(' ')[0]),['哥林多前书','哥林多后书']);
    await tap('#vf-force-keyword');await mode('force-keyword');
    assert.equal(await input.inputValue(),'哥');
    await $('#vf-force-keyword .vf-count[data-total="296"]').waitFor();
    assert.equal(await $('#vf-force-keyword .vf-count').textContent(),'99+');
    assert.doesNotMatch(await $('#vf-status').textContent(),/\d+\s*节/u);
    const headings=async()=> (await $('#vf-list button strong').allTextContents()).slice(0,6);
    assert.deepEqual(await headings(),['创世记 46:11','创世记 10:21','出埃及记 6:16','创世记 20:5','出埃及记 6:18','创世记 20:13']);
    const hit=$('#vf-list button').first();
    async function openFirst(match){
      assert.match(await hit.innerText(),match);
      await act(hit);
      const preview=page.getByRole('complementary',{name:'搜索结果经文浮窗'});
      await preview.waitFor();assert.ok(await preview.locator('mark').count()>0);
      assert.match(await preview.innerText(),match);
      // Only the tiny window omits the redundant Back button. Its visible
      // close action must return to the very same result, not end the search.
      const tiny=await preview.locator('.compare-slip__head').evaluate(n=>{
        const style=getComputedStyle(n);
        return n.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)<=265;
      });
      const back=preview.getByRole('button',{name:'返回搜索结果'});
      assert.equal(await back.isVisible(),!tiny);
      await act(tiny?preview.getByRole('button',{name:'关闭经文浮窗',exact:true}):back);
      await preview.waitFor({state:'hidden'});
      await input.waitFor();
      assert.equal(await input.inputValue(),'哥');
    }
    detail='keyword-preview';
    await openFirst(/哥辖/u);
    detail='canonical-order';
    await act(order);
    assert.equal((await headings())[0],'创世记 10:21');
    assert.ok((await $('#vf-list button').allTextContents()).slice(0,6).every(s=>s.includes('哥哥')));
    await openFirst(/哥哥闪/u);
    assert.deepEqual(await pose(),initial,'preview did not move the main book');
    detail='notes-switch';
    await tap('#vf-notes');await mode('notes');
    assert.equal(await input.inputValue(),'哥');
    if(!android){
      detail='guest-prompt';
      await $('#verse-finder').getByText(/登录/).first().waitFor();
      assert.ok(!(await results.textContent()).includes('私稿'),'logged-out sessions cannot view persisted account notes');
      // The prompt is informational. Sign in through the actual, locally mocked account form.
      await signIn();
      if(!await input.isVisible())await showFinder();
      if(await input.inputValue()!=='哥')await input.fill('哥');
      if(await $('#vf-notes').getAttribute('aria-pressed')!=='true')await tap('#vf-notes');
      await mode('notes');
    }
    async function matches(query,expected){
      detail='notes: '+query;
      if(query!==await input.inputValue())await input.fill(query);
      await mode('notes');
      await page.waitForFunction(({items,expected})=>{
        const text=document.querySelector('#vf-list').textContent;
        return document.querySelectorAll('#vf-list > button').length===expected.length&&items.every((word,i)=>text.includes(word)===expected.includes(i));
      },{items:sentinels.slice(0,4),expected});
      assert.equal(await input.inputValue(),query);assert.ok(!await order.isVisible());
      assert.equal(await $('#vf-notes .vf-count').textContent(),String(expected.length));
      await checkPrivate();
    }
    // One hit by note text, another by a related book; one result per note.
    await matches('哥',[0,3]);
    await $('#vf-force-keyword .vf-count[data-total="296"]').waitFor();
    assert.deepEqual(await $('#vf-mode button .vf-count').allTextContents(),['2','99+','2']);
    await matches('盼望',[0,1]);
    const filter='#vf-scopes [data-scope=books]';
    detail='notes-scope';
    await tap(filter);await $('#vf-groups').waitFor();
    assert.equal(await $('#vf-groups [data-book]').count(),66);
    await tap('#vf-groups [data-book=GEN]');await matches('盼望',[1]);
    await tap('#vf-scopes [data-scope=clear]');await matches('盼望',[0,1]);
    await matches('玻璃蜻蜓',[1]);
    await matches('约 3 16',[0]);
    await matches('约3',[0,2]);
    await matches('安静　盼望',[0]);
    await matches('盼望 安静',[0]);
    await matches('纸船不存在',[]);
    await matches('约 3 16 盼望',[0]);
    assert.deepEqual(await pose(),initial);
    detail='detail-open';
    const button=results.locator('button').filter({hasText:'私稿甲舟'}).first();
    await act(button);
    const detailPage=$('#note-library[open] .nl-page');
    await detailPage.waitFor();
    assert.equal((await detailPage.locator('.study-notes__view-text').innerText()).trim(),examples[0].text);
    assert.ok(!await detailPage.locator('textarea:visible').count());
    await checkPrivate();
    detail='detail-return';
    await act(detailPage.getByRole('button',{name:/返回/}).first());
    await detailPage.waitFor({state:'hidden'});await input.waitFor();
    assert.equal(await input.inputValue(),'约 3 16 盼望');
    await matches('约 3 16 盼望',[0]);
    assert.deepEqual(await pose(),initial);
    if(!android){
      // A second same-origin page signs out; the search owner must invalidate
      // already-rendered rows, not merely hide their container.
      await signOutElsewhere();
    }
    await checkPrivate();
    console.log('PASS',name,width+'x'+height,'addresses, mixed and canonical order, live preview, notes scope, body and coordinate terms, detail/return, private storage',android?'guest IndexedDB':'mocked login + cross-tab logout');
  }catch(e){
    console.error('FAIL',name,detail,issues);
    if(page&&!page.isClosed()){
      console.error(await page.evaluate(()=>({
        mode:document.querySelector('#vf-mode [aria-pressed=true]')?.id,
        finderHidden:document.querySelector('#verse-finder')?.hidden,
        status:document.querySelector('#vf-status')?.innerText,
        headings:[...document.querySelectorAll('#vf-list button strong')].slice(0,6).map(el=>el.innerText),
        shown:document.querySelector('#vf-list')?.childElementCount,
        dialogs:[...document.querySelectorAll('dialog[open]')].map(d=>d.id)
      })).catch(()=>({})));
    }
    throw e;
  }finally{release();await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,args:['--disable-background-networking','--no-first-run'],...(process.env.BROWSER_EXE?{executablePath:process.env.BROWSER_EXE}:{channel:'chrome'})});
  try{
    for(const profile of which.split(',')){
      assert.ok(Object.hasOwn(profiles,profile),profile);
      try{
        await run(browser,profile);
        await run(browser,profile,true);
      }catch(e){console.error(e.stack);process.exitCode=1;}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
