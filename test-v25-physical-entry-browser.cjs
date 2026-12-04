'use strict';
// Default phone entry and refresh must always open the physical book. Exercise
// user input, a changing visual viewport, reduced motion and asset failure at boot.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const asset=path.resolve(process.env.OPENING_ASSET_ROOT||__dirname);
const base=new URL(process.argv[2]||'https://physical-entry.test/index.html');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.webp':'image/webp'};
async function run(b,kind){
 const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true,serviceWorkers:'block',reducedMotion:kind==='reduce'?'reduce':'no-preference'});
 try{
  await c.route('**/*',r=>{const req=r.request(),u=new URL(req.url());
   if(req.method()!=='GET'||u.origin!==base.origin)return r.abort();
   if(kind==='load-failure'&&u.pathname.startsWith('/paper-pages/'))return r.fulfill({status:503,body:''});
   if(kind==='fallback'&&u.pathname.endsWith('/opening-actors.js'))return r.abort();
   if(process.argv[2])return r.continue();if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unchanged'}});
   const f=path.resolve(asset,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
   return f.startsWith(asset+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f,contentType:mime[path.extname(f)]||'application/octet-stream'}):r.abort();});
  await c.addInitScript(()=>{const p=window.openProbe={states:[]};Object.defineProperty(window,'V25Opening',{configurable:true,set(api){
    Object.defineProperty(window,'V25Opening',{value:api});const real=api.play;api.play=o=>{p.svg=o.book.querySelector('#right-paper>svg');p.target=o.block.to;p.paper=o.block.movingSheets;
      p.control=real(o);p.actor=!!o.stage.querySelector('[data-v25-opening-actors]');p.surface=!!o.stage.querySelector('.v25-opening-surface');p.first=!!o.stage.querySelector('.v25-first-film');
      const rec=()=>p.states.push(o.stage.dataset.v25Opening||null);rec();new MutationObserver(rec).observe(o.stage,{attributes:true,attributeFilter:['data-v25-opening']});return p.control;};}});});
  const pg=await c.newPage(),errors=[];pg.on('pageerror',e=>errors.push(e.message));
  const u=new URL(base);if(kind==='off')u.searchParams.set('curl','off');if(kind==='flag')u.searchParams.set('motion','full');
  if(!['cold','reload','first-resize','first-skip','reduce','load-failure'].includes(kind))u.hash='JHN.3:16';
  await pg.goto(u.href,{waitUntil:'commit'});
  const ready=()=>pg.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready',null,{timeout:90000});
  if(kind==='load-failure'){
    await pg.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='unavailable',null,{timeout:90000});
    assert.ok(await pg.locator('#reader-rule-loading a').isVisible());assert.equal(await pg.locator('[data-v25-opening]').count(),0);return;
  }
  await ready();
  if(kind==='reload'){await pg.reload({waitUntil:'commit'});await ready();}
  const skip=['reduce','off'].includes(kind);
  if(!skip){
   const s=await pg.evaluate(()=>({first:openProbe.first,actor:openProbe.actor,surface:openProbe.surface,paper:openProbe.paper,states:openProbe.states,active:openProbe.control?.active}));
   assert.ok(s.active&&s.surface&&s.states.includes('surface'),JSON.stringify(s));
   if(['cold','reload','first-resize','first-skip'].includes(kind))assert.ok(s.first&&!s.actor&&s.paper===0);
   else assert.ok((kind==='fallback'?!s.actor:s.actor)&&s.paper>0,JSON.stringify(s));
   if(kind==='resize'||kind==='first-resize'){await pg.setViewportSize(kind==='first-resize'?{width:740,height:399}:{width:412,height:796});await pg.waitForTimeout(165);assert.ok(await pg.evaluate(()=>openProbe.control.active),'resize restarted or killed the movie');}
   if(kind==='visibility')await pg.evaluate(()=>dispatchEvent(new Event('pagehide')));
   if(kind==='toggle')await pg.emulateMedia({reducedMotion:'reduce'});
   if(['interrupt','resize','first-resize','first-skip','flag','fallback'].includes(kind))await pg.touchscreen.tap(110,320);
  }
  await pg.waitForFunction(()=>!openProbe.control?.active&&!document.querySelector('#stage[data-v25-opening]'),null,{timeout:15000});
  const actual=await pg.evaluate(()=>{const s=document.querySelector('#stage'),svg=document.querySelector('#right-paper>svg[data-pdf]');
   return {hash:s.dataset.book,svg:!openProbe.svg||svg===openProbe.svg,states:openProbe.states,alive:!!svg?.querySelector('text'),leftovers:s.querySelectorAll('.v25-opening-surface,[data-v25-first-camera],[data-v25-ink-camera]').length};});
  assert.ok(actual.svg&&actual.alive&&!actual.leftovers&&!actual.states.includes('reading-cut'),JSON.stringify(actual));
  if(!skip&&['cold','reload'].includes(kind))assert.ok(actual.states.includes('focus'));
  assert.equal(actual.hash,u.hash?'JHN':'GEN');assert.deepEqual(errors,[]);
 }finally{await c.close();}
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{
 for(const k of (process.env.PHYSICAL_CASES||'cold,reload,first-resize,first-skip,flag,fallback,interrupt,resize,toggle,visibility,reduce,off,load-failure').split(',')){await run(b,k);console.log('PASS physical entry',k);}
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
