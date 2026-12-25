// node test-v25-body-footnotes.cjs <guest snapshot> pc|phone|android
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fs.realpathSync(process.argv[2]),profile=process.argv[3],touch=profile!=='pc';
const [width,height,deviceScaleFactor]=({pc:[1440,900,1],phone:[390,844,2.75],android:[412,915,2.625]})[profile];
const origin='https://paper-notes.invalid',errors=[];
const notes=require('./footnote-passages').notesForPage(958);
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
  try{
    const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor,hasTouch:touch,
      isMobile:touch,reducedMotion:'reduce',serviceWorkers:'block'});
    await ctx.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin!==origin||r.request().method()!=='GET')return r.abort();
      if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unavailable'}});
      const f=path.resolve(root,decodeURIComponent(u.pathname.slice(1))||'index.html');
      if(!f.startsWith(root+path.sep)||!fs.existsSync(f))return r.fulfill({status:404,body:''});
      return r.fulfill({path:f});
    });
    await ctx.addInitScript(()=>localStorage.setItem('paper:v25:first-guide:1','seen'));
    const page=await ctx.newPage(),cdp=touch?await ctx.newCDPSession(page):null;
    page.setDefaultTimeout(4000);
    page.on('pageerror',e=>errors.push(e.message));
    const preview=page.locator('#v25-scripture-preview'),picker=page.locator('#v25-citation-choice');
    const press=({x,y})=>touch?page.touchscreen.tap(x,y):page.mouse.click(x,y);
    const ink=page.locator('.paper > svg[data-pdf="958"]');
    const tools=page.locator('.paper-selection-tools:visible');
    const visit=async ref=>{
      await page.goto(origin+'/?curl=off&ref=MAT.'+ref,{waitUntil:'domcontentloaded'});
      await page.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:30000});
      await page.locator('#stage[data-v25-opening]').waitFor({state:'detached'});
      await page.evaluate(()=>PaperImmersion.hideChrome());
      await ink.waitFor();await page.waitForTimeout(350);
      assert.equal(await page.evaluate(()=>window.PAPER_ANDROID===true),profile==='android');
    };
    // Derive contacts from the printed glyph slots, not the new buttons.
    const slot=async id=>ink.locator('text[data-physical-idx="'+id+'"]').evaluate(el=>{
      const s=el.ownerSVGElement,m=s.getScreenCTM(),d=el.dataset,k=+s.dataset.scale;
      const x=m.e+m.a*(+s.dataset.offsetX+(+d.x + d.w/2)*k);
      const y=m.f+m.d*(+s.dataset.offsetY+(+d.y + d.h/2)*k);
      return {x,y,left:x-m.a*k*d.w/2,unit:m.a*k,text:el.textContent};
    });
    const close=async popup=>{await page.keyboard.press('Escape');await popup.waitFor({state:'hidden'});};
    const untouched=async()=>{
      assert.equal(await ink.locator('[data-paper-emphasis]').count(),0,'no verse focus or selection');
      assert.equal(await tools.count(),0);
      assert.equal(await page.locator('#stage').getAttribute('data-spread'),'958');
    };
    for(const n of notes){
      await visit(n.sourceRef.split('.')[1]);
      const b=await slot(n.bodyIndex);
      assert.equal(b.text,n.marker);
      assert.ok(b.left>0&&b.x<width&&b.y>0&&b.y<height,JSON.stringify(b));
      const pair=page.locator('[data-note-page="958"][data-note-ordinal="'+n.ordinal+'"]');
      for(const x of [b.x,b.left-5*b.unit]){
        await press({x,y:b.y});
        const first=n.ordinal===1?picker:preview;
        await first.waitFor();
        assert.equal(await pair.count(),2);
        assert.equal(await pair.last().getAttribute('aria-expanded'),'true');
        if(first===picker){
          assert.deepEqual(await picker.locator('button').allTextContents(),['出 21:24','利 24:20','申 19:21']);
          await picker.locator('button').nth(1).click();
        }
        await preview.waitFor();
        assert.equal(await preview.getAttribute('data-kind'),'footnote');
        assert.equal(await preview.locator('[data-verse-id="LEV.'+(n.ordinal===1?'24:20':'19:18')+'"]').count(),1);
        await untouched();await close(preview);
      }
      // The very next verse is still selectable outside the halo.
      const next=await slot(n.bodyIndex+2);
      await press(next);
      await ink.locator('text[data-physical-idx="'+(n.bodyIndex+2)+'"][data-paper-emphasis="focus"]').waitFor();
      assert.ok(!await picker.isVisible()&&!await preview.isVisible());
      if(!touch){
        await pair.first().press('Enter');
        await (n.ordinal===1?picker:preview).waitFor();
      }
    }
    if(touch){
      await visit('5:43');
      const {x,y}=await slot(notes[1].bodyIndex);
      const send=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      await send('touchStart',[{x,y}]);
      await send('touchCancel');
      await send('touchStart',[{x,y}]);
      await send('touchMove',[{x,y:y-20}]);await send('touchMove',[{x,y:y-48}]);await send('touchEnd');
      await page.waitForTimeout(300);
      assert.ok(!await picker.isVisible()&&!await preview.isVisible());
      await untouched();
      await visit('5:43');
      await send('touchStart',[{x,y,id:1},{x,y:y+55,id:2}]);
      await send('touchMove',[{x,y:y-10,id:1},{x,y:y+65,id:2}]);
      await send('touchEnd');await page.waitForTimeout(300);
      assert.ok(!await picker.isVisible()&&!await preview.isVisible());
      await untouched();
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',profile,'body markers, tolerance, multi-reference chooser, adjacent ink and gestures');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
