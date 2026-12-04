'use strict';
// Photograph the ordinary turn at rest and while its printed face is moving.
// The clock is held only for the photograph. Same original edition, view and
// leaf, offline assets only; no synthetic page texture or sharpen filter.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{PNG}=require('pngjs');
const root=path.resolve(process.env.OPENING_ASSET_ROOT||__dirname),out=process.env.MOVING_INK_SHOTS;
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.woff2':'font/woff2','.gz':'application/octet-stream'};
function sharp(buf){
  const {width:w,height:h,data:a}=PNG.sync.read(buf);let sum=0,ss=0,edges=0,n=0,ink=0;
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=(y*w+x)*4,v=a[i+1];sum+=v;ss+=v*v;n++;if(v<155)ink++;
    edges+=(v-a[i+5])**2+(v-a[i+w*4+1])**2;
  }
  assert.ok(ink/n>.025&&ink/n<.45,'the photographed patch must contain readable print, not blank paper');
  return {w,h,ink:ink/n,hf:edges/(ss-sum*sum/n)};
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2.75,hasTouch:true,isMobile:true,reducedMotion:'reduce',serviceWorkers:'block'});
  await ctx.route('**/*',async r=>{
    const u=new URL(r.request().url());if(r.request().method()!=='GET'||u.origin!=='https://leaf.test')return r.abort();
    const f=path.resolve(root,'.'+decodeURIComponent(u.pathname));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.abort();
    return r.fulfill({path:f,contentType:mime[path.extname(f)]||'application/octet-stream'});
  });
  const p=await ctx.newPage();await p.addInitScript(()=>{localStorage.setItem('paper:v25:first-guide:1','seen');});
  await p.goto('https://leaf.test/index.html#LUK.12:34',{waitUntil:'domcontentloaded'});
  await p.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:90000});await p.evaluate(()=>document.fonts.ready);
  await p.evaluate(()=>{
    document.getElementById('focus-right').click();const el=document.getElementById('stage'),box=el.getBoundingClientRect();
    dispatchEvent(new CustomEvent('v25-paper-zoom',{detail:{factor:2.1/(+el.dataset.scale),x:box.left+box.width*.50,y:box.top+box.height*.50}}));PaperImmersion.hideChrome();
  });
  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.evaluate(()=>{
    const raf=requestAnimationFrame.bind(window),caf=cancelAnimationFrame.bind(window);let now=performance.now(),id=0;const q=new Map();
    Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
    window.requestAnimationFrame=f=>{q.set(--id,f);return id;};window.cancelAnimationFrame=i=>i<0?q.delete(i):caf(i);
    window.advanceLeaf=dt=>{now+=dt;const list=[...q.values()];q.clear();for(const f of list)f(now);};
    window.presentLeaf=()=>new Promise(ok=>raf(()=>raf(ok)));
  });
  const clip={x:42,y:245,width:275,height:295};
  const count=await p.locator('#right-paper svg text[data-role=body]').evaluateAll((ns,c)=>ns.filter(n=>{const r=n.getBoundingClientRect();return r.left<c.x+c.width&&r.right>c.x&&r.bottom>c.y&&r.top<c.y+c.height;}).length,clip);
  assert.ok(count>20,'expected original right leaf in frame: '+count);
  if(out)fs.mkdirSync(out,{recursive:true});
  const frame=async name=>{await p.evaluate(()=>presentLeaf());const b=await p.screenshot({clip,scale:'device'});
    if(out)fs.writeFileSync(path.join(out,name+'.png'),b);return sharp(b);};
  const reference=await frame('reading');await p.evaluate(()=>document.getElementById('next').click());
  await p.waitForSelector('.paper-turn-ink',{state:'attached',timeout:10000});
  await p.evaluate(()=>{
    const layer=document.querySelector('.paper-turn-ink'),nodes=[...layer.querySelectorAll('canvas')];
    const probe=window.turnProbe={nodes,under:document.querySelector('#right-paper>svg'),paints:0,
      transforms:nodes.map(n=>n.style.transform),mode:document.getElementById('book').dataset.turnInk};
    for(const name of ['fillText','drawImage','clearRect']){
      const original=CanvasRenderingContext2D.prototype[name];
      CanvasRenderingContext2D.prototype[name]=function(...args){if(nodes.includes(this.canvas))probe.paints++;return original.apply(this,args);};
    }
  });
  // Stop before the outer edge sweeps past this crop: later in a turn the
  // exact same screen area would measure the uncovered (already live) page.
  const result=[];for(const [target,name] of [[0,'flat-start'],[.075,'moving-early'],[.135,'moving-later']]){
    await p.evaluate(target=>{const stage=document.getElementById('stage');for(let i=0;i<200&&Number(stage.dataset.foldProgress)<target;i++)advanceLeaf(1);},target);const sample=await frame(name);
    const progress=await p.locator('#stage').getAttribute('data-fold-progress');
    result.push({name,progress:Number(progress),ratio:sample.hf/reference.hf,ink:sample.ink});
  }
  assert.ok(result[2].progress>result[1].progress&&result[1].progress>0&&result[2].progress<.32,'need actual moving leaf frames: '+JSON.stringify(result));
  console.log(JSON.stringify({reference,result}));
  // At 0–8% the patch is still on the original leaf. v25.1.26 achieved
  // roughly .20; don't pass a sharp destination peeking through later.
  assert.ok(result.slice(0,2).every(f=>f.ratio>.40),'the moving face lost too much print detail');
  const budget=await p.evaluate(()=>{
    const q=turnProbe,n=q.nodes.length,moved=q.nodes.some((c,i)=>c.style.transform!==q.transforms[i]);
    advanceLeaf(1600);const survivedStall=!!document.querySelector('.paper-turn-ink');
    for(let i=0;i<100&&document.querySelector('.paper-turn-ink');i++)advanceLeaf(16);
    return {mode:q.mode,n,moved,survivedStall,paints:q.paints,reused:q.under===document.querySelector('#right-paper>svg'),
      cleaned:q.nodes.every(c=>!c.isConnected&&!c.parentNode)&&!document.querySelector('.paper-turn-ink')};
  });
  assert.equal(budget.mode,'retained-bands');assert.ok(budget.n>0&&budget.n<=16&&budget.moved);
  assert.ok(budget.survivedStall,'a slow frame must not skip straight to the destination');
  assert.equal(budget.paints,0,'turning changes only retained band transforms, not their ink');
  assert.ok(budget.reused&&budget.cleaned,'reuse the destination SVG and release every transient band');console.log(budget);
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
