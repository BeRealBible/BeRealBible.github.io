'use strict';
// node test-v25-memory-sync-browser.cjs <web root> [Android merged assets/web]
// Both browser contexts and every response, including OTP and RPC, are local synthetic fixtures.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
assert.ok(process.argv[2],'请提供网页根目录，可再提供含账号模块的完整安卓合并资源根目录');
const web=fs.realpathSync(process.argv[2]),android=process.argv[3]&&fs.realpathSync(process.argv[3]);
const origin='http://127.0.0.1:37135',api='https://v25-memory-fixture.supabase.co';
const config={url:api,publishableKey:'sb_publishable_demo',notesOrigin:origin,pagesIsolationVerified:true,
  noteReanchorEnabled:true,noteSpanEnabled:true};
const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'apikey,authorization,content-type',
  'access-control-allow-methods':'GET,POST,PUT,OPTIONS'};
const users={a:{id:'10000000-0000-4000-8000-000000000001',email:'reader-a@example.test'},
  b:{id:'10000000-0000-4000-8000-000000000002',email:'reader-b@example.test'}};
const scope=id=>new URL(api).hostname+':'+users[id].id;
const card=(ref,pinned=false)=>({code:'GEN',ref,count:0,...(pinned?{pinned:true}:{})});
const key=(ref,pin=false)=>'paper-bible-v25-trails-v1:memory:'+(pin?'pin:':'')+'GEN.'+ref+':memory-v1';
const guest=[card('3:15')],other=[card('2:8')],shared='1:1–2',left='1:4',right='1:9';
const cloud={a:{},b:{}},prefs={a:{},b:{}},calls=[],issues=[];
const size=x=>Buffer.byteLength(JSON.stringify(x)),object=x=>x&&typeof x==='object'&&!Array.isArray(x);
function exchange(who,payload,device){
  // 20261123000100_v25_account.sql, plus a guard against writing the real reading profile.
  const {edition_key:edition,changes,guest_import:imports}=payload;
  assert.deepEqual(Object.keys(payload).sort(),['changes','edition_key','guest_import']);
  assert.equal(edition,'memory-v1','未启用阅读记录同步，不得访问阅读档');
  assert.ok(object(changes)&&object(imports)&&size(changes)+size(imports)<=2097152);
  for(const [k,v] of [...Object.entries(imports),...Object.entries(changes)]){
    assert.match(k,/^[a-zA-Z0-9:~_@.–-]{1,240}$/u);
    assert.match(k,/^paper-bible-v25-trails-v1:memory:(pin:)?[A-Z0-9]+\.\d+:\d+(?:–\d+)?:memory-v1$/u);
    assert.ok(typeof v==='string'&&size(v)<=393216);
  }
  const next={...imports,...cloud[who],...changes};
  assert.ok(size(next)<=2097152);
  calls.push({who,device,keys:[...Object.keys(changes),...Object.keys(imports)]});
  return cloud[who]=next;
}
async function serve(r,d){
  const req=r.request(),u=new URL(req.url()),method=req.method();
  if(u.origin===api){
    if(d.offline)return r.abort('internetdisconnected');
    const send=(json,status=200)=>r.fulfill({json,status,headers});
    if(method==='OPTIONS')return r.fulfill({status:204,headers});
    const who=req.headers().authorization?.replace(/^Bearer /,''),body=req.postDataJSON();
    if(u.pathname==='/auth/v1/otp')return send({});
    if(u.pathname==='/auth/v1/verify'){
      const name=Object.keys(users).find(k=>users[k].email===body.email);
      if(!name||body.token!=='123456')return send({},403);
      return send({user:users[name],access_token:name,refresh_token:'fixture-'+name,expires_in:3600});
    }
    if(!Object.hasOwn(users,who))return send({},401);
    if(u.pathname==='/auth/v1/logout')return send({});
    if(u.pathname==='/auth/v1/user'){
      if(method==='PUT'){
        assert.ok(Object.keys(body.data).every(k=>/^paper_v25_pref_/.test(k)),'卡组不可写入用户偏好');
        Object.assign(prefs[who],body.data);
      }
      return send({id:users[who].id,user_metadata:prefs[who]});
    }
    if(/^\/rest\/v1\/rpc\/paper_v25_note_list(?:_v2)?$/.test(u.pathname)||
       (method==='GET'&&u.pathname==='/rest/v1/paper_v25_notes'))return send([]);
    assert.equal(u.pathname,'/rest/v1/rpc/paper_v25_sync');assert.equal(method,'POST');
    return send(exchange(who,body,d.name));
  }
  assert.equal(u.origin,origin,'禁止外连');assert.equal(method,'GET');
  if(u.pathname==='/v25/account-config.js')return r.fulfill({contentType:'text/javascript',body:
    'window.V25_ACCOUNT_CONFIG='+JSON.stringify(config)+';'});
  if(d.native&&/^\/android\/(status-bar\/(hidden|visible)|qap-cache|qap-refresh|core-version)$/.test(u.pathname))
    return r.fulfill({json:{state:'unavailable'}});
  if(u.pathname==='/favicon.ico')return r.fulfill({status:204});
  const f=path.resolve(d.dir,decodeURIComponent(u.pathname.slice(1))||'index.html');
  assert.ok(f.startsWith(d.dir+path.sep)&&fs.existsSync(f)&&fs.realpathSync(f).startsWith(d.dir+path.sep),'缺少本地资源 '+u.pathname);
  return r.fulfill({path:f});
}
async function device(browser,mobile,local){
  const native=!!(mobile&&android),dir=native?android:web,name=native?'Android':mobile?'手机网页':'电脑网页';
  const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
  assert.ok(html.includes('v25/account-config.js')&&html.includes('v25/account.js'),'需要完整账号入口，不接受剔除账号脚本的游客快照');
  assert.equal(html.includes('android-host.js'),native);
  const ctx=await browser.newContext({viewport:{width:mobile?412:1280,height:915},hasTouch:mobile,isMobile:mobile,
    locale:'zh-CN',serviceWorkers:'block',reducedMotion:'reduce',acceptDownloads:false});
  const d={ctx,name,native,dir,offline:false};
  await ctx.route('**/*',r=>serve(r,d).catch(e=>{issues.push(e.message);return r.abort().catch(()=>{});}));
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  await ctx.addInitScript(seed=>{
    if(top!==window||location.origin!==seed.origin)return;
    localStorage.setItem('paper:v25:first-guide:1','seen');
    for(const [k,rows] of Object.entries(seed.decks)){
      const name='paper:v25:memory:1:'+k;
      if(localStorage.getItem(name)===null)localStorage.setItem(name,JSON.stringify(rows));
    }
  },{origin,decks:{[scope('a')]:local,[scope('b')]:other,guest}});
  const page=d.page=await ctx.newPage();
  page.on('pageerror',e=>issues.push(name+': '+e.message));
  page.setDefaultTimeout(12000);
  await page.goto(origin+'/?ref=GEN.1:1&curl=off',{waitUntil:'domcontentloaded'});
  await page.locator('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:90000});
  assert.equal(await page.evaluate(()=>window.PAPER_ANDROID===true),native);
  assert.ok(await page.evaluate(()=>!!window.V25Account&&typeof window.V25MemorySync?.records==='function'));
  return d;
}
const control=(d,id)=>d.page.locator('#paper-account-'+id);
async function login(d,id){
  const p=d.page;
  if(!await control(d,'dialog').isVisible())await p.evaluate(()=>V25Account.openDialog());
  await control(d,'email').fill(users[id].email);
  await control(d,'send').locator('button[type=submit]').click();
  await control(d,'code').fill('123456');
  await control(d,'verify').locator('button[type=submit]').click();
  await p.waitForFunction(s=>V25Account.notesScope===s,scope(id));
  assert.equal(await p.evaluate(()=>V25Account.usingProfile),false);
  await control(d,'close').click();
}
const canon=rows=>rows.map(c=>c.code+'.'+c.ref+(c.pinned?'*':'')).sort();
async function expectDeck(d,want){
  try{
    await d.page.waitForFunction(expected=>{
      const got=window.V25MemorySync.records().map(c=>c.code+'.'+c.ref+(c.pinned?'*':'')).sort();
      return JSON.stringify(got)===JSON.stringify(expected);
    },canon(want),{polling:100,timeout:18000});
  }catch{
    assert.deepEqual(issues,[]);
    assert.deepEqual(canon(await d.page.evaluate(()=>V25MemorySync.records())),canon(want),d.name+' 卡组/置顶不符');
  }
}
async function waitCloud(check){
  for(let n=0;n<120;n++){
    assert.deepEqual(issues,[]);
    if(check())return;
    await new Promise(r=>setTimeout(r,100));
  }
  throw Error('未收到背经同步：'+JSON.stringify(calls));
}
async function foreground(d){
  await d.page.bringToFront();
  await d.page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
}

(async()=>{
  const browser=await chromium.launch({headless:true,args:['--disable-background-networking','--no-first-run'],
    ...(process.env.BROWSER_EXE?{executablePath:process.env.BROWSER_EXE}:{channel:'chrome'})});
  try{
    const a=[card(shared),card(left,true)],b=[card(shared,true),card(right)];
    const pc=await device(browser,false,a),phone=await device(browser,true,b);
    assert.deepEqual(calls,[],'游客绝不请求账号卡组');
    await login(pc,'a');await expectDeck(pc,a);
    await waitCloud(()=>cloud.a[key(shared)]&&cloud.a[key(left)]&&cloud.a[key(left,true)]);
    await login(phone,'a');
    const merged=[card(shared,true),card(left,true),card(right)];
    await expectDeck(phone,merged);
    await waitCloud(()=>cloud.a[key(shared,true)]&&cloud.a[key(right)]);
    await foreground(pc);await expectDeck(pc,merged);
    assert.ok([pc,phone].every(d=>calls.some(c=>c.device===d.name&&c.who==='a'&&c.keys.length)));
    assert.equal(Object.keys(cloud.a).filter(k=>!k.includes(':pin:')).length,3,'重复选段只产生一个收藏键');
    assert.deepEqual(issues,[]);
    console.log('PASS 自动合并：电脑网页 + '+phone.name+'，独立登录、重叠五节内选段、去重及置顶');

    // Exercise an actual delete, not an edit to a private model or mocked storage.
    const p=pc.page,prior=cloud.a[key(left)];
    pc.offline=true;await pc.ctx.setOffline(true);
    await p.waitForFunction(()=>!navigator.onLine);
    await p.evaluate(()=>PaperImmersion.showChrome());
    await p.locator('.rh-more').click();await p.locator('#memory-more [aria-controls="memory-deck"]').click();
    const view='paper:v25:memory-view:1:'+scope('a'),originalPrefs=JSON.stringify(prefs.a);
    await p.locator('.mw-nav [data-order]').click();
    await p.locator('.mw-menu [data-value="walk"]').click();
    await p.locator('.mw-menu [data-limit="5"]').click();
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),view),null,'未完成的模式和数量不写入账号的本机偏好');
    await p.locator('.mw-menu [data-done]').click();
    assert.equal(await p.locator('.mc-item').count(),3);
    assert.equal(await p.locator('.mc-top [data-total]').innerText(),'共 3 张 · 随机 3 张');
    assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),view),{order:'walk',limit:5});
    const row=p.locator('.mc-item').filter({has:p.locator('.mc-caption strong',{hasText:'创世记 '+left})});
    await row.press('Shift+F10');
    await p.locator('.mw-manage [data-delete]').click();
    await p.locator('#mw-confirm [data-confirm-delete]').click();
    const remaining=[card(shared,true),card(right)];
    await expectDeck(pc,remaining);await expectDeck(phone,merged);
    assert.equal(cloud.a[key(left)],prior,'离线只改本机，另一端的卡片不应提前消失');
    pc.offline=false;await pc.ctx.setOffline(false);
    await waitCloud(()=>cloud.a[key(left)]!==prior);
    await foreground(phone);await expectDeck(phone,remaining);
    await foreground(pc);await expectDeck(pc,remaining);
    assert.deepEqual(issues,[]);
    assert.equal(await phone.page.evaluate(k=>localStorage.getItem(k),view),null,'同账号另一设备不接收浏览偏好');
    assert.equal(JSON.stringify(prefs.a),originalPrefs,'排序、数量不写入线上偏好');
    assert.equal(await p.locator('.mc-top [data-total]').innerText(),'共 2 张 · 随机 2 张');
    console.log('PASS 真实离线删除、恢复联网自动补传、另一端读取删除标记');

    // Editing on either mobile reader queues a deletion plus a new range.
    const app=phone.page;
    await app.bringToFront();await app.evaluate(()=>PaperImmersion.showChrome());
    await app.locator('.rh-more').tap();await app.locator('#memory-more [aria-controls="memory-deck"]').tap();
    const edit=app.locator('.mw-nav [data-edit]');
    assert.ok(await edit.isDisabled());
    await app.locator('.mc-item').filter({hasText:'创世记 '+shared}).tap();
    await edit.tap();
    const paper=app.locator('.mw-leaf[data-place="0"] .mw-scroll');
    await paper.locator('svg').waitFor();
    const save=app.locator('.mw-manage [data-save-range]');
    await save.waitFor();assert.ok(await save.isDisabled());
    phone.offline=true;await phone.ctx.setOffline(true);await app.waitForFunction(()=>!navigator.onLine);
    await paper.locator('text[data-role=body][data-ref="1:3"]').filter({hasText:'光'}).first().tap();
    assert.ok(await save.isEnabled());await save.tap();
    const changed=[card('1:1–3'),card(right)];
    await expectDeck(phone,changed);await expectDeck(pc,remaining);
    phone.offline=false;await phone.ctx.setOffline(false);
    await waitCloud(()=>cloud.a[key(shared)]==='0'&&cloud.a[key(shared,true)]==='0'&&Number(cloud.a[key('1:1–3')])>0);
    await foreground(pc);await expectDeck(pc,changed);
    console.log('PASS '+phone.name+' 单选编辑、离线替换，恢复联网后电脑网页仅保留新范围');

    await p.evaluate(()=>V25Account.openDialog());
    await control(pc,'logout').click();await p.waitForFunction(()=>!V25Account.notesScope);
    assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('paper:v25:memory:1:guest'))),guest);
    const accountA={...cloud.a};
    await login(pc,'b');await expectDeck(pc,other);
    await waitCloud(()=>cloud.b[key('2:8')]);
    await p.evaluate(()=>PaperImmersion.showChrome());
    await p.locator('.rh-more').click();await p.locator('#memory-more [aria-controls="memory-deck"]').click();
    assert.equal(await p.locator('.mw-nav [data-order]').evaluate(n=>n.value),'recent');
    assert.equal(await p.locator('.mw-menu [data-limit][aria-checked=true]').getAttribute('data-limit'),'0');
    console.log('PASS 随机偏好仅留本设备，账号隔离且不进入同步');
    assert.deepEqual(cloud.a,accountA);
    assert.deepEqual(Object.keys(cloud.b).filter(k=>!k.includes(':pin:')),[key('2:8')]);
    assert.ok(!cloud.a[key('3:15')]&&!cloud.b[key('3:15')],'游客卡片不可自动归入登录账号');
    await expectDeck(phone,changed);
    assert.deepEqual(issues,[]);
    console.log('PASS 切换登录身份、游客隔离、无需开启阅读同步，未访问真实账号');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
