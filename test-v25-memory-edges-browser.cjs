'use strict';
// node test-v25-memory-edges-browser.cjs [local web root | merged Android assets/web]
// Local-only pages, fresh guest data. Exercise real, unreduced corner animations first.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=fs.realpathSync(process.argv[2]||__dirname),origin='https://edges.reader.invalid';
const native=fs.existsSync(path.join(dir,'android-host.js')),key='paper:v25:memory:1:guest';
const gen=ref=>({code:'GEN',ref,count:0});
const initial=[gen('1:1'),gen('1:31'),{code:'PSA',ref:'117:1–2',count:0},gen('1:24–28'),
  ...Array.from({length:12},(_,i)=>gen('2:'+(i+1))),gen('1:6'),gen('1:26'),gen('1:29'),gen('1:16')];

// Compare real verses with a plain text block at the same font and full width.
// Gen 1:6, 1:26 and 1:29 supply tight endings on different viewport widths.
async function checkListTails(list){
  const samples=await list.evaluate(async el=>{
    await document.fonts.ready;
    const plain=document.createElement('span'),range=new Range();
    plain.style.cssText='position:fixed;left:0;top:0;display:block;visibility:hidden;pointer-events:none';
    const lines=node=>{
      range.selectNodeContents(node.firstChild);
      return [...range.getClientRects()];
    };
    const widths=rects=>rects.map(r=>Math.round(r.width*10));
    document.body.append(plain);
    try{
      return Array.from(el.querySelectorAll('.mc-item'),item=>{
        const mini=item.querySelector('.mc-mini'),style=getComputedStyle(mini);
        const row=item.getBoundingClientRect(),body=mini.getBoundingClientRect();
        const hot=item.parentElement.querySelector('[data-expand]').getBoundingClientRect();
        const left=body.left-row.left,right=row.right-body.right;
        Object.assign(plain.style,{width:(row.width-2*left)+'px',font:style.font,lineHeight:style.lineHeight,
          letterSpacing:style.letterSpacing,overflowWrap:style.overflowWrap,wordBreak:style.wordBreak});
        plain.textContent=mini.textContent;
        const text=lines(mini),natural=lines(plain),reference=plain.getBoundingClientRect();
        const inset=parseFloat(getComputedStyle(item).paddingBottom)+item.clientTop;
        return {label:item.querySelector('strong').textContent,left,right,hot:[hot.width,hot.height],
          widths:widths(text),natural:widths(natural),line:parseFloat(style.lineHeight),
          free:hot.left-(body.left+natural.at(-1).right-reference.left),
          extra:row.bottom-body.top-reference.height-inset,
          overlap:text.some(r=>r.right>hot.left+.5&&r.bottom>hot.top+.5)};
      });
    }finally{plain.remove();}
  });
  assert.ok(samples.some(s=>s.free>40)&&samples.some(s=>s.free<0),'应同时覆盖尾行宽裕和角标放不下的样本');
  for(const s of samples){
    assert.ok(Math.abs(s.left-s.right)<.5&&s.left<30,s.label+' 正文左右对称，不为角标整列留白');
    assert.deepEqual(s.widths,s.natural,s.label+' 角标不得改变经文自然断行');
    assert.deepEqual(s.hot,[42,42],s.label+' 保持角标热区');
    assert.ok(!s.overlap,s.label+' 角标热区不得压字');
    assert.ok(Math.abs(s.extra-(s.free<0?s.line:0))<1,
      s.label+' 仅尾行不足时增高一行，剩余 '+s.free+'，增高 '+s.extra);
  }
}

