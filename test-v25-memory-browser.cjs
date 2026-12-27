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
      const nav='#memory-deck .mw-nav',menu='.mw-menu[role=menu]';
      const toolsVisible=(bar=$(nav))=>bar.evaluate(n=>{
        const s=getComputedStyle(n),b=n.getBoundingClientRect();
        return s.visibility==='visible'&&+s.opacity>.5&&b.width>0&&b.height>0&&b.top<innerHeight&&b.bottom>0;
      });
      const idle=async(ms=5400)=>{
        // Measure inactivity away from the desktop bottom-edge trigger.
        if(!mobile)await page.mouse.move(width/2,410);
        await page.waitForTimeout(ms);
      };
      const assertFull=async()=>assert.ok(await $('#memory-deck').evaluate(n=>{
        const b=n.getBoundingClientRect();
        return Math.abs(b.left)<1&&Math.abs(b.top)<1&&Math.abs(b.right-innerWidth)<1&&Math.abs(b.bottom-innerHeight)<1;
      }),'背经应独立占满整个视口');
      const camera=()=>$('#stage').evaluate(n=>['book','spread','scale','x','y'].map(k=>n.dataset[k]));
      const item=index=>'.mc-item[data-index="'+index+'"]',pressed='.mc-item[aria-pressed=true]';
      const cardsButton=$(nav+' [data-cards]'),expand='.mc-list [role=listitem] button[data-expand]';
      const editButton=$(nav+' [data-edit]'),floatButton=$(nav+' [data-float]'),manage=$('#memory-deck .mw-manage');
      const assertNoCount=async selector=>{
        const labels=await $(selector).evaluateAll(nodes=>nodes.flatMap(n=>[
          n.textContent,n.getAttribute('aria-label'),n.title,
          getComputedStyle(n,'::before').content,getComputedStyle(n,'::after').content
        ]).join(' '));
        assert.doesNotMatch(labels,/背会次数|背会记录|背会\s*\d+|\d+\s*次/,'界面和辅助标签不得显示历史背会次数：'+selector);
      };
      let slots;
      const assertTools=async layout=>{
        const positions=await $(nav+' button:visible').evaluateAll(nodes=>nodes.map(n=>{
          const r=n.getBoundingClientRect();
          return {name:['cards','list','order','edit','related','copy','float','more'].find(k=>n.hasAttribute('data-'+k)),x:Math.round(r.left+r.width/2)};
        }).sort((a,b)=>a.x-b.x));
        assert.deepEqual(positions.map(p=>p.name),[layout,'order','edit','related','copy','float','more'],'列表和卡片共用七个固定工具位');
        assert.equal(await editButton.innerText(),'编辑');
        const centers=positions.map(p=>p.x);
        if(!slots)slots=centers;
        assert.deepEqual(centers,slots,'切换布局时工具位置不能变化');
        assert.equal(await $(nav+' :is([data-close-deck],[data-limit],[data-again])').count(),0,
          '读经应在更多内，换一组、显示数量应在排序菜单内');
      };
      const open=async(resumeCard=false)=>{
        await page.evaluate(()=>PaperImmersion.showChrome());await click('.rh-more');await click('#memory-more [aria-controls="memory-deck"]');
        await page.waitForTimeout(260);await assertFull();assert.ok(await toolsVisible(),'打开上次视图后显示工具');
        if(resumeCard){await waitCard();await assertTools('list');}
        else await assertTools('cards');
      };
      const saved=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'[]'),dataKey);
      const leaf=place=>'.mw-leaf[data-place="'+place+'"]',current=leaf(0),scroll=current+' .mw-scroll',
        foot=current+' .mw-foot',collapse=current+' button[data-collapse]';
      const tapPoint=async(x,y)=>{
        if(mobile)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
        await page.waitForTimeout(260);
      };
      const showTools=async zone=>{
        const b=await $(zone).boundingBox();
        await tapPoint(b.x+b.width/2,b.y+b.height/2);
        assert.ok(await toolsVisible(),'轻点只显示或延长工具栏，不反向隐藏：'+zone);
      };
      const tapListMargin=async()=>{
        const list=await $('.mc-list').boundingBox();
        await tapPoint(list.x+3,list.y+4);
      };
      const tool=async name=>{
        if(!await toolsVisible()){
          if(await $(scroll).isVisible())await showTools(scroll);else await tapListMargin();
        }
        if(name==='close-deck'){
          await click(nav+' [data-more]');await click('.mw-more [data-close-deck]');
        }else if(name==='again'){
          await click(nav+' [data-order]');await click(menu+' [data-again]');
          await $(menu).waitFor({state:'hidden'});
        }else await click(nav+' [data-'+name+']');
        await page.waitForTimeout(260);
        if(name==='again')assert.ok(await toolsVisible(),'从菜单刷新后应重新显示工具栏');
      };
      const label=()=>$(foot+' strong').innerText();
      const waitCard=async()=>{
        await $(scroll+' svg').first().waitFor();
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        await page.waitForTimeout(260);await assertFull();assert.ok(await toolsVisible(),'进入、返回和刷新卡片时显示工具');
      };
      const selectRow=async index=>{
        const row=$(item(index));
        await row.evaluate(n=>n.scrollIntoView({block:'center'}));
        if(await row.getAttribute('aria-pressed')!=='true')await click(item(index));
        assert.ok(await $('.mc-list').isVisible()&&!await manage.isVisible(),'普通单击留在列表，不进入管理或卡片');
        assert.equal(await row.getAttribute('aria-pressed'),'true');
        assert.equal(await $(pressed).count(),1,'普通单击只选中一项');
        assert.match(await row.evaluate(n=>getComputedStyle(n,'::after').content),/^(none|normal)$/,'单击选中不显示勾选框');
        assert.ok(await row.evaluate(n=>{
          const selected=getComputedStyle(n),other=getComputedStyle(document.querySelector('.mc-item[aria-pressed=false]'));
          return selected.borderColor!==other.borderColor||selected.boxShadow!==other.boxShadow||selected.outline!==other.outline;
        }),'单击后应有选中外框');
        assert.ok(await cardsButton.isEnabled()&&await floatButton.isEnabled()&&await editButton.isEnabled(),'单击选中后工具栏切换到该卡，编辑与小窗可用');
      };
      const openRow=async index=>{
        await selectRow(index);
        const ref=await $(item(index)+' .mc-caption strong').textContent();
        await tool('cards');await waitCard();assert.equal(await label(),ref,'切换卡片应落在刚才选中的经文');
      };
      const expandRow=async index=>{
        const button='.mc-list [role=listitem]:has('+item(index)+') button[data-expand]';
        const ref=await $(item(index)+' .mc-caption strong').textContent();
        await $(button).evaluate(n=>n.scrollIntoView({block:'center'}));
        await click(button);await waitCard();
        assert.equal(await label(),ref,'角标展开所在行，不依赖或沿用其他单选项');
        assert.ok(!await manage.isVisible()&&await $(collapse).isVisible(),'展开进入普通卡片，右下角可收起');
      };
      const collapseTo=async index=>{
        await click(collapse);await $('.mc-list').waitFor();
        assert.equal(await $(pressed).getAttribute('data-index'),String(index),'收起后单选当前卡，而不是最初打开的卡');
        assert.ok(await $(pressed).evaluate(n=>{
          const rect=n.getBoundingClientRect(),list=n.closest('.mc-list').getBoundingClientRect();
          const bottom=Math.min(list.bottom,document.querySelector('.mw-nav').getBoundingClientRect().top);
          return rect.bottom>list.top&&rect.top<bottom;
        }),'收起时自动定位，不应只更新屏幕外选中状态');
        assert.ok(await cardsButton.isEnabled()&&await editButton.isEnabled()&&await floatButton.isEnabled());
      };
      const doubleOpen=async index=>{
        const row=$(item(index)),ref=await row.locator('.mc-caption strong').textContent();
        await row.evaluate(n=>n.scrollIntoView({block:'center'}));
        if(mobile){
          const b=await row.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
          await page.touchscreen.tap(x,y);await page.waitForTimeout(110);await page.touchscreen.tap(x,y);
        }else await row.dblclick({delay:45});
        await waitCard();
        assert.equal(await label(),ref,'双击或连续两次轻触同一列表项应直接打开对应卡片');
        assert.ok(!await manage.isVisible(),'双击不进入长按管理');
      };
      const cdp=mobile?await ctx.newCDPSession(page):null;
      async function gesture(x,y,dx,dy,hold=false,whileHeld,cancel=false){
        const send=(type,a,b)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:['touchEnd','touchCancel'].includes(type)?[]:[{x:a,y:b}]});
        if(mobile)await send('touchStart',x,y);else{await page.mouse.move(x,y);await page.mouse.down();}
        if(hold)await page.waitForTimeout(650);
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
        const b=await $(zone).boundingBox(),visible=await toolsVisible();
        await gesture(b.x+b.width/2,b.y+b.height/2,dx,dy,false,whileHeld,cancel);
        await page.waitForTimeout(520);
        assert.equal(await toolsVisible(),visible,'滚动、拖动、取消和翻卡不唤起隐藏的工具，也不立即收起已显示的工具');
        assert.ok(!await manage.isVisible(),'滑动不触发长按管理');
      };
      const menuNear=async button=>{
        await $(menu).waitFor();
        const box=await $(menu).boundingBox(),anchor=await button.boundingBox();
        assert.ok(box.width<=260&&box.height<=265&&box.x>=0&&box.x+box.width<=width+1&&box.y>=0&&box.y+box.height<=844,
          '顺序和数量共用一个就近小菜单，不能铺满屏幕或超出视口');
        assert.ok(Math.min(Math.abs(box.y-anchor.y-anchor.height),Math.abs(box.y+box.height-anchor.y))<18&&
          box.x<anchor.x+anchor.width&&box.x+box.width>anchor.x,'菜单紧挨当前触发器');
        assert.equal(await $(menu+' .mw-sizes + [data-again]').innerText(),'换一组');
        assert.equal(await $(menu+' [data-done]').innerText(),'完成');
        assert.equal(await $(menu+' [data-value=walk]').innerText(),'随机');
        for(const quantity of [0,3,5,10])assert.ok(await $(menu+' [data-limit="'+quantity+'"]').isVisible());
      };
      const draft=async value=>{
        const option=menu+' [data-'+(typeof value==='number'?'limit':'value')+'="'+value+'"]';
        await click(option);
        assert.ok(await $(menu).isVisible(),'点选模式或数量不立即关闭菜单');
        assert.equal(await $(option).getAttribute('aria-checked'),'true');
      };
      const finish=async(action='done')=>{
        await click(menu+' [data-'+action+']');await $(menu).waitFor({state:'hidden'});
      };
      const choose=async value=>{
        const button=$(nav+' button[data-order]'),before=await button.evaluate(n=>n.value);
        await tool('order');await menuNear(button);
        if(!mobile&&value==='walk'){
          await idle();
          assert.ok(await toolsVisible()&&await $(menu).isVisible(),'正在选择菜单时，闲置不能收起工具或菜单');
        }
        assert.equal(await $(menu+' [data-value][aria-checked=true]').getAttribute('data-value'),before);
        if(value==='walk')await shot('order');
        if(value===5)await shot('quantity');
        await draft(value);await finish();
        assert.equal(await button.evaluate(n=>n.value),typeof value==='number'?before:value);
      };
      try{
        await page.addInitScript(()=>localStorage.setItem('paper:v25:first-guide:1','seen'));
        await page.goto(url.href,{timeout:90000});await ready();
        assert.equal(await $('#memory-return').isVisible(),false);
        const initialRead=await camera();
        await open();await $('.mc-empty').waitFor();assert.ok(await cardsButton.isDisabled());await tool('close-deck');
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
          cards[0].count=17; // Simulate a legacy record, without resetting the saved count.
          for(const ref of ['1:1','1:3','3:14–18','1:8','1:19–20','1:31','2:3','2:8','3:9','3:11'])cards.push({code:'GEN',ref,count:0});
          localStorage.setItem(key,JSON.stringify(cards));
        },dataKey);
        const originalDeck=await saved();
        await page.reload({timeout:90000});await ready();
        const bookPosition=await camera();
        await open();await $(item(0)+' .mc-mini').waitFor();
        assert.equal(await $('.mc-item').count(),12);
        assert.equal(await $('.mc-caption strong').first().textContent(),'创世记 3:6–8');
        assert.equal(await $(pressed).count(),0);
        assert.ok(await cardsButton.isEnabled()&&await floatButton.isDisabled()&&await editButton.isDisabled(),'列表未选中时可切换卡片，编辑和小窗仍禁用');
        assert.equal(await $('.mc-mini :is(svg,.mc-red)').count(),0,'列表应展示普通文字，不绘制原纸或红色上下文');
        await assertNoCount('.mc-item,.mc-caption');
        assert.ok(await $('.mc-item').evaluateAll(rows=>rows.every(n=>!/已背会|待背/.test(n.textContent+' '+n.getAttribute('aria-label')))),
          '新旧卡片都不展示背会状态');
        const shortText=await $(item(1)+' .mc-mini').textContent();
        assert.match(shortText,/于是，女人见那棵树的果子/);
        assert.doesNotMatch(shortText,/你们吃的日子|你们便如|他们二人的眼睛|天起了凉风/,'单节列表项不包含相邻经节');
        assert.ok(await $('.mc-mini').evaluateAll(nodes=>nodes.every(n=>{
          const row=n.closest('.mc-item');
          return n.textContent.trim()&&n.scrollHeight<=n.clientHeight+1&&n.scrollWidth<=n.clientWidth+1&&
            n.getBoundingClientRect().bottom<=row.getBoundingClientRect().bottom+1;
        })),'列表每项应随经文自然增高，不截行、不在项内滚动');
        const longText=await $(item(4)+' .mc-mini').textContent();
        assert.ok(await $(item(4)+' .mc-mini').evaluate(n=>n.clientHeight>4*parseFloat(getComputedStyle(n).lineHeight)+2),
          '五节长经文在手机和电脑都应突破四行');
        await shot('list');
        assert.equal(await $('#memory-deck select:visible').count(),0,'不得使用系统弹出的选项页');
        assert.equal(await $(expand+':visible').count(),12,'每张小卡单独提供展开按钮');
        assert.ok(await $(expand).evaluateAll(buttons=>buttons.every(b=>{
          const box=b.getBoundingClientRect(),row=b.parentElement.querySelector('.mc-item').getBoundingClientRect();
          return !b.closest('.mc-item')&&box.left+box.width/2>row.left+row.width/2&&box.top+box.height/2>row.top+row.height/2;
        })),'展开按钮独立于单击区域，位于小卡右下角');
        await expandRow(0);await swipe(128,0);
        assert.equal(await label(),'创世记 3:11');
        await collapseTo(11);
        await selectRow(1);await expandRow(2);await collapseTo(2);
        assert.deepEqual(await saved(),originalDeck,'展开与收起不改卡片或顺序');
        await doubleOpen(4);
        assert.equal(await $(scroll).getAttribute('aria-label'),await label()+'，'+longText,'列表长经文与所背五节全文一致');
        await tool('list');
        await openRow(0);
        for(const other of [-1,1])await $(leaf(other)+' .mw-scroll svg').first().waitFor({state:'attached'});
        const bounds=async place=>$(leaf(place)).boundingBox();
        const first=await bounds(0),left=await bounds(-1),right=await bounds(1);
        assert.ok(left.x<first.x&&left.x+left.width>3&&right.x<width-3&&right.x>first.x,'两端须露出等待翻入的卡片');
        assert.ok((await $(foot).boundingBox()).height>=40,'出处条可单独起手');
        for(const oldAction of ['up','down','center','prev','next','master']){
          assert.equal(await $('#memory-deck [data-'+oldAction+']:visible').count(),0,'不再显示翻卡/上下文或背会按键');
        }
        assert.equal(await label(),'创世记 3:6–8');
        assert.equal(await $(foot+' [data-float]').count(),0,'出处条不常驻浮窗按钮');
        await assertTools('list');assert.ok(await floatButton.isEnabled()&&await editButton.isEnabled(),'卡片模式可直接编辑或开小窗');
        await shot('tools');await showTools(scroll);
        await showTools(foot);await showTools(scroll);
        await swipe(0,-80);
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
        await tapPoint(blank.x,blank.y);assert.ok(await toolsVisible(),'轻点卡外空白也不反向隐藏工具');
        await tool('more');
        assert.equal(await $('#memory-deck [data-recenter]').count(),0);
        assert.doesNotMatch(await $('.mw-more:visible').textContent(),/回到选段/);
        assert.equal(await $('.mw-more [data-settings]').innerText(),'全局设置');
        await click('.mw-more [data-settings]');await $('#study-settings').waitFor();
        assert.equal(await $('#study-settings-heading').innerText(),'全局设置');
        await click('#study-settings [aria-label="关闭设置"]');await page.waitForTimeout(260);
        assert.equal(await label(),'创世记 3:6–8');
        await tool('close-deck');assert.ok(!await $('#memory-deck').isVisible());
        assert.deepEqual(await camera(),bookPosition,'从卡片返回原读经位置');
        await open(true);
        const light=await page.evaluate(()=>{
          if(BIBLE_SOURCE.edition!=='paper-b'&&V25LineLayout.VERSION!=='PAPER1')return false;
          if(BIBLE_SOURCE.edition!=='paper-b'||V25LineLayout.VERSION!=='PAPER1'||
             !/^[a-f0-9]{64}$/.test(BIBLE_SOURCE.contentHash)||BIBLE_SOURCE.contentHash!==V25OriginalData.contentHash)
            throw Error('PAPER1 底本与当前版次不匹配');
          return true;
        });
        const refs=await $(scroll).evaluate((el,light)=>{
          const nodes=[...el.querySelectorAll('text[data-role=body]')];
          return {red:[...new Set(nodes.filter(n=>n.closest('.mc-red')).map(n=>n.dataset.ref))],
            pages:light?[...el.querySelectorAll('[data-sheet],[data-page],[data-pdf],[data-physical-idx]')].map(n=>n.tagName)
              :[...new Set(nodes.filter(n=>n.dataset.ref==='3:6').map(n=>n.closest('[data-sheet]').dataset.sheet))],
            context:nodes.some(n=>n.dataset.ref==='3:5'&&!n.closest('.mc-red')),
            first:nodes[0].dataset.ref,last:nodes.at(-1).dataset.ref,oneChapter:nodes.every(n=>n.dataset.ref.startsWith('3:'))};
        },light);
        assert.deepEqual(refs,{red:['3:6','3:7','3:8'],pages:light?[]:['10','11'],context:true,first:'3:1',last:'3:24',oneChapter:true});
        if(light){
          // The first selected verse crossed a physical page. Verify every
          // letter on both sides from the text-only source, not a page ID.
          const proof=await $(scroll).evaluate(el=>{
            const chapter=BIBLE_SOURCE.books.find(b=>b.code==='GEN').chapters.find(c=>c.chapter===3);
            const nodes=[...el.querySelectorAll('text[data-role=body]')];
            const read=items=>items.map(t=>t.textContent).join('');
            return {
              expected:chapter.verses,paragraphs:chapter.paragraphs,
              numbers:[...el.querySelectorAll('text[data-role=verse]')].map(t=>[t.dataset.ref,t.textContent]),
              body:read(nodes),red:read(nodes.filter(t=>t.closest('.mc-red'))),
              headings:read([...el.querySelectorAll('text[data-role=heading]')]),
              nonBody:el.querySelectorAll('.mc-red text[data-role=heading]').length,
              fragments:chapter.verses.map(([v])=>read(nodes.filter(t=>t.dataset.ref==='3:'+v))),
            };
          });
          assert.equal(proof.expected.length,24);
          const body=proof.expected.map(([,t])=>t);
          assert.deepEqual(proof.numbers,proof.expected.map(([n])=>['3:'+n,String(n)]),'章内每节只标一次');
          assert.deepEqual(proof.fragments,body,'全章上下文逐节与底本文字一致');
          assert.equal(proof.body,body.join(''),'全章按经节顺序，不按纸面行序拼接');
          assert.equal(proof.red,body.slice(5,8).join(''),'选段包含全部标点，且不染相邻经文');
          assert.equal(proof.nonBody,0);
          assert.ok(proof.paragraphs.includes(8),'选段经过第八节段落起点');
          assert.match(proof.headings,/人违背命令.*神的宣判.*亚当和夏娃被赶出伊甸园/);
        }
        const top=()=>$(scroll).evaluate(el=>el.scrollTop);
        const initial=await top();
        await idle();assert.ok(!await toolsVisible(),'卡片闲置五秒后隐藏工具');
        assert.ok(await $(collapse).evaluate(button=>{
          const b=button.getBoundingClientRect(),card=button.closest('.mw-leaf').getBoundingClientRect();
          const x=b.x+b.width/2,y=b.y+b.height/2;
          return x>card.left+card.width/2&&y>card.top+card.height/2&&button.contains(document.elementFromPoint(x,y));
        }),'工具栏已隐藏时，右下角收起按钮仍可点击');
        await shot('card');
        await gesture(blank.x,blank.y,50,0);await page.waitForTimeout(260);
        assert.ok(!await toolsVisible(),'留白处横向拖动不能唤起工具');
        await swipe(0,-140);
        assert.ok(await top()>initial+24,'拖经文只平滑滚向下文');
        if(!mobile){
          await $(scroll).hover();const before=await top();
          await page.mouse.wheel(0,100);await page.waitForTimeout(220);
          assert.ok(await top()>before,'鼠标滚轮也可读下文');
          assert.ok(!await toolsVisible(),'滚轮不唤起已隐藏的工具');
        }
        await $(scroll).evaluate(el=>{el.scrollTop=el.scrollHeight;});
        await swipe(0,-125);
        assert.ok(await $(scroll).evaluate(el=>Math.abs(el.scrollTop+el.clientHeight-el.scrollHeight)<2),'章末向上滑不可跨章或误弹飞卡片');
        const bottom=await top();await swipe(0,135);assert.ok(await top()<bottom-24);
        await $(scroll).evaluate(el=>{el.scrollTop=0;});
        await swipe(0,130);assert.equal(await top(),0);
        assert.equal(await label(),'创世记 3:6–8');assert.deepEqual(await saved(),originalDeck);
        // Reduced motion still changes the card without touching historical counts.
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
        assert.equal(await label(),'创世记 3:6–8');assert.deepEqual(await saved(),originalDeck,'短拖和取消不改变卡组');
        assert.ok(!await $('[data-undo]').isVisible(),'短拖和取消不弹飞卡片');
        await swipe(0,-126,foot,async()=>{
          await page.waitForTimeout(45);assert.ok((await bounds(0)).y<first.y-30,'从出处条上拉时整张纸跟手移出');
          await assertNoCount('.mc-study,.mw-foot');
          await shot('lift');
        });
        assert.equal(await label(),'创世记 3:6');
        assert.deepEqual(await saved(),originalDeck,'上滑只弹飞卡片，不更新历史次数');
        assert.ok(await $('[data-undo]').isVisible(),'弹飞后仍可撤销');
        assert.match(await $('.mc-toast span').textContent(),/已背会/,'弹飞后保留背会提示');
        await assertNoCount('.mc-toast,.mw-foot');
        await click('[data-undo]');
        await page.waitForTimeout(500);assert.equal(await label(),'创世记 3:6–8');
        assert.deepEqual(await saved(),originalDeck,'撤销回到上一张，不减少历史次数');
        await swipe(0,-126,foot);await swipe(130,0);await swipe(0,-126,foot);
        assert.equal(await label(),'创世记 3:6');
        assert.deepEqual(await saved(),originalDeck,'反复弹飞不再统计背会次数');
        await page.emulateMedia({reducedMotion:'reduce'});
        await tapPoint(blank.x,blank.y);assert.ok(await toolsVisible(),'轻点卡外空白唤起工具');
        await tool('list');assert.ok(await toolsVisible());assert.equal(await $('.mc-item').count(),12);
        await assertNoCount('.mc-item,.mc-caption');
        await openRow(6);
        if(light){
          assert.equal(await label(),'创世记 1:19–20');
          assert.equal(await $(scroll+' [data-side]').count(),0,'轻量上下文不伪造跨栏');
          const {checkTextCards}=require('./test-v25-memory-range-browser.cjs');
          await checkTextCards($(scroll+' svg'),[{code:'GEN',ch:1,red:['1:19','1:20']}]);
        }else{
          assert.equal(await $(scroll).evaluate(el=>new Set([...el.querySelectorAll('.mc-red')].map(n=>n.closest('[data-side]').dataset.side)).size),2);
        }
        await tool('list');await openRow(2);
        assert.equal(await top(),0);await shot('first');
        if(mobile){
          await page.setViewportSize({width:844,height:390});await page.waitForTimeout(350);
          await assertFull();await shot('wide');assert.ok((await $(scroll).boundingBox()).height>80);
          await page.setViewportSize({width,height:844});await page.waitForTimeout(400);
        }
        await tool('list');await choose('walk');
        assert.equal(await $('.mc-item').count(),12,'随机默认不限');
        for(const limit of [10,5,3,0]){
          await choose(limit);assert.equal(await $('.mc-item').count(),limit||12);
        }
        const names=()=>$('.mc-caption strong').allTextContents();
        const summary=()=>$('[data-total]').innerText();
        await choose(3);await tool('again');await shot('walk');
        assert.equal(new Set(await names()).size,3,'同轮不重复');
        assert.equal(await summary(),'共 12 张 · 随机 3 张');
        await openRow(0);
        assert.equal(await $('[data-mw-counter]').innerText(),'共 12 张 · 随机 1 / 3');
        const view=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('paper:v25:memory-view:1:guest')));
        const beforeDraft=await label(),previousView=await view();
        await click('[data-mw-counter]');await menuNear($('[data-mw-counter]'));
        await draft('recent');await draft(5);
        assert.equal(await label(),beforeDraft,'暂选模式和数量时不换卡');
        assert.equal(await $('[data-mw-counter]').innerText(),'共 12 张 · 随机 1 / 3');
        assert.deepEqual(await view(),previousView,'完成前不写入本机');
        await finish();await waitCard();
        assert.equal(await $('[data-mw-counter]').innerText(),'共 12 张 · 最新 1 / 5');
        assert.deepEqual(await view(),{order:'recent',limit:5});
        await tool('list');
        const beforeOutside=await names();
        await click('[data-total]');await menuNear($('[data-total]'));
        await draft('walk');await draft(3);
        assert.deepEqual(await names(),beforeOutside,'暂选时不重排列表');
        assert.deepEqual(await view(),{order:'recent',limit:5});
        await tapListMargin();
        await $(menu).waitFor({state:'hidden'});
        assert.equal(await summary(),'共 12 张 · 随机 3 张','轻点菜单外同时应用模式和数量');
        assert.deepEqual(await view(),{order:'walk',limit:3});
        await tool('close-deck');await open();
        assert.equal(await summary(),'共 12 张 · 随机 3 张','重新从更多进入应回列表并保留随机数量');
        await tool('order');await draft('recent');await draft(5);await finish('again');
        assert.deepEqual(await names(),originalDeck.slice(0,5).map(c=>'创世记 '+c.ref),'修改后直接换一组不应跳过第一组');
        assert.equal(await summary(),'共 12 张 · 最新 5 张');
        const firstFive=await names();assert.equal(firstFive.length,5);
        await tool('close-deck');await page.reload({timeout:90000});await ready();await open();
        assert.deepEqual(await names(),firstFive,'重启后仍按最新显示相同的五张');
        assert.equal(await summary(),'共 12 张 · 最新 5 张');
        await choose(3);
        assert.deepEqual(await names(),firstFive.slice(0,3),'最新模式点数量不切换到随机');
        await tool('again');
        assert.deepEqual(await names(),originalDeck.slice(3,6).map(c=>'创世记 '+c.ref),'最新换一组按添加顺序接续');
        await choose(0);assert.equal(await $('.mc-item').count(),12);
        if(!mobile){
          // Cross the original five-second deadline but not the new one.
          await selectRow(7);await idle(1350);await selectRow(8);await idle(4300);
          assert.ok(await toolsVisible(),'再次点击应从最后一次操作重新计时');
          await page.waitForTimeout(1150);
          assert.ok(!await toolsVisible(),'列表无操作五秒后隐藏工具');
          assert.equal(await $(pressed).getAttribute('data-index'),'8','工具收起不清空已选项');
          await page.mouse.wheel(0,-95);await page.waitForTimeout(260);
          assert.ok(!await toolsVisible(),'滚动列表不能唤起工具');
          await click(item(8));await page.waitForTimeout(260);
          assert.ok(await toolsVisible(),'再次轻点列表唤起工具');
          assert.equal(await $(pressed).getAttribute('data-index'),'8','唤起工具不能清空当前选择');
        }
        await selectRow(8);await page.waitForTimeout(520);
        await click(item(8));
        assert.ok(await $('.mc-list').isVisible()&&!await manage.isVisible(),'两次间隔较长的轻点不是双击');
        assert.equal(await $(pressed).count(),0,'再次轻点原项取消单选');
        assert.ok(await cardsButton.isEnabled()&&await floatButton.isDisabled()&&await editButton.isDisabled(),'取消单选后仍可切换卡片，编辑和小窗禁用');
        await page.waitForTimeout(520);
        await selectRow(8);
        const listY=()=>$('.mc-list').evaluate(n=>n.scrollTop),prior=await listY();
        await shot('selected');await tool('float');await $('#memory-deck #v25-scripture-preview').waitFor();
        assert.ok(await $('#v25-scripture-preview [data-cited][data-ref="2:3"]').isVisible(),'列表小窗打开选中的经节');
        await click('#v25-scripture-preview [data-action=jump]');await $('#memory-return').waitFor();
        await click('#memory-return');await $('.mc-list').waitFor();await page.waitForTimeout(260);
        assert.ok(await toolsVisible());assert.equal(await $(pressed).getAttribute('data-index'),'8');
        assert.ok(Math.abs(await listY()-prior)<3,'回到原列表选中位置');
        await openRow(0);
        await $(scroll).evaluate(el=>{el.scrollTop=245;});const resume=await top();
        await tool('float');await $('#memory-deck #v25-scripture-preview').waitFor();
        assert.ok(await $('#memory-deck #v25-scripture-preview').evaluate(n=>{
          const s=getComputedStyle(n);return +s.opacity===1&&s.pointerEvents!=='none';
        }),'背经卡片序号与浮窗页码不能共用显隐样式');
        await shot('preview');
        await click('#v25-scripture-preview [data-action=jump]');await $('#memory-return').waitFor();
        await shot('return');await click('#memory-return');await waitCard();assert.equal(await label(),'创世记 3:6–8');
        assert.ok(Math.abs(await top()-resume)<3,'返回背经保留原卡上下文');
        await tool('float');await click('#v25-scripture-preview [data-action=jump]');
        const navigate=ref=>page.evaluate(ref=>dispatchEvent(new CustomEvent('v25-read-citation',{detail:{code:'GEN',ref}})),ref);
        await navigate('3:5');assert.ok(await $('#memory-return').isVisible());
        await navigate('2:1');assert.ok(!await $('#memory-return').isVisible());
        await navigate('3:6');assert.ok(!await $('#memory-return').isVisible());
        await open(true);await tool('float');
        await $('#v25-scripture-preview .compare-slip__scroll').press('Shift+Space');
        await click('#v25-scripture-preview [data-memorize]');
        assert.deepEqual(await saved(),originalDeck,'重复加入不能覆盖历史字段或新增副本');
        await click('#v25-scripture-preview [data-action=jump]');
        await $('#memory-return').waitFor();await page.evaluate(()=>document.getElementById('next').click());
        await $('#memory-return').waitFor({state:'hidden'});
        await open(true);await tool('float');
        const close=async()=>{
          if(mobile)await page.goBack();
          else await page.keyboard.press('Escape');
          await page.waitForTimeout(300);
        };
        await page.waitForTimeout(260);
        await close();assert.ok(!await $('#v25-scripture-preview').isVisible());assert.ok(await $(current).isVisible());
        assert.ok(await toolsVisible(),'浮窗返回卡片重新显示工具');
        await close();assert.ok(await $('.mc-list').isVisible());assert.ok(await toolsVisible());
        await close();assert.ok(!await $('#memory-deck').isVisible());
        // Management uses only this isolated guest deck, after all non-destructive checks.
        const longPress=async selector=>{
          const target=$(selector);await target.evaluate(n=>n.scrollIntoView({block:'center'}));
          const b=await target.boundingBox();
          await gesture(b.x+b.width/2,b.y+b.height/2,0,0,true);await manage.waitFor();await page.waitForTimeout(180);
          assert.equal(await manage.locator('[data-save-range]').isVisible(),selector===scroll,
            '卡片长按进入编辑，列表长按只管理卡片');
          assert.equal(await $((selector===scroll?collapse:expand)+':visible').count(),0,'编辑或批量管理中隐藏对应伸缩按钮');
          for(const key of ['cancel-manage','pin','delete'])assert.ok(await manage.locator('[data-'+key+']').isVisible(),key);
        };
        const endManage=async()=>{
          if(await manage.isVisible())await click('.mw-manage [data-cancel-manage]');
          await manage.waitFor({state:'hidden'});await page.waitForTimeout(180);
        };
        const checkSet=async titles=>{
          assert.deepEqual((await $(pressed+' .mc-caption strong').allTextContents()).sort(),[...titles].sort());
          assert.ok(await $(pressed).evaluateAll(rows=>rows.every(n=>getComputedStyle(n,'::after').content.includes('✓'))),
            '长按管理后才显示所选经文的勾');
        };
        const indexFor=async title=>{
          const i=(await names()).indexOf(title);assert.ok(i>=0,'找不到卡片 '+title);return i;
        };
        const pair=['创世记 1:1','创世记 1:3'];
        const pickPair=async(checkIdle=false)=>{
          await longPress(item(await indexFor(pair[0])));await checkSet([pair[0]]);
          const second=item(await indexFor(pair[1]));
          await click(second);await checkSet(pair);
          if(checkIdle){
            await idle();
            assert.ok(!await toolsVisible(manage),'管理栏也能在五秒闲置后收起');
            await checkSet(pair);
          }
          await click(second);await checkSet([pair[0]]);
          if(checkIdle){
            await page.waitForTimeout(260);
            assert.ok(await toolsVisible(manage),'继续选择时恢复管理栏，不退出多选');
          }
          await click(second);await checkSet(pair);
          assert.ok(await manage.isVisible()&&await $('.mc-list').isVisible(),'管理态连续点击同一项只增减选择，不双击开卡');
        };
        await open();
        const beforeManage=await saved(),originalNames=await names();
        await $(item(1)).evaluate(n=>n.scrollIntoView({block:'center'}));
        const rowBox=await $(item(1)).boundingBox();
        await gesture(rowBox.x+rowBox.width/2,rowBox.y+rowBox.height/2,0,-72,false,()=>page.waitForTimeout(650));
        assert.ok(!await manage.isVisible(),'在列表滑动并停留不能触发长按管理');
        assert.ok(await toolsVisible(),'滑动列表不立即收起工具');
        await openRow(2);await longPress(scroll);await shot('card-manage');
        await endManage();assert.deepEqual(await saved(),beforeManage,'取消卡片管理不修改卡组');
        assert.ok(await $(current).isVisible(),'退出编辑仍停留在卡片');await tool('list');
        await pickPair(mobile);await shot('multi');await click('.mw-manage [data-pin]');await endManage();
        const pinned=async()=>(await saved()).filter(c=>c.pinned===true).map(c=>c.ref).sort();
        assert.deepEqual(await pinned(),['1:1','1:3']);
        assert.deepEqual((await names()).slice(0,2).sort(),pair,'两张选中经文一起置顶');
        await tool('close-deck');await open();
        assert.deepEqual((await names()).slice(0,2).sort(),pair,'重新进入后置顶仍有效');
        await pickPair();await click('.mw-manage [data-pin]');await endManage();
        assert.deepEqual(await pinned(),[]);assert.deepEqual(await names(),originalNames,'取消置顶恢复原序');
        const beforeDelete=await saved();
        assert.equal(beforeDelete.find(c=>c.ref==='3:6–8').count,17,'置顶与取消置顶也须保留旧次数');
        await pickPair();await click('.mw-manage [data-delete]');await $('#mw-confirm').waitFor();
        await assertNoCount('#mw-confirm');
        await shot('confirm');assert.deepEqual(await saved(),beforeDelete,'确认之前不得删除卡片');
        await click('#mw-confirm [data-cancel-delete]');await $('#mw-confirm').waitFor({state:'hidden'});
        assert.deepEqual(await saved(),beforeDelete,'取消批删应保留所有卡片和历史字段');
        await endManage();await pickPair();await click('.mw-manage [data-delete]');
        await click('#mw-confirm [data-confirm-delete]');await $('#mw-confirm').waitFor({state:'hidden'});await endManage();
        const remaining=beforeDelete.filter(c=>!['1:1','1:3'].includes(c.ref));
        assert.deepEqual(await saved(),remaining,'只删除选中的两项，不改变其余记录');
        assert.deepEqual(await names(),originalNames.filter(title=>!pair.includes(title)));
        await tool('close-deck');await open();assert.equal(await $('.mc-item').count(),10);
        // A limited round is a view, not a replacement for the entire library.
        await openRow(1);const title=await label();await longPress(scroll);
        await click('.mw-manage [data-pin]');await endManage();
        assert.equal(await label(),title);assert.equal((await pinned()).length,1);
        await choose(3);await choose('walk');await waitCard();await tool('again');await waitCard();
        const removePicked=async()=>{
          await click('.mw-manage [data-delete]');await $('#mw-confirm').waitFor();
          await click('#mw-confirm [data-confirm-delete]');await endManage();
        };
        await longPress(scroll);await removePicked();await waitCard();
        assert.equal((await saved()).length,9);await tool('list');assert.equal(await $('.mc-item').count(),2);
        await longPress(item(0));await $(item(1)).evaluate(n=>n.scrollIntoView({block:'center'}));
        await click(item(1));await removePicked();
        assert.equal((await saved()).length,7);await $('.mc-empty').waitFor();assert.ok(await cardsButton.isDisabled()&&await floatButton.isDisabled()&&await editButton.isDisabled());
        assert.match(await $('.mc-empty').innerText(),/点「换一组」重新抽取/);
        assert.equal(await summary(),'共 7 张 · 随机 0 张','本轮删除不清空全库');
        await tool('again');assert.equal(await $('.mc-item').count(),3);
        await choose('recent');assert.equal(await summary(),'共 7 张 · 最新 3 张');
        // The random deletions above leave seven records in their original insertion order.
        const seven=await saved(),firstBatch=await names(),byAge=seven.map(c=>'创世记 '+c.ref);
        assert.deepEqual([...firstBatch].sort(),byAge.slice(0,3).sort(),'最新从前三张开始，允许批内置顶');
        await tool('again');
        assert.deepEqual(await names(),byAge.slice(3,6),'第二批不能与第一批重复');
        assert.match(await summary(),/共\s*7\s*张.*4\D+6/,'顶部说明全库数量及当前批次范围');
        await longPress(item(2));await click('.mw-manage [data-pin]');await endManage();
        const secondBatch=[byAge[5],byAge[3],byAge[4]];
        assert.deepEqual(await names(),secondBatch,'置顶第六张只在本批提前，不重置批次');
        await openRow(1);await tool('again');await waitCard();
        assert.equal(await label(),byAge[6],'卡片模式接续同一批次，到下一组首张');
        await tool('list');assert.deepEqual(await names(),byAge.slice(6),'末批不借第一批的卡补足');
        assert.match(await summary(),/共\s*7\s*张.*第\s*7\s*张/,'末批仅一张时不显示重复的起止序号');
        await tool('again');assert.deepEqual(await names(),firstBatch,'末批后才循环回最新三张');
        await tool('again');assert.deepEqual(await names(),secondBatch,'循环后仍先分批，再批内置顶');
        await tool('close-deck');await open();
        assert.deepEqual(await names(),firstBatch,'重新进入记住最新和数量，不记住批次');
        assert.deepEqual((await saved()).map(c=>c.ref),seven.map(c=>c.ref),'换组不改全库添加顺序');
        await choose(10);assert.equal(await summary(),'共 7 张 · 最新 7 张');
        await tool('close-deck');await open();
        assert.equal(await $(menu+' [data-limit][aria-checked=true]').getAttribute('data-limit'),'10');
        await choose(0);assert.equal(await $('.mc-item').count(),7);
        await tool('close-deck');
        // PAPER1: verify text fidelity without paper geometry. Old readers
        // must still honor all original column and hanging-indent checks.
        const samples=[{code:'2CO',ref:'5:19',count:0},{code:'GEN',ref:'3:6',count:0},{code:'PSA',ref:'19:10',count:0}];
        await page.evaluate(({dataKey,samples})=>localStorage.setItem(dataKey,JSON.stringify(samples)),{dataKey,samples});
        await open();await openRow(0);
        const sheets=$('.mw-leaf .mw-scroll svg');
        await sheets.nth(2).waitFor({state:'attached'});
        if(light){
          const {checkTextCards}=require('./test-v25-memory-range-browser.cjs');
          await checkTextCards(sheets,samples.map(s=>({code:s.code,ch:parseInt(s.ref,10),red:[s.ref]})));
        }else{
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
        await shot('ink');await tool('close-deck');
        assert.deepEqual(errors,[]);
        console.log('PASS',width,'网页背经：全文列表/独立展开/收回定位/双击开卡、七位工具栏/闲置收起、本机顺序和限量记忆、全库与本轮张数、顶部与底栏共用菜单/暂选与完成/换一组、单选外框/长按勾选、小窗/返回、历史次数只保留不统计、'+(light?'整章文字与跨节选段':'原纸拼接')+'、章内滚读、双卡跟手过渡、出处上滑/撤销、逐层返回、长按多选、置顶/取消、批删确认');
      }catch(err){await shot('error');throw err;}finally{await ctx.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
