'use strict';
// node test-v25-related-browser.cjs <web or merged Android> <fresh evidence directory> [--pc]
// Touch through More, both card collections and the real note library. Only
// guest fixtures and synthetic account RPCs. No personal profile or network.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fs.realpathSync(process.argv[2]),out=path.resolve(process.argv[3]),pc=process.argv.includes('--pc');
const android=fs.existsSync(path.join(root,'android-host.js')),width=pc?1280:320;
const origin=android?'https://berealbible.github.io':'https://related.reader.invalid';
const api='https://related-test.supabase.co',host=new URL(api).hostname;
const session={id:'27426463-0000-0000-0000-000000000001',email:'test@example.test',access:'fixture',refresh:'fixture',expiry:Date.now()/1000+3600};
const scope=android?'guest':host+':'+session.id;
const prefix='paper-bible-v25-private-notes-v1:',title='以弗所书 3:1–2',zero='以弗所书 3:8';
const notes=[
  ['甲：两个锚点只列一次。',['EPH',3,1,1],['EPH',3,4,4]],
  ['乙：第二节与这一段重叠。',['EPH',3,2,3]],
  ['仅第三节，不属于当前卡片。',['EPH',3,3,3]],
  ['正文提及弗 3:1，不等于这节的笔记。',['EPH',3,10,10]],
  ['另一个账号的第一节。',['EPH',3,1,1]]
].map(([text,...refs],i)=>{
  const t=Date.UTC(2026,10,27-i);
  return {id:'N:'+i,text,refs,anchorObjects:refs,times:{created:t,updated:t,days:[]}};
});
const cards=[...Array.from({length:10},(_,i)=>({code:'GEN',ref:'1:'+(1+2*i),count:0})),
  {code:'EPH',ref:'3:1–2',count:0},{code:'EPH',ref:'3:8',count:0}];
