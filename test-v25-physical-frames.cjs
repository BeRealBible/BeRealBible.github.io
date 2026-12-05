'use strict';
// Compatibility fixture for the retired multi-leaf opening/packet renderer.
// It explicitly calls the retained legacy API; this is NOT evidence for the
// current website's front → indexed fore-edge → target spread presentation.
// Black-box release checks. The image run uses real clocks, except that the
// first data response is gated until the *actual loading cover* is captured.
// The independent performance run never waits for screenshots or data.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const [rootArg,outArg,what,query='']=process.argv.slice(2),root=path.resolve(rootArg||__dirname),out=outArg?path.resolve(outArg):fs.mkdtempSync(path.join(require('node:os').tmpdir(),'v25-physical-')),origin='https://physical.test';
const types={'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp'};
function probe(){
 const p=window.P={empty:localStorage.length===0,states:[],faces:[],leaves:[]};
 Object.defineProperty(window,'V25Opening',{configurable:true,set(api){
   Object.defineProperty(window,'V25Opening',{value:api});const old=api.play;
   api.play=function(o){o={...o,foreedge:null};
    p.at=performance.now();p.o=o;p.plan={sheets:o.block.movingSheets,pose:o.pose,duration:api.MOBILE_DURATION};
    for(const [k,a] of [['paintFace',p.faces],['paintLeaf',p.leaves]]){
     const f=o[k];o[k]=function(...args){a.push(args[1]);return f.apply(this,args);};}
    const stage=o.stage,rec=()=>{const v=stage.dataset.v25Opening||null;if(!p.states.length||p.states.at(-1)[0]!==v)p.states.push([v,Math.round(performance.now()-p.at)]);
     if(p.ctrl&&!p.ctrl.active)p.end=true;};
    new MutationObserver(rec).observe(stage,{attributes:true,attributeFilter:['data-v25-opening']});
    p.ctrl=old.call(api,o);rec();return p.ctrl;
   };
 }});
}
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
 try{
 for(const kind of (what||'genesis,bookmark,actors,reduce,cancel,toggle').split(',')){
  const sub=path.join(out,kind);fs.mkdirSync(sub,{recursive:true});const pic=!['reduce','cancel','toggle','legacy-cut','hash-only','actors','pinch'].includes(kind);
  const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2.75,hasTouch:true,isMobile:true,serviceWorkers:'block',reducedMotion:['reduce','bookmark'].includes(kind)?'reduce':'no-preference'}),pg=await ctx.newPage(),errors=[],requests=[];
  let release;const gate=new Promise(ok=>release=ok);let shouldGate=false;
  await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin||r.request().method()!=='GET')return r.abort();if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unchanged'}});
   const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.abort();
   if(u.pathname.startsWith('/paper-pages/')){requests.push(u.pathname);if(shouldGate)await gate;}
   return r.fulfill({path:f,contentType:types[path.extname(f)]||'application/octet-stream'});});
  await ctx.addInitScript(probe);pg.on('pageerror',e=>errors.push(e.message));const url=origin+'/'+query,ready=()=>pg.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready',null,{timeout:90000});
  if(kind==='bookmark'){
   await pg.goto(url+'#JHN.3:16');await ready();
   await pg.evaluate(()=>{const k='paper-bible-position-v1',s=PAPER_READER_STORAGE,b=JSON.parse(s.getItem(k));
    Object.assign(b,{page:+document.querySelector('#stage').dataset.spread+1,centerX:824,centerY:356,zoom:12,focus:'custom'});s.setItem(k,JSON.stringify(b));});
   await pg.emulateMedia({reducedMotion:'no-preference'});}
  shouldGate=pic||kind==='pinch';
  const hash=['hash','hash-only','cancel','toggle','actors'].includes(kind)?'#JHN.3:16':'';
  await pg.goto(url+hash,{waitUntil:'commit'});const snap=async name=>pg.screenshot({path:path.join(sub,name+'.png'),scale:'css',timeout:12000});
  if(pic){await pg.waitForFunction(()=>document.querySelector('#v25-cold-cover')?.style.visibility==='visible',null,{timeout:16000});await snap('00-closed');}
  if(kind==='pinch'){
    await pg.waitForFunction(()=>document.querySelector('#v25-cold-cover')?.style.visibility==='visible');
    const cdp=await ctx.newCDPSession(pg),points=d=>[{x:195-d,y:400,id:1},{x:195+d,y:401,id:2}];
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(25)});
    for(const d of [30,40,55,75,95,110,95,70,50,35,25])await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(d)});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.ok(await pg.evaluate(()=>Math.abs(visualViewport.scale-1)<.025),'loading-cover pinch leaked browser zoom');
  }
  release();await ready();
  if(kind==='actors'){
   const {PNG}=require('pngjs');await pg.waitForFunction(()=>document.getAnimations().some(a=>a.id==='v25-opening-actors-cover'&&a.playState==='running'));
   const {groups,geometry}=await pg.evaluate(()=>{
    const as=document.getAnimations().filter(a=>a.id.startsWith('v25-opening-actors-'));
    const sheets=[...document.querySelectorAll('canvas[data-v25-leaf-group]')],geometry={maxShear:0,maxHeightError:0,bad:null};
    for(const a of as)a.pause();
    // The page mesh projects vertical sides parallel to the spine. CSS
    // matrix decomposition around an edge-on singularity can otherwise
    // pull a page into a long, thin spike far outside the physical book.
    for(let ms=550;ms<2100;ms+=7){
     for(const a of as)a.currentTime=ms;
     for(const e of sheets){
      const st=getComputedStyle(e);if(+st.opacity<.14)continue;
      const m=new DOMMatrixReadOnly(st.transform),shear=Math.abs(m.c),heightError=Math.abs(m.d-1);
      if(shear>geometry.maxShear){geometry.maxShear=shear;geometry.bad={ms,folio:e.dataset.folio,face:e.dataset.v25LeafFace,matrix:[m.a,m.b,m.c,m.d,m.e,m.f]};}
      geometry.maxHeightError=Math.max(geometry.maxHeightError,heightError);
     }
    }
    for(const a of as)a.currentTime=1384;
    const map={};
    for(const e of document.querySelectorAll('canvas[data-v25-leaf-group]')){
     const s=getComputedStyle(e),m=new DOMMatrixReadOnly(s.transform);
     if(+s.opacity<.8||m.a<.06||m.a>.99)continue;
     (map[e.dataset.v25LeafGroup]??=[]).push({face:e.dataset.v25LeafFace,page:e.dataset.folio,matrix:[m.a,m.b,m.e,m.f]});
    }
    return {groups:map,geometry};
   });
   const actual=PNG.sync.read(await pg.screenshot({scale:'css',path:path.join(sub,'1384-all-leaves.png')})),deltas={};
   for(const g of Object.keys(groups)){
    const hide=await pg.addStyleTag({content:'[data-v25-leaf-group="'+g+'"]{visibility:hidden!important}'});
    const img=PNG.sync.read(await pg.screenshot({scale:'css'}));let delta=0;
    for(let i=0;i<img.data.length;i+=4)if(Math.abs(img.data[i]-actual.data[i])+Math.abs(img.data[i+1]-actual.data[i+1])+Math.abs(img.data[i+2]-actual.data[i+2])>35)delta++;
    deltas[g]=delta;await hide.evaluate(e=>e.remove());}
   const visiblyIndependent=Object.entries(deltas).filter(([,v])=>v>50).map(([k])=>k);
   fs.writeFileSync(path.join(sub,'visible-groups.json'),JSON.stringify({at:1384,geometry,groups,deltas,visiblyIndependent},null,2));
   console.log('different projected paper poses/screen pixels',JSON.stringify({geometry,deltas,visiblyIndependent}));
   assert.ok(visiblyIndependent.length>=2,'at least two separate moving folios must contribute actual rendered pixels');
   assert.ok(new Set(visiblyIndependent.map(g=>groups[g][0].matrix[0].toFixed(2))).size>=2,'visible sheets must not be glued at the same projected angle');
   assert.ok(geometry.maxShear<.03&&geometry.maxHeightError<.03,'paper spikes / singular interpolation: '+JSON.stringify(geometry));
   await pg.evaluate(()=>{const t=performance.now()-1384;for(const a of document.getAnimations().filter(a=>a.id.startsWith('v25-opening-actors-'))){a.play();a.startTime=t;}});
  }
  const frames=[];if(pic){
   for(const [name,ms] of [['10-hinge',570],['20-paper',1150],['30-settle',1820],['40-flat',2400],['50-approach',3140]]){
    await pg.waitForFunction(t=>P.ctrl?.active&&performance.now()-P.at>=t,ms,{timeout:18000});
    const f=await pg.evaluate(()=>{const sv=P.o.book.querySelector('#right-paper>svg'),r=sv.getBoundingClientRect();
     const tracks=document.getAnimations().filter(a=>a.id?.startsWith('v25-')),start=tracks.map(a=>Number(a.currentTime)||0);
     return {ms:Math.round(performance.now()-P.at),mode:P.o.stage.dataset.v25Opening,bbox:[r.x,r.y,r.width,r.height],tracks:tracks.map(a=>a.id),clock:start[0],actors:[...P.o.stage.querySelectorAll('[data-v25-leaf-group],.v25-riffle-leaf')].length};});await snap(name);frames.push({name,...f});}
  }
  if(kind==='cancel'||kind==='toggle'){
   await pg.waitForFunction(()=>P.ctrl?.active);if(kind==='toggle')await pg.emulateMedia({reducedMotion:'reduce'});else await pg.touchscreen.tap(184,403);
  }
  if(kind!=='reduce')await pg.waitForFunction(()=>P.ctrl&&!P.ctrl.active,null,{timeout:20000});
  else await pg.waitForTimeout(250);
  if(pic)await snap('60-reading');
  const z=await pg.evaluate(()=>{const s=document.querySelector('#stage'),r=e=>{const q=e.getBoundingClientRect();return [q.left,q.top,q.width,q.height];},svg=s.querySelector('#right-paper>svg'),p=window.P;
   return {empty:p.empty,plan:p.plan,active:!!p.ctrl?.active,ran:!!p.ctrl,states:p.states,faces:p.faces,leaves:p.leaves,book:s.dataset.book,spread:s.dataset.spread,scale:+s.dataset.scale,stageBox:r(s),cover:getComputedStyle(document.querySelector('#reader-rule-loading')).display,transient:s.querySelectorAll('.v25-opening-surface,.v25-physical-film,.v25-actors-view').length,
    bookBox:r(svg),title:s.querySelector('#left-paper [data-v25-title-leaf]')?.textContent,gen:!!s.querySelector('#right-paper [data-ref="1:1"]'),john:!!s.querySelector('[data-ref="3:16"]'),animations:document.getAnimations().filter(a=>a.id?.startsWith('v25-')).map(a=>a.id),hash:location.hash};
  });
  const result={kind,asset:root,query:query||'(default)',z,frames,requests,errors};fs.writeFileSync(path.join(sub,'result.json'),JSON.stringify(result,null,2));console.log(kind,JSON.stringify({...z,plan:z.plan?{sheets:z.plan.sheets,scale:z.plan.pose.scale}:null,faces:z.faces.length,leaves:z.leaves.length}));assert.deepEqual(errors,[]);assert.equal(z.cover,'none');assert.equal(z.active,false);assert.equal(z.transient,0);assert.deepEqual(z.animations,[]);
  assert.equal(z.book,(hash||kind==='bookmark')?'JHN':'GEN');if(hash||kind==='bookmark')assert.ok(z.john);else assert.ok(z.title==='旧约全书'&&z.gen);
  if(kind==='reduce')assert.equal(z.ran,false);else if(kind==='legacy-cut')assert.ok(z.states.some(r=>r[0]==='reading-cut'));else{
    assert.ok(z.ran&&!z.states.some(r=>r[0]==='reading-cut')&&z.states.some(r=>r[0]==='surface'),'not the physical book');
    if(!['toggle','cancel'].includes(kind))assert.ok(z.states.some(r=>r[0]==='focus'),'never approached reading');
    if(kind==='genesis')assert.ok(z.empty&&z.plan.sheets===0&&z.leaves.length===0,'Genesis must not turn invented white sheets');
    if(kind==='bookmark')assert.ok(z.plan.pose.scale>1.45&&z.plan.sheets>0);
    const {x,y,scale}=z.plan.pose,[sx,sy]=z.stageBox;
    assert.ok(Math.abs(z.bookBox[0]-sx-x-480*scale)<2&&Math.abs(z.bookBox[1]-sy-y)<2&&Math.abs(z.bookBox[2]-480*scale)<2,'landing deviated from exact reader position');
    if(pic&&kind!=='genesis')assert.ok(new Set(z.leaves).size>=2,'must use distinct printed leaves');}
  await ctx.close();
 }
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
