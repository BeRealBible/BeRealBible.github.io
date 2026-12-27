'use strict';
// Synthetic notes only. Pass the merged Android assets/web to exercise the guest vault.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=fs.realpathSync(process.argv[2]||__dirname),android=fs.existsSync(path.join(dir,'android-host.js'));
const demo=process.argv[3]==='--demo';
const origin='http://127.0.0.1:37217',api='https://library-test.supabase.co';
const user={id:'27426463-0000-0000-0000-000000000001',email:'one@example.test'};
const examples=[
  ['安静下来，才发现这句话说的是「今天」。不必在今天就把明天的担忧也背起来。',['MAT',6,34,34],
   ['PSA',23,1,3],['MRK',9,24,24],['LUK',6,31,31],['ACT',1,8,8],['ROM',8,28,28],
   ['GAL',5,22,23],['EPH',2,8,9],['JAS',1,5,5],['REV',22,21,21]],
  ['爱不是抽象的道理。今天要留出时间，认真听一个人把话说完。',['JHN',3,16,17],['1CO',13,4,7]],
  ['清早读这一篇，想起昨天散步时经过的小溪。水流不急，却从没有停过。',['PSA',1]],
  ['面对未知时，我总想先得到整张地图。这里却只说，你要去。',['GEN',12,1,3]],
  ['关于盼望，再读一次这段经文。',['ROM',5,3,5]],
  ['带着温柔回答。',['PRO',15,1,1]],
  ['明天见面时，先问问她最近过得怎样。\n\n别急着给建议。',['JHN',3,16,16]],
  ['记得停下来，回想这一路。',['GEN',1,31,2,3]],
  [demo?'读到这里，想起那次迟来的道歉。承认自己的亏欠比解释更需要勇气。':'长文测试。'.repeat(300)+'等候清晨',['JHN',3,18,19]],
  [demo?'在路上停一停，留心那些原本会错过的相遇。':'<img src=x onerror=alert(1)>',['JHN',4,1,1]]
];
const many=process.argv[3]==='--large';
if(many){
  examples.length=0;
  for(let i=0;i<1200;i++)examples.push(['第'+i+'份 回顾 '+(i%10?'':'祷告 ')+'安静地读经。'.repeat(48)+'仍有盼望。',['JHN',3,16,16]]);
}
const data=examples.map(([text,...refs],i)=>{
  const t=Date.UTC(2026,10,28-i*5);
  return {id:'N:'+i,text,refs:refs[0].length===5?[['GEN',1,31,31],['GEN',2,1,3]]:refs,
    anchorObjects:refs,times:{created:t,updated:t,days:[]}};
});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:!demo});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'zh-CN',
    reducedMotion:'reduce',serviceWorkers:'block'});
  const errors=[],writes=[],privateKinds={};
  let remote=data.map(n=>({note_key:n.id,refs:n.refs,anchor_objects:n.anchorObjects,body:n.text,revision:1})),complete;
  const hold=new Promise(resolve=>complete=resolve);
  const route=async r=>{
    const req=r.request(),u=new URL(req.url());
    if(!android&&u.origin===api){
      const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'apikey,authorization,content-type','access-control-allow-methods':'POST,OPTIONS'};
      const send=json=>r.fulfill({headers,json});
      if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
      if(u.pathname.endsWith('/otp'))return send({});
      if(u.pathname.endsWith('/verify'))return send({access_token:'a',refresh_token:'a',expires_in:3600,user});
      if(u.pathname.endsWith('/paper_v25_sync')&&req.postDataJSON().edition_key==='note-kinds-v1')
        return send(Object.assign(privateKinds,req.postDataJSON().changes));
      if(u.pathname.includes('paper_v25_note_list')){await hold;return send(remote);}
      if(u.pathname.includes('paper_v25_note_write')){
        const args=req.postDataJSON();writes.push(args);
        const row=remote.find(n=>n.note_key===args.anchor_key);
        row.body=args.note_body;row.revision++;return send({ok:true,revision:row.revision});
      }
      return send({});
    }
    if(u.origin!==origin||req.method()!=='GET')return r.abort();
    if(u.pathname==='/setup')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>before</title>'});
    if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unavailable'}});
    if(!android&&u.pathname==='/v25/account-config.js')return r.fulfill({contentType:'text/javascript',body:
      'window.V25_ACCOUNT_CONFIG='+JSON.stringify({url:api,publishableKey:'sb_publishable_demo',notesOrigin:origin,pagesIsolationVerified:true,noteReanchorEnabled:true,noteSpanEnabled:true})});
    const f=path.resolve(dir,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
    if(!f.startsWith(dir+path.sep)||!fs.existsSync(f))return r.fulfill({status:404,body:''});
    return r.fulfill({path:f});
  };
  await ctx.route('**/*',route);
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  let page;
  const $=s=>page.locator(s),lib=()=>$('#note-library'),tap=s=>$(s).tap(),body=()=>$('.nl-page .study-notes__view-text').innerText();
  const sizeOf=s=>$(s).first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
  const settings='.nl-settings',prefs='#nl-preferences',larger=prefs+' [data-larger]',reset=prefs+' [data-reset]';
  const detailText='.nl-page .study-notes__view-text';
  async function shot(name){
    if(process.env.NOTE_SHOTS)await page.screenshot({path:path.join(process.env.NOTE_SHOTS,(android?'app-':'web-')+name+'.png')});
  }
  async function boot(width,setup=false){
    page=await ctx.newPage();page.setDefaultTimeout(5500);page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    await page.setViewportSize({width,height:844});
    if(setup){
      await page.goto(origin+'/setup');
      await page.evaluate(async ({android,data})=>{
        localStorage.setItem('paper:v25:first-guide:1','seen');
        if(android)await new Promise((resolve,reject)=>{
          const req=indexedDB.open('brb-local-study',1);
          req.onupgradeneeded=()=>{req.result.createObjectStore('notes');req.result.createObjectStore('restore');};
          req.onsuccess=()=>{
            const tx=req.result.transaction(['notes'],'readwrite');
            for(const item of data)tx.objectStore('notes').put(JSON.stringify(item),'paper-bible-v25-private-notes-v1:guest:'+encodeURIComponent(item.id));
            tx.oncomplete=()=>{req.result.close();resolve();};tx.onabort=reject;
          };
        });
      },{android,data});
    }
    await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:90000});
    await page.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:90000});
    await page.waitForTimeout(280);
  }
  const enter=async()=>{await page.evaluate(()=>PaperImmersion.showChrome());await tap('.rh-more');await tap('#memory-more [aria-controls="note-library"]');};
  async function back(){
    await page.waitForTimeout(180);
    if(android)assert.ok(await page.evaluate(()=>V25OverlayBack.back()));
    else await page.goBack();
    await page.waitForTimeout(180);
  }
  if(!android){
    const desktop=await browser.newContext({viewport:{width:550,height:780},reducedMotion:'reduce',serviceWorkers:'block'});
    await desktop.route('**/*',route);await desktop.routeWebSocket('**/*',ws=>ws.close());
    const pc=await desktop.newPage();await pc.goto(origin+'/');
    await pc.waitForSelector('html[data-pc-finder]',{state:'attached'});
    assert.equal(await pc.locator('#note-library').count(),0);
    assert.equal(await pc.locator('#memory-more button').count(),3);
    assert.equal(await pc.locator('#memory-more #rd-switch').count(),1);
    assert.equal(await pc.locator('#memory-more [aria-controls="memory-deck"]').count(),1);
    assert.equal(await pc.locator('#memory-more [data-highlights]').count(),1);
    await desktop.close();
  }
  await boot(android?390:680,true);await enter();
  if(!android)await page.setViewportSize({width:390,height:844});
  if(demo&&android){
    await page.exposeFunction('toggleFold',async()=>{
      await page.setViewportSize({width:page.viewportSize().width===390?812:390,height:844});
    });
    await page.evaluate(()=>addEventListener('keydown',e=>{if(e.key==='F2'){e.preventDefault();window.toggleFold();}}));
    await page.waitForEvent('close',{timeout:0});return;
  }
  if(!android){
    await tap('.nl-login');await $('#paper-account-email').fill(user.email);
    await $('#paper-account-send button[type=submit]').click();await $('#paper-account-code').fill('123456');
    await $('#paper-account-verify button[type=submit]').click();await $('#paper-account-enable').waitFor();
    await $('#paper-account-close').click();
    await lib().waitFor();
    await page.evaluate(data=>{
      for(const item of data.slice(0,-1)){
        const key='paper-bible-v25-private-notes-v1:'+encodeURIComponent(V25Account.notesScope)+':'+encodeURIComponent(item.id);
        localStorage.setItem(key,JSON.stringify(item));
      }
      dispatchEvent(new StorageEvent('storage',{key:null}));
    },data);
    complete();
  }
  if(process.argv[3]==='--keyboard'){
    // Both overlay keyboards (visual viewport only) and WebView adjustResize.
    const field=$('.nl-page .study-notes__field:visible');
    async function keyboard(height,resize){
      if(resize)await page.setViewportSize({width:390,height:height||844});
      else await page.evaluate(h=>{
        const v=visualViewport;
        for(const [key,value] of Object.entries({height:h,offsetTop:22})){
          if(h)Object.defineProperty(v,key,{configurable:true,value});else delete v[key];
        }
        v.dispatchEvent(new Event('resize'));
      },height);
      await page.waitForTimeout(160);
    }
    const geometry=()=>field.evaluate(el=>{
      const page=el.closest('.nl-page'),bar=page.querySelector('.study-material__header').getBoundingClientRect();
      const r=el.getBoundingClientRect(),c=getComputedStyle(el),v=visualViewport,lh=parseFloat(c.lineHeight);
      const line=el.value.slice(0,el.selectionEnd).split('\n').length;
      const caret=r.top+el.clientTop+parseFloat(c.paddingTop)+(line-1)*lh-el.scrollTop;
      const save=page.querySelector('.study-notes__save'),s=save.getBoundingClientRect();
      return {height:r.height,top:r.top,limit:v.offsetTop+v.height,header:bar.bottom,caret,lineEnd:caret+lh,
        focused:document.activeElement===el,inset:el.style.getPropertyValue('--note-keyboard-inset'),
        save:s.top>=v.offsetTop-1&&s.bottom<=v.offsetTop+v.height&&save.contains(document.elementFromPoint(s.x+s.width/2,s.y+s.height/2))};
    });
    async function check(name,resize){
      await field.waitFor();
      const original=await field.inputValue();
      await field.tap({position:{x:16,y:18}});
      const normal=await geometry();
      await shot(name+'-before');
      await keyboard(406,resize);
      const shown=await geometry();await shot(name+'-typing');
      assert.ok(shown.focused&&shown.save&&Math.abs(shown.height-normal.height)<1&&
        shown.limit-shown.top>=190,name+' should keep the original editor above the keyboard '+JSON.stringify({normal,shown}));
      const draft=Array(32).fill('编辑测试').join('\n');
      await field.fill(draft);
      await keyboard(268,resize);
      const end=await geometry();await shot(name+'-last-line');
      assert.ok(end.focused&&end.save&&end.lineEnd<end.limit-3&&end.caret>=end.header,name+' last line '+JSON.stringify(end));
      if(!resize){
        for(const width of [812,390]){
          await page.setViewportSize({width,height:844});await page.waitForTimeout(140);
          const folded=await geometry();
          assert.equal(await field.inputValue(),draft);
          assert.equal(await field.evaluate(el=>el.selectionEnd),draft.length);
          assert.ok(folded.focused&&folded.save&&folded.caret>=folded.header&&folded.lineEnd<folded.limit&&
            Math.abs(folded.height-normal.height)<1,name+' fold with keyboard '+JSON.stringify(folded));
        }
      }
      await field.evaluate(el=>{el.setSelectionRange(0,0);el.dispatchEvent(new Event('selectionchange',{bubbles:true}));});
      await page.waitForTimeout(125);
      const start=await geometry();
      assert.ok(start.caret>=start.header&&start.lineEnd<start.limit,name+' first line '+JSON.stringify(start));
      await keyboard(null,resize);
      const restored=await geometry();
      assert.ok(!restored.inset&&Math.abs(restored.height-normal.height)<1&&Math.abs(restored.top-normal.top)<1,
        name+' keyboard dismissal '+JSON.stringify({normal,restored}));
      await field.fill(original);
      console.log('PASS',name,'editor height',normal.height,shown.height,'visible',shown.limit-shown.top);
    }
    await tap('.nl-exit');await lib().waitFor({state:'hidden'});
    await page.evaluate(()=>{V25MemorySync.save([{code:'JHN',ref:'3:16',count:0}],V25MemorySync.records());PaperImmersion.showChrome();});
    await tap('.rh-more');await tap('#memory-more [aria-controls="memory-deck"]');
    await tap('.mc-list [data-expand]');await $('.mw-leaf[data-place="0"] .mc-red text').first().waitFor();
    await tap('#memory-deck .mw-nav [data-related]');
    await tap('#memory-deck .mw-related [data-write-note]');
    await check('deck-overlay',false);await check('deck-resize',true);
    await back();await back();await back();await $('#memory-deck').waitFor({state:'hidden'});await enter();
    await $('.nl-row[data-note-id="N:1"]').tap();await tap('.nl-page [aria-label="编辑笔记"]');
    await check('library',false);
    assert.equal(writes.length,0);assert.deepEqual(errors,[]);return;
  }
  const searchMode=async()=>{if(await $('.nl-query').isHidden())await tap('.nl-search');};
  async function order(mode,n=0,opener='.nl-sort'){
    await tap(opener);await tap('#nl-options [data-value="'+mode+'"]');
    await tap('#nl-options [data-limit="'+n+'"]');await tap('#nl-options [data-done]');
  }
  async function walk(){await order('walk');await $('.nl-row').first().tap();}
  if(many){
    const input=$('.nl-query'),rows=$('.nl-row');
    await page.getByText('1200 篇',{exact:true}).waitFor();
    assert.ok(await rows.count()>0&&await rows.count()<=64,'only render a screen and buffer');
    await searchMode();await input.fill('盼望 祷告');
    assert.equal(await $('.nl-count').innerText(),'120 篇');
    await walk();assert.ok((await $('.nl-read output').innerText()).includes('1 / 120'));
    await back();
    for(let i=0;i<5&&await rows.count()<120;i++){
      await $('.nl-list').evaluate(el=>el.scrollTop=el.scrollHeight);
      await page.waitForTimeout(100);
    }
    assert.equal(await rows.count(),120);
    const last=rows.last(),id=await last.getAttribute('data-note-id');
    await last.tap();await back();assert.equal(await last.getAttribute('data-note-id'),id);
    assert.ok(await $('.nl-list').evaluate(el=>el.scrollTop>0));
    await input.fill('无结果');await page.waitForTimeout(160);assert.equal(await rows.count(),0);
    await input.fill('回顾');assert.equal(await $('.nl-count').innerText(),'1200 篇');
    assert.ok(await rows.count()<=64);
    await input.fill('第1199份');assert.equal(await rows.count(),1);
    await walk();assert.ok((await body()).startsWith('第1199份'));
    assert.deepEqual(errors,[]);console.log('PASS 1200 notes, bounded rows, scroll, return, walk, clear and last hit');
    return;
  }
  await $('.nl-row').nth(data.length-1).waitFor({state:'attached'});await page.waitForTimeout(180);
  assert.equal(await $('.nl-row').count(),data.length);assert.equal(await $('.nl-row img').count(),0);
  assert.ok(await $('.nl-text').first().evaluate(el=>el.getBoundingClientRect().height>24));
  if(android){
    await page.evaluate(()=>document.documentElement.style.setProperty('--paper-android-top-overlay','42px'));
    assert.ok((await $('.nl-exit').boundingBox()).y>=42);
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.readerChrome),'visible');
  }
  await shot('list');
  assert.ok(await $('.nl-index header .nl-settings').isVisible(),'笔记设置在右上角');
  // Keep a partially visible row anchored after the full text (including
  // children inheriting its font) has painted in reduced-motion mode.
  const anchorY=async position=>$('.nl-list').evaluate(async(list,position)=>{
    const row=list.children[1],offset=()=>row.getBoundingClientRect().top-list.getBoundingClientRect().top;
    if(position)list.scrollTop+=offset()+2;
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    return offset();
  },position);
  const initial=await anchorY(true);
  assert.ok(Math.abs(initial+2)<=1);
  await tap(settings);await $(prefs).waitFor();await tap(larger);await shot('display');
  assert.equal(await sizeOf('.nl-text'),20);
  assert.equal(await sizeOf(prefs+' p'),20);
  assert.ok(Math.abs(await anchorY(false)-initial)<=1,'adjusting the font must keep the reading position');
  await $('.nl-list').evaluate(list=>list.scrollTop=0);
  await back();assert.ok(await $(prefs).isHidden());assert.ok(await $('.nl-list').isVisible());
  await $('.nl-row').first().tap();assert.equal(await sizeOf(detailText),20);
  assert.ok(await $('.nl-page .study-notes__view-actions .nl-settings').isVisible());
  assert.ok(await $('.nl-read nav').isHidden(),'ordinary notes do not grow walk controls');
  await tap(settings);await tap(reset);await back();assert.equal(await sizeOf(detailText),18);
  await back();assert.equal(await sizeOf('.nl-text'),18);assert.equal(writes.length,0);
  assert.equal(await $('.nl-index .nl-actions button').count(),android?3:2);
  assert.equal(await $('.nl-actions [data-more]').count(),android?1:0);
  assert.equal(await $('.nl-tools .nl-kind,.nl-tools .nl-stars,.nl-tools .nl-tag').count(),3);
  assert.equal(await $('.nl-passages').count(),0);
  await order('walk',5,'.nl-count');
  await page.setViewportSize({width:320,height:615});
  await shot('narrow');
  assert.ok(await $('.nl-index header').evaluate(el=>{
    const boxes=[...el.children].filter(b=>b.offsetWidth).map(b=>b.getBoundingClientRect());
    return boxes.every((b,i)=>b.left>=0&&b.right<=innerWidth&&(!i||b.left>=boxes[i-1].right));
  }));
  await page.setViewportSize({width:390,height:844});
  const ids=()=>$('.nl-row').evaluateAll(rows=>rows.map(n=>n.dataset.noteId));
  const draw=await ids();assert.equal(draw.length,5);assert.equal(new Set(draw).size,5);
  await tap('.nl-expand');assert.equal(await $('.nl-passages').count(),5);
  assert.deepEqual(await ids(),draw);
  await page.setViewportSize({width:812,height:844});await page.waitForTimeout(160);
  assert.equal(await $('.nl-list').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),1);
  assert.ok(await $('.nl-entry').evaluateAll(es=>es.every(e=>e.querySelector('.nl-passages').getBoundingClientRect().bottom<=e.querySelector('.nl-text').getBoundingClientRect().top)));
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(160);
  await shot('expanded');await tap('.nl-expand');assert.deepEqual(await ids(),draw);
  await tap('.nl-sort');await tap('#nl-options [data-again]');assert.ok((await ids()).every(id=>!draw.includes(id)));
  await order('recent');await $('.nl-meta .nl-fav').first().tap();await tap('.nl-stars');assert.equal(await $('.nl-row').count(),1);
  await $('.nl-fav').first().tap();assert.equal(await $('.nl-row').count(),0);await tap('.nl-stars');
  await tap('.nl-expand');await shot('full');await tap('.nl-expand');
  await tap('.nl-kind');
  assert.deepEqual(await $('.nl-choices button').allInnerTexts(),['全部类型','感动','备注','摘抄','其他']);
  await tap('.nl-choices [data-value="感动"]');assert.equal(await $('.nl-row').count(),data.length);
  for(const kind of ['备注','摘抄','其他']){
    await tap('.nl-kind');await tap('.nl-choices [data-value="'+kind+'"]');
    assert.equal(await $('.nl-row').count(),0);assert.ok(await $('.nl-expand').isDisabled());
  }
  await tap('.nl-reset');
  assert.equal(await lib().locator('select').count(),0);
  const books=async code=>{await tap('.nl-scope [data-scope=books]');await tap('.nl-choices [data-book="'+code+'"]');};
  const all=()=>tap('.nl-scope [data-scope=clear]');
  // A note spanning both testaments belongs to each exactly once.
  for(const [name,n] of [['旧约',5],['新约',6]]){
    await tap('.nl-scope [data-scope=books]');await shot('groups');
    await tap('.nl-choices [data-group="'+name+'"]');assert.equal(await $('.nl-row').count(),n);
    await walk();assert.ok((await $('.nl-read output').innerText()).includes(name+' · 1 / '+n));
    await back();assert.equal(await $('.nl-row').count(),n);
  }
  await tap('.nl-scope [data-scope=books]');await tap('.nl-choices [data-group="摩西五经"]');
  assert.equal(await $('.nl-row').count(),2);
  await tap('.nl-scope [data-scope=books]');assert.equal(await $('.nl-choices [data-book]').count(),66);await shot('books');
  await back();assert.equal(await $('.nl-row').count(),2);await all();
  await order('recent');await searchMode();const search=$('.nl-query');
  await search.fill('  认真　 道理  ');
  assert.equal(await $('.nl-row').count(),1);
  assert.deepEqual(await $('.nl-text mark').allTextContents(),['道理','认真']);
  await shot('keywords');await $('.nl-row').first().tap();
  assert.deepEqual(await $('.nl-page .study-notes__view-text mark').allTextContents(),['道理','认真']);
  assert.equal(await $('.nl-read [data-more]').count(),android?1:0);
  assert.equal(await body(),data[1].text);await back();
  assert.equal(await $('.nl-actions [data-more]').count(),android?1:0);
  await search.fill('认真 盼望');assert.equal(await $('.nl-row').count(),0);
  await search.fill('约 3 16 认真');assert.equal(await $('.nl-row').count(),1);
  await search.fill('诗篇');assert.equal(await $('.nl-row').count(),2);
  await search.fill('诗篇第二十三篇');assert.equal(await $('.nl-row').count(),1);
  assert.match(await $('.nl-text').innerText(),/安静下来/);
  for(const name of ['哥林多1书','1CO']){
    await search.fill(name);assert.equal(await $('.nl-row').count(),1);
    assert.match(await $('.nl-meta strong').innerText(),/哥林多前书/);
  }
  await search.fill('哥林多1书1:1');assert.equal(await $('.nl-row').count(),0);
  await search.fill('约3');assert.equal(await $('.nl-row').count(),3);
  await search.fill('YHFY 3 16');assert.equal(await $('.nl-row').count(),2);
  await search.evaluate(q=>{
    q.value='绝无此词';
    q.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
  });
  assert.equal(await $('.nl-row').count(),0);assert.equal(await $('.nl-count').innerText(),'0 篇');
  assert.ok(await $('.nl-list').isHidden()&&await $('.nl-expand').isDisabled());
  assert.equal(await $('.nl-empty h2').innerText(),'没有匹配的笔记');await shot('zero');
  await search.evaluate(q=>{
    q.value='散步';q.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));
  });
  assert.equal(await $('.nl-row').count(),1);assert.match(await $('.nl-text').innerText(),/小溪/);
  await $('.nl-query').fill('约3 16');assert.equal(await $('.nl-row').count(),2);
  await $('.nl-query').fill('YHFY3:16');assert.equal(await $('.nl-row').count(),2);
  await $('.nl-query').fill('林前13:4');assert.match(await $('.nl-meta strong').innerText(),/哥林多前书/);
  await $('.nl-query').fill('');
  await $('.nl-row').first().tap();await tap('.nl-star');await back();await tap('.nl-stars');
  assert.equal(await $('.nl-row').count(),1);
  await walk();assert.equal(await body(),data[0].text);assert.ok(await $('.nl-next').isHidden());await back();
  await tap('.nl-stars');assert.equal(await $('.nl-row').count(),data.length);
  await $('.nl-query').fill('等候清晨');assert.equal(await $('.nl-text mark').innerText(),'等候清晨');
  await $('.nl-row').first().tap();
  assert.equal(await $('.nl-page .study-notes__view-text mark').innerText(),'等候清晨');
  const portion=()=>$('.nl-page').evaluate(el=>el.scrollTop/(el.scrollHeight-el.clientHeight));
  await $('.nl-page').evaluate(el=>el.scrollTop=(el.scrollHeight-el.clientHeight)*.4);
  await page.waitForTimeout(150);
  await page.setViewportSize({width:680,height:820});await page.waitForTimeout(350);
  assert.ok(Math.abs(await portion()-.4)<.03);
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(350);
  assert.ok(Math.abs(await portion()-.4)<.03);
  await back();
  await $('.nl-query').fill('约3:16');assert.equal(await $('.nl-row').count(),2);
  await $('.nl-query').fill('绝无此词');assert.equal(await $('.nl-row').count(),0);assert.ok(await $('.nl-expand').isDisabled());
  await tap('.nl-reset');
  await books('GEN');assert.equal(await $('.nl-row').count(),2);
  await tap('.nl-sort');await shot('sort');await tap('#nl-options [data-value=bible]');await tap('#nl-options [data-done]');await $('.nl-row').first().tap();
  assert.equal(await body(),data[7].text);assert.ok(await $('.nl-page [data-note-verse]').count()>=4);
  await back();assert.equal(await $('.nl-scope [data-scope=books]').innerText(),'创世记');
  await all();await searchMode();await $('.nl-query').fill('爱不是');
  await $('.nl-row').first().tap();assert.equal(await body(),data[1].text);await shot('detail');
  await page.setViewportSize({width:812,height:844});await page.waitForTimeout(150);await shot('wide');
  assert.ok(await $('.nl-page .study-notes__view').evaluate(el=>el.querySelector('.study-notes__references').getBoundingClientRect().bottom<=el.querySelector('.study-notes__view-text').getBoundingClientRect().top+1));
  await $('.nl-page .study-notes__passage-title').first().tap();await $('#note-library .compare-slip:not([hidden])').waitFor();
  const preview='#note-library #v25-scripture-preview ';
  await require('./tools/check-v25-reading-preview.cjs')(page,$(preview),[812,390,640,1024,390,812],844);
  assert.equal(await $(preview+'.compare-slip__address').innerText(),'3:16');
  assert.deepEqual(await $(preview+'.compare-slip__tools button:visible').evaluateAll(nodes=>
    nodes.map(b=>b.dataset.action||b.getAttribute('aria-label'))),['copy','jump','pin','收起经文浮窗','关闭经文浮窗']);
  assert.equal(await $(preview+'[data-quote-copy]').getAttribute('aria-label'),'复制经文正文');
  await shot('fold-citation');
  await $(preview+'.compare-slip__scroll').press('Shift+Space');
  await $(preview+'[data-note]').waitFor();await shot('selection');
  await back();assert.ok(await $(preview+'[data-note]').isHidden());
  await tap(preview+'[data-action=jump]');
  await $('#memory-return').waitFor();assert.match(await $('#memory-return').innerText(),/返回笔记/);
  await shot('return');await tap('#memory-return');await lib().waitFor();assert.equal(await body(),data[1].text);
  await $('.nl-page .study-notes__passage-title').first().tap();
  await tap(preview+'[data-action=pin]');
  await $('#memory-return').waitFor();
  const pinned=$('.compare-slip[data-kind=compare]:visible').first();
  await pinned.waitFor();
  assert.equal(await pinned.getAttribute('data-reading-preview'),null);
  await pinned.locator('.compare-slip__minimize').tap();
  const tab=$('#v25-compare-tabs .compare-slip[data-kind=compare][data-collapsed]').first();
  await tab.waitFor();
  const link=await $('#memory-return').boundingBox();
  assert.ok((await tab.boundingBox()).y>=link.y+link.height,'返回笔记不遮住纸签');
  await shot('fold-tab');
  await tab.locator('.compare-slip__title').tap();
  await pinned.getByRole('button',{name:'关闭经文浮窗'}).tap();
  await tap('#memory-return');
  await lib().waitFor();assert.equal(await body(),data[1].text);
  await $('.nl-page .study-notes__passage-title').first().tap();
  await back();assert.equal(await body(),data[1].text);
  await tap('.nl-page [aria-label="编辑笔记"]');
  // Android recreates the page during the fold handoff below.
  const toggle=()=>$('.nl-page .study-notes__chips > .study-notes__search-toggle');
  const plusPath=await toggle().locator('path').getAttribute('d');
  await toggle().tap();
  assert.equal(await toggle().locator('path').getAttribute('d'),plusPath);
  assert.equal(await toggle().getAttribute('aria-expanded'),'true');
  await $('.nl-page .study-notes__ref-input').fill('拔示巴进入内室见王');
  await tap('.nl-page .study-notes__keyword');
  await lib().getByRole('button',{name:/列王纪上 1:15/}).tap();
  await lib().getByRole('complementary',{name:'选取关联经文浮窗'}).waitFor();
  await back();await lib().locator('#verse-finder').waitFor();
  await back();await lib().locator('.study-notes__ref-input').waitFor();
  await back();await lib().locator('.study-notes__field').waitFor();
  assert.equal(await $('#note-library #verse-finder').count(),0);
  await page.setViewportSize({width:320,height:640});await page.waitForTimeout(150);
  const field=$('.nl-page .study-notes__field');assert.equal(await field.inputValue(),data[1].text);assert.equal(writes.length,0);
  assert.deepEqual(await $('.nl-page .study-notes__kinds button').allInnerTexts(),['感动','备注','摘抄','其他']);
  const save=$('.nl-page .study-notes__save'),badge=$('.nl-page .study-notes__draft');
  assert.ok(await save.isDisabled()&&await badge.isHidden());
  await $('.nl-page .study-notes__kinds button').nth(2).tap();
  assert.ok(await $('.nl-page .study-notes__toolbar').evaluate(bar=>
    bar.getBoundingClientRect().height<=46&&bar.scrollWidth<=bar.clientWidth+1),'compact toolbar at 320px');
  assert.ok(await $('.nl-page .study-notes__kinds').evaluate(choices=>{
    const box=choices.getBoundingClientRect();
    return box.height<=46&&[...choices.children].every(b=>b.clientHeight>=32&&
      b.scrollWidth<=b.clientWidth+1&&b.getBoundingClientRect().right<=box.right+1);
  }),'all four kinds fit on a separate row at 320px');
  assert.ok(await toggle().evaluate(el=>el.previousElementSibling.matches('.study-notes__chip')));
  assert.ok(await badge.isVisible()&&await save.isEnabled(),'changing just the kind is a draft');
  const edited='#祷告 #查经 '+data[1].text+' 记得。';
  await field.fill(edited);await page.waitForTimeout(300);
  assert.equal(await badge.innerText(),'草稿');
  assert.equal(writes.length,0);assert.deepEqual(privateKinds,{},'no body or kind uploads before Save');
  await shot('edit');
  if(android)await save.tap();
  else {
    await Promise.all([page.waitForResponse(r=>r.request().method()==='POST'&&r.url().includes('/paper_v25_note_write')),
      page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/paper_v25_sync')&&
        r.request().postDataJSON().edition_key==='note-kinds-v1'&&Object.keys(r.request().postDataJSON().changes).length),
      save.tap()]);
    assert.deepEqual(writes.map(n=>n.note_body),[edited]);assert.deepEqual(Object.values(privateKinds),['2']);
  }
  assert.ok(await badge.isHidden()&&await save.isDisabled());
  await back();assert.equal(await body(),edited);await back();
  assert.equal(await $('.nl-query').inputValue(),'爱不是');
  await tap('.nl-kind');await tap('.nl-choices [data-value="摘抄"]');assert.equal(await $('.nl-row').count(),1);
  assert.equal(await $('.nl-meta small').innerText(),'摘抄');
  assert.deepEqual(await $('.nl-list .nl-note-tag').allTextContents(),['#祷告','#查经']);
  await tap('.nl-tag');await tap('.nl-choices [data-value="#祷告"]');
  await books('JHN');await shot('types');assert.equal(await $('.nl-row').count(),1);
  await tap('.nl-stars');assert.equal(await $('.nl-row').count(),0);
  await tap('.nl-stars');await all();
  await tap('.nl-kind');await shot('kind-menu');await tap('.nl-choices [data-value=""]');
  await tap('.nl-tag');await tap('.nl-choices [data-value=""]');
  await $('.nl-query').fill('');await books('JHN');
  await walk();const first=await body();await shot('walk');
  const progress=await $('.nl-read output').innerText();
  await $('.nl-page .study-notes__passage-title').first().tap();
  await tap(preview+'[data-action=jump]');await $('#memory-return').waitFor();await tap('#memory-return');
  assert.equal(await body(),first);assert.equal(await $('.nl-read output').innerText(),progress);
  const cdp=await ctx.newCDPSession(page);
  async function swipe(dx,dy){
    const points=t=>[{x:160-dx/2+t*dx,y:300-dy/2+t*dy}];
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(0)});
    for(const t of [.25,.5,.75,1])await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(t)});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(200);
  }
  await swipe(2,-160);assert.equal(await body(),first);await page.waitForTimeout(500);
  await swipe(-146,4);const afterSlide=await body();assert.notEqual(afterSlide,first);
  await swipe(138,4);assert.equal(await body(),first);
  await tap('.nl-next');const second=await body();assert.notEqual(first,second);assert.equal(afterSlide,second);
  await tap('.nl-prev');assert.equal(await body(),first);await tap('.nl-next');assert.equal(await body(),second);
  await page.waitForTimeout(300);
  if(android){
    const transfer=await page.evaluate(()=>localStorage.getItem('paper:v25:memory-fold:1'));
    assert.equal(JSON.parse(transfer).surface,'notes');assert.ok(!transfer.includes(second.slice(0,6)));
    await page.close();await boot(812);await lib().waitFor();assert.equal(await body(),second);
  }else await page.setViewportSize({width:812,height:844});
  await page.waitForTimeout(200);await shot('walk-open');const seen=new Set([first,second]);
  for(let i=0;i<2;i++){await tap('.nl-next');seen.add(await body());}
  assert.equal(seen.size,4);assert.match(await $('.nl-next').innerText(),/再走一轮/);
  const last=await body();await tap('.nl-next');assert.notEqual(await body(),last);
  await back();assert.equal(await $('.nl-row').count(),4);
  await $('.nl-row').first().tap();await tap('.nl-page .study-notes__trash');await back();
  assert.equal(await $('.nl-page .study-notes__view:visible').count(),1);
  await tap('.nl-page .study-notes__trash');await tap('.nl-page .study-notes__view .study-notes__delete-confirm');await $('.nl-row').first().waitFor();
  assert.equal(await $('.nl-row').count(),3);assert.equal(writes.length,android?0:2);
  await back();assert.equal(await $('#note-library[open]').count(),0);
  await enter();await tap('.nl-stars');
  assert.equal(await $('.nl-row').count(),1);assert.match(await $('.nl-row').first().innerText(),/安静下来/);
  await page.setViewportSize({width:320,height:640});
  if(android)await page.evaluate(()=>document.documentElement.style.setProperty('--paper-android-top-overlay','42px'));
  await $('.nl-row').first().tap();await tap('.nl-page [aria-label="编辑笔记"]');
  for(const width of [320,812,320]){
    await page.setViewportSize({width,height:640});await page.waitForTimeout(220);
    assert.equal(await $('.nl-page .study-notes__chip').count(),10);
    assert.ok(await toggle().evaluate(b=>{
      const r=b.getBoundingClientRect(),panel=b.closest('.nl-page');
      return panel.scrollTop===0&&document.activeElement===panel.querySelector('.study-notes__field')&&
        b.hasAttribute('data-at-limit')&&r.top>=panel.querySelector('.study-material__header').getBoundingClientRect().bottom
        &&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }),'add button stays with the chips, clear of the sticky toolbar');
  }
  await shot('ten');
  await toggle().tap();
  await lib().getByText('每条笔记最多关联 10 处经文',{exact:true}).filter({visible:true}).waitFor();
  assert.equal(await $('.nl-page .study-notes__chip').count(),10);
  await page.evaluate(()=>dispatchEvent(new CustomEvent('paper-note-scope-changed')));
  assert.equal(await $('#note-library[open],.nl-row,.nl-page').count(),0);
  assert.deepEqual(errors,[]);console.log('PASS',android?'Android guest':'mobile web account','library, lookup, citations, editing, round, fold, back and deletion');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
