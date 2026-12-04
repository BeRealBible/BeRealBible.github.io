'use strict';
// Default touch opening: the original artwork alone can move. Exercise the
// actual boot and selectable spread, not the full-motion movie's fake clock.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),assets=path.resolve(process.env.OPENING_ASSET_ROOT||__dirname);
const live=process.argv[2],base=new URL(live||'https://reading-cut.test/'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.webp':'image/webp','.svg':'image/svg+xml'};
function probe(){
  const p=window.cutProbe={empty:localStorage.length===0,faces:0,leaves:0,tracks:0};
  const orig=Element.prototype.animate;
  Element.prototype.animate=function(...a){
    const anim=orig.apply(this,a);if(this.matches('#reader-rule-loading.v25-cover-exit')){
      p.tracks++;p.sheet=this;p.face=this.querySelector('#v25-cold-cover');p.anim=anim;p.trackSize=[this.offsetWidth,this.offsetHeight];
      p.start=performance.now();
    }return anim;
  };
  Object.defineProperty(window,'V25Opening',{configurable:true,set(api){
    Object.defineProperty(window,'V25Opening',{value:api});const orig=api.play;
    api.play=o=>{
      p.original=document.querySelector('#v25-cold-cover');p.ink=o.book.querySelector('#right-paper>svg');p.book=o.book;
      p.geometry=()=>{const r=p.ink.getBoundingClientRect();return [r.left,r.top,r.width,r.height];};
      p.entry=p.geometry();p.pose=o.pose;
      for(const [key,metric] of [['paintFace','faces'],['paintLeaf','leaves']]){
        const orig=o[key];o[key]=(...args)=>{p[metric]++;return orig(...args);};
      }
      p.ctrl=orig(o);return p.ctrl;
    };
  }});
}
async function run(browser,kind){
 const c=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:390,height:844},deviceScaleFactor:2.75,
   reducedMotion:['reduce','resume'].includes(kind)?'reduce':'no-preference',serviceWorkers:'block'});
 try{
  await c.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==base.origin||r.request().method()!=='GET')return r.abort();
    if(kind==='load-failure'&&u.pathname.startsWith('/paper-pages/'))return r.fulfill({status:503,body:''});
    if(live)return r.continue();if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unchanged'}});
    const f=path.resolve(assets,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
    if(!f.startsWith(assets+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.abort();
    return r.fulfill({path:f,contentType:types[path.extname(f)]||'application/octet-stream'});});
  await c.addInitScript(probe);const pg=await c.newPage(),errors=[];pg.on('pageerror',e=>errors.push(e.message));
  const ready=()=>pg.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready',null,{timeout:90000});
  if(kind==='resume'){
    const u=new URL(base);u.hash='JHN.3:16';await pg.goto(u.href);await ready();
    await pg.evaluate(()=>{const s=PAPER_READER_STORAGE,k='paper-bible-position-v1',r=JSON.parse(s.getItem(k));
      Object.assign(r,{page:+document.getElementById('stage').dataset.spread+1,centerX:824,centerY:356,zoom:12,focus:'custom'});s.setItem(k,JSON.stringify(r));});
    await pg.emulateMedia({reducedMotion:'no-preference'});
  }
  await pg.goto(base.href,{waitUntil:'commit'});
  if(kind==='load-failure'){
    await pg.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='unavailable',null,{timeout:90000});
    assert.ok(await pg.locator('#reader-rule-loading a').isVisible());assert.equal(await pg.locator('.v25-cover-exit,[data-v25-opening]').count(),0);
    console.log('PASS failed assets: retry screen unobscured');return;
  }
  await ready();
  if(kind!=='reduce'){
    const during=await pg.evaluate(()=>{const p=cutProbe,stage=document.getElementById('stage');
      return {live:p.ctrl?.active,mode:stage.dataset.v25Opening,same:p.original===p.face,rect:p.geometry(),entry:p.entry,
        native:!stage.querySelector('.v25-opening-surface,[data-v25-ink-camera]')&&!p.book.getAnimations().length,
        size:p.trackSize,opaque:getComputedStyle(p.sheet).opacity==='1'&&getComputedStyle(p.face).opacity==='1',
        attached:p.face.parentNode===p.sheet,frames:p.anim?.effect.getKeyframes()};
    });
    assert.ok(during.live&&during.mode==='reading-cut'&&during.same&&during.native&&during.opaque&&during.attached,JSON.stringify(during));
    assert.equal(during.frames.length,2);assert.ok(during.frames.every(k=>k.transform.startsWith('translateX(')&&k.opacity==null));
    assert.deepEqual(during.rect,during.entry);assert.deepEqual(during.size,[390,844]);
    if(kind==='cold'){
      // Interrogate the partially revealed scene itself; an animation API
      // accepting a transform isn't proof that the mask stays in front.
      const region=await pg.evaluate(async()=>{
        const p=cutProbe,a=p.anim;a.pause();await a.ready;a.currentTime=310;
        await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
        const sheet=p.sheet.getBoundingClientRect(),face=p.face.getBoundingClientRect(),y=innerHeight*.48;
        const at=x=>document.elementFromPoint(x,y);
        return {edge:sheet.right,covered:p.sheet.contains(at(sheet.right-12)),uncovered:!p.sheet.contains(at(sheet.right+12)),
          paper:!p.book.getAnimations().length,linked:Math.abs((face.left-sheet.left)-(p.sheet.clientWidth-face.width)/2)<2};
      });
      assert.ok(region.edge>40&&region.edge<350&&region.covered&&region.uncovered&&region.linked&&region.paper,JSON.stringify(region));
      if(process.env.READING_CUT_FRAMES){const dest=path.resolve(process.env.READING_CUT_FRAMES);fs.mkdirSync(dest,{recursive:true});
        await pg.screenshot({path:path.join(dest,'genesis-reveal.png'),scale:'css'});}
      await pg.evaluate(()=>cutProbe.anim.play());
    }
    if(kind==='interrupt')await pg.evaluate(()=>{
      const p=cutProbe,passed=[],dest=document.body;const hit=e=>passed.push(e.pointerId);dest.addEventListener('pointerdown',hit);
      const ev=(kind,id,primary,target)=>target.dispatchEvent(new PointerEvent(kind,{pointerId:id,isPrimary:primary,pointerType:'touch',bubbles:true,cancelable:true}));
      ev('pointerdown',1,true,p.face);ev('pointerdown',2,false,dest);ev('pointerup',1,true,dest);ev('pointerup',2,false,dest);
      ev('pointerdown',3,true,dest);ev('pointerup',3,true,dest);dest.removeEventListener('pointerdown',hit);
      if(p.ctrl.active||String(passed)!=='3')throw Error('cover gesture leaked or following gesture swallowed: '+passed);
    });
    if(kind==='resize')await pg.setViewportSize({width:430,height:790});
    if(kind==='hide')await pg.evaluate(()=>dispatchEvent(new Event('pagehide')));
    if(kind==='motion-change')await pg.emulateMedia({reducedMotion:'reduce'});
  }
  await pg.waitForFunction(()=>!cutProbe.ctrl?.active&&document.querySelector('#reader-rule-loading #v25-cold-cover'),null,{timeout:3500});
  const r=await pg.evaluate(()=>{const p=cutProbe,s=document.getElementById('stage');
    return {book:s.dataset.book,x:+s.dataset.x,y:+s.dataset.y,scale:p.pose.scale,entry:p.entry,end:p.geometry(),empty:p.empty,tracks:p.tracks,
      marks:[p.faces,p.leaves],clean:!s.dataset.v25Opening&&!document.querySelector('.v25-cover-exit,.v25-opening-surface')&&p.ink.isConnected,
      first:!!s.querySelector('#right-paper [data-ref="1:1"]'),title:s.querySelector('#left-paper [data-v25-title-leaf]')?.textContent};});
  assert.deepEqual(errors,[]);assert.ok(r.clean);assert.equal(r.tracks,kind==='reduce'?0:1);assert.deepEqual(r.marks,[0,0]);
  if(kind!=='resize')assert.deepEqual(r.end,r.entry);
  if(kind==='resume')assert.ok(r.book==='JHN'&&!r.empty&&r.scale>1.45,'restore original reading zoom: '+JSON.stringify(r));
  else assert.ok(r.empty&&r.book==='GEN'&&r.title==='旧约全书'&&r.first);
  console.log('PASS',kind,r.book,'tracks',r.tracks,'motion ink draws',r.marks);
 }finally{await c.close();}
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{
 for(const k of ['cold','resume','interrupt','resize','reduce','motion-change','hide','load-failure'])await run(b,k);
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
