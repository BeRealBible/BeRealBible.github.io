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
    const font=k=>$('[data-memory-font="'+k+'"]'),inc=font('larger'),dec=font('smaller');
    async function open(){
      await page.goto(root+'/?curl=off&ref=GEN.1:1');
      await $('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:60000});
      if(!await $('#memory-deck[open]').count()){
        await page.evaluate(()=>PaperImmersion.showChrome());await click($('.rh-more'));
        await click($('#memory-more [aria-controls="memory-deck"]'));
      }
      assert.equal(await inc.count(),1,'背经必须有独立的字号控制');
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
    await click(inc);await click(inc);
    assert.equal(await size(),initial+4);
    await click($('.mw-nav [data-cards]'));
    const first=await read();
    assert(first.together&&first.paired&&!first.redTitle&&first.centered<6&&first.overflow<2,JSON.stringify({...first,body:null}));
    assert(first.selected.includes('神爱世人'));
    assert((await inc.boundingBox()).y>=first.foot-1);
    for(let i=0;i<4;i++)await click(inc);
    const big=await read();
    assert.equal(big.size,first.size+8);
    assert(big.lines>first.lines&&big.centered<8&&big.paired&&big.overflow<2);
    assert.equal(big.body,first.body);assert.equal(big.selected,first.selected);
    await page.setViewportSize({width:width<600?1024:320,height:844});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const resized=await read();
    assert.equal(resized.size,big.size);assert.equal(resized.body,big.body);
    assert(width<600?resized.lines<big.lines:resized.lines>big.lines);
    await click($('.mw-nav [data-list]'));assert.equal(await size(),initial+4);
    await click(dec);await open();
    assert.equal(await size(),initial+2,'重新打开时恢复列表字号');
    await click($('.mw-nav [data-cards]'));
    assert.equal((await read()).size,big.size,'卡片字号与列表分开恢复');
    for(let i=0;i<6&&await inc.isEnabled();i++)await click(inc);
    assert(await inc.isDisabled());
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
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',width,first.size,big.size,'lines',first.lines,big.lines,resized.lines,'list',initial+2);
  }finally{await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  try{await check(browser,390,true);await check(browser,1280,false);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
