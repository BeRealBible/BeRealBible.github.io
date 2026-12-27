'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const origin='http://127.0.0.1:37166',entry=process.argv[2],shots=process.env.V25_UX_SCREENSHOTS;
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
  '.woff2':'font/woff2','.ttf':'font/ttf','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
const url=new URL(entry||origin);url.searchParams.set('ref','GEN.1:1');

(async()=>{
  if(shots)await fs.mkdir(shots,{recursive:true});
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  try{
    for(const {width,height,touch=false,userAgent,desktop=false} of [{width:320,height:700,touch:true},
      {width:390,height:844,touch:true},{width:844,height:390,touch:true},{width:1024,height:768,touch:true},
      {width:822,height:902,touch:true,userAgent:'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 Chrome/132.0.0.0 Safari/537.36'},
      {width:1180,height:810,touch:true,desktop:true,userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/132.0.0.0 Safari/537.36'},
      {width:1280,height:840}]){
      const joined=touch&&!desktop,shortTouch=joined&&width>=640&&height<=540;
      const ctx=await browser.newContext({viewport:{width,height},userAgent,isMobile:joined,hasTouch:touch,reducedMotion:'reduce'});
      try{
        // Chromium's touch emulation drops the mouse. A convertible still
        // has a fine pointer alongside its touch screen.
        if(desktop)await ctx.addInitScript(()=>{
          const native=window.matchMedia.bind(window);
          window.matchMedia=query=>native(query.replace(/\(any-pointer:\s*fine\)/g,'(min-width: 0px)'));
        });
        if(joined)await ctx.addInitScript(()=>{
          const native=window.visualViewport,vv=new EventTarget();let keyboardHeight=0;
          for(const key of ['width','scale','offsetLeft','offsetTop','pageLeft','pageTop'])
            Object.defineProperty(vv,key,{get:()=>native[key]});
          Object.defineProperty(vv,'height',{get:()=>keyboardHeight||native.height});
          Object.defineProperty(window,'visualViewport',{configurable:true,value:vv});
          window.setTestKeyboard=height=>{keyboardHeight=height;vv.dispatchEvent(new Event('resize'));};
        });
        if(!entry)await ctx.route('**/*',async route=>{
          const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
          const file=path.resolve(__dirname,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
          if(!file.startsWith(__dirname+path.sep))return route.abort();
          try{await route.fulfill({status:200,contentType:mime[path.extname(file)],body:await fs.readFile(file)});}
          catch{await route.fulfill({status:404,body:'Not found'});}
        });
        const page=await ctx.newPage(),errors=[];page.on('pageerror',err=>errors.push(err.message));
        await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:90000});
        await page.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:90000});
        const $=selector=>page.locator(selector),activate=button=>touch?button.tap():button.click(),
          camera=()=>$('#stage').evaluate(node=>['spread','x','y','scale'].map(k=>node.dataset[k])),
          shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,width+'-'+name+'.png')});};
        const guide=$('#paper-guide'),shelf=$('#reading-history'),settings=$('#study-settings'),
          finder=$('#verse-finder'),input=$('#vf-input'),scopes=$('#vf-scopes'),assist=$('#vf-assist'),
          mode=$('#vf-mode'),widen=finder.getByRole('button',{name:'扩到全书',exact:true});
        const reveal=async()=>{await page.evaluate(()=>PaperImmersion.showChrome());await shelf.waitFor();};
        const next=guide.getByRole('button',{name:'下一步',exact:true});
        await guide.waitFor();await activate(next);
        const entryName='目录与搜索';
        assert.match(await guide.locator('.pg-body').textContent(),/「目录」选书卷.*关键词.*「历史」找回/);
        await activate(next);
        assert.match(await guide.locator('.pg-body').textContent(),/朱红字.*「在主书查看」/);
        await activate(guide.getByRole('button',{name:'跳过',exact:true}));
        const pose=await camera();
        assert.ok(!await shelf.isVisible(),'labels must not make the shelf permanently visible');
        await reveal();
        const rail=await shelf.evaluate(host=>{
          const track=host.querySelector('.rh-track'),box=host.getBoundingClientRect();
          const buttons=[...host.querySelectorAll('.rh-toggle,.pcz-button')].filter(b=>b.getClientRects().length);
          return {historyWidth:track.getBoundingClientRect().width,scrolls:getComputedStyle(track).overflowX==='auto',
            tools:buttons.map(el=>{
              const r=el.getBoundingClientRect();
              const label=[...el.querySelectorAll('.rh-tool-label')].filter(n=>n.getClientRects().length).map(n=>n.textContent).join('');
              return {label,width:r.width,height:r.height,
                contained:r.left>=box.left&&r.right<=box.right&&r.top>=box.top&&r.bottom<=box.bottom,
                hit:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
            })};
        });
        const split=await $('#rd-use').count()>0;
        assert.deepEqual(rail.tools.map(t=>t.label),[...(joined?['目录']:['目录','比例']),'历史',split?'全局':'设置','更多','全屏']);
        assert.ok(rail.tools.every(t=>t.width>=32&&t.height>=40&&t.contained&&t.hit),JSON.stringify(rail));
        assert.ok(rail.scrolls&&rail.historyWidth>=72,'still room to see and scroll the recent-reading chips');
        assert.deepEqual(await camera(),pose,'the larger controls are still an overlay');
        await shot('toolbar');
        await shelf.getByRole('button',{name:entryName,exact:true}).focus();
        await page.keyboard.press('Tab');
        assert.ok(await shelf.locator(joined?'[aria-label="浏览历史"]':'.pcz-button').evaluate(el=>document.activeElement===el),
          'no hidden duplicate enters the tab order');

        await activate(shelf.getByRole('button',{name:split?'全局设置':'设置',exact:true}));
        await settings.waitFor();
        await activate(settings.getByRole('button',{name:'重看阅读指引',exact:true}));
        await guide.waitFor();assert.equal(await $('html').getAttribute('data-guide-step'),'turn');
        assert.equal(await settings.isVisible(),false);
        assert.deepEqual(await camera(),pose,'replaying the guide does not navigate');
        await activate(guide.getByRole('button',{name:'跳过',exact:true}));

        await reveal();await activate(shelf.getByRole('button',{name:entryName,exact:true}));
        await input.waitFor();
        if(joined){
          const books=finder.locator('.vf-directory');
          await books.waitFor();
          assert.equal(await books.locator('button[data-book]').count(),66);
          assert.ok(await input.evaluate(e=>e===document.activeElement));
          // Begin on a book while the IME still owns focus. No preliminary tap.
          await page.evaluate(h=>window.setTestKeyboard(h),width>=660?168:296);
          const scroll=books.locator('.v25-book-directory__scroll');
          const point=await scroll.evaluate(el=>{
            const b=el.getBoundingClientRect(),x=b.left+b.width*.55,y=b.bottom-18;
            return {x,y,dy:Math.min(116,b.height-35),target:document.elementFromPoint(x,y)?.closest('[data-book]')?.dataset.book,
              range:el.scrollHeight-el.clientHeight,top:el.scrollTop};
          });
          assert.ok(point.range>30&&point.target&&point.top===0,JSON.stringify(point));
          // Model an IME consuming the first native scroll on the small phone.
          if(width===320)await scroll.evaluate(el=>{
            const trap=e=>e.preventDefault();
            el.addEventListener('touchmove',trap,{passive:false});
            el.addEventListener('touchend',()=>el.removeEventListener('touchmove',trap),{once:true});
          });
          const session=await ctx.newCDPSession(page);
          const geometry=()=>finder.evaluate(el=>{
            const r=el.getBoundingClientRect(),input=el.querySelector('#vf-input');
            return [r.x,r.y,r.width,r.height,input.getBoundingClientRect().top,input.selectionStart,input.selectionEnd];
          });
          const fixed=await geometry();
          await input.evaluate(el=>el.addEventListener('blur',()=>el.dataset.lostFocus='yes',{once:true}));
          const finger=(type,dy=0)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:point.x,y:point.y-dy}]});
          const follow=async d=>{
            const dy=point.dy*d;
            await finger('touchMove',dy);
            const top=await scroll.evaluate(el=>new Promise(done=>requestAnimationFrame(()=>done(el.scrollTop))));
            const expected=Math.min(point.range,dy);
            assert.ok(Math.abs(top-expected)<3,'before release: '+JSON.stringify({width,dy,top,expected}));
          };
          await finger('touchStart');
          await finger('touchMove',point.dy*.14);
          for(const d of [.42,.7,.52,.88,1])await follow(d);
          await finger('touchEnd');
          await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
          const initialDrag=await scroll.evaluate(el=>({scroll:el.scrollTop,focus:document.activeElement.id,open:!!el.getClientRects().length}));
          assert.ok(initialDrag.open&&initialDrag.scroll>20&&initialDrag.focus==='vf-input',JSON.stringify({point,initialDrag}));
          assert.ok(Math.abs(initialDrag.scroll-Math.min(point.range,point.dy))<3,'lifting does not add a second displacement');
          assert.deepEqual(await geometry(),fixed,'opening swipe does not move the finder or caret');
          assert.deepEqual(await camera(),pose,'first drag stays in directory');
          await shot('finder-scroll');
          await finger('touchStart',point.dy);
          await finger('touchMove',point.dy*.84);
          for(const d of [.56,.25,0])await follow(d);
          await finger('touchEnd');await session.detach();
          await page.waitForFunction(top=>document.querySelector('.vf-directory .v25-book-directory__scroll').scrollTop<top-10,initialDrag.scroll);
          assert.deepEqual(await geometry(),fixed,'reverse swipe keeps the same keyboard and finder geometry');
          assert.equal(await input.getAttribute('data-lost-focus'),null,'no blur/refocus cycle during either swipe');
          await page.evaluate(()=>window.setTestKeyboard(0));
          await input.fill('恩');assert.ok(!await books.isVisible());
          await input.press('Backspace');await books.waitFor();
          await input.evaluate(el=>{
            el.dispatchEvent(new CompositionEvent('compositionstart'));
            el.value='y';el.dispatchEvent(new InputEvent('input',{isComposing:true}));
          });
          assert.ok(!await books.isVisible());
          await input.evaluate(el=>{el.value='';el.dispatchEvent(new CompositionEvent('compositionend'));});
          await books.waitFor();
          await input.evaluate(el=>{
            el.dispatchEvent(new CompositionEvent('compositionstart'));
            el.value='恩典';el.dispatchEvent(new InputEvent('input',{isComposing:true,bubbles:true}));
          });
          // Hold the IME open longer than the ordinary keyword delay.
          await page.waitForTimeout(550);
          assert.ok(!await books.isVisible()&&!await scopes.isVisible()&&!await $('#vf-list button').count(),
            'IME candidates are not submitted as search text');
          await input.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionend',{data:el.value,bubbles:true})));
          await $('#vf-list mark').first().waitFor();
          assert.equal(await $('#vf-list mark').first().textContent(),'恩典');
          await input.evaluate(e=>e.setSelectionRange(1,1));
          await finder.locator('#vf-status').tap();
          assert.deepEqual(await input.evaluate(e=>[e===document.activeElement,e.selectionStart,e.selectionEnd]),[true,1,1]);
          await page.touchscreen.tap(10,12);
          assert.ok(await finder.isVisible()&&!await input.evaluate(e=>e===document.activeElement),'paper tap dismisses only the keyboard');
          assert.equal(await $('html').getAttribute('data-reader-chrome'),'hidden','paper tap must not cover the directory with the shelf');
          assert.equal(await input.inputValue(),'恩典');
          await input.fill('');await books.waitFor();
        }else{
          const books=finder.locator('.vf-directory'),box=await finder.boundingBox();
          await books.waitFor();
          assert.ok(await input.evaluate(e=>e===document.activeElement));
          assert.equal(await books.locator('button[data-book]').count(),66);
          await input.fill('约3:16');await finder.locator('#vf-context').waitFor();
          assert.ok(!await books.isVisible());
          assert.deepEqual(await finder.boundingBox(),box);
          await activate(finder.locator('#vf-clear'));await books.waitFor();
          assert.deepEqual(await finder.boundingBox(),box);
        }
        assert.ok(!await mode.isVisible()&&!await scopes.isVisible());
        assert.equal(await finder.getAttribute('data-layout'),joined?'narrow':'wide');
        const field=await input.evaluate(el=>{
          const r=el.getBoundingClientRect();
          return {width:r.width,height:r.height,text:parseFloat(getComputedStyle(el).fontSize)*r.height/el.offsetHeight};
        });
        if(joined)assert.ok(field.height>=35&&field.height<=38&&field.text>=16,JSON.stringify(field));
        if(joined)assert.ok(field.width>=85,JSON.stringify(field));
        await shot('finder-hint');
        if(joined){
          const visibleHeight=shortTouch?180:Math.floor(height*.61),
            fieldTop=()=>input.evaluate(el=>el.getBoundingClientRect().top);
          await page.evaluate(h=>window.setTestKeyboard(h),visibleHeight);
          await input.fill('创316');
          const guess=finder.getByRole('button',{name:'定位到 创世记 3:16',exact:true});
          await guess.waitFor();const before=await fieldTop();
          const candidate=await finder.evaluate(el=>{
            const r=el.getBoundingClientRect(),b=el.querySelector('.vf-address-candidate'),t=b.getBoundingClientRect(),
              x=t.x+t.width/2,y=t.y+t.height/2;
            const hit=document.elementFromPoint(x,y);
            return {top:r.top,bottom:r.bottom,height:t.height,y,hit:b.contains(hit),target:hit?.className};
          });
          assert.ok(candidate.top>=0&&candidate.bottom<=visibleHeight&&candidate.height>=44&&candidate.hit,
            'candidates and their real touch area stay above the simulated keyboard: '+JSON.stringify(candidate));
          await shot('finder-address-candidates');
          await input.fill('创3 16 17');
          await finder.getByRole('button',{name:'打开经文：创世记 3:16',exact:true}).waitFor();
          assert.equal(await fieldTop(),before,'candidate count must not shift the input while the keyboard is open');
          await shot('finder-address-context');
          await input.fill('创316');await activate(guess);
          assert.ok(!await input.evaluate(el=>el===document.activeElement),'an explicit address choice releases editing focus');
          await page.evaluate(()=>window.setTestKeyboard(0));
          await finder.getByRole('button',{name:'打开经文：创世记 3:16',exact:true}).waitFor();
          assert.ok(!await page.getByRole('complementary',{name:'搜索结果经文浮窗'}).isVisible());
          assert.deepEqual(await camera(),pose,'address choice does not move the main book');
          await input.focus();
        }
        if(shortTouch){
          await page.evaluate(()=>window.setTestKeyboard(180));
          await input.fill('创造');await scopes.waitFor();
          const inset=await input.evaluate(el=>{
            const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
            return {top:r.top,bottom:r.bottom,hit:document.elementFromPoint(x,y)===el};
          });
          assert.ok(inset.top>=0&&inset.bottom<=180&&inset.hit,JSON.stringify(inset));
          const first=finder.locator('#vf-list button').first();await first.waitFor();
          assert.ok(await first.evaluate(el=>{
            const row=el.getBoundingClientRect(),area=el.closest('#vf-scroll').getBoundingClientRect();
            const y=Math.min(row.bottom,area.bottom,180)-6;
            return y>row.top&&el.contains(document.elementFromPoint(row.x+row.width/2,y));
          }),'the first keyword hit is reachable above the simulated keyboard');
          await page.evaluate(()=>window.setTestKeyboard(0));
        }
        await input.fill('约3:16');
        await finder.getByRole('button',{name:'打开经文：约翰福音 3:16',exact:true}).waitFor();
        assert.ok(!await assist.isVisible()&&!await scopes.isVisible(),'direct addresses still locate without searching');
        const force=finder.getByRole('button',{name:'按关键词搜索',exact:true});
        assert.ok(await mode.evaluate((row,phone)=>{
          const controls=['#vf-locate','#vf-force-keyword'].map(s=>row.querySelector(s));
          const [a,b]=controls.map(el=>el.getBoundingClientRect());
          return a.right<=b.left+1&&Math.abs(a.y+a.height/2-b.y-b.height/2)<3&&controls.every(el=>{
            const r=el.getBoundingClientRect();
            return r.width>=(phone?40:22)&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          });
        },joined),'both modes have distinct hit areas in a single row');
        await shot('force-keyword');
        await activate(force);
        assert.ok(await scopes.isVisible()&&!await finder.locator('#vf-context').isVisible());

        await input.fill('创造');
        await scopes.waitFor();
        await shot('finder-keyword');
        const hit=finder.locator('#vf-list button').first(),status=$('#vf-status');
        await hit.waitFor();assert.ok(!await assist.isVisible());
        if(joined){
          const r=await finder.boundingBox();
          assert.ok(r.width<=390&&Math.abs(r.x+r.width/2-width/2)<1,'mobile results stay narrow and centered');
          if(width===822)await shot('unfolded-results');
        }
        await activate(scopes.getByRole('button',{name:'全部书卷',exact:true}));
        await activate(finder.locator('#vf-groups').getByRole('button',{name:'犹大书',exact:true}));
        assert.equal(await status.textContent(),'未找到经文');await widen.waitFor();
        assert.equal(await input.inputValue(),'创造');
        await shot('finder-empty');
        await activate(widen);await hit.waitFor();
        assert.ok(await scopes.getByRole('button',{name:'全部书卷',exact:true}).isVisible());
        assert.ok(!await scopes.getByRole('button',{name:'清除书卷筛选'}).isVisible());
        assert.equal(await input.inputValue(),'创造');
        await input.fill('一二三四五六七八九十从未命中的词');await input.press('Enter');
        await assist.waitFor();assert.match(await assist.textContent(),/换个短词/);assert.ok(!await widen.isVisible());
        assert.ok(await input.evaluate(node=>node===document.activeElement),'a global miss keeps the reader ready to edit');
        assert.deepEqual(await camera(),pose,'search remains a preview until the reader deliberately navigates');
        if(width===390){
          await input.fill('CSJ');await input.evaluate(el=>el.setSelectionRange(1,1));
          const field=await input.elementHandle();
          await page.setViewportSize({width:884,height:832});
          await page.waitForFunction(()=>{
            const r=document.querySelector('#verse-finder').getBoundingClientRect();
            return r.width<=390&&Math.abs(r.x+r.width/2-442)<1;
          },null,{timeout:4000});
          const resultWidth=(await finder.boundingBox()).width;
          assert.ok(await field.evaluate(el=>el===document.activeElement&&el.value==='CSJ'&&el.selectionStart===1));
          assert.ok(await finder.evaluate(el=>el.hasAttribute('data-docked')));
          assert.equal(await shelf.locator('.rh-directory,.pcz-control').evaluateAll(items=>items.every(el=>!el.getClientRects().length)),true);
          await input.fill('');await finder.locator('.vf-directory').waitFor();
          const columns=()=>finder.locator('#v25-book-directory-groups').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
          assert.equal(await columns(),6);
          assert.equal((await finder.boundingBox()).width,resultWidth);
          assert.ok(await finder.locator('[data-book="REV"]').evaluate(el=>{
            const r=el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          }),'last book can be tapped while unfolded');
          await shot('unfolded-directory');
          await page.setViewportSize({width,height});
          await page.waitForFunction(()=>document.querySelector('#verse-finder').getBoundingClientRect().width<=382,null,{timeout:4000});
          assert.equal(await columns(),6);
          assert.ok(await field.evaluate(el=>el===document.activeElement));
          assert.equal(await finder.locator('button[data-book]').count(),66);
          await finder.locator('[data-book="GEN"]').tap();
          await finder.waitFor({state:'hidden',timeout:3000});
        }else if(!joined){
          await page.setViewportSize({width:390,height:844});
          assert.ok(!await $('html').evaluate(el=>el.hasAttribute('data-phone-finder')),'a narrow mouse window stays PC');
        }
        assert.deepEqual(errors,[]);
        console.log(`PASS ${width}×${height}: labels, guide and search recovery; input ${field.height.toFixed(1)}px, effective input font ${field.text.toFixed(1)}px, history ${rail.historyWidth.toFixed(0)}px`);
      }finally{await ctx.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
