'use strict';
// node test-v25-verse-ink-browser.cjs <web or merged guest> <new evidence dir> [pc|touch]
// Isolated local GETs only. Exercise the actual paper, gestures and copy button without a system clipboard.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fs.realpathSync(process.argv[2]),out=path.resolve(process.argv[3]),profile=process.argv[4]||'touch';
assert.ok(profile==='pc'||profile==='touch');
fs.mkdirSync(out,{recursive:true});
assert.deepEqual(fs.readdirSync(out),[],'use a fresh evidence directory');
const touch=profile==='touch',origin='https://paper.reader.invalid',sheet='#stage .paper > svg[data-pdf="1169"]';
const expected='（天上地上的各（或作“全”）家都是从他得名），';
const previous='因此，我在父面前屈膝，',next='求他按着他丰盛的荣耀，藉着他的灵，叫你们心里的力量刚强起来。';
const red='rgb(189, 27, 18)';
const gestures=[
 {name:'variant',ref:'3:15',match:/^全$/},
 {name:'closing-quote',ref:'3:15',match:/^”$/},
 {name:'final-punctuation',ref:'3:15',match:/，$/},
 {name:'outer-parenthesis',ref:'3:15',match:/^（$/,outer:true}
];
const neighbor={ref:'3:16',match:/^求$/};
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
  await page.goto(origin+'/?ref=EPH.3:15&curl=off',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:35000});
  await page.waitForTimeout(480);
  await page.evaluate(()=>window.PaperImmersion.hideChrome());
  await page.waitForTimeout(370);
  let paper=page.locator(sheet);
  const tools=page.locator('.paper-selection-tools:visible');
  await paper.waitFor();
  result.android=await page.evaluate(()=>window.PAPER_ANDROID===true);
  // Printed ink varies subtly from glyph to glyph. Compare each original
  // body glyph in order, not the whole passage against the first glyph.
  const bodyTone=ref=>paper.locator('text[data-role=body][data-ref="'+ref+'"]').evaluateAll(ns=>ns.map(n=>getComputedStyle(n).fill));
  const baseline=await bodyTone('3:15');
  assert.ok(baseline.length&&!baseline.includes(red));
  result.originalColors={'3:15':baseline};
  result.before=await paper.evaluate(svg=>[...svg.querySelectorAll('text')]
    .filter(n=>['3:14','3:15','3:16'].includes(n.dataset.ref)&&n.dataset.role!=='heading')
    .map(n=>[n.dataset.ref,n.dataset.role,n.textContent]));
  await shot('before');save();
  const printed=(ref,role)=>result.before.filter(([r,k])=>r===ref&&k===role).map(row=>row[2]).join('');
  assert.equal(printed('3:14','body'),previous);
  assert.equal(printed('3:15','body'),expected,'effective printed string');
  assert.equal(printed('3:16','body'),next);
  assert.deepEqual(result.before.filter(([,k])=>k==='verse'),[['3:14','verse','14'],['3:15','verse','15'],['3:16','verse','16']]);
  assert.equal(result.before.map(row=>row[2]).join(''),'14'+previous+'（15'+expected.slice(1)+'16'+next,'outer parenthesis precedes its number');
  async function point({ref,match,outer}){
   const glyphs=paper.locator('text[data-role=body][data-ref="'+ref+'"]').filter({hasText:match});
   assert.equal(await glyphs.count(),outer?2:1,'unambiguous printed target '+ref+' '+match);
   const p=await glyphs.first().evaluate(n=>{
    const b=n.getBoundingClientRect();
    for(const dy of [.5,.25,.75,.1,.9])for(const dx of [.5,.25,.75,.1,.9]){
     const x=Math.round(b.x+b.width*dx),y=Math.round(b.y+b.height*dy);
     if(n===document.elementFromPoint(x,y))return {x,y};
    }
    return {box:[b.x,b.y,b.width,b.height],top:document.elementFromPoint(b.x+b.width*.5,b.y+b.height*.5)?.outerHTML.slice(0,120)};
   });
   assert.ok(p.x&&p.y,'visible glyph '+ref+' '+match+': '+JSON.stringify(p));return p;
  }
  async function press(target,hold){
   const p=await point(target);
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
  async function state(target,name,mode){
   const point=await press(target,mode==='selected');
   const data=await paper.evaluate(svg=>{
    const rows=[...svg.querySelectorAll('text')];
    return {gesture:svg.closest('#stage').dataset.lastGesture,
       marks:rows.filter(n=>n.hasAttribute('data-paper-emphasis')).map(n=>[n.dataset.ref,n.dataset.role,n.textContent,n.dataset.paperEmphasis,getComputedStyle(n).fill]),
       numbers:rows.filter(n=>n.dataset.role==='verse'&&['3:14','3:15','3:16'].includes(n.dataset.ref)).map(n=>[n.textContent,getComputedStyle(n).fill])};
   });
   const bar=await tools.count(),step={name,ref:target.ref,target:String(target.match),point,bar,...data};
   result.steps.push(step);save();
   const check=(ok,reason)=>{if(!ok)result.failures.push(name+': '+reason)};
   const adjacent=mode==='neighbor',wanted=adjacent?'focus':mode;
   check(data.marks.map(row=>row[2]).join('')===(adjacent?next:expected),'complete verse only; no prior focus');
   check(data.marks.every(([ref,role,,kind,color],i)=>ref===target.ref&&role==='body'&&kind===wanted&&color===(wanted==='selected'?baseline[i]:red)),'body ownership, ink color or emphasis');
   if(wanted==='selected')assert.equal(data.marks.length,baseline.length);
   check(data.numbers.length===3&&data.numbers.every(([,color])=>color!==red),'verse numbers remain independent');
   check(bar===Number(mode==='selected'),'toolbar');
   if(adjacent)return;
   await shot(name);
   if(mode==='selected'&&bar){
    const copy=tools.locator('button[data-copy]');
    if(touch)await copy.tap();else await copy.click();
    await tools.waitFor({state:'hidden'});
    const values=await page.evaluate(()=>window.copies);
    step.copied=values.at(-1);
    check(values.length===result.steps.filter(s=>s.bar).length&&step.copied?.replace(/\s/g,'')===expected+'(以弗所书3:15和合本)','canonical copy with citation');
    await page.waitForTimeout(430);
   }
   save();
  }
  for(const target of gestures){
   await state(neighbor,'clear-before-'+target.name,'neighbor');
   await state(target,'tap-'+target.name,'focus');
  }
  for(const target of gestures)await state(target,'hold-'+target.name,'selected');
  // Pre-fix identity comes from the original page grouping, before either correction was selectable.
  // Seed local guest storage only; use both historical encodings across the two input profiles.
  const prior=await page.evaluate(touch=>{
   const key='paper-bible-highlights-v1:EPH:1169:3:13:4:25',id='verse:3:15@0:1hn9bwv',suffix=':'+V25OriginalData.edition;
   const entries=touch?[[key+'~mark~'+id+suffix,'1'],[key+'~used'+suffix,'1']]:[[key+suffix,JSON.stringify([id])]];
   for(const [k,v] of entries)localStorage.setItem(k,v);
   return entries;
  },touch);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:35000});
  await page.waitForTimeout(480);await page.evaluate(()=>window.PaperImmersion.hideChrome());await page.waitForTimeout(370);
  await paper.waitFor();
  const bands=await paper.locator('.paper-ink-mark--saved rect').count();
  await shot('restored');
  await press({ref:'3:15',match:/^全$/},true);
  const pen=tools.locator('button[data-highlight]');
  const marked=await pen.count()===1&&await pen.getAttribute('aria-pressed')==='true';
  const unchanged=await page.evaluate(entries=>entries.every(([k,v])=>localStorage.getItem(k)===v),prior);
  result.restored={prior,bands,marked,unchanged};save();
  assert.ok(bands===3&&marked&&unchanged,'old printed mark must reappear and still be recognized by the pen without rewriting');
  // The inline 14, just like 照, belongs to the verse body, not the number field.
  await page.goto(origin+'/?ref=EPH.3:1&curl=off',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:35000});
  await page.locator('#stage[data-v25-opening]').waitFor({state:'detached'});
  await page.evaluate(()=>window.PaperImmersion.hideChrome());await page.waitForTimeout(420);
  paper=page.locator('#stage .paper > svg[data-pdf="1168"]');await paper.waitFor();
  const canonical='因此，我保罗为你们外邦人作了基督耶稣被囚的，替你们祈祷（此句乃对照14节所加）。';
  const inlineTone=await bodyTone('3:1');
  assert.ok(inlineTone.length&&!inlineTone.includes(red));
  result.originalColors['3:1']=inlineTone;
  for(const [match,mode] of [[/^照$/,'focus'],[/^14$/,'selected']]){
   await press({ref:'3:1',match},mode==='selected');
   const observed=await paper.evaluate(svg=>Array.from(svg.querySelectorAll('text[data-paper-emphasis]'),el=>
    [el.dataset.ref,el.textContent,el.dataset.paperEmphasis,getComputedStyle(el).fill,el.dataset.role]));
   result.steps.push({name:'EPH.3:1',target:String(match),mode,observed});save();await shot('inline-'+mode);
   assert.equal(observed.map(x=>x[1]).join(''),canonical,'complete inline citation; no title or verse numbers');
   assert.equal(observed.length,inlineTone.length);
   assert.ok(observed.every(([ref,,m,color,role],i)=>ref==='3:1'&&role==='body'&&m===mode&&color===(mode==='selected'?inlineTone[i]:red)));
   assert.equal(await tools.count(),Number(mode==='selected'));
   if(mode==='selected'){
    const copy=tools.locator('button[data-copy]');
    if(touch)await copy.tap();else await copy.click();
    await tools.waitFor({state:'hidden'});
    assert.equal((await page.evaluate(()=>window.copies.at(-1)))?.replace(/\s/g,''),canonical+'(以弗所书3:1和合本)');
   }
  }
  assert.deepEqual(result.errors,[]);
  assert.deepEqual(result.failures,[]);
  result.passed=true;
  console.log('VERSE_INK_OK',profile,result.android?'android':'web',result.steps.length,'EPH 3:15, 3:1');
 }finally{save();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
