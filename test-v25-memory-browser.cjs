'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=process.argv[2],remote=/^https:\/\//.test(source||'');
const dir=path.resolve(remote||!source?__dirname:source);
const url=new URL(remote?source:'https://memory.reader.invalid/');
const shots=process.env.MEM_SHOTS;
assert.ok(!fs.existsSync(path.join(dir,'android-host.js')),'网页手势专项只使用网页入口');
const dataKey='paper:v25:memory:1:guest';
url.searchParams.set('ref','GEN.3:6');url.searchParams.set('curl','off');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
  try{
    for(const width of [390,1280]){
      const mobile=width<600,ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',
        hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
      await ctx.route('**/*',async r=>{
        const req=r.request(),u=new URL(req.url());
        if(u.origin!==url.origin||req.method()!=='GET')return r.abort();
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
      const nav='#memory-deck .mw-nav';
      const toolsVisible=()=>$(nav).evaluate(n=>{
        const s=getComputedStyle(n),b=n.getBoundingClientRect();
        return s.visibility==='visible'&&+s.opacity>.5&&b.width>0&&b.height>0&&b.top<innerHeight&&b.bottom>0;
      });
      const assertFull=async()=>assert.ok(await $('#memory-deck').evaluate(n=>{
        const b=n.getBoundingClientRect();
        return Math.abs(b.left)<1&&Math.abs(b.top)<1&&Math.abs(b.right-innerWidth)<1&&Math.abs(b.bottom-innerHeight)<1;
      }),'背经应独立占满整个视口');
      const camera=()=>$('#stage').evaluate(n=>['book','spread','scale','x','y'].map(k=>n.dataset[k]));
      const open=async()=>{
        await page.evaluate(()=>PaperImmersion.showChrome());await click('.rh-more');await click('#memory-more button');
        await page.waitForTimeout(260);await assertFull();assert.ok(await toolsVisible(),'列表默认显示工具');
        for(const name of ['close-deck','cards','more'])assert.ok(await $(nav+' [data-'+name+']').isVisible(),name);
      };
      const saved=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'[]'),dataKey);
      const leaf=place=>'.mw-leaf[data-place="'+place+'"]',current=leaf(0),scroll=current+' .mw-scroll',
        foot=current+' .mw-foot';
      const tapPoint=async(x,y)=>{
        if(mobile)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
        await page.waitForTimeout(260);
      };
      const toggle=async zone=>{
        const b=await $(zone).boundingBox(),was=await toolsVisible();
        await tapPoint(b.x+b.width/2,b.y+b.height/2);
        assert.equal(await toolsVisible(),!was,'轻点切换工具：'+zone);
      };
      const tool=async name=>{
        if(!await toolsVisible())await toggle(scroll);
        await click(nav+' [data-'+name+']');await page.waitForTimeout(260);
      };
      const label=()=>$(foot+' strong').innerText();
      const waitCard=async()=>{
        await $(scroll+' svg').first().waitFor();
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        await page.waitForTimeout(260);await assertFull();assert.ok(!await toolsVisible(),'进入和返回卡片时默认隐藏工具');
      };
      const cdp=mobile?await ctx.newCDPSession(page):null;
      async function gesture(x,y,dx,dy,hold=false,whileHeld,cancel=false){
        const send=(type,a,b)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:['touchEnd','touchCancel'].includes(type)?[]:[{x:a,y:b}]});
        if(mobile)await send('touchStart',x,y);else{await page.mouse.move(x,y);await page.mouse.down();}
        if(hold)await page.waitForTimeout(550);
        if(dx||dy){
          for(let i=1;i<=8;i++){
            if(mobile)await send('touchMove',x+dx*i/8,y+dy*i/8);
            else await page.mouse.move(x+dx*i/8,y+dy*i/8);
          }
        }
        if(whileHeld)await whileHeld();
        if(mobile)await send(cancel?'touchCancel':'touchEnd');else await page.mouse.up();
      }
      const swipe=async(dx,dy,zone=scroll,whileHeld,cancel=false)=>{
        const b=await $(zone).boundingBox();
        await gesture(b.x+b.width/2,b.y+b.height/2,dx,dy,false,whileHeld,cancel);
        await page.waitForTimeout(520);
        assert.ok(!await toolsVisible(),'滚动、拖动、取消和翻卡均不唤起工具');
      };
      const menu='.mw-menu[role=menu]';
      const choose=async(kind,value)=>{
        const trigger='button[data-'+kind+']',button=$(trigger),before=await button.evaluate(n=>n.value);
        await click(trigger);await $(menu).waitFor();
        const box=await $(menu).boundingBox(),anchor=await button.boundingBox();
        assert.ok(box.width<=196&&box.height<=235&&box.x>=0&&box.x+box.width<=width+1,'小菜单不得铺满屏幕或超出视口');
        assert.ok(Math.min(Math.abs(box.y-anchor.y-anchor.height),Math.abs(box.y+box.height-anchor.y))<18&&
          box.x<anchor.x+anchor.width&&box.x+box.width>anchor.x,'菜单紧挨当前触发器');
        assert.equal(await $(menu+' [aria-checked=true]').getAttribute('data-value'),before);
        if(value==='walk')await shot('order');
        if(value===5)await shot('quantity');
        await click(menu+' [data-value="'+value+'"]');await $(menu).waitFor({state:'hidden'});
        assert.equal(await button.evaluate(n=>n.value),String(value));
      };
      try{
        await page.addInitScript(()=>localStorage.setItem('paper:v25:first-guide:1','seen'));
        await page.goto(url.href,{timeout:90000});await ready();
        assert.equal(await $('#memory-return').isVisible(),false);
        const initialRead=await camera();
        await open();await $('.mc-empty').waitFor();await tool('close-deck');
        assert.ok(!await $('#memory-deck').isVisible());assert.deepEqual(await camera(),initialRead,'从列表返回原读经位置');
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
        await $(add).waitFor();await click(verse(8));assert.ok(await $(add).isVisible()&&await $(add).isDisabled());
        await shot('disabled');
        await click(verse(7));assert.ok(await $(add).isEnabled());await click(add);
        assert.equal((await saved())[0].ref,'3:6–8');
        await click(pane+' [aria-label="关闭经文浮窗"]');
        await page.evaluate(key=>{
          const cards=JSON.parse(localStorage.getItem(key));
          for(const ref of ['1:1','1:3','1:6','1:8','1:19–20','1:31','2:3','2:8','3:9','3:11'])cards.push({code:'GEN',ref,count:0});
          localStorage.setItem(key,JSON.stringify(cards));
        },dataKey);
        await page.reload({timeout:90000});await ready();
        const bookPosition=await camera();
        await open();await $('.mc-item >> nth=0 >> .mc-mini svg').waitFor();
        assert.equal(await $('.mc-item').count(),12);
        assert.equal(await $('.mc-caption strong').first().textContent(),'创世记 3:6–8');
        assert.ok(await $('.mc-mini svg').evaluateAll(nodes=>nodes.every(svg=>svg.children.length<=4)));
        await shot('list');
        assert.equal(await $('#memory-deck select:visible').count(),0,'不得使用系统弹出的选项页');
        await click('[data-index="0"]');await waitCard();
        for(const other of [-1,1])await $(leaf(other)+' .mw-scroll svg').first().waitFor({state:'attached'});
        const bounds=async place=>$(leaf(place)).boundingBox();
        const first=await bounds(0),left=await bounds(-1),right=await bounds(1);
        assert.ok(left.x<first.x&&left.x+left.width>3&&right.x<width-3&&right.x>first.x,'两端须露出等待翻入的卡片');
        assert.ok((await $(foot).boundingBox()).height>=40,'出处条可单独起手');
        for(const oldAction of ['up','down','center','prev','next','master']){
          assert.equal(await $('#memory-deck [data-'+oldAction+']:visible').count(),0,'不再显示翻卡/上下文或背会按键');
        }
        await shot('card');
        assert.equal(await label(),'创世记 3:6–8');
        assert.equal(await $(foot+' [data-float]').count(),0,'出处条不常驻浮窗按钮');
        await toggle(scroll);
        for(const name of ['close-deck','list','float','more'])assert.ok(await $(nav+' [data-'+name+']').isVisible(),name);
        await shot('tools');await toggle(scroll);
        await toggle(foot);await toggle(scroll);
        const blank=await $('#memory-deck').evaluate(deck=>{
          const rect=deck.querySelector('.mw-leaf[data-place="0"]').getBoundingClientRect();
          for(const y of [rect.top/2,(rect.bottom+innerHeight)/2,innerHeight/2]){
            for(const x of [innerWidth/2,rect.left-6,rect.right+6]){
              const n=document.elementFromPoint(x,y);
              if(y>=4&&y<=innerHeight-4&&deck.contains(n)&&!n.closest('.mw-leaf,.mw-nav,button'))return {x,y};
            }
          }
        });
        assert.ok(blank,'卡片外应有可轻触的留白');
        await gesture(blank.x,blank.y,50,0);await page.waitForTimeout(260);
        assert.ok(!await toolsVisible(),'留白处横向拖动不能唤起工具');
        await tapPoint(blank.x,blank.y);assert.ok(await toolsVisible(),'轻点卡外空白唤起工具');
        await tool('more');await click('.mw-more [data-settings]');await $('#study-settings').waitFor();
        await click('#study-settings [aria-label="关闭阅读设置"]');await page.waitForTimeout(260);
        assert.equal(await label(),'创世记 3:6–8');
        await tool('close-deck');assert.ok(!await $('#memory-deck').isVisible());
        assert.deepEqual(await camera(),bookPosition,'从卡片返回原读经位置');
        await open();await click('[data-index="0"]');await waitCard();
        const refs=await $(scroll).evaluate(el=>{
          const nodes=[...el.querySelectorAll('text[data-role=body]')];
          return {red:[...new Set(nodes.filter(n=>n.closest('.mc-red')).map(n=>n.dataset.ref))],
            pages:[...new Set(nodes.filter(n=>n.dataset.ref==='3:6').map(n=>n.closest('[data-sheet]').dataset.sheet))],
            context:nodes.some(n=>n.dataset.ref==='3:5'&&!n.closest('.mc-red')),
            first:nodes[0].dataset.ref,last:nodes.at(-1).dataset.ref,oneChapter:nodes.every(n=>n.dataset.ref.startsWith('3:'))};
        });
        assert.deepEqual(refs,{red:['3:6','3:7','3:8'],pages:['10','11'],context:true,first:'3:1',last:'3:24',oneChapter:true});
        const top=()=>$(scroll).evaluate(el=>el.scrollTop);
        const initial=await top();
        await swipe(0,-140);
        assert.ok(await top()>initial+24,'拖经文只平滑滚向下文');
        if(!mobile){
          await $(scroll).hover();const before=await top();
          await page.mouse.wheel(0,100);await page.waitForTimeout(220);
          assert.ok(await top()>before,'鼠标滚轮也可读下文');
        }
        await $(scroll).evaluate(el=>{el.scrollTop=el.scrollHeight;});
        await swipe(0,-125);
        assert.ok(await $(scroll).evaluate(el=>Math.abs(el.scrollTop+el.clientHeight-el.scrollHeight)<2),'章末向上滑不可跨章或误记背会');
        const bottom=await top();await swipe(0,135);assert.ok(await top()<bottom-24);
        await $(scroll).evaluate(el=>{el.scrollTop=0;});
        await swipe(0,130);assert.equal(await top(),0);
        assert.equal(await label(),'创世记 3:6–8');assert.equal((await saved())[0].count,0);
        // Reduced motion still changes the card without recording mastery.
        await swipe(128,0);assert.equal(await label(),'创世记 3:11');
        await page.emulateMedia({reducedMotion:'no-preference'});
        const outgoing=await bounds(0),incoming=await bounds(1);
        await swipe(-136,0,scroll,async()=>{
          await page.waitForTimeout(60);
          assert.ok((await bounds(0)).x<outgoing.x-40&&(await bounds(1)).x<incoming.x-40,'按住拖动时两张原纸必须同步移动');
          await shot('drag');
          await page.evaluate(()=>{
            const old=document.querySelector('.mw-leaf[data-place="0"]'),next=document.querySelector('.mw-leaf[data-place="1"]');
            const sample=()=>[old,next].map(n=>n.isConnected?n.getBoundingClientRect().x:null);
            const start=performance.now();window.flipSamples=[sample()];
            function frame(){
              window.flipSamples.push(sample());
              if(performance.now()-start<450)requestAnimationFrame(frame);
            }
            requestAnimationFrame(frame);
          });
        });
        const [origin,...frames]=await page.evaluate(()=>window.flipSamples);
        assert.ok(frames.some(([a,b])=>a!==null&&b!==null&&a<origin[0]-3&&b<origin[1]-3&&b>outgoing.x+3),
          '松开后旧纸继续移出，新纸逐帧移入，不能瞬间替换');
        assert.equal(await label(),'创世记 3:6–8');
        await swipe(0,-20,foot);
        if(mobile)await swipe(0,-110,foot,null,true);
        assert.equal(await label(),'创世记 3:6–8');assert.equal((await saved())[0].count,0,'短拖和取消均不计次数');
        await swipe(0,-126,foot,async()=>{
          await page.waitForTimeout(45);assert.ok((await bounds(0)).y<first.y-30,'从出处条上拉时整张纸跟手移出');
          await shot('lift');
        });
        assert.equal(await label(),'创世记 3:6');
        assert.equal((await saved())[0].count,1);
        await click('[data-undo]');await page.waitForFunction(k=>!JSON.parse(localStorage.getItem(k))[0].count,dataKey);
        await page.waitForTimeout(500);assert.equal(await label(),'创世记 3:6–8');
        await swipe(0,-126,foot);await swipe(130,0);await swipe(0,-126,foot);
        assert.equal((await saved())[0].count,2);
        await page.emulateMedia({reducedMotion:'reduce'});
        await tool('list');assert.ok(await toolsVisible());assert.equal(await $('.mc-item').count(),12);
        await click('[data-index="6"]');await waitCard();
        assert.equal(await $(scroll).evaluate(el=>new Set([...el.querySelectorAll('.mc-red')].map(n=>n.closest('[data-side]').dataset.side)).size),2);
        await tool('list');await click('[data-index="2"]');await waitCard();
        assert.equal(await top(),0);await shot('first');
        if(mobile){
          await page.setViewportSize({width:844,height:390});await page.waitForTimeout(350);
          await assertFull();await shot('wide');assert.ok((await $(scroll).boundingBox()).height>80);
          await page.setViewportSize({width,height:844});await page.waitForTimeout(400);
        }
        await tool('list');await choose('order','walk');
        assert.equal(await $('button[data-limit]').evaluate(n=>n.value),'0');
        for(const limit of [10,5,3,0]){
          await choose('limit',limit);assert.equal(await $('.mc-item').count(),limit||12);
        }
        await choose('limit',3);await click('[data-again]');await shot('walk');
        await choose('order','recent');
        await click('[data-index="0"]');await waitCard();
        await $(scroll).evaluate(el=>{el.scrollTop=245;});const resume=await top();
        await tool('float');await $('#memory-deck #v25-scripture-preview').waitFor();
        assert.ok(await $('#memory-deck #v25-scripture-preview').evaluate(n=>{
          const s=getComputedStyle(n);return +s.opacity===1&&s.pointerEvents!=='none';
        }),'背经计数与浮窗页码不能共用显隐样式');
        await shot('preview');
        await click('#v25-scripture-preview [data-action=jump]');await $('#memory-return').waitFor();
        await shot('return');await click('#memory-return');await waitCard();assert.equal(await label(),'创世记 3:6–8');
        assert.ok(Math.abs(await top()-resume)<3,'返回背经保留原卡上下文');
        await tool('float');await click('#v25-scripture-preview [data-action=jump]');
        const navigate=ref=>page.evaluate(ref=>dispatchEvent(new CustomEvent('v25-read-citation',{detail:{code:'GEN',ref}})),ref);
        await navigate('3:5');assert.ok(await $('#memory-return').isVisible());
        await navigate('2:1');assert.ok(!await $('#memory-return').isVisible());
        await navigate('3:6');assert.ok(!await $('#memory-return').isVisible());
        await open();await tool('cards');await waitCard();await tool('float');
        await $('#v25-scripture-preview .compare-slip__scroll').press('Shift+Space');
        await click('#v25-scripture-preview [data-memorize]');
        assert.equal((await saved()).length,12,'duplicate selection cannot reset a card or add a copy');
        await click('#v25-scripture-preview [data-action=jump]');
        await $('#memory-return').waitFor();await page.evaluate(()=>document.getElementById('next').click());
        await $('#memory-return').waitFor({state:'hidden'});
        await open();await tool('cards');await waitCard();await tool('float');
        const close=async()=>{
          if(mobile)await page.goBack();
          else await page.keyboard.press('Escape');
          await page.waitForTimeout(300);
        };
        await page.waitForTimeout(260);
        await close();assert.ok(!await $('#v25-scripture-preview').isVisible());assert.ok(await $(current).isVisible());
        assert.ok(!await toolsVisible(),'浮窗返回卡片仍然隐藏工具');
        await close();assert.ok(await $('.mc-list').isVisible());assert.ok(await toolsVisible());
        await close();assert.ok(!await $('#memory-deck').isVisible());
        assert.deepEqual(errors,[]);
        console.log('PASS',width,'网页背经：主书/浮窗、持久化、原纸拼接、章内滚读、双卡跟手过渡、出处上滑/撤销、迷你菜单、返回与失效、逐层退回');
      }catch(err){await shot('error');throw err;}finally{await ctx.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
