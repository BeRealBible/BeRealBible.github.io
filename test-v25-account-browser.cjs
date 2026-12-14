'use strict';
const assert=require('node:assert/strict'),{pathToFileURL}=require('node:url'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const publicSite=process.env.V25_ACCOUNT_PUBLIC_SITE;
if(publicSite&&publicSite!=='https://berealbible.github.io')throw Error('Use only the verified BeRealBible origin for the public smoke test');
const origin=publicSite||'http://127.0.0.1:37134',api='https://v25-account-test.supabase.co';
const syncRPC='/rest/v1/rpc/paper_v25_sync',noteListRPC='/rest/v1/rpc/paper_v25_note_list';
const remembered='paper:v25:account:remembered:'+new URL(api).hostname;
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.ttf':'font/ttf','.png':'image/png','.webp':'image/webp'};
const users={alice:['27426463-0000-0000-0000-000000000001','alice@example.test'],bob:['27426463-0000-0000-0000-000000000002','bob@example.test']};
const rows=new Map(),metadata=new Map(),calls=[],positions='paper-bible-position-v1',mark='paper-bible-highlights-v1:library:GEN.1:2~mark~verse';
let failPrefs=false,repeatRefreshOnce=false;
// Same RPC, separate permission domains: an account deck never grants access to reading history.
const memoryEdition='memory-v1',guestDeck='paper:v25:memory:1:guest';
const guestCards=JSON.stringify([{code:'GEN',ref:'1:1–2',pinned:true,count:4}]);
const memoryCall=c=>c.method===syncRPC&&c.payload?.edition_key===memoryEdition;
const readingCalls=()=>calls.filter(c=>c.method===syncRPC&&!memoryCall(c));
function checkExchange(payload){
  assert.deepEqual(Object.keys(payload).sort(),['changes','edition_key','guest_import']);
  const {edition_key:edition,changes,guest_import:imports}=payload;
  assert.match(edition,/^[a-z0-9_-]{1,64}$/);
  if(edition===memoryEdition)assert.deepEqual(imports,{},'背经同步不能导入游客记录');
  for(const data of [changes,imports]){
    assert.ok(data&&typeof data==='object'&&!Array.isArray(data));
    for(const [key,value] of Object.entries(data)){
      assert.equal(typeof value,'string');
      assert.ok(key.endsWith(':'+edition),'记录只能写入所属版本');
      if(edition===memoryEdition){
        assert.match(key,/^paper-bible-v25-trails-v1:memory:(?:pin:)?[A-Z0-9]{3}\.[1-9]\d{0,2}:[1-9]\d{0,2}(?:–[1-9]\d{0,2})?:memory-v1$/);
      }else{
        assert.match(key,/^paper-bible-(?:position|highlights|reading-history|v25-(?:compare-)?trails)-v1:/);
        assert.ok(!key.startsWith('paper-bible-v25-trails-v1:memory:'),'不能把背经卡片混入阅读档');
      }
    }
  }
}
const refreshes=new Map();let nextRefresh=0;
function mockSession(who){
  const refresh='fake-refresh-'+ ++nextRefresh;refreshes.set(refresh,who);
  return {access_token:who,refresh_token:refresh,expires_in:3600,user:{id:users[who][0],email:users[who][1]}};
}
const cors={'access-control-allow-origin':origin,'access-control-allow-headers':'apikey,authorization,content-type','access-control-allow-methods':'GET,POST,PUT,OPTIONS'};
const pageURL=origin+'/?v=index-25&curl=off&ref=GEN.1:1';
async function context(browser,configured,{width=1260,offline=false,storageState}={}){
  const c=await browser.newContext({viewport:{width,height:835},isMobile:width<550,hasTouch:width<550,reducedMotion:'reduce',offline,storageState});
  await c.addInitScript(()=>{try{localStorage.setItem('paper:v25:first-guide:1','seen');}catch{}});
  await c.route('**/*',async route=>{
    const r=route.request(),url=new URL(r.url());
    if(url.origin===api){
      if(r.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
      const auth=r.headers().authorization?.replace(/^Bearer /,''),payload=r.postDataJSON();
      calls.push({method:url.pathname,user:auth,payload});
      const respond=(json,status=200)=>route.fulfill({json,status,headers:cors});
      if(url.pathname==='/auth/v1/otp')return respond({});
      if(url.pathname==='/auth/v1/verify'){
        const who=Object.keys(users).find(k=>users[k][1]===payload.email);
        if(!who||payload.token!=='123456')return respond({code:'otp_expired'},403);
        return respond(mockSession(who));
      }
      if(url.pathname==='/auth/v1/token'){
        const who=refreshes.get(payload.refresh_token);if(!who)return respond({},403);
        if(repeatRefreshOnce){
          repeatRefreshOnce=false;
          return respond({...mockSession(who),refresh_token:payload.refresh_token});
        }
        refreshes.delete(payload.refresh_token);await new Promise(r=>setTimeout(r,150));
        return respond(mockSession(who));
      }
      if(url.pathname==='/auth/v1/logout')return respond({});
      if(!users[auth])return respond({},401);
      if(url.pathname==='/auth/v1/user'){
        if(failPrefs)return respond({},503);
        if(r.method()==='PUT')metadata.set(auth,{...metadata.get(auth),...payload.data});
        return respond({id:users[auth][0],user_metadata:metadata.get(auth)||{}});
      }
      if(url.pathname===noteListRPC)return respond([]);
      if(url.pathname!==syncRPC)return respond({},404);
      checkExchange(payload);
      const key=auth+':'+payload.edition_key;
      const next={...payload.guest_import,...rows.get(key),...payload.changes};rows.set(key,next);
      return respond(next);
    }
    if(url.protocol==='file:')return route.continue();
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/v25/account-config.js')return route.fulfill({contentType:'text/javascript',body:configured?
      `window.V25_ACCOUNT_CONFIG=${JSON.stringify({url:api,publishableKey:'sb_publishable_demo',notesOrigin:origin,pagesIsolationVerified:true})};`:
      'window.V25_ACCOUNT_CONFIG={};'});
    if(publicSite)return route.continue(); // Real release assets, only the authentication API is mocked.
    const f=path.resolve(__dirname,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
    if(!f.startsWith(__dirname+path.sep))return route.abort();
    try{await route.fulfill({status:200,body:await fs.readFile(f),contentType:mime[path.extname(f)]});}
    catch{await route.fulfill({status:404,body:'Not found'});}
  });
  const page=await c.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  return {c,page,errors};
}
const ready=page=>page.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:90000});
const control=(page,id)=>page.locator('#paper-account-'+id);
async function panel(page){
  await page.locator('.rh-settings').evaluate(button=>button.click());
  await control(page,'open').click();
  await control(page,'dialog').waitFor();
}
async function syncButton(page,{bad=false}={}){
  if(await control(page,'dialog').isVisible())await control(page,'close').click();
  if(!await page.locator('#study-settings').isVisible())await page.locator('.rh-settings').evaluate(b=>b.click());
  await control(page,'sync').click();
  await page.waitForFunction(bad=>!document.querySelector('#paper-account-sync').disabled&&
    document.querySelector('#paper-personal-sync-status').textContent.startsWith(bad?'未全部同步':'已同步：笔记、设置、背经卡片'),bad);
}
async function login(page,email,{badCode=false}={}){
  await control(page,'email').fill(email);
  await control(page,'send').locator('button[type=submit]').click();
  const code=control(page,'code'),verify=control(page,'verify').locator('button[type=submit]');
  if(badCode){
    await code.fill('000000');await verify.click();
    await page.getByText('验证码不正确或已过期。').waitFor();
  }
  await code.fill('123456');
  // Observe this page's own login, before opening a profile or pressing manual sync.
  const [deck]=await Promise.all([
    page.waitForResponse(r=>r.url()===api+syncRPC&&r.request().method()==='POST'&&
      r.request().postDataJSON()?.edition_key===memoryEdition,{timeout:15000}),
    verify.click()
  ]);
  assert.ok(deck.ok(),'登录必须自动同步独立背经档');
  const who=deck.request().headers().authorization?.replace(/^Bearer /,'');
  assert.equal(users[who]?.[1],email,'自动背经请求属于当前登录账号');
  await control(page,'enable').waitFor();assert.equal(await control(page,'import').isChecked(),false);
}
async function changeProfile(page,id){
  try{await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded',timeout:15000}),control(page,id).click({timeout:10000})]);}
  catch(e){throw Error(id+': '+await control(page,'message').textContent()+'; visible='+await control(page,id).isVisible()+'; '+e.message);}
  await ready(page);
}
async function record(page,key,value){
  return page.evaluate(([k,v])=>{
    if(v!==undefined)window.PAPER_READER_STORAGE.setItem(k,v);
    return window.PAPER_READER_STORAGE.getItem(k);
  },[key,value]);
}
// A suspended page can retain an expired session after its renewal was
// acknowledged. No second tab is needed to reproduce this local state.
async function renewalRecovery(browser){
  const {c,page,errors}=await context(browser,true,{width:390});
  try{
    await page.goto(pageURL);await ready(page);await panel(page);await login(page,users.alice[1]);
    await syncButton(page);
    await page.evaluate(async key=>{
      const r=JSON.parse(localStorage.getItem(key));
      await new Promise((resolve,reject)=>{
        const req=indexedDB.open('paper-v25-refresh-fence',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('last');
        req.onerror=()=>reject(req.error);
        req.onsuccess=()=>{
          const db=req.result,tx=db.transaction('last','readwrite');
          tx.objectStore('last').put({epoch:r.epoch,used:r.generation},key);
          tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);
        };
      });
      r.session.expiry=1;localStorage.setItem(key,JSON.stringify(r));
    },remembered);
    const checkpoint=calls.length;
    await control(page,'sync').click();
    await page.waitForFunction(()=>!document.querySelector('#paper-account-sync').disabled);
    const message=await page.locator('#paper-personal-sync-status').textContent();
    assert.match(message,/^未同步：.*登录状态/);
    assert.doesNotMatch(message,/另一阅读页|未能读取云端笔记/);
    assert.equal(calls.length,checkpoint,'no replay or personal transfer without a current session');
    const previous=await page.evaluate(key=>{
      const r=JSON.parse(localStorage.getItem(key));
      r.generation=crypto.randomUUID();localStorage.setItem(key,JSON.stringify(r));return r.generation;
    },remembered);
    repeatRefreshOnce=true;await syncButton(page);
    await page.evaluate(([key,previous])=>{
      const r=JSON.parse(localStorage.getItem(key));
      if(r.generation===previous)throw Error('confirmed renewal must advance even with unchanged token');
      r.session.expiry=1;localStorage.setItem(key,JSON.stringify(r));
    },[remembered,previous]);
    await syncButton(page);
    assert.equal(calls.slice(checkpoint).filter(c=>c.method==='/auth/v1/token').length,2);
    assert.ok(!calls.slice(checkpoint).some(c=>c.method===syncRPC&&!memoryCall(c)),'no implicit reading consent');
    assert.deepEqual(errors,[]);
  }finally{repeatRefreshOnce=false;await c.close();}
}
async function reopenedLogin(browser){
  // A new browser context gets only persisted storage, never the previous
  // pages' sessionStorage. Verify account data without opting in to reading records.
  const original=await context(browser,true,{width:390});
  await original.page.goto(pageURL);await ready(original.page);await panel(original.page);await login(original.page,users.alice[1]);
  const profileDisk=await original.c.storageState();await original.c.close();
  const restored=await context(browser,true,{width:390,storageState:profileDisk});
  const sibling=await restored.c.newPage(),otherErrors=[];sibling.on('pageerror',e=>otherErrors.push(e.message));
  const count=method=>calls.filter(c=>c.method===method).length;
  const verifies=count('/auth/v1/verify'),reading=readingCalls().length;
  await Promise.all([restored.page.goto(pageURL),sibling.goto(pageURL)]);await Promise.all([ready(restored.page),ready(sibling)]);
  const scope=p=>p.evaluate(()=>({notes:V25Account.notesScope,reading:V25Account.usingProfile}));
  assert.deepEqual(await scope(restored.page),{notes:new URL(api).hostname+':'+users.alice[0],reading:false});
  assert.deepEqual(await scope(sibling),await scope(restored.page));
  assert.equal(count('/auth/v1/verify'),verifies,'closing the phone page does not require a new code');
  assert.equal(readingCalls().length,reading,'remembering a login does not opt in to reading sync');
  const expire=()=>restored.page.evaluate(key=>{
    const record=JSON.parse(localStorage.getItem(key));record.session.expiry=Date.now()/1000-30;
    window.expiredFixture=JSON.stringify(record);localStorage.setItem(key,window.expiredFixture);
  },remembered);
  const notes=p=>p.evaluate(()=>V25Account.noteTransport(V25Account.notesScope).list());
  const renewals=count('/auth/v1/token');await expire();
  await Promise.all([notes(restored.page),notes(sibling)]);
  const rotations=calls.filter(c=>c.method==='/auth/v1/token').slice(renewals);
  assert.equal(rotations.length,1,'simultaneous tabs serialize a rotating refresh token (locks='+await restored.page.evaluate(()=>!!navigator.locks)+', distinct requests='+new Set(rotations.map(c=>c.payload.refresh_token)).size+')');
  await restored.page.evaluate(key=>{
    const fresh=localStorage.getItem(key);localStorage.setItem(key,window.expiredFixture);
    setTimeout(()=>localStorage.setItem(key,fresh),220);
  },remembered);
  await notes(restored.page);
  assert.equal(count('/auth/v1/token'),renewals+1,'a lagging renderer waits instead of spending the same generation twice');

  await panel(sibling);await expire();const beforeExit=count('/auth/v1/token');
  const pending=notes(restored.page).catch(()=>null);
  for(let i=0;i<100&&count('/auth/v1/token')===beforeExit;i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(count('/auth/v1/token'),beforeExit+1);
  await control(sibling,'logout').click();await sibling.getByText('已退出。',{exact:true}).waitFor();await pending;
  await restored.page.waitForFunction(()=>V25Account.notesScope===null);
  const record=await restored.page.evaluate(key=>Object.keys(JSON.parse(localStorage.getItem(key))),remembered);
  assert.deepEqual(record,['epoch'],'logout leaves no access or refresh credential');
  await restored.page.reload();await ready(restored.page);
  assert.deepEqual(await scope(restored.page),{notes:null,reading:false},'a late refresh cannot restore a logged-out session');
  assert.deepEqual([...original.errors,...restored.errors,...otherErrors],[]);await restored.c.close();
  console.log('V25 browser: persistent phone login, refresh locking, cross-tab logout and no implicit reading sync passed');
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
  try{
    if(publicSite){await reopenedLogin(browser);return;}
    const guest=await context(browser,false);
    await guest.page.goto(pageURL);await ready(guest.page);
    assert.equal(await control(guest.page,'open').isVisible(),false);
    assert.ok(await record(guest.page,positions));assert.equal(await record(guest.page,mark,'1'),'1');
    assert.deepEqual(guest.errors,[]);await guest.c.close();
    const desktop=await context(browser,true),page=desktop.page;
    await page.goto(pageURL);await ready(page);
    const guestPos=await record(page,positions);await record(page,mark,'1');
    const cloudPos=await page.evaluate(()=>{
      const d=window.V25OriginalData,p=d.lookup('JHN','3:16');return JSON.stringify({bookName:'约翰福音',ref:'3:16',page:p,spread:p&~1,edition:d.edition,explicitRef:true});
    });
    await page.evaluate(([key,value])=>localStorage.setItem(key,value),[guestDeck,guestCards]);
    assert.equal(calls.filter(memoryCall).length,0,'游客不请求账号背经档');
    await panel(page);await login(page,users.alice[1],{badCode:true});
    assert.deepEqual(calls.find(memoryCall).payload.changes,{},'登录不能上传游客背经卡片');
    assert.deepEqual(rows.get('alice:'+memoryEdition),{});
    assert.equal(readingCalls().length,0,'Signing in alone must not upload or fetch reading records');
    await page.evaluate(()=>{V25Preferences.set('engine','wenxin');V25Preferences.set('opening','float');V25Preferences.set('marks','0');});
    await syncButton(page);assert.deepEqual(metadata.get('alice'),{paper_v25_pref_engine:'wenxin',paper_v25_pref_opening:'float',paper_v25_pref_marks:'0'});
    assert.equal(readingCalls().length,0,'syncing preferences, notes and cards is not consent to merge guest reading history');
    failPrefs=true;await syncButton(page,{bad:true});failPrefs=false;
    await control(page,'open').click();
    const migrationKeys=await page.evaluate(()=>{
      const d=V25OriginalData,k=['v25-saved-ink-migration-v2:'+d.edition,'v25-notes:'+d.edition+':'+d.sha];
      const saved=k.map(name=>[name,localStorage.getItem(name)]);for(const key of k)localStorage.removeItem(key);return saved;
    });
    await changeProfile(page,'enable');
    assert.deepEqual(await page.evaluate(saved=>saved.map(([k])=>localStorage.getItem(k)),migrationKeys),[null,null],
      'starting the independent account reading profile must not complete either guest mark migration');
    await page.evaluate(saved=>{for(const [k,v] of saved)if(v!==null)localStorage.setItem(k,v);},migrationKeys);
    const first=readingCalls()[0];
    assert.equal(first.payload.edition_key,JSON.parse(cloudPos).edition);
    assert.deepEqual(first.payload.guest_import,{});assert.deepEqual(first.payload.changes,{});
    assert.equal(await record(page,mark),null,'Guest marks must not leak to Alice');
    await record(page,positions,cloudPos);await record(page,mark,'1');
    await syncButton(page);
    const cloud=()=>rows.get('alice:'+first.payload.edition_key);
    await page.waitForFunction(()=>document.querySelector('#paper-account-sync').disabled===false);
    assert.equal(cloud()[positions+':'+first.payload.edition_key],cloudPos);
    const phone=await context(browser,true,{width:390});
    await phone.page.goto(pageURL);await ready(phone.page);await panel(phone.page);await login(phone.page,users.alice[1]);
    await syncButton(phone.page);assert.equal(await phone.page.locator('#study-engine-choice button').textContent(),'百度文心');
    assert.equal(await phone.page.locator('#study-marks-enabled').isChecked(),false);
    assert.equal(await phone.page.locator('#study-index-opening [data-opening=float]').getAttribute('aria-checked'),'true');
    await control(phone.page,'open').click();
    await changeProfile(phone.page,'enable');
    assert.equal(await record(phone.page,positions),cloudPos);assert.equal(await record(phone.page,mark),'1');
    assert.match(await phone.page.locator('#book-name').textContent(),/约翰/);
    assert.ok(!phone.page.url().includes('ref='));
    await record(phone.page,mark,'0');await syncButton(phone.page);
    await phone.page.waitForFunction(()=>document.querySelector('#paper-account-sync').disabled===false);
    assert.equal(cloud()[mark+':'+first.payload.edition_key],'0');
    await syncButton(page);await control(page,'open').click();
    assert.equal(await record(page,mark),'0');
    await changeProfile(page,'logout');assert.equal(await record(page,mark),'1');assert.equal(await record(page,positions),guestPos);
    await panel(page);await login(page,users.bob[1]);
    assert.equal(await page.evaluate(()=>V25Preferences.get('engine')),'metaso','Alice settings cannot leak into Bob');
    await control(page,'import').check();await changeProfile(page,'enable');
    const bob=readingCalls().find(c=>c.user==='bob');
    assert.equal(bob.payload.edition_key,first.payload.edition_key);
    assert.deepEqual(rows.get('bob:'+memoryEdition),{},'导入游客阅读记录不授权导入游客背经卡片');
    assert.deepEqual(rows.get('alice:'+memoryEdition),{});
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),guestDeck),guestCards,'账号切换不改写游客卡片');
    assert.equal(bob.payload.guest_import[mark+':'+first.payload.edition_key],'1');
    assert.equal(bob.payload.guest_import[positions+':'+first.payload.edition_key],guestPos);
    assert.equal(cloud()[mark+':'+first.payload.edition_key],'0');
    assert.deepEqual(desktop.errors,[]);assert.deepEqual(phone.errors,[]);
    await desktop.c.close();await phone.c.close();

    await reopenedLogin(browser);await renewalRecovery(browser);
    if(process.env.PREVIEW_FILE){
      const file=await context(browser,false,{offline:true});
      await file.page.goto(pathToFileURL(path.resolve(process.env.PREVIEW_FILE)).href);await ready(file.page);
      assert.equal(await control(file.page,'open').isVisible(),false);assert.deepEqual(file.errors,[]);await file.c.close();
    }
    console.log('V25 browser: guest, OTP, consent, profile isolation, persistent phone login, refresh locking and cross-tab logout passed');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
