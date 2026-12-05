'use strict';
// Default: entirely local, write NO screenshots/files unless EDGE_QA_OUT (or argv[3]) is set.
// EDGE_CASES can also add bookmark,reverse,near,sidecut,same,handoff,esc,tap,reduce,toggle.
// Physical screen and transaction witnesses for the ordinary public reader. No reader service writes.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{PNG}=require('pngjs');
const root=path.resolve(process.env.EDGE_ASSET_ROOT||process.argv[2]||__dirname),
 outputArg=process.env.EDGE_QA_OUT||process.argv[3],out=outputArg?path.resolve(outputArg):null,
 cases=(process.env.EDGE_CASES||process.argv[4]||'genesis,directory,gates').split(','),
 site=process.env.EDGE_LIVE||'https://edgewise.test/',isLegacy=process.env.EDGE_LEGACY==='1',
 clock=process.env.EDGE_CLOCK==='1',thin=process.env.EDGE_THIN==='1';
const type={'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.svg':'image/svg+xml','.ttf':'font/ttf'};
let mask=process.env.EDGE_NO_LABELS==='1';
function inject(opts){
 const q=window.Q={states:[],spreads:[],starts:0,commits:0,cancels:0,leaf:[],atlases:0,times:[],draws:[],series:[],watch:false};
 if(!opts.clean)try{localStorage.setItem('paper:v25:first-guide:1','seen');}catch{}
 const wrap=(k,f)=>Object.defineProperty(window,k,{configurable:true,set(v){Object.defineProperty(window,k,{configurable:true,writable:true,value:v});f(v);}});
 wrap('V25Opening',a=>{const play=a.play;a.play=function(o){q.openAt=performance.now();q.openBlock=o.block;q.openPose=o.pose;
   const old=o.paintLeaf;if(old)o.paintLeaf=function(...args){q.leaf.push(args[1]);return old.apply(this,args);};
   return play.call(this,o);};});
 wrap('V25PacketJump',a=>{const create=a.create;a.create=function(...args){const ctrl=create.apply(this,args),orig=ctrl.start;
   ctrl.start=function(o){q.starts++;q.lastBlock=o.block;q.jumpAt=performance.now();const fin=o.onFinish,can=o.onCancel;
    o.onFinish=function(...args){q.commits++;return fin.apply(this,args);};o.onCancel=function(...args){q.cancels++;return can.apply(this,args);};
    return orig.call(this,o);};return ctrl;};});
 wrap('V25ForeedgeFilm',api=>{const fn=api.play;api.play=function(o){const stock=s=>({spread:s.spread,left:s.leftSheets,right:s.rightSheets,total:s.totalSheets});q.material={kind:o.kind,source:stock(o.from),target:stock(o.to),marks:o.indexArt?.marks?.map(m=>[m.label,m.carrier,m.bookIndices])};q.preparedChars=q.draws.length;return fn.call(this,o);};});
 const ft=CanvasRenderingContext2D.prototype.fillText;
 CanvasRenderingContext2D.prototype.fillText=function(...args){
  if(this.canvas?.hasAttribute('data-v25-foreedge-atlas')){q.draws.push(String(args[0]));if(opts.mask)return;}
  return ft.apply(this,args);};
 new MutationObserver(()=>{if(q.observer)return;const s=document.getElementById('stage');if(!s)return;
   q.observer=new MutationObserver(()=>{const keys=['v25Opening','jumpState','book','spread'],v=keys.map(k=>s.dataset[k]||'');if(!q.states.length||q.states.at(-1).slice(1).join('|')!==v.join('|'))q.states.push([Math.round(performance.now()),...v]);});
   q.observer.observe(s,{attributes:true,attributeFilter:['data-v25-opening','data-jump-state','data-book','data-spread']});}).observe(document,{childList:true,subtree:true});
 if(opts.clock){let prev=performance.now();function tick(t){const s=document.getElementById('stage');
   if(s){const m=s.dataset.v25Opening||s.dataset.jumpState==='running';if(m)q.series.push([t,+(t-prev).toFixed(2)]);}prev=t;requestAnimationFrame(tick);}requestAnimationFrame(tick);}
}
const diff=(a,b,roi)=>{if(!a?.data)a=PNG.sync.read(a);if(!b?.data)b=PNG.sync.read(b);assert.deepEqual([a.width,a.height],[b.width,b.height]);
 const x0=Math.max(0,Math.floor(roi?.x??0)),y0=Math.max(0,Math.floor(roi?.y??0)),x1=Math.min(a.width,Math.ceil(roi?roi.x+roi.width:a.width)),y1=Math.min(a.height,Math.ceil(roi?roi.y+roi.height:a.height));
 let changed=0,dark=0,sum=0,square=0,ink=0,n=0,minX=x1,minY=y1,maxX=-1,maxY=-1;
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*a.width+x)*4;
   const d=Math.max(Math.abs(a.data[i]-b.data[i]),Math.abs(a.data[i+1]-b.data[i+1]),Math.abs(a.data[i+2]-b.data[i+2]));sum+=d;square+=d*d;n++;
   if(a.data[i+1]<150)ink++;if(d>=16){changed++;if(Math.min(a.data[i+1],b.data[i+1])<158)dark++;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}}
 return {changed,dark,ink,n,mean:sum/n,rms:Math.sqrt(square/n),box:changed?[minX,minY,maxX,maxY]:null};};
