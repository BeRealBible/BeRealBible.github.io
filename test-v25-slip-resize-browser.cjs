'use strict';
// node test-v25-slip-resize-browser.cjs [web root or merged Android assets/web]
// Local guest only. Exercise real hit testing, not synthetic events sent to the grip.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=fs.realpathSync(process.argv[2]||__dirname),origin='https://resize.reader.invalid';
const native=fs.existsSync(path.join(dir,'android-host.js'));
async function check(browser,width){
  const touch=width<600;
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
    page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6000);
    const $=s=>page.locator(s),click=(el,options)=>touch?el.tap(options):el.click(options);
    const preview=$('#v25-scripture-preview');
    await page.addInitScript(()=>{
      localStorage.setItem('paper:v25:first-guide:1','seen');
      localStorage.setItem('paper:v25:memory:1:guest',JSON.stringify([{code:'GEN',ref:'1:2',count:0}]));
    });
    await page.goto(origin+'/?ref=GEN.1:2&curl=off',{timeout:90000});
    await $('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:90000});
    assert.equal(await page.evaluate(()=>window.PAPER_ANDROID===true),native);
    const wait=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const drag=async(panel,label,ox,oy)=>{
      await panel.waitFor();await wait();
      const r=await panel.boundingBox();
      // A short touch, a failed long press or an OS cancellation must not be
      // interpreted as an outside dismissal or leave the next drag captured.
      const cx=r.x+r.width-5,cy=r.y+r.height+16;
      if(touch)await page.touchscreen.tap(cx,cy);else await page.mouse.click(cx,cy);
      await wait();
      assert.ok(await panel.isVisible(),label+'：折角下方轻点即松手误关');
      if(touch){
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:cx,y:cy,id:1}]});
        await page.waitForTimeout(550);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
      }else{
        await page.mouse.down();await page.mouse.move(cx+4,cy+3);await page.mouse.up();
      }
      await wait();
      assert.ok(await panel.isVisible(),label+'：按住后松手或取消误关');
      assert.equal(await panel.getAttribute('data-adjust'),null);
      const x=Math.min(width-2,r.x+r.width+ox),y=r.y+r.height+oy;
      const target=await panel.evaluate((panel,{x,y})=>document.elementFromPoint(x,y)===panel.querySelector('.compare-slip__resize'),{x,y});
      const send=(type,t=0)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:x-35*t,y:y-42*t,id:1}]});
      if(touch)await send('touchStart');else{await page.mouse.move(x,y);await page.mouse.down();}
      try{
        assert.ok(await panel.isVisible(),label+'：起手时误关浮窗');
        assert.ok(target,label+'：边角热区未命中 '+JSON.stringify({x,y,r}));
        assert.equal(await panel.getAttribute('data-adjust'),'size',label+'：拖动未开始');
        if(touch){for(let i=1;i<=5;i++)await send('touchMove',i/5);}
        else await page.mouse.move(x-35,y-42,{steps:5});
      }finally{if(touch)await send('touchEnd');else await page.mouse.up();}
      // Do not let the next independent tap land in the browser's
      // post-drag click suppression window.
      if(touch)await page.waitForTimeout(380);
      await wait();const after=await panel.boundingBox();
      assert.ok(after&&after.width<r.width-20&&after.height<r.height-23,label+'：应缩小且不关闭');
      assert.ok(Math.abs(r.x-after.x)<2&&Math.abs(r.y-after.y)<2,label+'：左上角保持不变');
      assert.equal(await panel.getAttribute('data-adjust'),null);
    };
    await page.evaluate(()=>PaperImmersion.showChrome());await click($('.rh-more'));await click($('#memory-more [aria-controls="memory-deck"]'));
    await click($('.mc-item').first());await click($('.mw-nav [data-float]'));
    await drag(preview,'背经列表',6,19);
    assert.ok(await $('#memory-deck').isVisible());
    // Tapping well beyond the hit area still dismisses a temporary reading.
    await click($('.mc-list'),{position:{x:3,y:4}});await preview.waitFor({state:'hidden'});
    await click($('.mw-nav [data-cards]'));
    await click($('.mw-nav [data-float]'));
    await drag(preview,'背经卡片',-5,19);
    await page.evaluate(()=>V25ScriptureWindows.preview.close());
    await click($('.mw-nav [data-more]'));await click($('.mw-more [data-close-deck]'));
    await $('#memory-deck').waitFor({state:'hidden'});
    await page.evaluate(()=>V25ScriptureWindows.open({code:'GEN',ref:'1:2'}));
    const fixed=$('#v25-compare');
    await drag(fixed,'固定经文',19,-8);
    await fixed.locator('button[aria-label="关闭经文浮窗"]').press('Enter');
    await fixed.waitFor({state:'hidden'});
    await page.evaluate(()=>V25ScriptureWindows.openStudy({key:'resize',title:'创 1',material:true,render(scroll){
      const button=document.createElement('button');button.className='scripture-cite';button.textContent='创世记 1:2';
      button.onclick=()=>V25ScriptureWindows.openCitation({locations:[{code:'GEN',ref:'1:2'}]},{anchor:button});
      scroll.append(button);
    }}));
    await drag(fixed,'资料',-14,8);
    await fixed.locator('.scripture-cite').press('Enter');await drag(preview,'经文引用',5,8);
    assert.ok(await fixed.isVisible());
    await page.evaluate(()=>V25ScriptureWindows.preview.close());
    await page.evaluate(()=>V25ScriptureWindows.openNotePick({code:'GEN',ref:'1:2'},{
      owner:document.querySelector('#v25-compare'),picker:{selected:()=>false,label:()=>''}
    }));
    await drag(preview,'笔记选经',5,8);
    assert.ok(await preview.locator('.compare-slip__note-confirm').evaluate(button=>{
      const r=button.getBoundingClientRect();
      return document.elementFromPoint(r.right-2,r.bottom-3)===button;
    }),'热区不拦截笔记关联确认按钮');
    await page.evaluate(()=>V25ScriptureWindows.preview.close());
    await page.evaluate(()=>V25ScriptureWindows.openPreview([{code:'GEN',ref:'1:2'}],{kind:'search'}));
    await drag(preview,'搜索预览',-8,8);
    assert.deepEqual(errors,[]);
    console.log('PASS',width,native?'Android':'web','浮窗折角轻触、长按取消、偏外拖动、远处关闭及确认按钮');
  }finally{await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  try{for(const width of native?[412]:[390,1280])await check(browser,width);}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