const report={android,width,checks:[],errors:[],states:[]};
const pass=msg=>{report.checks.push(msg);console.log('PASS',msg);};
let resume;
const pending=new Promise(resolve=>{resume=resolve;});
const collections={};
async function serve(r){
  const req=r.request(),u=new URL(req.url());
  if(!android&&u.origin===api){
    const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'apikey,authorization,content-type',
      'access-control-allow-methods':'GET,POST,PUT,OPTIONS'};
    if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
    const send=json=>r.fulfill({headers,json}),name=u.pathname.split('/').at(-1);
    if(name==='user')return send({id:session.id,user_metadata:{}});
    if(name==='paper_v25_sync'){
      const {edition_key,guest_import,changes}=req.postDataJSON();
      return send(Object.assign(collections[edition_key]??={},guest_import,changes));
    }
    if(name.startsWith('paper_v25_note_list')){
      await pending;
      return send(notes.slice(0,4).map(n=>({note_key:n.id,refs:n.refs,anchor_objects:n.refs,body:n.text,revision:1})));
    }
    throw Error('Unexpected synthetic RPC: '+name);
  }
  assert.equal(u.origin,origin);assert.equal(req.method(),'GET');
  if(u.pathname==='/fixtures')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Setup</title>'});
  if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unavailable'}});
  if(!android&&u.pathname==='/v25/account-config.js')return r.fulfill({contentType:'text/javascript',
    body:'window.V25_ACCOUNT_CONFIG='+JSON.stringify({url:api,publishableKey:'sb_publishable_demo',notesOrigin:origin,
      pagesIsolationVerified:true,noteReanchorEnabled:true,noteSpanEnabled:true})});
  const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
  assert.ok(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.realpathSync(file).startsWith(root+path.sep),u.pathname);
  return r.fulfill({path:file});
}
async function fixture(page){
  await page.goto(origin+'/fixtures');
  const edition=fs.readFileSync(path.join(root,'v25-original-data.js'),'utf8').match(/"edition":"([^"]+)"/)[1];
  await page.evaluate(async({android,scope,session,host,cards,notes,prefix,edition})=>{
    localStorage.setItem('paper:v25:first-guide:1','seen');
    if(!android)sessionStorage.setItem('paper:v25:account:session:'+host,JSON.stringify({session}));
    localStorage.setItem('paper:v25:memory:1:'+scope,JSON.stringify(cards));
    for(const id of [...cards.map(r=>r.code+'.'+r.ref.split('–')[0]),'EPH.3:2'])
      localStorage.setItem('paper-bible-highlights-v1:library:'+id+'~mark~verse:'+edition,'1');
    const key=n=>prefix+encodeURIComponent(n.id==='N:4'?host+':27426463-0000-0000-0000-000000000002':scope)+':'+encodeURIComponent(n.id);
    if(android)await new Promise((resolve,reject)=>{
      const open=indexedDB.open('brb-local-study',1);
      open.onupgradeneeded=()=>{for(const k of ['notes','restore'])open.result.createObjectStore(k);};
      open.onerror=reject;
      open.onsuccess=()=>{
        const tx=open.result.transaction(['notes'],'readwrite');
        for(const n of notes)tx.objectStore('notes').put(JSON.stringify(n),key(n));
        tx.onabort=reject;tx.oncomplete=()=>{open.result.close();resolve();};
      };
    });
    else localStorage.setItem(key(notes[4]),JSON.stringify(notes[4]));
  },{android,scope,session,host,cards,notes,prefix,edition});
  await page.goto(origin+'/?ref=GEN.1:1&curl=off',{waitUntil:'domcontentloaded',timeout:90000});
  await page.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:60000});
  assert.equal(await page.evaluate(()=>!!window.PAPER_ANDROID),android);
  assert.equal(await page.evaluate(()=>V25Account?.notesScope||'guest'),scope);
}
async function run(page){
  const $=s=>page.locator(s),wait=ms=>page.waitForTimeout(ms);
  const tap=async(s,options)=>{await (typeof s==='string'?$(s):s)[pc?'click':'tap'](options);await wait(120);};
  const shot=name=>page.screenshot({path:path.join(out,name+'.png'),scale:'css'});
  const back=async()=>{
    if(android)assert.ok(await page.evaluate(()=>V25OverlayBack.back()));
    else await page.keyboard.press('Escape');
    await wait(300);
  };
  const deck='#memory-deck',nav=deck+' .mw-nav',trigger=nav+' [data-related]';
  const menu=deck+' .mw-related[role=menu]',existing=menu+' [data-related-notes]';
  const leaf=deck+' .mw-leaf[data-place="0"]',paper=leaf+' .mw-scroll';
  const list=deck+' .mc-list',item=label=>$(list+' .mc-item').filter({hasText:label});
  const library='#note-library[open]',field=library+' .study-notes__field:visible';
  // Check the bar before opening the modal shield, then the menu itself.
  async function fits(selector,count){
    const boxes=await $(selector).evaluate(group=>[...group.querySelectorAll('button')].filter(n=>n.getClientRects().length).map(n=>{
      const r=n.getBoundingClientRect();
      return {text:n.innerText,ok:r.left>=-.5&&r.right<=innerWidth+.5&&r.top>=-.5&&r.bottom<=innerHeight+.5&&
        r.width>=36&&r.height>=36&&group.scrollWidth<=group.clientWidth+1&&
        n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
    }));
    assert.equal(boxes.length,count);
    assert.ok(boxes.every(b=>b.ok),selector+' hit targets: '+JSON.stringify(boxes));
  }
  async function openMenu(detail,count,checkLoad=false){
    if(!await $(deck+'[data-tools]').count()){
      if(detail)await tap(paper);else await tap('.mc-list',{position:{x:3,y:4}});
    }
    await fits(nav,7);await tap(trigger);await $(menu).waitFor();
    assert.equal(await $(trigger).getAttribute('aria-expanded'),'true');
    const names=await $(menu+' button:visible').allTextContents();
    assert.equal(names.length,3);assert.deepEqual(names.slice(0,2).map(s=>s.trim()),['去读经','记笔记']);
    if(checkLoad){
      assert.equal(await $(existing).innerText(),'看已有笔记（加载中）');
      assert.ok(await $(existing).isDisabled());await shot('loading');resume();
    }
    await $(existing).filter({hasText:'看已有笔记（'+count+'）'}).waitFor();
    assert.equal(await $(existing).isDisabled(),count===0);
    await fits(menu,3);
  }
  async function state(detail){
    const text=await $(detail?leaf+' .mw-foot strong':list+' .mc-item[aria-pressed=true] strong').innerText();
    assert.equal(text,title);
    return {text,scroll:await $(detail?paper:list).evaluate(n=>n.scrollTop),round:await $(detail?'[data-mw-counter]':'.mc-top [data-total]').textContent()};
  }
  async function restored(detail,was){
    await $(detail?paper:list).waitFor();await wait(350);
    const now=await state(detail);report.states.push({was,now});
    assert.equal(now.round,was.round);assert.ok(Math.abs(now.scroll-was.scroll)<=2,'return scroll '+JSON.stringify({was,now}));
    assert.ok(await $(menu).isHidden());
  }
  async function read(detail,was){
    await tap(menu+' [data-go-reader]');await $('#memory-return').waitFor();
    assert.ok(await $(deck).isHidden());assert.equal(await $('.compare-slip:visible').count(),0);
    await page.waitForFunction(()=>{
      const page=V25OriginalData.lookup('EPH','3:1'),spread=+document.querySelector('#stage').dataset.spread;
      return (page===spread||page===spread+1)&&[...document.querySelectorAll('#book .paper text[data-ref="3:1"][data-role="body"]')].some(t=>{
        const r=t.getBoundingClientRect();return r.width&&r.height&&r.right>0&&r.left<innerWidth&&r.top<innerHeight&&r.bottom>0;
      });
    });
    if(android&&detail)await back();else await tap('#memory-return');
    await restored(detail,was);
  }
  for(const marked of [false,true]){
    const label=marked?'highlights':'deck';
    await page.evaluate(()=>PaperImmersion.showChrome());await wait(300);
    await tap('.rh-more');await tap('#memory-more '+(marked?'[data-highlights]':'[aria-controls=memory-deck]'));
    await item(title).waitFor();assert.ok(await $(trigger).isDisabled());
    await tap(item(title));const before=await state(false);
    assert.ok(before.scroll>0,'fixture must scroll the list');
    await openMenu(false,2,!android&&!marked);await shot(label+'-list');
    await read(false,before);
    await tap(item(zero));await openMenu(false,0);await shot(label+'-zero');
    await back();assert.ok(await $(menu).isHidden()&&await $(list).isVisible());
    await tap(item(title));await tap(nav+' [data-cards]');await $(paper+' svg').first().waitFor();await wait(320);
    await $(paper).evaluate(n=>n.scrollTop=145);await wait(200);
    const card=await state(true);assert.ok(card.scroll>100,'fixture must scroll within real context');
    await openMenu(true,2);await shot(label+'-card');
    await tap(existing);
    const rows=$(library+'[data-related] .nl-entry');
    await rows.first().waitFor();
    assert.deepEqual((await rows.evaluateAll(es=>es.map(n=>n.dataset.noteId))).sort(),['N:0','N:1']);
    await shot(label+'-notes');
    await tap(rows.filter({hasText:'甲：'}).locator('.nl-row'));
    await $(library+' .nl-read .nl-page').waitFor();await back();
    await rows.first().waitFor();await tap(library+' .nl-exit');
    await $(library).waitFor({state:'detached'});await restored(true,card);
    await openMenu(true,2);await tap(menu+' [data-write-note]');await $(field).waitFor();
    assert.deepEqual(await $(library+' .study-notes__ref-link').evaluateAll(es=>es.map(n=>n.getAttribute('aria-label'))),['查看关联经文：'+title]);
    await back();await $(library).waitFor({state:'detached'});await restored(true,card);
    await openMenu(true,2);await read(true,card);await shot(label+'-restored');
    pass(label+': related menu, exact counts, list/card reading, note detail, editor anchors and scroll restoration');
    await back();await $(list).waitFor();await back();await $(deck).waitFor({state:'hidden'});
  }
  assert.deepEqual(report.errors,[]);
}
(async()=>{
  fs.mkdirSync(out,{recursive:true});assert.deepEqual(fs.readdirSync(out),[]);
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE,args:['--disable-background-networking']});
  try{
    const ctx=await browser.newContext({viewport:{width,height:pc?860:700},hasTouch:!pc,isMobile:!pc,
      locale:'zh-CN',serviceWorkers:'block',reducedMotion:'reduce',acceptDownloads:false});
    await ctx.route('**/*',r=>serve(r).catch(e=>{report.errors.push(e.message);return r.abort();}));
    await ctx.routeWebSocket('**/*',ws=>{report.errors.push('unexpected socket');ws.close();});
    const p=await ctx.newPage();p.setDefaultTimeout(8500);p.on('pageerror',e=>report.errors.push(e.message));
    try{await fixture(p);await run(p);report.pass=true;}
    catch(e){report.failure=e.stack;await p.screenshot({path:path.join(out,'failure.png'),scale:'css'}).catch(()=>{});throw e;}
    finally{resume();await ctx.close();}
  }finally{fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify(report,null,2));await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
