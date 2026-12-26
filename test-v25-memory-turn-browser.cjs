'use strict';
// node test-v25-memory-turn-browser.cjs <web|merged Android> <fresh evidence directory> [--baseline]
// Actual drawer and CDP touch input. No account, external resources or production instrumentation.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=fs.realpathSync(process.argv[2]),out=path.resolve(process.argv[3]),baseline=process.argv.includes('--baseline');
fs.mkdirSync(out,{recursive:true});assert.equal(fs.readdirSync(out).length,0);
const origin='https://cards.invalid',edition=fs.readFileSync(path.join(dir,'v25-original-data.js'),'utf8').match(/"edition":"([^"]+)"/)[1];
const cards=[1,3,5,7,9,11,13,15].map(n=>({code:'EPH',ref:'3:'+n,count:0}));
const report={baseline,turns:[],checks:[],errors:[]};
const save=()=>fs.writeFileSync(path.join(out,'turns.json'),JSON.stringify(report,null,2));
function monitor(){
  const rail=document.querySelector('#memory-deck .mc-study');
  let sample;
  new MutationObserver(records=>{
    if(!sample)return;
    for(const m of records){
      if(m.type==='attributes'){
        if(!rail.hasAttribute('data-moving')&&sample.up)sample.end=performance.now();
      }else for(const n of m.addedNodes)if(n.nodeName==='svg')sample.svg.push({when:performance.now(),slot:m.target.parentElement?.dataset.place});
    }
  }).observe(rail,{attributes:true,attributeFilter:['data-moving'],childList:true,subtree:true});
  for(const type of ['longtask','long-animation-frame'])if(PerformanceObserver.supportedEntryTypes.includes(type)){
    new PerformanceObserver(ls=>{for(const e of ls.getEntries())if(sample&&e.startTime>=sample.down)sample.stalls.push({
      type,start:e.startTime,ms:e.duration,scripts:e.scripts?.map(s=>[s.invoker,s.sourceFunctionName,s.duration,s.forcedStyleAndLayoutDuration])
    });}).observe({type});
  }
  rail.addEventListener('pointerdown',()=>{
    const old=rail.querySelector('.mw-leaf[data-place="0"]');
    const s=sample={down:performance.now(),name:old.querySelector('strong').textContent,svg:[],frames:[],stalls:[]};
    function tick(){
      if(s!==sample||s.end)return;
      s.frames.push([performance.now(),new DOMMatrix(getComputedStyle(old).transform).m41]);
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  },true);
  rail.addEventListener('pointermove',()=>{if(sample)sample.move??=performance.now();},true);
  rail.addEventListener('pointerup',()=>{if(sample)sample.up=performance.now();},true);
  window.takeTurn=()=>{const result=sample;sample=null;return result;};
}
async function exercise(browser,kind){
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block',reducedMotion:'no-preference'});
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  await ctx.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url());if(u.origin!==origin||req.method()!=='GET')return r.abort();
    if(u.pathname==='/v25/account-config.js')return r.fulfill({contentType:'text/javascript',body:'window.V25_ACCOUNT_CONFIG={}'});
    if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unavailable'}});
    const f=path.resolve(dir,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
    if(!f.startsWith(dir+path.sep)||!fs.existsSync(f)||!fs.realpathSync(f).startsWith(dir+path.sep))return r.fulfill({status:404,body:''});
    return r.fulfill({path:f});
  });
  const page=await ctx.newPage(),$=s=>page.locator(s),tap=s=>$(s).tap(),cdp=await ctx.newCDPSession(page);
  page.on('pageerror',e=>report.errors.push(e.message));page.setDefaultTimeout(8000);
  await page.addInitScript(({cards,edition})=>{
    localStorage.setItem('paper:v25:first-guide:1','seen');
    localStorage.setItem('paper:v25:memory:1:guest',JSON.stringify(cards));
    for(const r of cards)localStorage.setItem('paper-bible-highlights-v1:library:'+r.code+'.'+r.ref+'~mark~verse:'+edition,'1');
  },{cards,edition});
  await page.goto(origin+'/?ref=EPH.3:1&curl=off',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:60000});
  await page.evaluate(()=>PaperImmersion.showChrome());
  await tap('.rh-more');await tap('#memory-more '+(kind==='deck'?'[aria-controls=memory-deck]':'[data-highlights]'));
  const titles=await $('.mc-list .mc-item strong').allTextContents();assert.equal(titles.length,cards.length);
  await tap('#memory-deck .mw-nav [data-cards]');
  const leaf='.mc-study .mw-leaf[data-place="0"]';
  for(const place of [-1,0,1])await $('.mc-study .mw-leaf[data-place="'+place+'"] .mw-scroll svg').first().waitFor({state:'attached'});
  await page.waitForTimeout(700);await page.evaluate(monitor);
  await cdp.send('Performance.enable');
  const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
  let pos=0;
  for(const [dx,n] of [[-166,15],[-96,4],[37,6],[164,10],[168,10],[168,9],[-160,10]]){
    const x=195,y=383,send=(type,a)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:a,y}]});
    const before=await metrics();
    await send('touchStart',x);
    for(let i=1;i<=n;i++){
      await send('touchMove',x+dx*i/n,y);
      if(i===n)await page.waitForTimeout(38);
    }
    await send('touchEnd');
    await page.waitForFunction(()=>!document.querySelector('.mc-study[data-moving]'));
    const after=await metrics();
    await page.waitForTimeout(100);
    const detail=await page.evaluate(()=>takeTurn());assert.ok(detail.end&&detail.move&&detail.up);
    const {move,up,end,frames}=detail;
    const active=frames.find(([,x])=>Math.abs(x)>1);
    assert.ok(active&&active[0]<up,'the original sheet must follow while pressed');
    assert.ok(frames.some(([t,x])=>t>up&&t<end&&Math.abs(x)>3),'move after release');
    const info={kind,dx,inserted:detail.svg.filter(r=>r.when<end).length,
      first:Math.round(active[0]-move),release:Math.round(end-up),frames:frames.length,
      gap:Math.round(Math.max(...frames.map(([t],i)=>i?t-frames[i-1][0]:0))),
      long:detail.stalls.filter(e=>e.type==='longtask'&&e.start<end).length};
    for(const k of ['LayoutDuration','RecalcStyleDuration','ScriptDuration','TaskDuration'])info[k]=Math.round(1000*(after[k]-before[k]));
    report.turns.push({...info,detail});save();console.log(JSON.stringify(info));
    pos=(pos+(Math.abs(dx)>72?-Math.sign(dx):0)+cards.length)%cards.length;
    assert.equal(await $(leaf+' strong').innerText(),titles[pos]);
    assert.ok(await $(leaf+' .mw-scroll svg '+(kind==='deck'?'g.mc-red':'g.mc-ink')).count()>0);
    assert.ok(await $('.mc-study .mw-leaf').count()<=5);
    await page.waitForTimeout(160);
  }
  await page.screenshot({path:path.join(out,kind+'.png')});
  if(!baseline){
    const settled=async delta=>{
      await page.waitForFunction(()=>!document.querySelector('.mc-study[data-moving]'));
      pos=(pos+delta+cards.length)%cards.length;
      assert.equal(await $(leaf+' strong').innerText(),titles[pos]);
      assert.equal(await $('.mc-study .mw-leaf:not([data-place="0"])').evaluateAll(others=>others.some(other=>
        other.getAttribute('aria-hidden')!=='true'||other.contains(document.activeElement)||
        [...other.querySelectorAll('button,[tabindex]')].some(el=>el.tabIndex>=0))),false,'side sheets have no live tab stops');
    };
    const quick=async (dx,x=195)=>{
      const send=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y:381}]});
      await send('touchStart',x);
      for(let i=1;i<=4;i++)await send('touchMove',x+dx*i/4);
      await send('touchEnd');
    };
    await page.touchscreen.tap(380,380);await settled(1);
    await page.touchscreen.tap(10,380);await settled(-1);
    for(const dx of [-131,-131,-131,131,131,-131]){
      await quick(dx);await page.waitForTimeout(105);
    }
    await settled(2);
    await quick(-130);await page.setViewportSize({width:760,height:820});await settled(1);
    await page.waitForTimeout(300);
    const box=await $(leaf).boundingBox();
    assert.ok(Math.abs(box.x+box.width/2-380)<1,'centred after resize');
    await quick(136,box.x-22);await settled(-1);
    // A stressed WebView may deliver down and up without a move. CDP
    // mouse events let us reproduce that exact sequence without JS clicks.
    const pair=async(x,y)=>{
      await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,x:380,y:380});
      await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x,y});
    };
    await pair(510,380);await settled(-1);
    await pair(405,380);await settled(0);
    await pair(480,590);await settled(0);
    const active=await $(leaf+' .mw-scroll').evaluate(el=>!!el.querySelector('svg :is(g.mc-red,g.mc-ink)'));
    assert.ok(active);
    report.checks.push(kind+': side taps, repeated and reverse takeover, resize, side-origin drag, tab isolation');
  }
  await ctx.close();
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  try{
    for(const kind of ['deck','highlights'])await exercise(browser,kind);
    assert.deepEqual(report.errors,[]);
    if(!baseline)assert.equal(report.turns.reduce((n,t)=>n+t.inserted,0),0,'never mount a new chapter during horizontal drag or settle');
    report.passed=true;
  }finally{save();await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