async function check(browser,width){
  const touch=width<600;
  const ctx=await browser.newContext({viewport:{width,height:844},isMobile:touch,hasTouch:touch,
    reducedMotion:'no-preference',acceptDownloads:false,serviceWorkers:'block'});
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
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
    const $=s=>page.locator(s),click=async el=>{if(touch)await el.tap();else await el.click();};
    const leaf=$('.mw-leaf[data-place="0"]'),scroll=leaf.locator('.mw-scroll');
    const list=$('.mc-list'),rows=list.locator('.mc-item');
    await page.addInitScript(({key,initial})=>{
      localStorage.setItem('paper:v25:first-guide:1','seen');
      if(localStorage.getItem(key)===null)localStorage.setItem(key,JSON.stringify(initial));
      // Observe the real WAAPI timeline; do not stub, pause or accelerate it.
      window.cardMoves=[];
      const animate=Element.prototype.animate;
      Element.prototype.animate=function(...args){
        const anim=animate.apply(this,args);
        if(this.matches('.mw-leaf')&&anim.effect.getKeyframes().some(frame=>frame.transform||frame.clipPath)){
          const move={place:this.dataset.place,duration:anim.effect.getTiming().duration};
          window.cardMoves.push(move);
          anim.finished.then(()=>move.done=true,()=>move.cancelled=true);
        }
        return anim;
      };
    },{key,initial});
    await page.goto(origin+'/?ref=GEN.3:6&curl=off',{timeout:90000});
    await $('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:90000});
    assert.equal(await page.evaluate(()=>window.PAPER_ANDROID===true),native);
    await page.evaluate(()=>PaperImmersion.showChrome());await click($('.rh-more'));await click($('#memory-more [aria-controls="memory-deck"]'));
    await rows.first().waitFor();
    assert.equal(await rows.count(),initial.length);
    await checkListTails(list);
    const cards=$('.mw-nav [data-cards]'),back=$('.mw-nav [data-list]');
    assert.ok(await cards.isEnabled(),'刚进入列表尚未单选时也能切换卡片');

    let moves=0,previousTop,selected;
    async function motion(place,reduced){
      if(!reduced){
        await page.waitForFunction(i=>window.cardMoves[i]?.done||window.cardMoves[i]?.cancelled,moves);
        const move=await page.evaluate(i=>window.cardMoves[i],moves++);
        assert.equal(move.place,place);assert.ok(move.done&&move.duration>0,'真实展开/收起动效正常结束');
      }
      assert.equal(await page.evaluate(()=>window.cardMoves.length),moves);
    }
    async function open(i,reduced=false){
      selected=rows.nth(i);
      const corner=list.locator('[data-expand]').nth(i);
      // Center the row (not its corner) in the list alone. Sampling before
      // tap() can precede Playwright's own scroll during the toolbar transition.
      await selected.evaluate(el=>{
        const list=el.closest('.mc-list'),row=el.getBoundingClientRect();
        list.scrollTop+=row.top-list.getBoundingClientRect().top+(row.height-list.clientHeight)/2;
      });
      await corner.evaluate(el=>el.addEventListener('click',()=>{
        window.beforeExpandTop=el.closest('.mc-list').scrollTop;
      },{capture:true,once:true}));
      const title=await selected.locator('strong').innerText();
      await click(corner);
      previousTop=await page.evaluate(()=>window.beforeExpandTop);
      await scroll.locator('svg g.mc-red text[data-role=body]').first().waitFor({state:'attached'});
      await motion('0',reduced);
      assert.equal(await leaf.locator('.mw-foot strong').innerText(),title,'角标应展开其自身对应的卡片');
    }
    async function close(reduced=false){
      await click(leaf.locator('[data-collapse]'));
      await selected.waitFor();await motion('folding',reduced);
      await $('.mw-leaf[data-place=folding]').waitFor({state:'detached'});
      assert.equal(await selected.getAttribute('aria-pressed'),'true');
      assert.ok(await selected.evaluate(el=>{
        const r=el.getBoundingClientRect(),l=el.closest('.mc-list').getBoundingClientRect();
        return r.bottom>l.top&&r.top<l.bottom;
      }),'收起后原条目应在可见区域');
      assert.ok(Math.abs(await list.evaluate(el=>el.scrollTop)-previousTop)<=1,'收起后应保持列表位置');
    }

    // Measure the rendered SVG after the scroll event, independently of cached ink bands.
    async function edges(position='initial'){
      const m=await scroll.evaluate(async(el,position)=>{
        const leaf=el.closest('.mw-leaf'),bounds=el.getBoundingClientRect();
        const red=Array.from(el.querySelectorAll('g.mc-red text[data-role=body]'));
        const boxes=()=>red.map(g=>g.getBoundingClientRect());
        if(position==='start')el.scrollTop=0;
        if(position==='end')el.scrollTop=el.scrollHeight;
        if(position==='nearTop')el.scrollTop+=boxes()[0].top-bounds.top-10;
        if(position==='nearBottom')el.scrollTop+=boxes().at(-1).bottom-bounds.bottom+10;
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const style=getComputedStyle(leaf);
        const veil=(name,pseudo)=>{
          const p=getComputedStyle(leaf,pseudo);
          return {value:parseFloat(style.getPropertyValue(name)),height:parseFloat(p.height),
            masked:p.maskImage.includes('linear-gradient'),blur:p.backdropFilter.includes('blur('),events:p.pointerEvents};
        };
        const all=boxes(),visible=all.filter(r=>r.bottom>bounds.top&&r.top<bounds.bottom);
        return {top:veil('--veil-top','::before'),bottom:veil('--veil-bottom','::after'),
          refs:[...new Set(red.map(g=>g.dataset.ref))],above:el.scrollTop,below:el.scrollHeight-el.clientHeight-el.scrollTop,
          first:all[0].top-bounds.top,last:bounds.bottom-all.at(-1).bottom,
          overlap:visible.map(r=>[r.top-bounds.top,bounds.bottom-r.bottom])};
      },position);
      for(const edge of [m.top,m.bottom]){
        assert.ok(edge.value>=0&&Math.abs(edge.height-edge.value)<1,'渐隐高度应落实到伪元素');
        assert.ok(edge.masked&&edge.blur&&edge.events==='none','只在边缘渐隐模糊，不挡触控');
      }
      for(const [top,bottom] of m.overlap){
        assert.ok(m.top.value===0||m.top.value<=top+1,'顶部不能模糊红字');
        assert.ok(m.bottom.value===0||m.bottom.value<=bottom+1,'底部不能模糊红字');
      }
      return m;
    }

    await click(rows.first());
    await open(initial.length-1);
    assert.ok(previousTop>0,'验证列表滚动后展开末项');
    const mid=await edges();
    assert.deepEqual(mid.refs,['1:16']);assert.ok(mid.top.value>0&&mid.bottom.value>0);
    assert.ok(mid.first>0&&mid.last>0);
    assert.ok(await leaf.evaluate(el=>{
      const tip=getComputedStyle(el.querySelector('.mw-foot'),'::after');
      const fade=getComputedStyle(el,'::after');
      return tip.display!=='none'&&Number(tip.zIndex)>Number(fade.zIndex);
    }),'底部渐隐开启时，上滑箭头的尖顶应完整显示在渐隐层上方');
    const nearTop=await edges('nearTop'),nearBottom=await edges('nearBottom');
    assert.ok(Math.abs(nearTop.first-10)<2&&nearTop.top.value<mid.top.value);
    assert.ok(Math.abs(nearBottom.last-10)<2&&nearBottom.bottom.value<mid.bottom.value);
    const start=await edges('start'),end=await edges('end');
    assert.ok(start.above===0&&start.top.value===0&&start.bottom.value>0);
    assert.ok(end.below<=1&&end.bottom.value===0&&end.top.value>0);
    await close();

    await open(0);
    const first=await edges();
    assert.deepEqual(first.refs,['1:1']);assert.ok(first.top.value===0&&first.first>=24,'章首留白');
    await close();
    await open(1);
    const last=await edges();
    assert.deepEqual(last.refs,['1:31']);assert.ok(last.bottom.value===0&&last.last>=24,'章末留白');
    await close();
    await open(2);
    const short=await edges();
    assert.deepEqual(short.refs,['117:1','117:2']);
    assert.ok(short.above===0&&short.below===0&&short.top.value===0&&short.bottom.value===0);
    assert.ok(short.first>=24&&short.last>=24,'短章无滚动时两端清晰');
    await close();

    await open(3);
    const long=await edges();
    assert.deepEqual(long.refs,['1:24','1:25','1:26','1:27','1:28']);
    assert.ok(long.first>=24&&long.overlap.length>0,'长选段从清晰位置开始');
    await edges('nearBottom');
    await close();
    await page.emulateMedia({reducedMotion:'reduce'});
    await open(0,true);await close(true);

    // The mode switch follows selection, not the first visible row. A corner
    // instead opens its own row, even when another row was previously selected.
    const goBottom=async()=>{
      await list.evaluate(el=>{el.scrollTop=el.scrollHeight;});
      assert.ok(await rows.first().evaluate(el=>
        el.getBoundingClientRect().bottom<el.closest('.mc-list').getBoundingClientRect().top));
    };
    const currentTitle=()=>leaf.locator('.mw-foot strong').innerText();
    async function roundTrip(index,turns=0){
      const target=rows.nth(index+turns);
      const title=await rows.nth(index).locator('strong').innerText();
      const destination=await target.locator('strong').innerText();
      assert.ok(await cards.isEnabled(),'非空列表始终可切换卡片');
      await click(cards);
      assert.equal(await currentTitle(),title,'工具栏应打开单选项，无单选时打开本组第一张');
      for(let i=0;i<turns;i++)await page.keyboard.press('ArrowRight');
      assert.equal(await currentTitle(),destination);
      await click(back);
      assert.equal(await target.getAttribute('aria-pressed'),'true','收回后应单选当前卡片');
      assert.equal(await list.locator('.mc-item[aria-pressed=true]').count(),1);
      assert.ok(await target.evaluate(el=>{
        const r=el.getBoundingClientRect(),l=el.closest('.mc-list').getBoundingClientRect();
        return r.bottom>l.top&&r.top<l.bottom;
      }),'收回后应能看到当前卡片');
    }
    await goBottom();
    await click(rows.last());
    assert.equal(await rows.last().getAttribute('aria-pressed'),'true');
    await roundTrip(initial.length-1);
    await open(2,true);await close(true);
    await roundTrip(2,5);
    await roundTrip(7);
    await click(rows.nth(7));
    assert.equal(await list.locator('.mc-item[aria-pressed=true]').count(),0,'再次单击取消当前单选');
    assert.ok(await $('.mw-nav [data-edit]').isDisabled()&&await $('.mw-nav [data-float]').isDisabled());
    await goBottom();
    await roundTrip(0);
    assert.deepEqual(errors,[]);
    console.log((native?'android-assets':'web'),width,'PASS',{moves,mid:[mid.top.value,mid.bottom.value],
      firstGap:Math.round(first.first),lastGap:Math.round(last.last)});
  }finally{await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  try{for(const width of native?[412]:[390,1280])await check(browser,width);}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
