// node test-v25-memory-reflow.cjs [web root or merged Android guest root]
// Actual reader assets, local-only synthetic guests. Never open a live account.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=fs.realpathSync(process.argv[2]||__dirname),root='https://memory-flow.invalid';
const cards=[['JHN','3:16'],['PSA','19:10'],['1SA','25:1'],['PSA','8:6–8'],['PSA','119:156']].map(([code,ref])=>({code,ref,count:0}));
async function check(browser,width,touch){
  const ctx=await browser.newContext({viewport:{width,height:844},hasTouch:touch,isMobile:touch,
    serviceWorkers:'block',acceptDownloads:false,reducedMotion:'reduce',locale:'zh-CN'});
  try{
    await ctx.route('**/*',route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin!==root||req.method()!=='GET')return route.abort();
      if(u.pathname.startsWith('/android/'))return route.fulfill({json:{state:'unavailable'}});
      const file=path.resolve(base,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
      if(!file.startsWith(base+path.sep)||!fs.existsSync(file)||!fs.realpathSync(file).startsWith(base+path.sep))
        return route.fulfill({body:'',status:404});
      return route.fulfill({path:file});
    });
    await ctx.routeWebSocket('**/*',ws=>ws.close());
    const page=await ctx.newPage(),errors=[];
    page.setDefaultTimeout(6500);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(cards=>{
      localStorage.setItem('paper:v25:first-guide:1','seen');
      localStorage.setItem('paper:v25:memory:1:guest',JSON.stringify(cards));
    },cards);
    const $=s=>page.locator(s),click=async el=>touch?el.tap():el.click();
    const leaf=$('#memory-deck .mw-leaf[data-place="0"]'),mini=$('#memory-deck .mc-mini').first();
    const settings=$('#memory-deck [data-deck-settings]'),prefs=$('[data-deck-preferences]'),done=prefs.locator('[data-deck-done]');
    const font=(mode,k)=>prefs.locator('[data-font-mode="'+mode+'"] [data-memory-font="'+k+'"]');
    const inc=font('card','larger'),listInc=font('list','larger'),listDec=font('list','smaller');
    async function geometry(cards){
      const deck=$('#memory-deck');
      assert(!(await prefs.isVisible()),'低频字号不常驻');
      const batch=await page.evaluate(()=>!!window.V25VerseImport);
      assert.equal(await deck.locator('[data-batch-add]').isVisible(),batch,'仅提供批量能力的宿主显示新增');
      const controls=['[data-scope=books]',cards?'[data-mw-counter]':'[data-total]',...(batch?['[data-batch-add]']:[]),'[data-deck-settings]'];
      for(const selector of controls){
        assert(await deck.locator(selector).isVisible(),selector+' 应原位可用');
      }
      const bars=await deck.evaluate((d,{cards,controls})=>{
        const rect=el=>{const b=el.getBoundingClientRect();return [b.x,b.right,b.y,b.bottom]};
        const nav=[...d.querySelectorAll('.mw-nav button')].filter(n=>n.offsetWidth).map(rect);
        const top=controls.map(sel=>rect(d.querySelector(sel)));
        const foot=cards?rect(d.querySelector('.mw-leaf[data-place="0"]')):null;
        return {nav,top,foot,width:innerWidth};
      },{cards,controls});
      const {nav,top,foot,width:w}=bars;
      assert.equal(nav.length,7);
      const gap=nav[1][0]-nav[0][0];
      for(const [i,b] of nav.entries())assert(Math.abs(b[0]-nav[0][0]-i*gap)<1&&Math.abs(b[2]-nav[0][2])<1,JSON.stringify(bars));
      assert(Math.abs((nav[3][0]+nav[3][1]-w)/2)<1,'第四项应与纸卡中轴对齐');
      for(const [i,b] of top.entries())assert(b[0]>=0&&b[1]<=w&&b[1]-b[0]>=40&&b[3]-b[2]>=40&&
        (!i||top[i-1][1]<=b[0]+.01),JSON.stringify(bars));
      if(cards)assert(foot[2]>=top[0][3]-1&&nav[0][2]-foot[3]<32,'字号条不再占空间 '+JSON.stringify(bars));
    }
    async function open(){
      await page.goto(root+'/?curl=off&ref=GEN.1:1');
      await $('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:60000});
      if(!await $('#memory-deck[open]').count()){
        await page.evaluate(()=>PaperImmersion.showChrome());await click($('.rh-more'));
        await click($('#memory-more [aria-controls="memory-deck"]'));
      }
      assert.equal(await settings.count(),1,'列表、卡片共用右上角背经设置');
      if(await leaf.count())await click($('.mw-nav [data-list]'));
      await mini.waitFor();
    }
    const size=()=>mini.evaluate(n=>parseFloat(getComputedStyle(n).fontSize));
    const read=async()=>{
      await leaf.locator('svg .mc-red text[data-role=body]').first().waitFor({state:'attached'});
      return leaf.evaluate(el=>{
        const scroll=el.querySelector('.mw-scroll'),svg=scroll.firstElementChild;
        const body=[...svg.querySelectorAll('text[data-role=body]')],num=[...svg.querySelectorAll('text[data-role=verse]')];
        const red=body.filter(t=>t.closest('.mc-red')),box=scroll.getBoundingClientRect();
        const first=red[0].getBoundingClientRect(),last=red.at(-1).getBoundingClientRect();
        const lines=[...svg.querySelectorAll('g[data-line]')];
        return {size:Math.round(body[0].getScreenCTM().d*100),body:body.map(t=>t.textContent).join(''),
          selected:red.map(t=>t.textContent).join(''),lines:lines.length,
          together:lines.some(l=>new Set([...l.querySelectorAll('text[data-role=body]')].map(t=>t.dataset.ref)).size>1),
          paired:num.every(n=>n.closest('g[data-line]').querySelector('text[data-role=body][data-ref="'+n.dataset.ref+'"]')),
          centered:Math.abs(first.top+last.bottom-box.top-box.bottom)/2,
          overflow:scroll.scrollWidth-scroll.clientWidth,redTitle:!!svg.querySelector('.mc-red [data-role=heading]'),
          foot:el.querySelector('.mw-foot').getBoundingClientRect().bottom};
      });
    };
    await open();
    const initial=await size();
    await geometry(false);await click(settings);await click(listInc);await click(listInc);
    assert.equal(await size(),initial+4);
    await click(inc);await click(done);
    assert.equal(await size(),initial+4,'调卡片字号不应改变列表字号');
    await click($('.mw-nav [data-cards]'));
    const first=await read();
    assert.equal(first.size,20,'列表内可直接调整卡片字号');
    assert(first.together&&first.paired&&!first.redTitle&&first.centered<6&&first.overflow<2,JSON.stringify({...first,body:null}));
    assert(first.selected.includes('神爱世人'));
    await geometry(true);await click(settings);
    for(let i=0;i<4;i++)await click(inc);
    await click(listDec);await page.keyboard.press('Escape');await prefs.waitFor({state:'hidden'});
    const big=await read();
    assert.equal(big.size,first.size+8);
    assert(big.lines>first.lines&&big.centered<8&&big.paired&&big.overflow<2);
    assert.equal(big.body,first.body);assert.equal(big.selected,first.selected);
    await page.setViewportSize({width:width<600?1024:320,height:844});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const resized=await read();
    assert.equal(resized.size,big.size);assert.equal(resized.body,big.body);
    assert(width<600?resized.lines<big.lines:resized.lines>big.lines);
    await click($('.mw-nav [data-list]'));assert.equal(await size(),initial+2);
    await open();
    assert.equal(await size(),initial+2,'重新打开时恢复列表字号');
    await click($('.mw-nav [data-cards]'));
    assert.equal((await read()).size,big.size,'卡片字号与列表分开恢复');
    await click(settings);
    for(let i=0;i<6&&await inc.isEnabled();i++)await click(inc);
    assert(await inc.isDisabled());
    await click(done);
    assert.equal((await read()).size,36);
    await click($('.mw-nav [data-list]'));
    await click($('.mc-list [data-expand]').nth(1));
    const poetry=await read();
    assert(!poetry.redTitle&&poetry.paired);
    assert(await leaf.locator('g.mc-red').count()>=2);
    await click($('.mw-nav [data-list]'));await click($('.mc-list [data-expand]').nth(2));
    const middle=await read();
    assert(!middle.redTitle&&middle.paired);
    assert.equal(await leaf.locator('text[data-role=verse][data-ref="25:1"]').count(),1);
    assert.equal(await leaf.locator('svg').first().evaluate(s=>s.textContent.includes('大卫和亚比该大卫起身')),true);
    if(touch){
      await click($('.mw-nav [data-list]'));await click($('.mc-list [data-expand]').last());
      await read();
      const fold=async()=>{
        for(const [width,height] of [[320,650],[842,669],[412,812],[842,669],[320,650]]){
          await page.setViewportSize({width,height});
          await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
          const check=await read();
          assert(check.centered<10,'Repeated folding displaced Psalm 119:156 by '+check.centered+'px at '+width);
        }
      };
      await fold();
      for(const w of [280,320,360,412]){
        await page.setViewportSize({width:w,height:760});
        await click(leaf.locator('.mw-scroll'));
        await geometry(true);
      }
      await click($('#memory-deck [data-scope=books]'));
      await click($('#memory-deck .mw-choices button[data-book="JHN"]'));
      assert.equal((await leaf.locator('.mw-foot strong').innerText()).includes('约翰福音'),true);
      await click($('#memory-deck [data-scope=clear]'));
      await click($('.mw-nav [data-edit]'));
      await click($('#memory-deck [data-deck-multi]'));
      await page.keyboard.press('ArrowRight');
      await click($('#memory-deck [data-pick-current]'));
      assert.match(await $('#memory-deck [data-picked]').innerText(),/2 张/);
      await click($('#memory-deck [data-cancel-manage]'));
      assert(await leaf.isVisible(),'卡片多选取消后仍在卡片模式');
      const action=key=>click($('#memory-deck [data-'+key+']'));
      const rows=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('paper:v25:memory:1:guest')));
      const title=()=>leaf.locator('.mw-foot strong').innerText();
      const before=await title();
      await action('edit');await action('deck-multi');await page.keyboard.press('ArrowLeft');
      await action('pick-current');await action('pin');
      assert.equal((await rows()).filter(c=>c.pinned).length,2,'在卡片中直接置顶两张');
      assert.match(await title(),/约翰福音/);
      await action('edit');await action('deck-multi');await action('pick-all');
      await page.keyboard.press('ArrowRight');assert.equal(await title(),before);
      await action('pick-current');await action('delete');await action('cancel-delete');
      assert.equal((await rows()).length,5,'取消确认不写入');
      await action('delete');await action('confirm-delete');
      assert.equal((await rows()).length,1);
      assert.equal(await title(),before,'批删其他卡片后保留当前位置');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',width,first.size,big.size,'lines',first.lines,big.lines,resized.lines,'list',initial+2);
  }finally{await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  try{await check(browser,390,true);await check(browser,1280,false);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