const abbreviate=s=>String(s||'').replace(/\s/g,'').slice(0,180);
async function shot(p){return p.screenshot({scale:'css',timeout:12000});}
async function state(p){return p.evaluate(()=>{
 const s=document.getElementById('stage'),b=document.getElementById('book');
 const pos=JSON.parse(PAPER_READER_STORAGE.getItem('paper-bible-position-v1')||'null'),root=s.querySelector('.v25-foreedge-film');
 const rect=el=>{if(!el)return null;const b=el.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height};};
 const sel=x=>root?.querySelector(x),e=s.querySelector('#right-paper>svg[data-pdf]'),seq=root?[...s.getAnimations({subtree:true})].filter(a=>a.id?.startsWith('v25-foreedge-')):[];
 const sides=Object.fromEntries(['left','right','whole'].map(k=>{const el=sel('[data-foreedge-side="'+k+'"]');return [k,el&&{...rect(el),size:[el.clientWidth,el.clientHeight],opacity:+getComputedStyle(el).opacity,style:el.getAttribute('style')?.slice(0,180)}];}));
 const side=sel('[data-foreedge-seam]');return {ref:pos?.ref,code:s.dataset.book,spread:+s.dataset.spread,scale:+s.dataset.scale,state:s.dataset.jumpState||null,mode:s.dataset.v25Opening||null,
  cover:rect(sel('[data-foreedge-cover]')),marker:root?.dataset.kind||null,starts:Q.starts,commits:Q.commits,cancels:Q.cancels,frac:Q.lastBlock||Q.openBlock,
  labels:Q.draws.length,side:sides,seam:rect(side),dur:seq[0]?.effect?.getComputedTiming()?.endTime,ms:seq[0]?.currentTime,
  print:rect(e),text:e?.textContent?.trim().slice(0,180),pdf:[...b.querySelectorAll('.paper>svg[data-pdf]')].map(e=>+e.dataset.pdf),atlasInDOM:!!document.querySelector('[data-v25-foreedge-atlas]')};});}
async function directory(p,code,ch,edge=false){
 if(!edge){await p.evaluate(()=>document.getElementById('location-button').click());const dlg=p.locator('#book-picker');await dlg.waitFor({state:'visible'});
   await dlg.locator('[data-opening="page"]').click();const i=await p.evaluate(code=>BIBLE_DATA.books.findIndex(b=>b.code===code),code);
   await dlg.locator('#book-picker-books').getByRole('button').nth(i).click();await dlg.locator('#book-picker-chapters').getByRole('button',{name:'第 '+ch+' 章',exact:true}).click();}
 else{await p.evaluate(()=>document.getElementById('fit-book').click());await p.waitForTimeout(520);
   const i=await p.evaluate(code=>BIBLE_DATA.books.findIndex(b=>b.code===code),code);
   const cuts=p.locator('.edge-index__group:not([hidden])[data-members]');const n=await cuts.evaluateAll((all,i)=>all.findIndex(el=>el.dataset.members.split(',').map(Number).includes(i)),i);
   assert.ok(n>=0,'index must contain the real destination cut');await cuts.nth(n).tap();const menu=p.locator('.edge-chapters:not([hidden])');await menu.waitFor({state:'visible'});
   await menu.locator('[data-opening="page"]').click();const book=menu.locator('.edge-chapters__book[data-book="'+i+'"]');if(await book.isVisible())await book.click();
   await menu.locator('.edge-chapters__chapter[data-chapter="'+ch+'"]').click();}}
