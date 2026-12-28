'use strict';
// Real mobile touch on Luke 12:34's printed spread. Network mode reads only static
// same-origin assets. No user storage, logins, question submissions or providers.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const entry=process.argv[2],base=new URL(entry||'http://127.0.0.1:37169/'),root=__dirname;
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.ttf':'font/ttf','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png'};
const near=(a,b,t,m)=>assert.ok(Math.abs(a-b)<=t,m+': '+a+' vs '+b);
async function run(browser) {
 const ctx=await browser.newContext({viewport:{width:390,height:820},deviceScaleFactor:2.5,isMobile:true,hasTouch:true,reducedMotion:'reduce',serviceWorkers:'block'});
 try{
  await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(r.request().method()!=='GET'||u.origin!==base.origin)return r.abort();
   const name=decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname);if(!mime[path.extname(name)])return r.abort();
   if(entry)return r.continue();const f=path.resolve(root,'.'+name);if(!f.startsWith(root+path.sep))return r.abort();
   try{return await r.fulfill({body:await fs.readFile(f),contentType:mime[path.extname(name)]});}catch{return r.fulfill({status:404,body:'missing'});}
  });
  await ctx.addInitScript(()=>localStorage.setItem('paper:v25:first-guide:1','seen'));
  const p=await ctx.newPage(),cdp=await ctx.newCDPSession(p),errors=[];p.on('pageerror',e=>errors.push(e.message));
  const u=new URL(base);u.searchParams.set('ref','LUK.12:34');u.searchParams.set('curl','off');
  const stage=p.locator('#stage'),nav=stage.locator('#next-column-shortcut'),adapt=stage.locator('#fit-reading-column');
  const ready=async()=>{await p.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:90000});await p.locator('#stage[data-v25-opening]').waitFor({state:'detached'});};
  await p.goto(u.href,{waitUntil:'domcontentloaded'});await ready();
  const frames=()=>p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
  const snap=(id=3)=>stage.evaluate((e,id)=>{
   const n=+e.dataset.spread,svg=e.querySelector((id<2?'#left-paper':'#right-paper')+' svg');
   const fx=svg.getScreenCTM(),index=n+(id>>1),print=PaperPage.commands(BIBLE_DATA.pages[index],index,BIBLE_DATA.books);
   // Read on-screen pixels from the SVG, but let the print row identify
   // which column owns punctuation that crosses the physical midpoint.
   const inks=Array.from(svg.querySelectorAll('text[data-clip]')).filter(t=>
     ['body','chapter','heading','verse','speaker','superscription','parallel','caller'].includes(t.dataset.role)&&
     print[+t.dataset.physicalIdx].printColumn===id%2).map(t=>{
       const [l,r,h,b]=t.dataset.clip.split(' ').map(Number);return {l,r,h,b,body:t.dataset.role==='body',ref:t.dataset.ref};
     });
   const min=(k,a=inks)=>Math.min(...a.map(v=>v[k])),max=(k,a=inks)=>Math.max(...a.map(v=>v[k])),body=inks.filter(i=>i.body);
   const L=min('l')*fx.a+fx.e,R=max('r')*fx.a+fx.e,T=min('h')*fx.d+fx.f,B=max('b',body)*fx.d+fx.f,VP=visualViewport;
   const folios=Array.from(svg.querySelectorAll('text[data-clip][data-role=folio]')).filter(t=>/^\d+$/.test(t.textContent)).map(t=>t.dataset.clip.split(' ').map(Number)).filter(([l,r,h,b])=>h<55&&b-h>=5);
   const folio=Math.min(...folios.map(t=>t[2]))*fx.d+fx.f;
   const measure=652*Math.min(480/1578,704/2442)*fx.a;
   return {n,measure,s:+e.dataset.scale,x:+e.dataset.x,y:+e.dataset.y,L,R,T,B,folio,last:body.reduce((a,b)=>a.b>b.b?a:b).ref,has34:body.some(i=>i.ref==='12:34'),vl:VP.offsetLeft,vt:VP.offsetTop,vw:VP.width,vh:VP.height,vs:VP.scale,layoutH:e.clientHeight,layoutW:e.clientWidth};
  },id);
  const touch=(type,pts=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts});
  async function stroke(dx,dy){
   const a=await snap(),x=a.vw*.52,y=a.vh*(dy<0?.70:.32);
   await touch('touchStart',[{x,y}]);for(const f of [.25,.6,1])await touch('touchMove',[{x:x+dx*f,y:y+dy*f}]);await touch('touchEnd');await frames();
  }
  const zoom=async(target)=>{await stage.evaluate((el,target)=>{const r=el.getBoundingClientRect();dispatchEvent(new CustomEvent('v25-paper-zoom',{detail:{factor:target/+el.dataset.scale,x:r.width/2,y:r.height/2}}));},target);await frames();};
  async function place(id,left,bottom){
   for(let i=0;i<26;i++){const a=await snap(id),dx=left-a.L,dy=bottom-a.B;if(Math.abs(dx)<4&&Math.abs(dy)<5)return;
    if(Math.abs(dx)>4)await stroke(Math.min(85,Math.max(-85,dx)),0);
    else if(Math.abs(dy)>4)await stroke(0,Math.min(180,Math.max(-180,dy))); }
   throw Error('fixture could not position rendered paper: '+JSON.stringify({left,bottom,stage:await snap(id)}));
  }
  await p.setViewportSize({width:390,height:740});await frames();
  await zoom(1.69);await p.evaluate(()=>PaperImmersion.hideChrome());
  let a=await snap();assert.ok(a.has34&&['12:37','12:38'].includes(a.last),'rightmost lane contains the reported Luke 12 setting');
  await place(3,18,740+40);await p.evaluate(()=>PaperImmersion.hideChrome());
  await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1.45});await frames();a=await snap();
  assert.ok(a.vh<550&&a.layoutH>=739,'genuinely clipped visual viewport, not just a changed JS variable');
  await stroke(0,-102);
  a=await snap();let remaining=a.B-a.vt-a.vh;
  assert.ok(remaining>35,'several rendered lines must still be below view: '+remaining);
  assert.ok(!await nav.isVisible(),'premature page/column offer with '+remaining.toFixed(1)+' CSS px of printed Luke text below visual bottom');
  // The reference printed after “警醒的仆人” is itself a tiny HTML button.
  // Chromium touch adjustment can target it even from the neighbouring ink.
  const ref=stage.locator('.v25-footnote-target[data-parallel="太24:45-51"]'),preview=p.locator('#v25-scripture-preview');
  const refRect=await ref.boundingBox(),rx=refRect.x+refRect.width/2,ry=refRect.y+refRect.height/2;
  assert.ok(rx>a.vl&&rx<a.vl+a.vw&&ry>a.vt&&ry<a.vt+a.vh,'printed reference in visible reading area');
  await touch('touchStart',[{x:rx,y:ry}]);for(const d of [9,18,33])await touch('touchMove',[{x:rx,y:ry-d}]);await touch('touchEnd');await frames();
  assert.ok((await snap()).B<a.B-24,'starting on the actual printed reference should still pan');
  assert.ok(!await preview.isVisible(),'dragging a reference must not open the popup');
  await ref.tap({timeout:2500});await preview.waitFor({timeout:2500});
  await p.keyboard.press('Escape');await preview.waitFor({state:'hidden',timeout:2500});
  const startB=a.B;for(let i=0;i<8&&!(await nav.isVisible());i++)await stroke(0,-65);
  a=await snap();assert.ok(a.B<startB-50,'reading must continue down the page');
  assert.ok(a.B<=a.vt+a.vh+2,'last line should actually be readable before the next page appears: '+JSON.stringify(a));
  assert.equal(await nav.innerText(),'翻下一页');
  const button=await nav.evaluate(el=>{const r=el.getBoundingClientRect(),vv=visualViewport,tag=getComputedStyle(el,'::before');return {hitH:r.height*vv.scale,inkH:parseFloat(tag.height)*vv.scale,w:r.width*vv.scale,h:r.height*vv.scale,b:r.bottom,t:r.top};});
  assert.ok(button.hitH>=42&&button.hitH<=47&&button.inkH>=18&&button.inkH<=25&&button.w<=80,'compact screen-sized mark and forgiving hit area: '+JSON.stringify(button));
  const nb=await nav.boundingBox(),nx=nb.x+nb.width/2,ny=nb.y+nb.height/2;
  await touch('touchStart',[{x:nx,y:ny}]);for(const d of [8,16,26])await touch('touchMove',[{x:nx,y:ny+d}]);await touch('touchEnd');await frames();
  let afterDrag=await snap();assert.equal(afterDrag.n,a.n,'drag from the shortcut must not turn the page');
  assert.ok(afterDrag.B>a.B+18,'drag from the corner shortcut should move the paper');
  for(let i=0;i<4&&!(await nav.isVisible());i++)await stroke(0,-55);
  assert.equal(await nav.innerText(),'翻下一页');
  await nav.tap();await p.waitForFunction(n=>+document.querySelector('#stage').dataset.spread===n+2,a.n);
  const landed=await snap(0);near(landed.s,a.s,.002,'page turn retained paper scale');
  assert.ok(landed.folio>=landed.vt-1&&landed.folio<=landed.vt+30,'printed page number near actual visual top: '+JSON.stringify(landed));
  assert.ok(landed.T>landed.folio&&landed.T<=landed.vt+landed.vh*.2,'first line visible below running head: '+JSON.stringify(landed));
  const centre=(landed.L+landed.R)/2-landed.vl;assert.ok(centre>=landed.vw*.4&&centre<=landed.vw*.72,'next lane horizontally aligned with actual viewport: '+centre+'/'+landed.vw);
  // Choose the next lane without reloading, after browser UI and native zoom changed.
  const fitLane=async id=>{let f=await snap(id);
    // Physical two-finger zoom on the paper, not the browser's visual scale.
    const cx=f.vw*.49,cy=f.vh*.4,contacts=d=>[{x:cx-d,y:cy,id:1},{x:cx+d,y:cy,id:2}];
    await touch('touchStart',contacts(35));await touch('touchMove',contacts(42));await touch('touchMove',contacts(48));await touch('touchEnd');await frames();
    await adapt.tap({timeout:2500});await frames();f=await snap(id);
    near(f.measure/f.vw,.84,.0005,'PAPER1 nominal measure in the actual visual viewport');
    const ratio=(f.R-f.L)/f.vw;assert.ok(ratio>.81&&ratio<.87,'自适应 uses the visible width: '+JSON.stringify({ratio,f}));return ratio;};
  const before=await fitLane(0);
  // Compare with a fresh view of the same passage at the same visual size.
  u.searchParams.set('ref','LUK.12:39');await p.goto(u.href,{waitUntil:'domcontentloaded'});await ready();await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1.45});await frames();
  const after=await fitLane(0);near(before,after,.025,'adapt before/after reload must use the same visible width');
  assert.deepEqual(errors,[]);console.log('PASS Luke 12:34–38 actual viewport, scroll reach, compact action, page landing, adapt before/after reload',JSON.stringify({remaining,button,before,after}));
 }finally{await ctx.close();}
}
(async()=>{const b=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});try{await run(b);}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
