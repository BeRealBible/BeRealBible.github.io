'use strict';
// New, isolated guests only. This test never authenticates; no foreign connection or server mutation.
// node test-v25-target-first-release.cjs http://127.0.0.1:29687/ [--phone]
const assert=require('node:assert/strict'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const u=new URL(process.argv[2]),mobile=process.argv.includes('--phone'),reduce=false,report=[];
assert.ok(u.pathname==='/'&&(u.hostname==='127.0.0.1'||u.origin==='https://berealbible.github.io'));
async function run(){
 const b=await chromium.launch({headless:true,...(process.env.BROWSER_EXE?{executablePath:process.env.BROWSER_EXE}:{channel:'chrome'})});
 try{
  const ctx=await b.newContext({viewport:mobile?{width:390,height:844}:{width:1600,height:980},deviceScaleFactor:mobile?2.75:1,isMobile:mobile,hasTouch:mobile,reducedMotion:'no-preference'});
  const f=await ctx.newPage(),errors=[],cross=[],packs=[],stage=()=>f.locator('#stage');
  f.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',r=>{const req=r.request(),a=new URL(req.url());if(!['http:','https:'].includes(a.protocol))return r.continue();
   if(a.origin!==u.origin||!['GET','HEAD'].includes(req.method())){cross.push(a.origin+a.pathname);return r.abort();}
   const part=a.pathname.match(/\/paper-pages\/part-(\d+)/);if(part)packs.push(+part[1]);return r.continue();});
  await ctx.addInitScript(({mobile})=>{if(!sessionStorage.getItem('synthetic')){
   localStorage.setItem('paper:v25:first-guide:1','seen');
   localStorage.setItem('paper-bible-position-v1:physical-821d',JSON.stringify({spread:266,page:267,bookCode:'1SA',zoom:mobile?12:1,centerX:605,centerY:257,focus:mobile?'custom':'fit'}));
   sessionStorage.setItem('synthetic','1');}
   const t=window.promoteTrace=[],densities=window.openingDensities=new Set();
   new MutationObserver(()=>{const e=document.getElementById('stage'),phase=e?.dataset.v25ForeedgePhase;
   if(phase==='cover'){
    const b=document.querySelector('#book'),record=()=>{const d=b.style.getPropertyValue('--v25-fe-density');if(d)densities.add(d);};
    record();new MutationObserver(record).observe(b,{attributes:true,attributeFilter:['style']});
   }
   if(phase&&t.at(-1)?.phase!==phase)t.push({phase,book:e.dataset.book,density:parseFloat(getComputedStyle(document.querySelector('#book')).zoom),spread:e.dataset.spread});}).observe(document,{subtree:true,attributes:true,attributeFilter:['data-v25-foreedge-phase']});},{mobile});
  await f.goto(u.href,{waitUntil:'domcontentloaded'});
  await f.waitForFunction(()=>window.promoteTrace.some(x=>x.phase==='unfold'),null,{timeout:75000});
  const clocks=await f.evaluate(()=>Object.fromEntries(document.getAnimations()
    .filter(a=>a.id.startsWith('v25-foreedge-cue-')).map(a=>[a.id.slice('v25-foreedge-cue-'.length),a.effect.getTiming().duration])));
  assert.deepEqual([clocks.open,clocks.flat,clocks.focus,clocks.end-clocks.focus],[100,1730,1900,mobile?1400:1130]);
  assert.deepEqual(packs,[8],'first open should require only the ink at the bookmark');
  await f.waitForFunction(()=>window.promoteTrace.some(x=>x.phase==='focus')&&!document.querySelector('.v25-foreedge-film'));
  const trace=await f.evaluate(()=>window.promoteTrace);
  assert.deepEqual(trace.map(x=>x.phase),['cover','unfold','flat','focus']);assert.ok(trace.every(x=>x.book==='1SA'&&x.spread==='266'));
  if(mobile){assert.ok(trace.find(x=>x.phase==='unfold').density<.55);assert.ok(Number(await stage().getAttribute('data-scale'))>3);}
  assert.equal(await f.evaluate(()=>openingDensities.size),1,'no repeated full SVG layouts during camera approach');
  const ink=await f.evaluate(mobile=>{
    const book=document.querySelector('#book'),right=document.querySelector('#right-paper>svg[data-pdf]');
    if(!mobile)for(let i=0;i<5;i++)document.getElementById('zoom-in').click();
    const style=getComputedStyle(book),scale=+document.getElementById('stage').dataset.scale;
    const out={scale,zoom:parseFloat(style.zoom),transform:style.transform,willChange:style.willChange,
      width:right.getBoundingClientRect().width,real:right.isConnected&&right.querySelectorAll('text').length};
    if(!mobile)document.getElementById('fit-book').click();
    return out;
  },mobile);
  assert.ok(ink.scale>3&&Math.abs(ink.zoom-ink.scale)<.001&&ink.transform==='none'&&ink.willChange==='auto'&&
    ink.real>200&&Math.abs(ink.width-480*ink.scale)<1,'live print at the final reading scale: '+JSON.stringify(ink));
  assert.deepEqual(await f.evaluate(()=>['v25/account.js','v25/note-sync.js','v25/question-inbox.js','v25/study-qa.js'].map(n=>[...document.scripts].some(s=>s.src.includes('/'+n+'?')))),[true,true,true,true]);
  assert.equal(await f.locator('link[rel=manifest]').count(),1);assert.equal(await f.locator('#boot,iframe').count(),0);
    async function directory(book,ch,presentation='page'){
   // Do not use long zoom movement just to reach an invisible old #location-button.
   await f.evaluate(()=>PaperImmersion.showChrome());const btn=f.getByRole('button',{name:mobile?'目录与搜索':'目录',exact:true});
   await btn.click();const menu=mobile?f.locator('#verse-finder .vf-directory'):f.getByRole('dialog',{name:'书卷目录'});assert.equal(await menu.locator('button[data-book]').count(),66);
   await menu.locator('button[data-book="'+book+'"]').click();
   const sheet=f.locator('.edge-chapters:not([hidden])');await sheet.waitFor();
   await sheet.locator('[data-opening="'+presentation+'"]').click();
   await f.waitForFunction(()=>document.querySelector('#stage').dataset.directoryPan!=='running',null,{timeout:6000});
   const before=await stage().evaluate(s=>({book:s.dataset.book,s:s.dataset.spread,fit:s.dataset.scale}));
   await f.evaluate(()=>{
     const p=window.directoryProbe={frames:0,active:0,marks:[],c:null,drift:0,quit:false};
     function sample(){
       const r=document.querySelector('#reference-cover')?.getBoundingClientRect();
       if(r){const c=[r.left,r.top,r.right,r.bottom];if(!p.c)p.c=c;else p.drift=Math.max(p.drift,...c.map((v,i)=>Math.abs(v-p.c[i])));}
       const scene=document.querySelector('.v25-cut-shot,.v25-packet-view');if(scene)p.active++;p.frames++;
       const el=document.querySelector('.v25-cut-shot')||document.querySelector('#edge-index-host');
       const cut=el&&Array.from(el.querySelectorAll('.edge-index__group[data-members="0"]:not([hidden])')).find(n=>n.closest('.edge-index__leaf')?.dataset.side==='left'&&n.getBoundingClientRect().width>0);
       if(cut&&r){const v=cut.getBoundingClientRect();p.marks.push([v.x-r.x,v.width]);}
       if(!p.quit)requestAnimationFrame(sample);
     }sample();
   });
   await sheet.locator('[data-chapter="'+ch+'"]').click();
   await sheet.waitFor({state:'hidden'});
   if(presentation==='page'){
     await f.waitForFunction(([book,old])=>{const d=document.querySelector('#stage').dataset;return d.book===book&&d.spread!==old},[book,before.s],{timeout:22000});
     await f.waitForFunction(()=>!document.querySelector('.v25-cut-shot,.v25-packet-view'),null,{timeout:9000});
   }else{
     await f.locator('.compare-slip[data-citation="'+book+'.'+ch+':1"]:not([hidden])').waitFor({state:'visible'});
   }
   await f.waitForTimeout(140);
   const p=await f.evaluate(()=>{const p=window.directoryProbe;p.quit=true;const x=p.marks.map(a=>a[0]),w=p.marks.map(a=>a[1]);let reverse=0,edge=x[0],sign=Math.sign(x.at(-1)-x[0])||1;
     for(const v of x){edge=sign>0?Math.max(v,edge):Math.min(v,edge);reverse=Math.max(reverse,sign*(edge-v))}
     const d=document.querySelector('#stage').dataset;return {active:p.active,frames:p.frames,drift:p.drift,count:x.length,reverse,widthDrift:x.length?Math.max(...w)-Math.min(...w):null,book:d.book,s:d.spread,state:d.jumpState};});
   report.push({book,ch,presentation,from:before,...p});console.log(presentation,book,ch,'=>',p.book,p.s,'turn frames:',p.active,'case drift:',p.drift,'Genesis reverse:',p.reverse);
   if(presentation==='page'){
     if(!reduce){assert.ok(p.active>1,'actual directory motion required '+JSON.stringify(p));}
     else assert.equal(p.active,0,'OS reduced motion must bypass');
     if(!mobile){assert.ok(p.drift<1.1,'cover not anchored '+p.drift);if(!reduce){assert.ok(p.count>=3);assert.ok(p.reverse<1.2&&p.widthDrift<1.2,'mark not registered '+JSON.stringify(p));}}
   }else{assert.equal(p.s,before.s);assert.equal(p.active,0);}
  }

  await directory('EXO',39);await directory('EXO',37);await directory('REV',15);await directory('2CO',3,'float');
  const pos=await stage().getAttribute('data-spread');await f.reload({waitUntil:'domcontentloaded'});await stage().waitFor();await f.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready');
  assert.equal(await stage().getAttribute('data-spread'),pos);
  assert.deepEqual(cross,[]);assert.deepEqual(errors,[]);
  console.log('PASS',mobile?'phone / DPR 2.75':'desktop','production storage, target-first resume, fixed cover, directory, floating window and four opening phases.');
 }finally{await b.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
