'use strict';
// Compatibility fixture for the retired multi-leaf opening/packet renderer.
// It explicitly calls the retained legacy API; this is NOT evidence for the
// current website's front → indexed fore-edge → target spread presentation.
// Photograph the presented screen, then the SAME held frame with one airborne
// group omitted at a time. Two independently angled groups must each affect
// real pixels; drawing parallel stripe decals on a single rigid slab fails.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{PNG}=require('pngjs');
const root=path.resolve(process.env.OPENING_ASSET_ROOT||__dirname),out=process.env.MASS_FRAMES;
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.json':'application/json','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2','.gz':'application/octet-stream'};
function probes(){
  try{localStorage.setItem('paper:v25:first-guide:1','seen');}catch{}
  const watch=(name,fn)=>Object.defineProperty(window,name,{configurable:true,set(value){Object.defineProperty(window,name,{value});fn(value);}});
  function clock(){
    const raf=window.requestAnimationFrame,caf=window.cancelAnimationFrame;
    let t=0,id=0;const queue=new Map();
    function use(fn){window.requestAnimationFrame=f=>{queue.set(--id,f);return id;};
      window.cancelAnimationFrame=i=>{if(i<0)queue.delete(i);else caf.call(window,i);};
      try{return fn();}finally{window.requestAnimationFrame=raf;window.cancelAnimationFrame=caf;}}
    return {use,tick(dt){t+=dt;const frames=[...queue.values()];queue.clear();use(()=>frames.forEach(f=>f(t)));}};
  }
  watch('V25PaperBlock',api=>{
    const sample=api.riffle,draw=api.drawRiffle;
    api.riffle=(plan,p)=>{const s=sample(plan,p);window.lastCut=p;window.lastStock=s;return s;};
    api.drawRiffle=(c,plan,state,paint,...detail)=>draw(c,plan,window.hideGroup==null?state:
      {...state,layers:state.layers.filter(l=>l.index!==window.hideGroup)},paint,...detail);
  });
  watch('V25Opening',api=>{const fn=api.play;api.play=o=>{o={...o,foreedge:null};window.block=o.block;window.film=clock();return window.film.use(()=>fn(o));};});
  watch('V25PacketJump',api=>{const fn=api.create;api.create=(...args)=>{const ctrl=fn(...args),start=ctrl.start;
    ctrl.start=o=>{o={...o,foreedge:null};window.block=o.block;window.lastCut=-1;window.film=clock();return window.film.use(()=>start(o));};return ctrl;};});
}
function difference(a,b){
  const A=PNG.sync.read(a),B=PNG.sync.read(b);assert.deepEqual([A.width,A.height],[B.width,B.height]);
  let pixels=0;
  for(let y=1;y<A.height-1;y++)for(let x=1;x<A.width-1;x++){
    const i=4*(y*A.width+x),d=Math.max(...[0,1,2].map(k=>Math.abs(A.data[i+k]-B.data[i+k])));
    if(d>=7)pixels++;
  }
  return pixels;
}
async function run(b,mobile){
  const ctx=await b.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:840},
    isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1.5,reducedMotion:'no-preference',serviceWorkers:'block'});
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='reader.test'||u.pathname==='/v25/opening-actors.js')return r.abort(); // legacy Canvas renderer; test-v25-physical-frames also photographs compositor leaves
    if(u.pathname.startsWith('/android/'))return r.fulfill({contentType:'application/json',body:'{"state":"unchanged"}'});
    const f=path.resolve(root,'.'+decodeURIComponent(u.pathname));
    if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});
    return r.fulfill({path:f,contentType:types[path.extname(f)]||'application/octet-stream'});});
  await ctx.addInitScript(probes);const pg=await ctx.newPage(),errors=[];pg.on('pageerror',e=>errors.push(e.message));
  const stage=pg.locator('#stage'),name=mobile?'touch':'desktop',result={};
  const snap=async()=>pg.screenshot({clip:await stage.boundingBox()});
  async function pair(label,desktopHinge){
    const actual=await snap();
    if(out){fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,name+'-'+label+'.png'),actual);}
    const air=desktopHinge?await pg.evaluate(()=>[...document.querySelectorAll('.v25-riffle-leaf,#left-half')].map((n,index)=>{
      const style=getComputedStyle(n),mat=new DOMMatrix(style.transform==='none'?undefined:style.transform);
      const p=Math.acos(Math.max(-1,Math.min(1,mat.m11)))/Math.PI;
      return {index,p,visible:style.display!=='none'&&style.visibility!=='hidden'};
    }).filter(l=>l.visible&&l.p>.005&&l.p<.995)):await pg.evaluate(()=>window.lastStock.layers.filter(l=>l.p>0&&l.p<1).map(({index,p})=>({index,p})));
    const contributions=[];
    for(const l of air){
      const nodes=pg.locator('.v25-riffle-leaf,#left-half');
      if(desktopHinge)await nodes.nth(l.index).evaluate(n=>n.style.setProperty('visibility','hidden','important'));
      else await pg.evaluate(index=>{window.hideGroup=index;film.tick(0);},l.index);
      contributions.push({...l,pixels:difference(actual,await snap())});
      if(desktopHinge)await nodes.nth(l.index).evaluate(n=>n.style.removeProperty('visibility'));
      else await pg.evaluate(()=>{delete window.hideGroup;film.tick(0);});
    }
    assert.ok(contributions.some((a,i)=>contributions.slice(i+1).some(b=>
      a.pixels>=25&&b.pixels>=25&&Math.abs(a.p-b.p)>.12)),
      'two separated airborne groups must each change the photograph: '+JSON.stringify({name,label,contributions}));
    const plan=await pg.evaluate(()=>window.block);return {sheets:plan.movingSheets,
      total:plan.totalSheets,direction:plan.direction,contributions};
  }
  let legacyApk=false; // The unchanged signed APK still includes the four front sheets.
  async function open(code,ch=1){
    await pg.goto('https://reader.test/index.html?v=index-25&motion=full#'+code+'.'+ch+':1');await pg.waitForFunction(()=>window.film&&document.documentElement.dataset.ruleLayout==='ready');
    if(process.env.OPENING_ASSET_ROOT)legacyApk=await pg.evaluate(()=>window.PAPER_ANDROID===true&&BIBLE_DATA.readingFirstSpread==null);
    await pg.evaluate(()=>{for(let i=0;i<4;i++)film.tick(0);
      if(window.block.movingSheets===0){
        // There is a moving cover, not a fan: sample its swing rather than
        // waiting for the middle of an imaginary paper transfer.
        for(let ms=0;ms<V25Opening.DURATION*.35;ms+=8)film.tick(8);
        if(!document.querySelector('#stage').dataset.v25Opening||(window.lastStock?.layers.length||0))throw Error('expected cover only');
        return;
      }
      for(let i=0;i<600&&(window.lastCut??-1)<.50;i++)film.tick(8);
      if(Math.abs(lastCut-.5)>.012)throw Error('did not hold middle opening frame: '+lastCut);});
    if(code==='GEN'&&ch===1&&!legacyApk){
      const {from,to,totalSheets,movingSheets}=await pg.evaluate(()=>window.block);
      assert.deepEqual([from,to,totalSheets,movingSheets],[8,8,632,0],'opening the first spread only opens its cover');
      assert.equal(await pg.locator('.v25-riffle-leaf').count(),0);
    }else{
      const key='open-'+code+ch;result[key]=await pair(key,!mobile);
    }
    await pg.evaluate(()=>{window.dispatchEvent(new KeyboardEvent('keydown',{key:'Shift'}));});
    assert.equal(await pg.locator('.v25-opening-surface,.v25-block-rim,.v25-riffle-leaf').count(),0);
  }
  async function choose(code,ch){
    await pg.evaluate(([code,ch])=>{document.querySelector('#location-button').click();
      document.querySelector('#book-picker-opening [data-opening="page"]').click();
      document.querySelector('#book-picker-books').children[BIBLE_DATA.books.findIndex(b=>b.code===code)].click();
      [...document.querySelector('#book-picker-chapters').children].find(n=>n.textContent==='第 '+ch+' 章').click();},[code,ch]);
  }
  async function jump(code,ch,label,abort=false){
    const source=await stage.getAttribute('data-spread');await choose(code,ch);
    assert.equal(await stage.getAttribute('data-jump-state'),'running','real full-page directory must not bypass on touch');
    const advance=p=>pg.evaluate(target=>{for(let n=0;n<450&&window.lastCut<target;n++)film.tick(8);
      if(lastCut<target||lastCut>target+.05)throw Error('did not reach requested turn phase: '+lastCut);},p);
    const sequence=out&&['forward','reverse'].includes(label);
    if(sequence){await advance(.24);fs.writeFileSync(path.join(out,name+'-'+label+'-lift.png'),await snap());}
    await advance(.50);
    assert.equal(await stage.getAttribute('data-spread'),source,'before landing source is still authoritative');
    result[label]=await pair(label,false);
    if(abort){
      await pg.keyboard.press('Escape');await pg.evaluate(()=>{for(let n=0;n<90;n++)film.tick(16);});
      assert.equal(await stage.getAttribute('data-spread'),source);assert.equal(await stage.getAttribute('data-jump-state'),'cancelled');
    }else{
      if(sequence){await advance(.76);fs.writeFileSync(path.join(out,name+'-'+label+'-land.png'),await snap());}
      await pg.evaluate(()=>{for(let n=0;n<300&&document.querySelector('.v25-packet-view');n++)film.tick(16);});
      assert.equal(await stage.getAttribute('data-book'),code);assert.equal(await stage.getAttribute('data-jump-state'),'committed');
      assert.equal(await stage.getAttribute('data-spread'),await stage.getAttribute('data-jump-target'));
    }
    assert.equal(await pg.locator('.v25-packet-view').count(),0);
  }
  try{
    await open('GEN');await pg.goto('about:blank');await open('GEN',10);await pg.goto('about:blank');await open('REV');
    await jump('GEN',1,'reverse');await jump('REV',1,'forward');await jump('GEN',1,'cancel',true);
    await jump('REV',22,'near');const far=result.forward,thin=result['open-GEN10'],thick=result['open-REV1'];
    assert.equal(thin.sheets,legacyApk?8:4);assert.equal(thick.sheets,legacyApk?614:610);
    if(legacyApk)assert.equal(result['open-GEN1'].sheets,4);
    assert.ok(thick.sheets>thin.sheets+thick.total*.8);
    assert.ok(result.near.sheets<far.sheets/10);
    assert.equal(far.sheets,result.reverse.sheets);assert.equal(far.direction,1);assert.equal(result.reverse.direction,-1);
    await pg.emulateMedia({reducedMotion:'reduce'});await choose('GEN',1);
    assert.equal(await stage.getAttribute('data-book'),'GEN');assert.equal(await pg.locator('.v25-packet-view').count(),0);
    assert.deepEqual(errors,[]);console.log('PASS photographed separated turning leaves '+name,JSON.stringify(result));
    if(out)fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(result,null,2));
  }finally{await ctx.close();}
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{await run(b,true);await run(b,false);}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
