'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=process.argv[2],remote=/^https:\/\//.test(source||'');
const dir=path.resolve(remote||!source?__dirname:source);
const url=new URL(remote?source:'https://memory.reader.invalid/');
const shots=process.env.MEM_SHOTS;
const native=fs.existsSync(path.join(dir,'android-host.js'));
const dataKey='paper:v25:memory:1:guest';
url.searchParams.set('ref','GEN.3:6');url.searchParams.set('curl','off');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
  try{
    for(const width of native?[412]:[390,1280]){
      const mobile=width<600,ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',
        hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
      await ctx.route('**/*',async r=>{
        const req=r.request(),u=new URL(req.url());
        if(u.origin!==url.origin||req.method()!=='GET')return r.abort();
        if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unavailable'}});
        if(remote)return r.continue();
        const p=path.resolve(dir,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
        if(!p.startsWith(dir+path.sep)||!fs.existsSync(p))return r.fulfill({status:404,body:''});
        return r.fulfill({path:p});
      });
      const page=await ctx.newPage(),errors=[];
      page.setDefaultTimeout(6500);
      page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
      const $=s=>page.locator(s),click=async s=>{
        if(!mobile)return $(s).click();
        await $(s).tap();await page.waitForTimeout(85);
      };
      const shot=async name=>shots&&page.screenshot({path:path.join(shots,(remote?'public-':'')+width+'-'+name+'.png'),scale:'css'});
      const ready=async()=>{await $('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:90000});
        await page.evaluate(()=>PaperImmersion.hideChrome());await page.waitForTimeout(250);};
      const open=async()=>{await page.evaluate(()=>PaperImmersion.showChrome());await click('.rh-more');await click('#memory-more button');};
      const saved=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'[]'),dataKey);
      const label=()=>$('.mc-title strong').innerText();
      const cdp=mobile?await ctx.newCDPSession(page):null;
      async function gesture(x,y,dx,dy,hold=false){
        const send=(type,a,b)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:a,y:b}]});
        if(mobile)await send('touchStart',x,y);else{await page.mouse.move(x,y);await page.mouse.down();}
        if(hold)await page.waitForTimeout(550);
        if(dx||dy){
          for(let i=1;i<=4;i++){
            if(mobile)await send('touchMove',x+dx*i/4,y+dy*i/4);
            else await page.mouse.move(x+dx*i/4,y+dy*i/4);
          }
        }
        if(mobile)await send('touchEnd');else await page.mouse.up();
      }
      const swipe=async(dx,dy)=>{
        const b=await $('.mc-paper').boundingBox();
        await gesture(b.x+b.width/2,b.y+b.height/2,dx,dy);await page.waitForTimeout(280);
      };
      try{
        await page.addInitScript(()=>localStorage.setItem('paper:v25:first-guide:1','seen'));
        await page.goto(url.href,{timeout:90000});await ready();
        assert.equal(await $('#memory-return').isVisible(),false);
        await open();await $('.mc-empty').waitFor();await click('[data-close-deck]');
        await page.evaluate(()=>document.querySelector('#fit-book').click());await page.waitForTimeout(350);
        const point=await $('#stage text[data-ref="3:6"][data-role=body]').evaluateAll(nodes=>{
          for(const el of nodes){
            if(!/\p{Script=Han}/u.test(el.textContent))continue;
            const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
            if(document.elementFromPoint(x,y)===el)return {x,y};
          }
        });
        assert.ok(point);await gesture(point.x,point.y,0,0,true);
        await $('#stage [data-memorize]').waitFor();await shot('selection');
        await click('#stage [data-memorize]');
        assert.deepEqual(await saved(),[{code:'GEN',ref:'3:6',count:0}]);
        await page.evaluate(()=>V25ScriptureWindows.open({code:'GEN',ref:'3:6'}));
        const pane='.compare-slip[data-citation="GEN.3:6"]';
        await $(pane+' .compare-slip__scroll').press('Shift+Space');
        const verse=n=>pane+' .compare-slip__verse[data-ref="3:'+n+'"]';
        const add=pane+' [data-memorize]';
        await $(add).waitFor();await click(verse(8));assert.equal(await $(add).isVisible(),false);
        await click(verse(7));await $(add).waitFor();await click(add);
        assert.equal((await saved())[0].ref,'3:6–8');
        await click(pane+' [aria-label="关闭经文浮窗"]');
        await page.evaluate(key=>{
          const cards=JSON.parse(localStorage.getItem(key));
          for(const ref of ['1:1','1:3','1:6','1:8','1:19–20','1:31','2:3','2:8','3:9','3:11'])cards.push({code:'GEN',ref,count:0});
          localStorage.setItem(key,JSON.stringify(cards));
        },dataKey);
        await page.reload({timeout:90000});await ready();
        await open();await $('.mc-item >> nth=0 >> .mc-mini svg').waitFor();
        assert.equal(await $('.mc-item').count(),12);
        assert.equal(await $('.mc-caption strong').first().textContent(),'创世记 3:6–8');
        assert.ok(await $('.mc-mini svg').evaluateAll(nodes=>nodes.every(svg=>svg.children.length<=4)));
        await shot('list');
        await click('[data-index="0"]');await $('.mc-paper svg').waitFor();
        await shot('card');
        assert.equal(await label(),'创世记 3:6–8');
        const refs=await $('.mc-paper').evaluate(el=>{
          const nodes=[...el.querySelectorAll('text[data-role=body]')];
          return {red:[...new Set(nodes.filter(n=>n.closest('.mc-red')).map(n=>n.dataset.ref))],
            pages:[...new Set(nodes.filter(n=>n.dataset.ref==='3:6').map(n=>n.closest('[data-sheet]').dataset.sheet))],
            context:nodes.some(n=>n.dataset.ref==='3:5'&&!n.closest('.mc-red'))};
        });
        assert.deepEqual(refs,{red:['3:6','3:7','3:8'],pages:['10','11'],context:true});
        for(const direction of ['down','up']){
          for(let i=0;i<40&&await $('[data-'+direction+']').isEnabled();i++)await click('[data-'+direction+']');
          assert.equal(await $('[data-'+direction+']').isDisabled(),true);
          assert.ok(await $('.mc-paper text[data-ref]').evaluateAll(ns=>ns.length&&ns.every(n=>n.dataset.ref.startsWith('3:'))));
        }
        await click('[data-center]');await swipe(120,0);assert.equal(await label(),'创世记 3:11');
        await swipe(-120,0);assert.equal(await label(),'创世记 3:6–8');
        await swipe(0,-115);assert.equal(await label(),'创世记 3:6');
        assert.equal((await saved())[0].count,1);
        await click('[data-undo]');await page.waitForFunction(k=>!JSON.parse(localStorage.getItem(k))[0].count,dataKey);
        await click('[data-master]');await click('[data-prev]');await swipe(0,-115);
        assert.equal((await saved())[0].count,2);
        await click('[data-list]');assert.equal(await $('.mc-item').count(),12);
        await click('[data-index="6"]');await $('.mc-paper svg').waitFor();
        assert.equal(await $('.mc-paper').evaluate(el=>new Set([...el.querySelectorAll('.mc-red')].map(n=>n.closest('[data-side]').dataset.side)).size),2);
        await click('[data-list]');await click('[data-index="2"]');await $('.mc-paper svg').waitFor();
        assert.equal(await $('[data-up]').isDisabled(),true);await shot('first');
        if(mobile){
          await page.setViewportSize({width:844,height:390});await page.waitForTimeout(350);
          await shot('wide');assert.ok((await $('.mc-paper').boundingBox()).height>80);
          await page.setViewportSize({width,height:844});await page.waitForTimeout(400);
        }
        await click('[data-list]');await $('[data-order]').selectOption('walk');
        assert.equal(await $('[data-limit]').inputValue(),'0');
        for(const limit of [10,5,3,0]){
          await $('[data-limit]').selectOption(String(limit));assert.equal(await $('.mc-item').count(),limit||12);
        }
        await $('[data-limit]').selectOption('3');await click('[data-again]');await shot('walk');
        await $('[data-order]').selectOption('recent');
        await click('[data-index="0"]');await click('[data-float]');await $('#memory-deck #v25-scripture-preview').waitFor();
        await shot('preview');
        await click('#v25-scripture-preview [data-action=jump]');await $('#memory-return').waitFor();
        await shot('return');await click('#memory-return');assert.equal(await label(),'创世记 3:6–8');
        await click('[data-float]');await click('#v25-scripture-preview [data-action=jump]');
        const navigate=ref=>page.evaluate(ref=>dispatchEvent(new CustomEvent('v25-read-citation',{detail:{code:'GEN',ref}})),ref);
        await navigate('3:5');assert.ok(await $('#memory-return').isVisible());
        await navigate('2:1');assert.ok(!await $('#memory-return').isVisible());
        await navigate('3:6');assert.ok(!await $('#memory-return').isVisible());
        await open();await click('[data-cards]');await click('[data-float]');
        await $('#v25-scripture-preview .compare-slip__scroll').press('Shift+Space');
        await click('#v25-scripture-preview [data-memorize]');
        assert.equal((await saved()).length,12,'duplicate selection cannot reset a card or add a copy');
        await click('#v25-scripture-preview [data-action=jump]');
        await $('#memory-return').waitFor();await page.evaluate(()=>document.getElementById('next').click());
        await $('#memory-return').waitFor({state:'hidden'});
        await open();await click('[data-cards]');await click('[data-float]');
        const close=async()=>{
          if(native)await page.evaluate(()=>V25OverlayBack.back());
          else if(mobile)await page.goBack();
          else await page.keyboard.press('Escape');
          await page.waitForTimeout(200);
        };
        await page.waitForTimeout(260);
        await close();assert.ok(!await $('#v25-scripture-preview').isVisible());assert.ok(await $('.mc-card').isVisible());
        await close();assert.ok(await $('.mc-list').isVisible());
        await close();assert.ok(!await $('#memory-deck').isVisible());
        assert.deepEqual(errors,[]);
        console.log('PASS',width,'背经：主书/浮窗、持久化、跨页跨栏、章界、循环与撤销、随机限量、返回与失效、逐层退回');
      }catch(err){await shot('error');throw err;}finally{await ctx.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
