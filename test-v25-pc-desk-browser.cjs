'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const origin='http://127.0.0.1:37188',entry=process.argv[2],url=new URL(entry||origin);
const shots=process.env.V25_DESK_SCREENSHOTS;
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.ttf':'font/ttf','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  try{
    const ctx=await browser.newContext({viewport:{width:1440,height:920},reducedMotion:'reduce'});
    if(!entry)await ctx.route('**/*',async route=>{
      const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
      const file=path.resolve(__dirname,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
      if(!file.startsWith(__dirname+path.sep))return route.abort();
      try{await route.fulfill({status:200,contentType:mime[path.extname(file)],body:await fs.readFile(file)});}
      catch{await route.fulfill({status:404,body:'Not found'});}
    });
    await ctx.addInitScript(()=>localStorage.setItem('paper:v25:first-guide:1','seen'));
    const p=await ctx.newPage();p.setDefaultTimeout(8500);
    const errors=[];p.on('pageerror',e=>{console.log(e.stack);errors.push(e.message);});
    const $=selector=>p.locator(selector),stage=$('#stage'),slot=i=>$('[data-pd-slot="'+i+'"]');
    const shot=async name=>{if(shots){await fs.mkdir(shots,{recursive:true});await p.screenshot({path:path.join(shots,name+'.png')});}};
    const chrome=()=>p.evaluate(()=>PaperImmersion.showChrome());
    const open=async()=>{
      await p.goto(url.href,{waitUntil:'domcontentloaded',timeout:90000});
      await p.locator('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:90000});
      await p.locator('#stage[data-v25-opening]').waitFor({state:'detached',timeout:12000});
      await p.locator('#stage[data-desk-count]').waitFor({state:'attached'});
    };
    const seed=async n=>{
      await p.evaluate(n=>{
        const items=['GEN','EXO','PSA','JHN','REV','ROM'].slice(0,n).map((code,i)=>{
          const b=V25OriginalData.books.find(b=>b.code===code),page=V25OriginalData.lookup(code,'1:1');
          return {id:'r'+(i+1),page,bookCode:code,bookName:b.name,ref:'1:1',pinned:false};
        });
        const store=PAPER_READER_STORAGE;
        store.setItem(PaperReadingHistory.COMPARE_KEY,JSON.stringify({version:1,items,activeId:'r1',serial:n}));
        store.setItem('paper-bible-position-v1','null');store.setItem('paper-bible-pc-desk-v1','null');
      },n);
      await open();
      await stage.locator('xpath=self::*[@data-desk-count="'+Math.min(n,5)+'"]').waitFor();
    };
    const layout=()=>p.evaluate(()=>Array.from(document.querySelectorAll('.pd-seat'),e=>e.hidden?null:e.dataset.historyId));
    const records=()=>p.evaluate(()=>JSON.parse(PAPER_READER_STORAGE.getItem(PaperReadingHistory.COMPARE_KEY)));
    const ready=async n=>p.waitForFunction(n=>document.querySelectorAll('.pd-skin:not([hidden]) .pd-pages>svg').length===2*(n-1),n,{timeout:30000});
    const menu=async i=>{await chrome();await slot(i).locator('.pd-more').click();await $('.pd-menu').waitFor();};
    const action=name=>$('.pd-menu').getByRole('button',{name}).click();
    const current=async code=>stage.locator('xpath=self::*[@data-book="'+code+'"]').waitFor();
    const select=async i=>{await slot(i).locator('.pd-skin').click();};
    const history=async id=>{await chrome();await $('.rh-chip[data-id="'+id+'"]').click();};
    await open();await chrome();await $('.pcz-button').click();
    {
    const range=$('#pcz-range'),panel=$('#pcz-panel');
    await range.waitFor();
    const ratio=async()=>[Number(await range.inputValue()),Number(await stage.getAttribute('data-scale'))];
    const [initial,scale]=await ratio(),box=await range.boundingBox();
    const value=Number(await range.getAttribute('max'));
    await p.mouse.click(box.x+box.width*(initial>value*.6?.3:.8),box.y+box.height/2);
    await p.waitForTimeout(350);
    const [after,zoom]=await ratio();
    assert.ok((zoom-scale)*(after-initial)>0,'changing ratio moves paper scale in same direction');
    assert.equal(await range.getAttribute('aria-valuetext'),String(after)+'%');
    await shot('ratio-changed');
    await p.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
    console.log('PASS PC zoom slider',initial,scale,'to',after,zoom);
    }
    await seed(6);await ready(5);await chrome();await shot('desk-five');
    assert.deepEqual(await layout(),['r1','r2','r3','r4','r5']);
    const boxes=await Promise.all([0,1,2,3,4].map(i=>slot(i).boundingBox()));
    assert.ok(boxes[1].y<boxes[0].y&&boxes[2].x<boxes[0].x&&boxes[3].x>boxes[0].x&&boxes[4].y>boxes[0].y);
    assert.ok(boxes.every(b=>b.x>=0&&b.y>=0&&b.x+b.width<=1440&&b.y+b.height<=920));
    const hasIcons=async selector=>{
      const buttons=$(selector);
      assert.ok(await buttons.count()>0);
      assert.ok(await buttons.evaluateAll(bs=>bs.every(b=>b.querySelector('svg[aria-hidden=true] path')&&
        (b.getAttribute('aria-label')||b.textContent.trim()))),'icons and accessible names: '+selector);
    };
    const pan=async(dx,dy)=>{
      const before=await slot(0).boundingBox();
      const scale=await stage.getAttribute('data-scale');
      await p.mouse.wheel(dx,dy);
      await p.waitForFunction(({before,scale})=>{
        const r=document.querySelector('[data-pd-slot="0"]').getBoundingClientRect();
        return Math.abs(r.x-before.x)+Math.abs(r.y-before.y)>1||document.querySelector('#stage').dataset.scale!==scale;
      },{before,scale});
      assert.equal(await stage.getAttribute('data-scale'),scale,'plain wheel must never zoom');
      const after=await slot(0).boundingBox();
      assert.ok(Math.abs(after.x-before.x+dx)<1&&Math.abs(after.y-before.y+dy)<1,'both axes follow the swipe');
    };
    await p.mouse.move(720,440);
    await pan(0,-62);await pan(0,62);await pan(60,0);await pan(-60,0);
    await pan(19,-32);await pan(-19,32);
    const tab=await p.evaluate(()=>{
      for(const el of document.querySelectorAll('#book .edge-index__group:not([hidden]):enabled')){
        const r=el.getBoundingClientRect(),x=Math.round(r.x+r.width/2),y=Math.round(r.y+r.height/2);
        if(el.contains(document.elementFromPoint(x,y)))return {x,y};
      }
    });
    assert.ok(tab,'a real exposed index tab is reachable');
    await p.mouse.move(tab.x,tab.y);await pan(0,30);await pan(0,-30);
    assert.equal(await $('.edge-chapters:not([hidden])').count(),0);
    await hasIcons('.pd-more');
    await menu(1);await shot('desk-menu');
    assert.deepEqual(await $('.pd-action').allTextContents(),['交换位置','在浮窗打开','关闭此书','关闭其他']);
    await hasIcons('.pd-action');
    await action('交换位置');await hasIcons('.pd-action');await action('返回');
    await p.keyboard.press('Escape');
    console.log('PASS both axes and diagonal pad scrolling pan without zoom; icon menus');
    await select(3);await current('JHN');await ready(5);
    const stable=await Promise.all([0,1,2,3,4].map(i=>slot(i).boundingBox()));
    for(const [i,b] of boxes.entries())assert.ok(Math.abs(b.x-stable[i].x)<1&&Math.abs(b.y-stable[i].y)<1);
    await chrome();await p.getByRole('button',{name:'目录与搜索'}).click();
    await shot('desk-directory');await $('#vf-input').fill('罗8:1');
    await $('#vf-context [data-current]').first().click();
    // A finder result has its own window; the citation preview is independent.
    const result=$('.compare-slip[data-kind=search]:not([hidden],[data-collapsed])');
    await result.getByRole('button',{name:/在主书/}).click();
    await current('ROM');
    assert.deepEqual(await layout(),['r1','r2','r3','r4','r5']);
    assert.equal((await records()).items.find(e=>e.id==='r4').bookCode,'ROM');
    assert.equal((await records()).items.find(e=>e.id==='r6').ref,'1:1');
    if(await $('#verse-finder').isVisible())await p.keyboard.press('Escape');
    console.log('PASS five real spreads, book click, A search updates only that copy');
    await history('r6');await $('.compare-slip:not([hidden])').first().waitFor();
    assert.deepEqual(await layout(),['r1','r2','r3','r4','r5']);
    await shot('desk-sixth');await p.keyboard.press('Escape');
    await menu(1);await action('交换位置');await shot('desk-swap');await action(/左边/);
    assert.deepEqual(await layout(),['r1','r3','r2','r4','r5']);
    await menu(0);await action('关闭此书');await ready(4);
    assert.deepEqual(await layout(),['r3',null,'r2','r4','r5']);
    assert.ok((await records()).items.some(r=>r.id==='r1'));
    await open();await ready(4);
    assert.deepEqual(await layout(),['r3',null,'r2','r4','r5']);
    await menu(0);await action('关闭此书');await ready(3);
    assert.deepEqual(await layout(),['r2',null,null,'r4','r5']);
    await menu(0);await action('关闭此书');await ready(2);
    assert.deepEqual(await layout(),['r4',null,null,null,'r5']);
    await menu(0);await action('关闭此书');await current('REV');
    assert.deepEqual(await layout(),['r5',null,null,null,null]);
    await menu(0);assert.ok(!await $('.pd-menu').getByText('关闭此书').isVisible());
    assert.equal(await $('.pd-menu').getByText('关闭其他').count(),0);
    await action('另开一本');await ready(2);
    const pair=await layout();assert.equal(pair[0],'r5');assert.ok(pair[1]&&pair[1]!=='r5');
    assert.deepEqual(errors,[]);
    console.log('PASS sixth floats; exchange, close, reload, up-left-right-down promotion, independent copy');
    await seed(5);await ready(5);
    const bookmarks=async()=>(await records()).items.sort((a,b)=>a.id.localeCompare(b.id));
    const original=await bookmarks();
    await menu(2);await action('关闭其他');await current('PSA');
    assert.equal((await records()).activeId,'r3');
    assert.deepEqual(await layout(),['r3',null,null,null,null]);
    assert.deepEqual(await bookmarks(),original);
    await open();await current('PSA');
    assert.deepEqual(await layout(),['r3',null,null,null,null]);
    await history('r1');await current('GEN');
    await chrome();await $('.pcz-button').click();await hasIcons('.pd-actions button');await shot('desk-zoom');
    await $('.pd-actions').getByText('全书桌').click();
    await menu(1);await action('关闭其他');
    assert.deepEqual(await layout(),['r1',null,null,null,null]);
    assert.deepEqual(await bookmarks(),original);
    console.log('PASS close others keeps the chosen book, including an inactive one, without deleting history');
    for(const n of [2,3,4]){
      await seed(n);await ready(n);
      assert.deepEqual(await layout(),Array.from({length:5},(_,i)=>i<n?'r'+(i+1):null));
    }
    await menu(2);await action('关闭此书');await ready(3);
    assert.deepEqual(await layout(),['r1','r2',null,'r4',null]);
    await history('r3');await current('PSA');
    assert.deepEqual(await layout(),['r1','r2','r3','r4',null]);
    await chrome();await $('.pcz-button').click();await $('.pd-actions').getByText('全书桌').click();
    await menu(0);await action('交换位置');await action(/左边/);
    assert.deepEqual(await layout(),['r3','r2','r1','r4',null]);
    assert.equal(await stage.getAttribute('data-desk-active'),'0');
    await menu(0);await action('交换位置');await action(/左边/);
    await history('r2');await current('EXO');await stage.focus();await p.keyboard.press('0');
    await p.waitForFunction(()=>document.querySelector('[data-pd-slot="1"]').getBoundingClientRect().width>1000);
    assert.equal(await p.evaluate(()=>document.querySelector('#book').getAnimations({subtree:true})
      .filter(a=>a.effect?.target?.closest?.('.paper svg')&&a instanceof CSSTransition).length),0,'zoom must not animate individual glyph hit boxes');
    const start=await slot(1).boundingBox();
    const x=start.x+start.width/2;
    await p.mouse.move(x,start.y+start.height*.89);await p.mouse.down();
    await p.mouse.move(x,start.y+start.height*.08,{steps:9});await p.mouse.up();
    await current('GEN');await shot('desk-pan');
    assert.deepEqual(await layout(),['r1','r2','r3','r4',null]);
    assert.deepEqual(errors,[]);
    console.log('PASS 2/3/4 seat order, history travel and largest visible area');
    await p.emulateMedia({reducedMotion:'no-preference'});
    await seed(3);await ready(3);
    await history('r2');
    await p.waitForFunction(()=>document.querySelector('#stage').dataset.deskPan==='committed');
    await current('EXO');
    const before=await records();
    await chrome();await p.getByRole('button',{name:'目录与搜索'}).click();
    await $('#v25-book-directory-groups [data-book=ROM]').click();
    const sheet=$('.edge-chapters:not([hidden])');
    await sheet.locator('[data-opening=page]').click();
    await p.waitForFunction(()=>document.querySelector('#stage').dataset.directoryPan!=='running');
    await sheet.locator('[data-chapter="8"]').click();
    await current('ROM');
    await p.waitForFunction(()=>document.querySelector('#stage').dataset.jumpState==='committed');
    const after=await records();
    assert.equal(after.activeId,'r2');assert.equal(after.items.length,3);
    for(const id of ['r1','r3'])assert.deepEqual(after.items.find(r=>r.id===id),before.items.find(r=>r.id===id));
    assert.deepEqual(await layout(),['r1','r2','r3',null,null]);
    await stage.focus();const spread=+(await stage.getAttribute('data-spread'));
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(n=>+document.querySelector('#stage').dataset.spread===n+2,spread);
    assert.equal((await records()).activeId,'r2');
    await chrome();await $('.pcz-button').click();await $('.pd-actions').getByText('全书桌').click();
    await ready(3);
    const size=+(await stage.getAttribute('data-scale'));
    const b=await slot(1).boundingBox();await p.mouse.move(b.x+b.width/2,b.y+b.height/2);
    const session=await ctx.newCDPSession(p);
    const pinch=scaleFactor=>session.send('Input.synthesizePinchGesture',{
      x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2),scaleFactor,gestureSourceType:'mouse'
    });
    await pinch(1.8);
    await p.waitForFunction(n=>+document.querySelector('#stage').dataset.scale>n*1.1,size);
    const grown=+(await stage.getAttribute('data-scale'));
    await pan(0,-45);await pan(0,45);
    await pinch(.6);
    await p.waitForFunction(n=>+document.querySelector('#stage').dataset.scale<n*.95,grown);
    assert.equal(await p.evaluate(()=>visualViewport.scale),1,'pinch targets the books, not the browser');
    assert.deepEqual(errors,[]);
    console.log('PASS normal opening, history camera, directory A, page turn, overview and trackpad pinch in/out');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
