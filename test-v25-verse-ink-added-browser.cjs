'use strict';
// node test-v25-verse-ink-added-browser.cjs <web or merged guest> <new evidence dir> [pc|touch]
// Isolated local GETs only. Exercise the actual paper, gestures and copy button without a system clipboard.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fs.realpathSync(process.argv[2]),out=path.resolve(process.argv[3]),profile=process.argv[4]||'touch';
assert.ok(profile==='pc'||profile==='touch');fs.mkdirSync(out);
const touch=profile==='touch',origin='https://paper.reader.invalid',sheet='#stage .paper > svg[data-pdf="1170"]';
const expected='一切苦毒、恼恨、忿怒、嚷闹、毁谤，并一切的恶毒（或作“阴毒”），都当从你们中间除掉。';
const verse='text[data-role=body][data-ref="4:31"]';
const result={profile,errors:[],steps:[],failures:[]};
const save=()=>fs.writeFileSync(path.join(out,'states.json'),JSON.stringify(result,null,2));
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
 try{
  const ctx=await browser.newContext({viewport:touch?{width:712,height:770}:{width:1440,height:900},hasTouch:touch,isMobile:touch,deviceScaleFactor:2,reducedMotion:'reduce',serviceWorkers:'block'});
  await ctx.routeWebSocket('**/*',ws=>{result.errors.push('unexpected socket');ws.close()});
  await ctx.route('**/*',r=>{
   const req=r.request(),u=new URL(req.url());
   if(u.origin!==origin||req.method()!=='GET'){result.errors.push(req.method()+' '+u.hostname);return r.abort()}
   if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unchanged'}});
   const f=path.resolve(root,decodeURIComponent(u.pathname.slice(1))||'index.html');
   if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()||!fs.realpathSync(f).startsWith(root+path.sep))return r.fulfill({status:404,body:''});
   return r.fulfill({path:f});
  });
  const page=await ctx.newPage(),cdp=touch?await ctx.newCDPSession(page):null;
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>result.errors.push(e.message));
  await page.addInitScript(()=>{
   localStorage.setItem('paper:v25:first-guide:1','seen');
   window.copies=[];
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copies.push(value)}}});
  });
  const shot=name=>page.screenshot({path:path.join(out,name+'.png')});
  await page.goto(origin+'/?ref=EPH.4:31&curl=off',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:35000});
  await page.waitForTimeout(480);
  await page.evaluate(()=>window.PaperImmersion.hideChrome());
  await page.waitForTimeout(370);
  const paper=page.locator(sheet),tools=page.locator('.paper-selection-tools:visible');
  await paper.waitFor();
  result.android=await page.evaluate(()=>window.PAPER_ANDROID===true);
  // The USJ print projection owns these glyphs directly. Find the actual
  // punctuation, not the former OCR overlay or the indices of an old plate.
  result.before=await paper.locator(verse).evaluateAll(nodes=>nodes.map(n=>[n.dataset.ref,n.textContent,getComputedStyle(n).fill]));
  await shot('before');save();
  assert.equal(result.before.map(r=>r[1]).join(''),expected);
  const number=await paper.locator('text[data-role=verse][data-ref="4:31"]').evaluate(n=>getComputedStyle(n).fill);
  const end=result.before.findIndex(r=>r[1]==='）');
  assert.deepEqual(result.before.slice(end-1,end+2).map(r=>r[1]),['”','）','，']);
  const targets={quote:end-1,bracket:end,comma:end+1};
  await page.evaluate(()=>document.addEventListener('pointerdown',e=>{
   window.lastInk=[e.target.dataset.ref||'',e.target.textContent.slice(0,8)];
  },true));
  async function point(i){
   const p=await (i==='next'?paper.locator('text[data-role=body][data-ref="4:32"]').first():paper.locator(verse).nth(targets[i])).evaluate(n=>{
    // The compact quote can expose a strip narrower than one CSS px
    // beside the closing parenthesis. Probe inside its printed clip and
    // transformed DOM box, not only five integer points in the em square.
    const b=n.getBoundingClientRect(),m=n.ownerSVGElement.getScreenCTM();
    const [l,r,t,z]=n.dataset.clip.split(' ').map(Number);
    const left=Math.max(b.left,l*m.a+m.e),right=Math.min(b.right,r*m.a+m.e);
    const top=Math.max(b.top,t*m.d+m.f),bottom=Math.min(b.bottom,z*m.d+m.f);
    const offsets=[.5,.25,.75,.08,.92,.02,.98,.005,.995];
    for(const dy of offsets)for(const dx of offsets){
     const x=left+(right-left)*dx,y=top+(bottom-top)*dy;
     if(right>left&&bottom>top&&n===document.elementFromPoint(x,y))return {x,y};
    }
    return {ink:n.textContent,slot:n.dataset.physicalIdx,box:[b.x,b.y,b.width,b.height],
     clip:[left,right,top,bottom],over:document.elementsFromPoint((left+right)/2,(top+bottom)/2)
       .filter(v=>v.matches('text')).map(v=>[v.dataset.ref,v.dataset.physicalIdx,v.textContent])};
   });
   assert.ok(p.x&&p.y,'visible slot '+i+': '+JSON.stringify(p));return p;
  }
  async function press(i,hold){
   const p=await point(i);
   if(touch){
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});
    if(hold)await page.waitForTimeout(550);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   }else{
    await page.mouse.move(p.x,p.y);await page.mouse.down();
    if(hold)await page.waitForTimeout(550);
    await page.mouse.up();
   }
   await page.waitForTimeout(425);
   return p;
  }
  async function verify(i,mode){
   const point=await press(i,mode==='selected');
   const data=await paper.evaluate(svg=>{
    const marks=[...svg.querySelectorAll('[data-paper-emphasis]')];
    const verse=svg.querySelector('text[data-role=verse][data-ref="4:31"]');
    return {target:window.lastInk,gesture:svg.closest('#stage').dataset.lastGesture,
     number:[verse.textContent,verse.dataset.paperEmphasis,getComputedStyle(verse).fill],
     marks:marks.map(n=>[n.dataset.ref,n.textContent,n.dataset.paperEmphasis,getComputedStyle(n).fill])};
   });
   const step={i,point,mode,bar:await tools.count(),...data};
   result.steps.push(step);save();
   if(mode==='neighbor'){
    assert.ok(step.marks.length&&step.marks.every(r=>r[0]==='4:32'&&r[2]==='focus'));
    return;
   }
   await shot(mode+'-'+i);
   assert.deepEqual(data.target,['4:31',result.before[targets[i]][1]],'pointer must hit the actual punctuation');
   assert.deepEqual(step.marks.map(r=>r.slice(0,2)),result.before.map(r=>r.slice(0,2)),'all and only 4:31');
   assert.ok(data.number[0]==='31'&&!data.number[1]&&data.number[2]===number);
   assert.ok(data.marks.every((r,k)=>r[2]===mode&&(r[3]===result.before[k][2])===(mode==='selected')),'only a tap changes ink');
   if(mode==='selected')assert.ok(await paper.locator('[data-selection-dash]').count());
   assert.equal(step.bar,Number(mode==='selected'));
   if(mode==='selected'){
    const copy=tools.locator('button[data-copy]');
    if(touch)await copy.tap();else await copy.click();
    await tools.waitFor({state:'hidden'});
    const values=await page.evaluate(()=>window.copies);
    step.copied=values.at(-1);save();
    assert.equal(values.length,result.steps.filter(r=>r.bar).length);
    assert.equal(step.copied.replace(/\s/g,''),expected+'(以弗所书4:31和合本)');
    await page.waitForTimeout(430);
   }
  }
  for(const i of Object.keys(targets)){await verify('next','neighbor');await verify(i,'focus')}
  for(const i of ['bracket','comma'])await verify(i,'selected');
  assert.deepEqual(result.errors,[]);
  result.passed=true;
  console.log('ADDED_INK_OK',profile,result.android?'android':'web',result.steps.length,'EPH 4:31');
 }finally{save();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
