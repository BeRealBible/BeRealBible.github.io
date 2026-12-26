'use strict';
// node test-v25-vertical-pan-browser.cjs <merged Android or web root> [trace.json]
// Trusted Chromium contacts on the real mounted guest reader, real animation frames.
// No device, account or network. With --android reject a non-merged web entry.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fs.realpathSync(process.argv[2]||__dirname),origin='https://pan.reader.invalid';
const omit=/v25\/(?:account(?:-config)?|note-sync|question-inbox)\.js|manifest\.webmanifest/;
const html=fs.readFileSync(path.join(root,'index.html'),'utf8')
  .replace(/<script\b[^>]*\bsrc="[^"]+"[^>]*>\s*<\/script>|<link\b[^>]*>/gi,
    t=>omit.test(t)||t.includes('rel="canonical"')?'':t);
const android=/src="android-host\.js/.test(html);
if(process.argv.includes('--android'))assert.ok(android,'Need the merged Android guest reader');
const output=process.argv[3]&&!process.argv[3].startsWith('--')?process.argv[3]:
  process.env.V25_UX_SCREENSHOTS&&path.join(process.env.V25_UX_SCREENSHOTS,'trace.json');
const errors=[],failures=[],records=[];
async function serve(route){
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin||req.method()!=='GET'||omit.test(u.pathname)){
    errors.push('blocked non-guest request');return route.abort();
  }
  if(u.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
  if(/^\/android\/(status-bar\/(hidden|visible)|qap-cache|qap-refresh|core-version)$/.test(u.pathname))
    return route.fulfill({json:{state:'unavailable'}});
  const file=path.resolve(root,decodeURIComponent(u.pathname.slice(1)));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.realpathSync(file).startsWith(root+path.sep)||!fs.statSync(file).isFile()){
    if(u.pathname!=='/favicon.ico')errors.push(u.pathname);
    return route.fulfill({status:404,body:''});
  }
  return route.fulfill({path:file});
}
function observe(){
  const stage=document.getElementById('stage'),book=document.getElementById('book');
  const events=[],frames=[];
  // A pan is a transform/position of the mounted book, not a div scroll.
  // Track both independently so a failed drag cannot masquerade as an edge.
  const snapshot=kind=>{
    const d=stage.dataset,b=book.getBoundingClientRect(),s=stage.getBoundingClientRect();
    frames.push({kind,ms:performance.now(),x:+d.x,y:+d.y,top:b.top-s.top,left:b.left-s.left,
      stageScroll:stage.scrollTop,bookScroll:book.scrollTop,docScroll:document.scrollingElement.scrollTop,
      viewport:visualViewport.offsetTop,scale:+d.scale,spread:+d.spread,glide:!!d.panCoasting,
      drag:stage.classList.contains('dragging'),turn:stage.classList.contains('curl-dragging'),
      gesture:d.lastGesture||null,transform:book.style.transform});
  };
  let liftY=null;
  for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])window.addEventListener(type,e=>{
    if(!e.isTrusted||e.pointerType!=='touch')return;
    // CDP always reuses the last MOVE on touchEnd. Reproduce the one
    // WebView-specific detail (corrected UP) separately from raw CDP runs.
    if(type==='pointerup'&&liftY!=null)Object.defineProperty(e,'clientY',{value:liftY});
    events.push({type,t:e.timeStamp,x:e.clientX,y:e.clientY,role:e.target.getAttribute('data-role')});
  },true);
  for(const type of ['pointerup','pointercancel'])window.addEventListener(type,()=>snapshot('lift'));
  const tick=()=>{if(stage.dataset.panCoasting)snapshot('coast');requestAnimationFrame(tick);};
  requestAnimationFrame(tick);
  window.panProbe={
    events,frames,snapshot,
    start(){
      // Zoom via the paper's own controls. Centre an actual column with
      // >600 CSS px of free vertical travel on *both* sides, away from rims.
      document.querySelector('#fit-book').click();
      const d=stage.dataset,k=3.1/+d.scale,tx=innerWidth/2-320*3.1,ty=innerHeight/2-352*3.1;
      window.dispatchEvent(new CustomEvent('v25-paper-zoom',{detail:{factor:k,
        x:(+d.x*k-tx)/(k-1),y:(+d.y*k-ty)/(k-1)}}));
      const target=[...book.querySelectorAll('.paper text[data-role=body]')].find(el=>{
        const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
        return Math.abs(x-innerWidth/2)<80&&Math.abs(y-innerHeight/2)<60&&el.contains(document.elementFromPoint(x,y));
      });
      if(!target)throw Error('No body character under test point: '+JSON.stringify([d.spread,d.scale,d.x,d.y,innerWidth,innerHeight,book.querySelectorAll('.paper text[data-role=body]').length,document.elementFromPoint(innerWidth/2,innerHeight/2)?.outerHTML.slice(0,120)]));
      const r=target.getBoundingClientRect();
      events.length=frames.length=0;liftY=null;
      snapshot('start');
      return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),epoch:performance.timeOrigin+performance.now()};
    },
    corrected:y=>{liftY=y;}
  };
}
const regular=[[16,13],[43,31],[72,49],[96,65]];
const predicted=[[11,4],[32,12],[74,29],[108,46]];
const cases=[
  ['ordinary',regular,96,70,'forward'],
  ['projected',predicted,96,61,'forward'],
  ['projected-small',[[28,10],[65,25],[102,43]],96,62,'forward'],
  ['slow',[[16,80],[42,190],[72,335],[96,450]],96,456,'stop'],
  ['held',regular,96,208,'stop'],
  ['interrupt',regular,96,70,'cancel'],
  ...(android?[
    // Real vertical AVD traces from Android 15 / 25.1.96 (CSS y, ms).
    // Mirror the vertical component to check both directions and viewports.
    ['avd-rebound',[[21,7],[106,45]],96,63,'forward'],
    ['avd-stall',[[18,6],[99.28757,44]],96,56,'forward'],
    ['avd-wide-stall',[[13.79,6],[104,50],[133.51,66]],129.9,82,'forward'],
    ['long-stroke',[[29,22],[68,55],[110,89],[148,116],[179,139]],172,156,'forward'],
    ['slow-correction',[[20,86],[60,245],[80,331],[100,416]],96,434,'stop'],
    ['batched',[[96,116]],96,121,'forward'],
    ['reversed-move',[...predicted,[88,64]],88,69,'back'],
    ['reversed-lift',predicted,78,61,'back']
  ]:[])
];
async function exercise(browser,width,height){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:2.625,isMobile:true,
    hasTouch:true,reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false,locale:'zh-CN'});
  await context.route('**/*',serve);
  await context.routeWebSocket('**/*',ws=>ws.close());
  const edition=fs.readFileSync(path.join(root,'v25-original-data.js'),'utf8').match(/"edition":"([^"]+)"/)[1];
  await context.addInitScript(edition=>{
    localStorage.setItem('paper:v25:first-guide:1','seen');
    localStorage.setItem('paper-bible-position-v1:'+edition,JSON.stringify({
      spread:266,page:267,bookCode:'1SA',zoom:5.3,centerX:410,centerY:300,focus:'custom'
    }));
  },edition);
  const page=await context.newPage(),cdp=await context.newCDPSession(page);
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('html[data-rule-layout=ready] #stage[data-spread]:not([data-v25-opening])',{timeout:60000});
  assert.equal(await page.evaluate(()=>!!window.PAPER_ANDROID),android);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(observe);
  for(const dir of [-1,1])for(const [label,moves,end,ms,expect] of cases){
    const {x,y,epoch}=await page.evaluate(()=>panProbe.start());
    const dispatch=async(type,dist,t)=>{
      const target=y+dir*dist;
      await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchStart'||type==='touchMove'?[{x,y:target,id:1}]:[],timestamp:(epoch+t)/1000});
      if(type==='touchMove'){
        await page.waitForFunction(want=>Math.abs(panProbe.events.at(-1)?.y-want)<1,target,{polling:5,timeout:2500});
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>{panProbe.snapshot('move');done();})));
      }
    };
    await dispatch('touchStart',0,0);
    for(const [dist,t] of moves)await dispatch('touchMove',dist,t);
    if(end!==moves.at(-1)[0])await page.evaluate(y=>panProbe.corrected(y),y+dir*end);
    await dispatch(expect==='cancel'?'touchCancel':'touchEnd',end,ms);
    await page.waitForFunction(()=>panProbe.frames.some(f=>f.kind==='lift')&&!document.querySelector('#stage[data-pan-coasting]'),null,{timeout:5000});
    const {frames,events}=await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>{
      panProbe.snapshot('settled');done({frames:panProbe.frames,events:panProbe.events});
    })));
    const start=frames[0],lift=frames.find(f=>f.kind==='lift'),done=frames.at(-1),drag=frames.filter(f=>f.kind==='move');
    const travel=+((done.top-lift.top)*dir).toFixed(2),held=+((lift.top-start.top)*dir).toFixed(2);
    const problems=[];
    if(start.top>-600||start.top+start.scale*704<height+600)problems.push('edge setup');
    if(frames.some(f=>Math.abs(f.top-f.y)>.5||Math.abs(f.left-f.x)>.5||f.scale!==start.scale||f.spread!==start.spread||f.turn))problems.push('pose drift/turn');
    if(frames.some(f=>f.stageScroll||f.bookScroll||f.docScroll||f.viewport))problems.push('native scroll');
    if(drag.some((f,i)=>!f.drag||Math.abs((f.top-start.top)*dir-moves[i][0])>.5))problems.push('finger not tracked');
    if(Math.abs(held-end)>.5)problems.push('lift displacement');
    if(expect==='forward'&&(!lift.glide||travel<15))problems.push(travel<-.5?'reverse coast':'stalled at lift');
    const flight=frames.slice(frames.indexOf(lift));
    if(expect==='forward'&&travel>0&&flight.some((f,i)=>i&&(f.top-flight[i-1].top)*dir<-.5))problems.push('transient recoil');
    if(expect==='stop'||expect==='cancel'){
      if(lift.glide||Math.abs(travel)>.5)problems.push('unexpected momentum');
    }
    if(expect==='back'&&travel>.5)problems.push('ignored reverse');
    if(done.glide||done.drag||done.transform!=='none'||done.gesture!==(expect==='cancel'?'cancelled':'pan'))problems.push('unfinished gesture');
    const summary={width,height,dir,label,held,travel,problems};
    console.log(JSON.stringify(summary));
    records.push({...summary,events,frames});
    if(problems.length)failures.push(summary);
  }
  await context.close();
}
(async()=>{
  const browser=await chromium.launch({headless:true,args:['--disable-background-networking','--no-first-run'],
    ...(process.env.BROWSER_EXE?{executablePath:process.env.BROWSER_EXE}:{channel:'chrome'})});
  try{
    for(const size of [[412,773],[842,669]])await exercise(browser,...size);
  }finally{
    await browser.close();
    if(output)fs.writeFileSync(output,JSON.stringify({android,errors,failures,records}),{flag:'wx'});
  }
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