async function ready(p){await p.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready',null,{timeout:90000});}
async function go(p,hash=''){await p.goto('about:blank');await p.goto(site+(hash?'#'+hash:''),{waitUntil:'commit'});await ready(p);}
function clampRect(r,margin=1){return {x:r.x-margin,y:r.y-margin,width:r.width+margin*2,height:r.height+margin*2};}
async function scenario(browser,kind){
 const sub=out?path.join(out,kind+(mask?'-label-control':'')):null;if(sub)fs.mkdirSync(sub,{recursive:true});
 const W=process.env.EDGE_WIDTH?+process.env.EDGE_WIDTH:390,H=W>650?500:844,DPR=+(process.env.EDGE_DPR||2.5);
 const fresh=['genesis','bookmark','link','front','pinch'].includes(kind),reduced=kind==='reduce'||!fresh||kind==='bookmark';
 const ctx=await browser.newContext({viewport:{width:W,height:H},deviceScaleFactor:DPR,hasTouch:true,isMobile:true,reducedMotion:reduced?'reduce':'no-preference',serviceWorkers:'block'});
 const p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
 let unblock,hold=false;const gate=new Promise(ok=>unblock=ok);
 await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==new URL(site).origin||r.request().method()!=='GET')return r.abort();
   if(hold&&u.pathname.startsWith('/paper-pages/'))await gate;
   if(process.env.EDGE_LIVE)return r.continue();
   if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unchanged'}});
   const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
   return f.startsWith(root+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f,contentType:type[path.extname(f)]||'application/octet-stream'}):r.abort();
 });
 await ctx.addInitScript(inject,{clock,mask,clean:false});
 if(process.env.EDGE_CPU){const cdp=await ctx.newCDPSession(p);await cdp.send('Emulation.setCPUThrottlingRate',{rate:+process.env.EDGE_CPU});}
 const write=(n,b)=>sub&&fs.writeFileSync(path.join(sub,n+'.png'),b),pics={},states={};
 async function photo(n){states[n]=await state(p);const b=await shot(p);pics[n]=b;write(n,b);}
 try{
  let same,bookStart=kind==='bookmark'||kind==='reverse'?'JHN.3:16':kind==='same'?'3JN.1:1':'GEN.1:1';
  if(kind==='same'){
   await go(p,'GEN.1:1');same=await p.evaluate(()=>{
    for(const b of BIBLE_DATA.books)for(let ch=2;ch<=Math.min(150,b.chapters?.length||50);ch++){
     const a=V25OriginalData.lookup(b.code,(ch-1)+':1'),z=V25OriginalData.lookup(b.code,ch+':1');
     if(a>0&&z>0&&(a&~1)===(z&~1))return {code:b.code,ch,start:b.code+'.'+(ch-1)+':1',spread:a&~1};
    }return null;});
   assert.ok(same,'find neighboring actual chapters on the same physical spread');bookStart=same.start;
  }
  if(kind==='bookmark'){
   await go(p,bookStart);await p.evaluate(()=>{const s=PAPER_READER_STORAGE,k='paper-bible-position-v1',v=JSON.parse(s.getItem(k));Object.assign(v,{page:+document.querySelector('#stage').dataset.spread+1,centerX:824,centerY:356,zoom:12,focus:'custom'});s.setItem(k,JSON.stringify(v));});
   await p.emulateMedia({reducedMotion:'no-preference'});
  }
  if(fresh){
    await p.goto('about:blank');hold=!clock&&!thin;await p.goto(site+(kind==='link'?'#JHN.3:16':''),{waitUntil:'commit'});
    if(hold){await p.waitForFunction(()=>document.querySelector('#v25-cold-cover')?.style.visibility==='visible',null,{timeout:20000});write('00-cold',await shot(p));
      if(kind==='pinch'){const c=await ctx.newCDPSession(p),cx=W*.5,cy=H*.48,send=(type,d)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:d?[{x:cx-d,y:cy,id:1},{x:cx+d,y:cy,id:2}]:[]});
        await send('touchStart',21);for(const d of [31,48,80,100,71,47,22])await send('touchMove',d);await send('touchEnd',null);assert.equal(await p.evaluate(()=>visualViewport.scale),1);}
    }
    hold=false;unblock();await ready(p);
  }else {await go(p,bookStart);if(!thin&&!clock)await photo('00-source');
   if(kind!=='reduce')await p.emulateMedia({reducedMotion:'no-preference'});}
  let code=kind==='reverse'||kind==='near'?'GEN':kind==='sidecut'?'MAT':kind==='same'?same.code:fresh?(kind==='link'||kind==='bookmark'?'JHN':'GEN'):'JHN';
  let ch=kind==='same'?same.ch:kind==='near'?28:kind==='sidecut'?2:code==='JHN'?3:1;
  if(!fresh)await directory(p,code,ch,kind==='sidecut');
  const currently=()=>p.locator('.v25-foreedge-film').count();
  if(!isLegacy&&kind!=='reduce'){
   await p.waitForFunction(()=>document.querySelector('.v25-foreedge-film')&&document.getAnimations().some(a=>a.id?.startsWith('v25-foreedge-')&&a.playState==='running'),null,{timeout:8000});
   if(kind==='tap')await p.touchscreen.tap(W*.55,H*.52);
   if(kind==='esc')await p.keyboard.press('Escape');
   if(kind==='toggle')await p.emulateMedia({reducedMotion:'reduce'});
   const T=await p.evaluate(k=>V25ForeedgeFilm.times(k),fresh?'opening':'jump');
   if(!thin&&!clock&&!['tap','esc','toggle'].includes(kind)){
    const arr=fresh?[['01-front',70],['10-first-side',Math.round(T.side*.63)],['20-old-cut',T.side+36],['30-new-cut',T.splitEnd-10],['40-opening',T.openStart+(T.flat-T.openStart)*.47],['50-flat',T.flat+25],['60-focus',T.focus+(T.end-T.focus)*.65]]:
      [['05-old-flat',T.oldFlat-25],['10-first-side',T.oldFlat+(T.side-T.oldFlat)*.66],['20-old-cut',T.splitStart+15],['25-splitting',(T.splitStart+T.splitEnd)/2],['30-new-cut',T.splitEnd-10],['40-opening',T.openStart+(T.flat-T.openStart)*.5],['50-flat',T.flat+25],['60-focus',T.focus+(T.end-T.focus)*.65]];
    if(kind==='gates')arr.splice(0,arr.length,...Object.entries({'source-45':T.pull-45,'source-1':T.pull-1,'source+1':T.pull+1,'side-2':T.side-2,'side+2':T.side+2,'open-2':T.openStart-2,'open+2':T.openStart+2,'landing-2':T.flat-2,'landing+2':T.flat+2,'post-focus':T.focus+10}));
    if(kind==='handoff')arr.push(['04-old-handoff-before',T.pull-42],['06-old-handoff-after',T.pull+4],['47-target-almost-flat',T.flat-4],['51-reveal-end',T.focus-4],['52-live-begin',T.focus+4]);
    arr.sort((a,b)=>a[1]-b[1]);
    // Seek only motion actors, never the document clock, queue or reader state.
    // The ordinary-clock run checks natural retirement, interruptions and actual pacing.
    const active=await p.evaluate(()=>{const as=document.getAnimations().filter(a=>a.id?.startsWith('v25-foreedge-'));window.QAas=as.slice();for(const a of as)a.pause();return as.length;});
    assert.ok(active>1,'a moving cover and an independent book/camera');
    for(const [label,t] of arr){
     await p.evaluate(t=>{
      for(const a of window.QAas)if(a.playState!=='idle'){a.pause();a.currentTime=t;}
      // Natural timeline dispatches clock cues (commit, expose real SVG,
      // retire). The paused camera must deliver these too, and exactly once.
      for(const a of window.QAas.filter(a=>a.id.includes('-cue-')).sort((a,b)=>a.effect.getTiming().duration-b.effect.getTiming().duration)){
       if(t>=a.effect.getTiming().duration&&!a.__qaDone&&a.onfinish){a.__qaDone=true;a.dispatchEvent(new Event('finish'));}
      }
     },t);
     await photo(label);
     if(label==='40-opening'&&(fresh||kind==='wings')){
       const rule=await p.addStyleTag({content:'#book .edge-index__group:not([hidden]){visibility:hidden!important}'});
       let pix;try{pix=diff(pics[label],await shot(p));}finally{await rule.evaluate(n=>n.remove());}
       states.openedThumbGlyphPixels=pix.changed;
       // Native thumb geometry may cede to the baked fore-edge during the first part
       // of the split; test the native labels later as well.
     }
     if(label==='50-flat'&&(fresh||kind==='wings')){
       const rule=await p.addStyleTag({content:'#book .edge-index__group:not([hidden]){visibility:hidden!important}'});
       let pix;try{pix=diff(pics[label],await shot(p));}finally{await rule.evaluate(n=>n.remove());}
       assert.ok(pix.changed>50,'native thumb-index missing on the laid-down spread');states.flatThumbGlyphPixels=pix.changed;
     }
     if(kind==='wings'&&label==='40-opening'){
       const witness={};let nativeTotal=0;
       for(const side of ['left','right']){
         const pick=await p.evaluate(side=>{const el=[...document.querySelectorAll('[data-foreedge-side="'+side+'"]')].find(e=>+getComputedStyle(e).opacity>.98);
           if(!el)return null;el.style.setProperty('visibility','hidden','important');
           const b=el.getBoundingClientRect();return {selector:'[data-foreedge-side="'+side+'"][data-part="'+el.dataset.part+'"]',w:parseFloat(el.style.width),box:{x:b.x,y:b.y,width:b.width,height:b.height}};},side);
         assert.ok(pick&&pick.w>0,'both halves of a mid-book spread have physical depth');nativeTotal+=pick.w;
         const res=diff(pics[label],await shot(p),clampRect(pick.box));assert.ok(res.changed>75,'a paper block never impacted real pixels');
         await p.locator(pick.selector).evaluate(el=>el.style.removeProperty('visibility'));witness[side]={...pick,delta:res.changed};
       }
       const target=(await p.evaluate(()=>Q.material.target));assert.ok(Math.abs(witness.left.w/nativeTotal-target.left/target.total)<.001);
       states.wings=witness;
     }
    }
    await p.evaluate(()=>{const t=window.QAas.find(a=>a.playState!=='idle')?.currentTime||0,s=performance.now()-t;for(const a of window.QAas)if(a.playState!=='idle'){a.play();a.startTime=s;}});
   }
  }else if(isLegacy){if(!thin&&!clock&&kind!=='reduce'){await p.waitForTimeout(fresh?1100:100);await photo('15-old-renderer');} }
  await p.waitForFunction(()=>!document.querySelector('.v25-foreedge-film,.v25-jump-edge,#stage[data-v25-opening]')&&document.querySelector('#stage')?.dataset.jumpState!=='running',null,{timeout:28000});
  await p.waitForTimeout(140);await photo('90-read');
  const z=states['90-read'],logs=await p.evaluate(()=>({states:Q.states,material:Q.material,preparedChars:Q.preparedChars,notes:Q.draws,series:Q.series,openingDistance:Q.leaf.length,
   first:BIBLE_DATA.readingFirstSpread,length:BIBLE_DATA.pages.length,expectedCount:PaperEdgeIndex.GROUPS.reduce((a,g)=>a+(g.face==='john-jude'?3:Array.from(g.label).length),0),
   printed:Array.from(document.querySelectorAll('#book .paper>svg[data-pdf]')).map(n=>({p:n.dataset.pdf,chars:n.textContent.length}))}));
  const expected=kind==='esc'?bookStart.split('.')[0]:code;
  assert.equal(z.code,expected,'destination book, not cover state');if(kind==='same'){assert.equal(z.spread,same.spread);if(!isLegacy)assert.equal(logs.material.source.spread,logs.material.target.spread);}assert.ok(z.pdf.length===2&&logs.printed.some(s=>s.chars>20));
  assert.equal(await currently(),0,'all temporary book geometry retired');assert.deepEqual(errs,[]);
  if(!fresh&&kind!=='reduce'&&!isLegacy){
    if(kind==='esc')assert.ok(z.state==='cancelled'&&z.commits===0&&z.cancels===1,JSON.stringify(z));
    else assert.ok(z.starts===1&&z.commits===1&&!z.cancels&&z.state==='committed',JSON.stringify(z));
  }
  if(kind==='reduce')assert.ok(!logs.states.some(r=>r[1]||r[2]==='running'));
  if(fresh&&!isLegacy){assert.equal(logs.openingDistance,0,'opening must NOT pre-rasterize fly-by folios');if(kind==='bookmark')assert.ok(z.scale>1.45);}
  const samples=Object.entries(pics).filter(([k])=>k!=='00-source');const diffs=[];
  for(let i=1;i<samples.length;i++)diffs.push({pair:[samples[i-1][0],samples[i][0]],...diff(samples[i-1][1],samples[i][1])});
  const ds=logs.series.map(x=>x[1]).sort((a,b)=>a-b);const timing={callbacks:ds.length,p95:ds[Math.floor(ds.length*.95)],max:ds.at(-1),over50:ds.filter(x=>x>50).length};
  if(!isLegacy&&!clock&&!thin&&states['20-old-cut']){
    assert.equal(logs.notes.length,logs.expectedCount,'all real edge labels had already been drawn once');
    assert.deepEqual(logs.notes,await p.evaluate(()=>PaperEdgeIndex.GROUPS.flatMap(g=>g.face==='john-jude'?['约','123','犹']:Array.from(g.label))),'every actual cut carries its own glyphs, including shared stems');
    assert.ok(diffs.filter(d=>d.changed>1500).length>=4,'genuinely different posed images');
  }
  const mass={};
  if(!isLegacy&&states['20-old-cut']&&states['30-new-cut']){
    const T=logs.material;assert.ok(T.source.total===T.target.total&&[T.source,T.target].every(x=>x.left+x.right===x.total));
    assert.ok(logs.preparedChars===logs.expectedCount,'printed index was complete BEFORE the cover started');
    for(const [k,exp] of [['20-old-cut',fresh?T.target:T.source],['30-new-cut',T.target]]){
     const z=states[k],w=z.side.whole,seam=z.seam;assert.ok(w&&w.width>22&&w.height>120&&seam,'side really faces the viewport');
     const r=(seam.x+seam.width/2-w.x)/w.width,expected=exp.left/exp.total;
     assert.ok(Math.abs(r-expected)<.035,k+': visible physical seam does not map to real left/right sheets '+JSON.stringify({r,expected,w,seam}));
     mass[k]={fraction:r,expected,left:exp.left,right:exp.right,total:exp.total};
    }
    if(T.source.spread!==T.target.spread&&!fresh)assert.ok(Math.abs(mass['30-new-cut'].fraction-mass['20-old-cut'].fraction)>.0002,'cut never changed');
    if(states['01-front'])assert.ok(states['01-front'].cover.width>3*states['20-old-cut'].cover.width,'frontboard did not rotate edge-on');
  }
  if(kind==='gates'){
    for(const trigger of ['side','open','landing']){
     const r=diff(pics[trigger+'-2'],pics[trigger+'+2']);
     assert.ok(r.mean<2.8&&r.changed/r.n<.05,trigger+' flashed across four milliseconds: '+JSON.stringify(r));
    }
  }
  const kept={kind,W,H,DPR,scope:process.env.EDGE_LIVE?'live':'local',legacy:isLegacy,clock,mass,states,logs:{...logs,series:undefined},timing,diffs,errors:errs};
  if(sub)fs.writeFileSync(path.join(sub,'report.json'),JSON.stringify(kept,null,2));
  console.log('PASS',kind,kept.scope,JSON.stringify({code:z.code,spread:z.spread,scale:z.scale,starts:z.starts,commits:z.commits,labels:logs.notes.length,timing,photos:samples.length}));
  return {pics,states};
 }finally{unblock();await ctx.close();}
}
(async()=>{if(out)fs.mkdirSync(out,{recursive:true});const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{for(const s of cases){
    const baseline=await scenario(b,s);
    if(s==='genesis'&&!mask&&!clock&&!thin&&!isLegacy){
      mask=true;let alt;try{alt=await scenario(b,s);}finally{mask=false;}
      for(const k of ['10-first-side','20-old-cut']){
        const r=k==='40-opening'?null:clampRect(baseline.states[k].side.whole),v=diff(baseline.pics[k],alt.pics[k],r);
        assert.ok(v.changed>45,'unprinted placeholder on actual screen '+k+' '+JSON.stringify(v));
        console.log('PASS actual index glyph pixels',k,v.changed);
      }
    }
  }}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
