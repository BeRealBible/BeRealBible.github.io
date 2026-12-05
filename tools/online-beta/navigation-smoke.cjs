'use strict';
// Usage: node navigation-smoke.cjs https://berealbible.github.io/beta/ [--phone] [--reduce] [--direct-only]
// Requires Playwright + Chrome (or BROWSER_EXE). Reads public GET/HEAD only,
// uses a NEW browser context with synthetic canary entries, never a signed-in profile.
const assert=require('node:assert/strict'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const args=process.argv.slice(2),mobile=args.includes('--phone'),reduce=args.includes('--reduce'),direct=args.includes('--direct-only');
const base=new URL(args.find(a=>/^https?:/.test(a))||'https://berealbible.github.io/beta/');
assert.ok(/^https?:$/.test(base.protocol)&&/^\/beta\/?$/.test(base.pathname)&&!base.username&&!base.password,'provide the beta entry, not a production root');
const origin=base.origin,requested=new Set(),stats={loads:[],actions:[],errors:[],external:[],writes:[],broken:[]};
async function main(){
 const b=await chromium.launch(process.env.BROWSER_EXE?{executablePath:process.env.BROWSER_EXE,headless:true}:{channel:'chrome',headless:true}),ctx=await b.newContext({viewport:mobile?{width:390,height:844}:{width:1600,height:980},hasTouch:mobile,isMobile:mobile,reducedMotion:reduce?'reduce':'no-preference',deviceScaleFactor:1}),page=await ctx.newPage();
 try{
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());if(!['http:','https:'].includes(u.protocol))return route.continue();
   if(u.origin!==origin){stats.external.push([req.method(),u.origin+u.pathname]);return route.abort();}
   if(!['GET','HEAD'].includes(req.method())){stats.writes.push([req.method(),u.pathname]);return route.abort();}
   if(args.includes('--slow-module')&&u.pathname.endsWith('/v25/citation-links.js'))await new Promise(ok=>setTimeout(ok,6500));
   return route.continue();
  });
  await ctx.addInitScript(()=>{if(window===top){
   const s=localStorage;if(s.getItem('qa-beta.boundary')===null){
    s.setItem('qa-beta.boundary','outside!');s.setItem('paper-bible-position-v1','{"qa":"do not read or modify"}');
    s.setItem('paper:v25:account:remembered:probe','SYNTHETIC_BINDING_ONLY');}
  }});
  page.on('pageerror',e=>{stats.errors.push(e.message);console.error('PAGE',e.message)});
  page.on('response',r=>{const u=new URL(r.url());requested.add(u.pathname);if(r.status()>=400)stats.broken.push([r.status(),u.pathname]);});
  let lastDocStamp=null;
  const load=async url=>{
   await page.goto(origin+url,{waitUntil:'domcontentloaded',timeout:90000});
   await page.waitForFunction(()=>!!document.querySelector('iframe'),null,{timeout:20000});
   let f;for(let n=0;n<100;n++){f=page.frames().find(x=>x.parentFrame()&&x.url().includes('reader.html'));if(f)break;await page.waitForTimeout(60);}
   const desired=new URL(url,origin);
   assert.ok(f,'expected isolated reader frame');await f.waitForFunction(([old,hash,ref])=>location.hash===hash&&new URL(location.href).searchParams.get('ref')===ref&&(!old||window.qaDocStamp!==old)&&document.documentElement.dataset.ruleLayout==='ready',[lastDocStamp,desired.hash,desired.searchParams.get('ref')],{timeout:90000});
   lastDocStamp=await f.evaluate(()=>window.qaDocStamp=Math.random().toString(36));
   await f.waitForFunction(()=>!document.querySelector('#stage[data-v25-opening],.v25-opening-surface'),null,{timeout:30000});
   const skip=f.locator('#paper-guide [data-act="skip"]');if(await skip.isVisible())await skip.click();
   assert.equal(await f.evaluate(()=>{try{return localStorage.getItem('qa-beta.boundary')}catch{return null}}),null);
   assert.equal(await f.evaluate(()=>{try{void parent.document.title;return true}catch{return false}}),false);
   const c=await f.evaluate(()=>({book:document.querySelector('#stage').dataset.book,s:document.querySelector('#stage').dataset.spread,layout:document.documentElement.dataset.physicalEdition,origin:window.origin,productionFeatures:{chapterLeaf:!!window.PaperEdgeChapters,compare:!!window.V25Compare,realScripture:!!window.V25Scripture,study:!!window.V25StudyQA},marksLeft:document.querySelector('#left-paper svg')?.innerText?.includes('旧约全书')}));
   stats.loads.push({url,outer:page.url(),frame:f.url(),...c});assert.ok(c.productionFeatures.chapterLeaf&&c.productionFeatures.compare&&c.productionFeatures.realScripture&&c.productionFeatures.study,JSON.stringify(c));return f;
  };
  if(direct){const f=await load('/beta/reader.html?ref=MAT.1:1');assert.equal(new URL(page.url()).pathname,'/beta/');assert.equal(await f.locator('#stage').getAttribute('data-book'),'MAT');return;}
  let f=await load('/beta/?ref=REV.15:1');const stage=()=>f.locator('#stage');
  assert.equal(await stage().getAttribute('data-book'),'REV','should reach original user book from beta deep link');
  async function directory(book,ch,presentation='page'){
   // Do not use long zoom movement just to reach an invisible old #location-button.
   await f.evaluate(()=>PaperImmersion.showChrome());const btn=f.getByRole('button',{name:'目录',exact:true});
   await btn.click();const menu=f.getByRole('dialog',{name:'书卷目录'});assert.equal(await menu.locator('button[data-book]').count(),66);
   await menu.locator('button[data-book="'+book+'"]').click();
   const sheet=f.locator('.edge-chapters:not([hidden])');await sheet.waitFor();
   await sheet.locator('[data-opening="'+presentation+'"]').click();
   await f.waitForFunction(()=>document.querySelector('#stage').dataset.directoryPan!=='running',null,{timeout:6000});
   const before=await stage().evaluate(s=>({book:s.dataset.book,s:s.dataset.spread,fit:s.dataset.scale}));
   await f.evaluate(()=>{
     const p=window.betaQA={frames:0,active:0,marks:[],c:null,drift:0,quit:false};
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
   const p=await f.evaluate(()=>{const p=window.betaQA;p.quit=true;const x=p.marks.map(a=>a[0]),w=p.marks.map(a=>a[1]);let reverse=0,edge=x[0],sign=Math.sign(x.at(-1)-x[0])||1;
     for(const v of x){edge=sign>0?Math.max(v,edge):Math.min(v,edge);reverse=Math.max(reverse,sign*(edge-v))}
     const d=document.querySelector('#stage').dataset;return {active:p.active,frames:p.frames,drift:p.drift,count:x.length,reverse,widthDrift:x.length?Math.max(...w)-Math.min(...w):null,book:d.book,s:d.spread,state:d.jumpState};});
   stats.actions.push({book,ch,presentation,from:before,...p});console.log(presentation,book,ch,'=>',p.book,p.s,'turn frames:',p.active,'case drift:',p.drift,'Genesis reverse:',p.reverse);
   if(presentation==='page'){
     if(!reduce){assert.ok(p.active>1,'actual directory motion required '+JSON.stringify(p));}
     else assert.equal(p.active,0,'OS reduced motion must bypass');
     if(!mobile){assert.ok(p.drift<1.1,'cover not anchored '+p.drift);if(!reduce){assert.ok(p.count>=3);assert.ok(p.reverse<1.2&&p.widthDrift<1.2,'mark not registered '+JSON.stringify(p));}}
   }else{assert.equal(p.s,before.s);assert.equal(p.active,0);}
  }
  await directory('EXO',39);await directory('EXO',37);await directory('REV',15);await directory('2CO',3,'float');
  {
    const snap=await stage().getAttribute('data-spread');
    await f.evaluate(()=>{localStorage.setItem('qa-beta-inner-progress','guest-only');sessionStorage.setItem('qa-beta-inner-session','tab-only');});
    await page.waitForFunction(()=>localStorage.getItem('paper-bible:online-beta:v1:guest')?.includes('qa-beta-inner-progress')&&sessionStorage.getItem('paper-bible:online-beta:v1:tab')?.includes('qa-beta-inner-session'));
    assert.equal(await page.evaluate(()=>localStorage.getItem('qa-beta-inner-progress')),null);
    f=await load('/beta/');assert.equal(await stage().getAttribute('data-spread'),snap,'beta guest should resume its own reading location');
    assert.deepEqual(await f.evaluate(()=>[localStorage.getItem('qa-beta-inner-progress'),sessionStorage.getItem('qa-beta-inner-session')]),['guest-only','tab-only']);stats.betaResume=true;
  }
  // Visible scripture double-tap is a current production feature.
  const re=await load('/beta/#GEN.1:1');f=re;assert.equal(await stage().getAttribute('data-book'),'GEN');
  await f.evaluate(()=>PaperImmersion.hideChrome());
  const pt=await f.evaluate(()=>{for(const n of document.querySelectorAll('#right-paper svg text[data-role=body],#left-paper svg text[data-role=body]')){const r=n.getBoundingClientRect(),x=Math.round(r.left+r.width*.47),y=Math.round(r.y+r.height/2);if(x>20&&x<innerWidth-20&&y>60&&y<innerHeight-100&&n.contains(document.elementFromPoint(x,y)))return {x,y};}throw Error('no hit-testable printed verse');});
  const el=await f.frameElement(),q=await el.boundingBox(),at={x:q.x+pt.x,y:q.y+pt.y};const tap=()=>mobile?page.touchscreen.tap(at.x,at.y):page.mouse.click(at.x,at.y);
  await tap();await page.waitForTimeout(70);await tap();await f.waitForFunction(()=>document.documentElement.dataset.readerChrome==='visible',null,{timeout:3000});stats.doubleToolbar=true;
  const keys=await page.evaluate(()=>({keys:Object.keys(localStorage),pos:localStorage.getItem('paper-bible-position-v1'),auth:localStorage.getItem('paper:v25:account:remembered:probe')}));
  assert.equal(keys.pos,'{"qa":"do not read or modify"}');assert.equal(keys.auth,'SYNTHETIC_BINDING_ONLY');stats.storageKeys=keys.keys;
  assert.ok(keys.keys.every(k=>['qa-beta.boundary','paper-bible-position-v1','paper:v25:account:remembered:probe'].includes(k)||k.startsWith('paper-bible:online-beta:v1:')),'root data leaked '+keys.keys);
  assert.deepEqual(stats.writes,[]);assert.deepEqual(stats.external,[]);assert.deepEqual(stats.errors,[]);assert.deepEqual(stats.broken.filter(x=>x[1]!=='/favicon.ico'),[]);
 }finally{await b.close();}
}
main().then(()=>console.log('PASS',mobile?'phone':'desktop',reduce?'reduced motion':'full motion',origin+'/beta/')).catch(e=>{console.error(e);process.exitCode=1});
