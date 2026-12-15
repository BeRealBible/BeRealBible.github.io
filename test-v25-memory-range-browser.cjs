'use strict';
// node test-v25-memory-range-browser.cjs [local web root | merged Android assets/web]
// Fresh guests, only local resources, no real accounts or native services.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=fs.realpathSync(process.argv[2]||__dirname),origin='https://range.reader.invalid';
const native=fs.existsSync(path.join(dir,'android-host.js')),key='paper:v25:memory:1:guest';
const old={code:'GEN',ref:'3:6–8',count:11,pinned:true};
const other={code:'GEN',ref:'2:1',count:3},duplicate={code:'GEN',ref:'3:6–7',count:4};

async function check(browser,touch){
  // Exercise an edit in the second batch on touch; desktop starts unfiltered.
  const newer=touch?[1,2,3].map(n=>({code:'GEN',ref:'1:'+n,count:0})):[];
  const initial=[...newer,other,old,duplicate];
  const width=touch?(native?412:390):1280;
  const ctx=await browser.newContext({viewport:{width,height:844},isMobile:touch,hasTouch:touch,
    reducedMotion:'reduce',acceptDownloads:false,serviceWorkers:'block'});
  try{
    await ctx.route('**/*',r=>{
      const req=r.request(),u=new URL(req.url());
      if(u.origin!==origin||req.method()!=='GET')return r.abort();
      if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unavailable'}});
      const p=path.resolve(dir,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
      if(!p.startsWith(dir+path.sep)||!fs.existsSync(p)||!fs.realpathSync(p).startsWith(dir+path.sep))
        return r.fulfill({status:404,body:''});
      return r.fulfill({path:p});
    });
    await ctx.routeWebSocket('**/*',ws=>ws.close());
    const page=await ctx.newPage(),errors=[],cdp=touch?await ctx.newCDPSession(page):null;
    page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(5000);
    const $=s=>page.locator(s),click=async el=>{if(touch)await el.tap();else await el.click();};
    const current=$('.mw-leaf[data-place="0"]'),scroll=current.locator('.mw-scroll');
    const bar=$('#memory-deck .mw-manage'),action=k=>bar.locator('[data-'+k+']'),save=action('save-range');
    const editButton=$('.mw-nav [data-edit]'),discard=$('#mw-discard');
    const title=()=>current.locator('.mw-foot strong').innerText();
    const stored=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    const toast=async()=>{const el=$('#memory-deck .mc-toast');await el.waitFor();return (await el.innerText()).trim();};
    const red=async(...verses)=>assert.deepEqual(await scroll.evaluate(el=>
      [...new Set([...el.querySelectorAll('svg g.mc-red text[data-role=body]')].map(n=>n.dataset.ref))]),
      verses.map(n=>'3:'+n),'红字只应覆盖当前选段');
    // Address an actual body glyph, not a row's bounding box (3:6 crosses paper pages).
    async function ink(n){
      const p=await scroll.evaluate((el,n)=>{
        const nodes=el.querySelectorAll('svg text[data-role=body][data-ref="3:'+n+'"]'),node=nodes[Math.floor(nodes.length/2)];
        if(!node)return null;
        const b=el.getBoundingClientRect(),r=node.getBoundingClientRect();
        el.scrollTop+=r.y+r.height/2-(b.y+b.height/2);
        const a=node.getBoundingClientRect(),x=a.x+a.width/2,y=a.y+a.height/2;
        return el.contains(document.elementFromPoint(x,y))?{x,y}:null;
      },n);
      assert.ok(p,'找不到可点击正文 3:'+n);return p;
    }
    async function tap(n){
      const {x,y}=await ink(n);
      if(touch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
      await page.waitForTimeout(75);
    }
    async function stroke({x,y},dy=0){
      const send=(type,f=0)=>cdp.send('Input.dispatchTouchEvent',{type,
        touchPoints:type==='touchEnd'?[]:[{x,y:y+dy*f}]});
      if(touch)await send('touchStart');else{await page.mouse.move(x,y);await page.mouse.down();}
      if(!dy)await page.waitForTimeout(640);
      else{
        for(let i=1;i<=8;i++){
          if(touch)await send('touchMove',i/8);else await page.mouse.move(x,y+dy*i/8);
        }
        await page.waitForTimeout(140); // release at rest
      }
      if(touch)await send('touchEnd');else await page.mouse.up();
      await page.waitForTimeout(175);
    }
    // The exact same editor (not a second form) must open by all three paths.
    async function edit(via='hold',verses=[6,7,8]){
      if(via==='hold')await stroke(await ink(6));
      else{
        assert.ok(await editButton.isEnabled(),via+' 编辑按钮可用');
        await click(editButton);
      }
      await scroll.locator('svg').first().waitFor();await save.waitFor();
      assert.ok(await bar.isVisible()&&!await $('.mc-list').isVisible(),via+' 在卡片中编辑');
      for(const k of ['cancel-manage','pin','delete'])assert.ok(await action(k).isVisible(),via+' '+k);
      await red(...verses);assert.ok(await save.isDisabled(),'未改动不可保存');
    }
    async function back(){
      if(native)assert.equal(await page.evaluate(()=>V25OverlayBack.back()),true);
      else await page.keyboard.press('Escape');
    }
    async function exited(ref){
      await bar.waitFor({state:'hidden'});await editButton.waitFor();
      assert.ok(!await discard.isVisible()&&!await $('.mc-list').isVisible(),'退出后留在卡片模式');
      assert.equal(await title(),'创世记 '+ref);assert.ok(await editButton.isEnabled());
    }
    async function cancel(ref,viaBack=false){
      if(viaBack)await back();else await click(action('cancel-manage'));
      await discard.waitFor();await click(discard.locator('[data-discard]'));
      await exited(ref);assert.deepEqual(await stored(),initial,'放弃草稿不写入');
    }

    await page.addInitScript(({key,initial})=>{
      localStorage.setItem('paper:v25:first-guide:1','seen');
      if(localStorage.getItem(key)===null)localStorage.setItem(key,JSON.stringify(initial));
    },{key,initial});
    await page.goto(origin+'/?ref=GEN.3:6&curl=off',{timeout:90000});
    await $('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:90000});
    assert.equal(await page.evaluate(()=>window.PAPER_ANDROID===true),native);
    await page.evaluate(()=>PaperImmersion.showChrome());await click($('.rh-more'));await click($('#memory-more [aria-controls="memory-deck"]'));
    if(touch){
      await click($('.mw-nav [data-order]'));await click($('.mw-menu [data-limit="3"]'));
      await click($('.mw-menu [data-done]'));
      await click($('.mw-nav [data-order]'));await click($('.mw-menu [data-again]'));
      assert.match(await $('[data-total]').innerText(),/第 4–6 张/);
    }
    // Pick a non-first row so a stale card index cannot pass this check.
    const row=$('.mc-item').last();await row.waitFor();
    assert.ok(await editButton.isDisabled(),'列表未选中时不可编辑');
    assert.equal(await row.locator('strong').innerText(),'创世记 3:6–7');
    await click(row);assert.equal(await row.getAttribute('aria-pressed'),'true');
    await edit('list',[6,7]);assert.equal(await title(),'创世记 3:6–7');
    await tap(5);await red(5,6,7);assert.ok(await save.isEnabled());
    await click(action('cancel-manage'));await discard.waitFor();
    await click(discard.locator('[data-keep-editing]'));await discard.waitFor({state:'hidden'});
    await red(5,6,7);assert.ok(await save.isEnabled(),'继续编辑保留草稿');
    await cancel('3:6–7',true);await red(6,7);

    await click($('.mw-nav [data-list]'));await click($('.mc-item').first());
    await edit('list');assert.equal(await title(),'创世记 3:6–8');
    await click(action('cancel-manage'));await exited('3:6–8'); // No changes, no prompt.
    await edit('card');await tap(5);await tap(5);await back();await exited('3:6–8');
    assert.deepEqual(await stored(),initial,'恢复原范围后可直接退出');

    await edit();
    if(!touch)await page.mouse.move(width/2,400);
    await page.waitForTimeout(native?3300:5400);
    assert.ok(await bar.evaluate(el=>{
      const b=el.getBoundingClientRect(),s=getComputedStyle(el);
      return s.visibility==='visible'&&+s.opacity>.5&&b.height>0&&b.top>=0&&b.bottom<=innerHeight+1;
    }),'编辑栏闲置后仍在视口内');
    await tap(7);await red(6,8);assert.ok(await save.isDisabled(),'不连续不可保存');
    await tap(6);await tap(8);await red();assert.ok(await save.isDisabled(),'空选段不可保存');
    assert.match(await toast(),/空|不能保存|至少|请选择|选中|选择/);
    assert.ok(await action('delete').isEnabled());await click(action('delete'));await $('#mw-confirm').waitFor();
    await click($('#mw-confirm [data-cancel-delete]'));await cancel('3:6–8');await red(6,7,8);

    await edit('card');await tap(8);await red(6,7);
    assert.ok(await save.isDisabled(),'选段与另一张卡重复时不能保存');
    assert.deepEqual(await stored(),initial,'重复范围不可覆盖原卡或已有卡');
    await cancel('3:6–8');await red(6,7,8);

    await edit();await tap(5);assert.ok(await save.isEnabled());
    await tap(5);assert.ok(await save.isDisabled(),'恢复原范围后不可保存');
    await tap(5);await tap(9);await red(5,6,7,8,9);
    await tap(10);assert.equal(await toast(),'最多只能 5 节');await red(5,6,7,8,9);
    const top=()=>scroll.evaluate(n=>n.scrollTop),box=await scroll.boundingBox();
    const middle={x:box.x+box.width/2,y:box.y+box.height/2},before=await top();
    await stroke(middle,-120);const down=await top();assert.ok(down>before+30,'管理时上滑正文应向下阅读');
    await stroke(middle,110);assert.ok(await top()<down-30,'管理时下滑正文应能返回');
    await red(5,6,7,8,9);assert.ok(await save.isEnabled(),'拖动不改选段，仍能保存');
    assert.deepEqual(await stored(),initial,'保存前只编辑草稿');
    await click(save);await bar.waitFor({state:'hidden'});
    const [created,...rest]=await stored();
    assert.equal(created.code,'GEN');assert.equal(created.ref,'3:5–9');
    assert.equal(created.count,0);assert.ok(!created.pinned,'新卡不继承旧置顶');
    assert.deepEqual(rest,[...newer,other,duplicate],'旧卡删除，其他卡完整保留');
    await exited('3:5–9');
    await scroll.locator('svg').first().waitFor();await red(5,6,7,8,9);
    await edit('card',[5,6,7,8,9]);await click(action('delete'));await $('#mw-confirm').waitFor();
    assert.deepEqual(await stored(),[created,...rest],'确认前不删除');
    await click($('#mw-confirm [data-confirm-delete]'));await exited(rest[0].ref);
    assert.deepEqual(await stored(),rest,'删除后接着看下一张');
    if(touch){
      // Joined print labels use 24:29-30, while the single canonical text row owns both numbers.
      await page.evaluate(k=>localStorage.setItem(k,JSON.stringify([{code:'GEN',ref:'24:25–28',count:0}])),key);
      await page.reload();await $('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:90000});
      await page.evaluate(()=>PaperImmersion.showChrome());await click($('.rh-more'));await click($('#memory-more [aria-controls="memory-deck"]'));
      await click($('.mw-nav [data-order]'));await click($('.mw-menu [data-value=walk]'));
      await click($('.mw-menu [data-done]'));
      await click($('.mc-list [data-expand]').first());await scroll.locator('svg').first().waitFor();
      await scroll.press('Shift+F10');await save.waitFor();
      const pick=async ref=>{
        const point=await scroll.evaluate((el,ref)=>{
          const nodes=el.querySelectorAll('text[data-role=body][data-ref="'+ref+'"]'),t=nodes[Math.floor(nodes.length/2)];
          const b=el.getBoundingClientRect();el.scrollTop+=t.getBoundingClientRect().y-b.y-b.height/2;
          const r=t.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];
        },ref);
        await page.touchscreen.tap(...point);await page.waitForTimeout(90);
      };
      await pick('24:29-30');assert.equal(await toast(),'最多只能 5 节');assert.ok(await save.isDisabled());
      await pick('24:25');await pick('24:29-30');assert.ok(await save.isEnabled());
      assert.equal(await current.locator('.mw-foot strong').innerText(),'创世记 24:26–30');
      await click(save);await bar.waitFor({state:'hidden'});
      assert.deepEqual(await stored(),[{code:'GEN',ref:'24:26–30',count:0}]);
      await scroll.locator('svg').first().waitFor();
      assert.equal(await current.locator('.mw-foot strong').innerText(),'创世记 24:26–30','随机最后一张修改后不应误报空库');
      await scroll.press('Shift+F10');await save.waitFor();
      for(const ref of ['24:26','24:27','24:28','24:29-30'])await pick(ref);
      assert.ok(await save.isDisabled());assert.match(await toast(),/不能保存/);
      await click(action('delete'));await $('#mw-confirm').waitFor();
      assert.match(await $('#mw-details').innerText(),/24:26–30/);
      await click($('#mw-confirm [data-confirm-delete]'));await $('.mc-empty').waitFor();
      assert.deepEqual(await stored(),[],'空选段只能明确确认删除原卡');

      // Use real printed continuations, not each line's left edge: poetry and
      // paragraph starts must keep their own indentation.
      const samples=[{code:'2CO',ref:'5:19',count:0},{code:'GEN',ref:'3:6',count:0},{code:'PSA',ref:'19:10',count:0}];
      await page.evaluate(({key,samples})=>localStorage.setItem(key,JSON.stringify(samples)),{key,samples});
      await page.reload();await $('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:90000});
      await page.evaluate(()=>PaperImmersion.showChrome());await click($('.rh-more'));await click($('#memory-more [aria-controls="memory-deck"]'));
      await click($('.mc-list [data-expand]').first());
      const sheets=$('.mw-leaf .mw-scroll svg');
      await sheets.nth(2).waitFor({state:'attached'});
      const offsets=await sheets.evaluateAll(svgs=>{
        const x=start=>{
          const line=svgs.flatMap(s=>[...s.querySelectorAll('g[data-line]')])
            .find(l=>l.querySelector('.mc-red')&&l.textContent.startsWith(start));
          const svg=line.ownerSVGElement,t=line.querySelector('text:not([visibility=hidden])');
          return (t.getBoundingClientRect().left-svg.getBoundingClientRect().left)/svg.getScreenCTM().a;
        };
        return {column:x('在基督里')-x('们的过犯'),page:x('是可喜爱')-x('果子来吃'),poetry:x('金可羡慕')-x('比蜜甘甜')};
      });
      assert.ok(Math.abs(offsets.column)<2,'林后 5:19 跨栏行首错位：'+offsets.column);
      assert.ok(Math.abs(offsets.page)<2,'创 3:6 跨页行首错位：'+offsets.page);
      assert.ok(offsets.poetry>9&&offsets.poetry<15,'诗 19:10 的诗行缩进不应被抹平：'+offsets.poetry);
      console.log('PASS 跨栏、跨页与诗行缩进（原纸单位）',offsets);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',native?'Android':'web',touch?'touch':'mouse','列表单选编辑、卡片编辑和长按、常显、取消/返回确认、选段、空选、重复、限五节、拖动、保存和删除续看');
  }finally{await ctx.close();}
}
(async()=>{
  const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  try{for(const touch of [true,false])await check(b,touch);}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
