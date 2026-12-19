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
   if((kind==='fallback'&&u.pathname.endsWith('/foreedge-film.js'))||(kind==='missing-index'&&u.pathname.endsWith('/foreedge-index.js')))return r.abort();
   if(process.argv[2])return r.continue();if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unchanged'}});
   const f=path.resolve(asset,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
   return f.startsWith(asset+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f,contentType:mime[path.extname(f)]||'application/octet-stream'}):r.abort();});
  await c.addInitScript(()=>{
    const p=window.openProbe={states:[],phases:[],runs:0,atlasContexts:0};
    const context=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(...args){
      if(this.hasAttribute('data-v25-foreedge-atlas'))p.atlasContexts++;
      return context.apply(this,args);
    };
    Object.defineProperty(window,'V25ForeedgeFilm',{configurable:true,set(api){
      Object.defineProperty(window,'V25ForeedgeFilm',{value:api});const real=api.play;
      api.play=o=>{
        p.runs++;p.plan=[o.kind,o.from.spread,o.to.spread,o.from.leftSheets,o.to.leftSheets,o.to.rightSheets,o.to.totalSheets];
        const marks=o.indexArt?.marks||[];
        const visibleGroups=new Set([...o.book.querySelectorAll('.edge-index__group:not([hidden])')].map(el=>Number(el.dataset.group)));
        p.art=new Set(marks.map(m=>m.groupIndex)).size;
        p.registered=marks.length===39&&marks.every(m=>visibleGroups.has(m.groupIndex)&&m.carrier>=0&&m.carrier<o.to.totalSheets);
        p.atlas=!!(o.indexArt?.canvas||o.indexArt?.paper||o.indexArt?.cuts);
        p.native=['left','right'].map(side=>o.book.querySelector('#'+side+'-paper>svg[data-pdf]'));p.svg=p.native[1];
        p.detached=false;new MutationObserver(records=>{if(records.some(r=>[...r.removedNodes].some(node=>p.native.some(svg=>node===svg||node.contains?.(svg)))))p.detached=true;}).observe(o.book,{childList:true,subtree:true});
        const ctrl=real(o),film=o.stage.querySelector('.v25-foreedge-film');
        p.started=!!ctrl?.active&&!!film;p.cover=!!film?.querySelector('[data-foreedge-cover]');
        p.edge=['fore','head','foot'].every(side=>film?.querySelector('[data-case-edge="'+side+'"]'));
        p.folios=p.native.map(el=>Number(el?.dataset.pdf));
        p.clones=film?.querySelectorAll('svg[data-pdf],[data-foreedge-page]').length;
        p.live=p.native.every((el,i)=>el?.isConnected&&el.closest(i?'#right-half':'#left-half')?.getAnimations().some(a=>a.id.startsWith('v25-foreedge-live-')));
        p.control=ctrl;
        const record=()=>{const mode=o.stage.dataset.v25Opening||null,phase=o.stage.dataset.v25ForeedgePhase||null;
          if(!p.states.length||p.states.at(-1)!==mode)p.states.push(mode);if(!p.phases.length||p.phases.at(-1)!==phase)p.phases.push(phase);};
        record();new MutationObserver(record).observe(o.stage,{attributes:true,attributeFilter:['data-v25-opening','data-v25-foreedge-phase']});
        return ctrl;
      };
    }});
  });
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
  const skip=['reduce','off','fallback','missing-index'].includes(kind);
  if(!skip){
   const s=await pg.evaluate(()=>{const {cover,edge,art,registered,atlas,atlasContexts,plan,folios,clones,live,states,phases,started,runs,control}=openProbe;
     return {cover,edge,art,registered,atlas,atlasContexts,plan,folios,clones,live,states,phases,started,runs,active:control?.active};});
   assert.ok(s.registered&&!s.atlas&&s.atlasContexts===0,'cold opening uses 39 live thumb groups, not a duplicate canvas atlas: '+JSON.stringify(s));
   assert.ok(s.started&&s.runs===1&&s.active&&s.cover&&s.edge&&s.art===39&&s.states.includes('foreedge')&&s.phases.includes('cover'),JSON.stringify(s));
   assert.ok(s.live&&s.clones===0,'two original printing surfaces must move with the book, without duplicate ink: '+JSON.stringify(s));
   assert.ok(s.plan[0]==='opening'&&s.plan[1]===s.plan[2]&&s.plan[3]===s.plan[4]&&s.plan[4]+s.plan[5]===632&&s.plan[6]===632);
   assert.deepEqual(s.folios,[s.plan[2],s.plan[2]+1],'the two originally mounted destination faces are present at the first cover frame');
   if(['cold','reload','first-resize','first-skip'].includes(kind))assert.equal(s.plan[4],0);else assert.ok(s.plan[4]>0);
   if(kind==='resize'||kind==='first-resize'){await pg.setViewportSize(kind==='first-resize'?{width:740,height:399}:{width:412,height:796});await pg.waitForTimeout(165);assert.ok(await pg.evaluate(()=>openProbe.control.active),'resize restarted or killed the movie');}
   if(kind==='visibility')await pg.evaluate(()=>dispatchEvent(new Event('pagehide')));
   if(kind==='toggle')await pg.emulateMedia({reducedMotion:'reduce'});
   if(['interrupt','resize','first-resize','first-skip','flag'].includes(kind))await pg.touchscreen.tap(110,320);
  }
  await pg.waitForFunction(()=>!openProbe.control?.active&&!document.querySelector('#stage[data-v25-opening]'),null,{timeout:15000});
  const actual=await pg.evaluate(()=>{const s=document.querySelector('#stage'),svg=document.querySelector('#right-paper>svg[data-pdf]');
   return {hash:s.dataset.book,svg:!openProbe.native||(!openProbe.detached&&openProbe.native.every((el,i)=>el===s.querySelector((i?'#right':'#left')+'-paper>svg[data-pdf]'))),states:openProbe.states,phases:openProbe.phases,runs:openProbe.runs,alive:!!svg?.querySelector('text'),leftovers:s.querySelectorAll('.v25-opening-surface,.v25-foreedge-film,[data-v25-fe-camera],[data-v25-first-camera],[data-v25-ink-camera]').length};});
  assert.ok(actual.svg&&actual.alive&&!actual.leftovers&&!actual.states.includes('reading-cut'),JSON.stringify(actual));
  if(skip)assert.equal(actual.runs,0,'without film/artwork or with reduced motion, go straight to the actual saved reading spread');
  if(!skip&&['cold','reload'].includes(kind)){
   assert.deepEqual(actual.states.filter(Boolean),['foreedge'],'focus must not invalidate all printed glyphs');
   assert.deepEqual(actual.phases.filter(Boolean),['cover','unfold','flat','focus'],'closed → unfold → flat → live focus');
  }
  assert.equal(actual.hash,u.hash?'JHN':'GEN');assert.deepEqual(errors,[]);
 }finally{await c.close();}
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{
 for(const k of (process.env.PHYSICAL_CASES||'cold,reload,first-resize,first-skip,flag,fallback,missing-index,interrupt,resize,toggle,visibility,reduce,off,load-failure').split(',')){await run(b,k);console.log('PASS physical entry',k);}
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
