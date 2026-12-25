'use strict';
// node test-v25-verse-ink-added-browser.cjs <web or merged guest> <new evidence dir> [pc|touch]
// Isolated local GETs only. Exercise the actual paper, gestures and copy button without a system clipboard.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fs.realpathSync(process.argv[2]),out=path.resolve(process.argv[3]),profile=process.argv[4]||'touch';
assert.ok(profile==='pc'||profile==='touch');fs.mkdirSync(out);
const touch=profile==='touch',origin='https://paper.reader.invalid',sheet='#stage .paper > svg[data-pdf="1170"]';
const expected='一切苦毒、恼恨、忿怒、嚷闹、毁谤，并一切的恶毒（或作“阴毒”），都当从你们中间除掉。';
const added='text[data-verse-ink="184"]';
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
  result.before=await paper.evaluate(svg=>[...svg.querySelectorAll('text')].filter(n=>{
   const i=Number(n.dataset.physicalIdx||n.dataset.verseInk);return i>=156&&i<=195;
  }).map(n=>[n.dataset.physicalIdx||'added',n.textContent,n.dataset.verseInk]));
  await shot('before');save();
  assert.deepEqual(await paper.locator(added).allTextContents(),['）','，']);
  assert.equal(result.before.map(r=>r[1]).join(''),expected);
  await page.evaluate(()=>document.addEventListener('pointerdown',e=>{
   window.lastInk=[e.target.dataset.verseInk||'',e.target.textContent.slice(0,8)];
  },true));
  async function point(i){
   const p=await (i<2?paper.locator(added).nth(i):paper.locator('text[data-physical-idx="'+i+'"]')).evaluate(n=>{
    const b=n.getBoundingClientRect();
    for(const dy of [.5,.25,.75,.1,.9])for(const dx of [.5,.25,.75,.1,.9]){
     const x=Math.round(b.x+b.width*dx),y=Math.round(b.y+b.height*dy);
     if(n===document.elementFromPoint(x,y))return {x,y};
    }
    return {box:[b.x,b.y,b.width,b.height],top:document.elementFromPoint(b.x+b.width*.5,b.y+b.height*.5)?.outerHTML.slice(0,120)};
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
    const verse=svg.querySelector('text[data-physical-idx="155"]');
    return {target:window.lastInk,gesture:svg.closest('#stage').dataset.lastGesture,
     number:[verse.textContent,verse.dataset.paperEmphasis,getComputedStyle(verse).fill],
     marks:marks.map(n=>[n.dataset.physicalIdx||'added',n.textContent,n.dataset.paperEmphasis,getComputedStyle(n).fill])};
   });
   const step={i,point,mode,bar:await tools.count(),...data};
   result.steps.push(step);save();
   if(mode==='neighbor'){
    assert.ok(step.marks.some(r=>r[0]===String(i)&&r[2]==='focus'));
    assert.ok(step.marks.every(r=>r[0]!=='added'&&!(Number(r[0])>=155&&Number(r[0])<=195)));
    return;
   }
   await shot(mode+'-'+i);
   if(i<2)assert.deepEqual(data.target,['184',['）','，'][i]],'actual pointer must hit inserted ink, not an adjacent glyph');
   assert.deepEqual(step.marks.map(r=>r.slice(0,2)),result.before.map(r=>r.slice(0,2)),'only and all verse ink including added boxes');
   const color=data.marks[0][3];
   assert.ok(data.number[0]==='31'&&!data.number[1]&&data.number[2]!==color);
   assert.ok(data.marks.every(r=>r[2]===mode&&r[3]===color),'verse and inserted punctuation must share active color');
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
  for(const i of [184,0,1]){await verify(197,'neighbor');await verify(i,'focus')}
  for(const i of [0,1])await verify(i,'selected');
  assert.deepEqual(result.errors,[]);
  result.passed=true;
  console.log('ADDED_INK_OK',profile,result.android?'android':'web',result.steps.length,'EPH 4:31');
 }finally{save();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
