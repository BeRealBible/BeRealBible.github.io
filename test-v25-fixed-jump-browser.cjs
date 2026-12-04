'use strict';
// Test the real reader transaction. Pause ONLY the small edge's native
// animation for photographs; the selectable text and its stage are untouched.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{PNG}=require('pngjs');
const root=path.resolve(process.env.OPENING_ASSET_ROOT||__dirname),live=process.argv[2],entry=live||'https://reader.test/index.html',site=new URL(entry).origin;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json','.webp':'image/webp','.svg':'image/svg+xml'};
function probes(){
  localStorage.setItem('paper:v25:first-guide:1','seen');
  const q=window.edgeProbe={paint:0,commits:0,cancels:0,tracks:[]};
  const wrap=(k,f)=>Object.defineProperty(window,k,{configurable:true,set(v){Object.defineProperty(window,k,{configurable:true,writable:true,value:f(v)});}});
  wrap('mountVerseFinder',f=>o=>{q.navigate=o.navigate;return f(o);});
  wrap('V25PacketJump',api=>({...api,create(stage,args){
    const opt={...args};for(const k of ['paint','paintLeaf'])opt[k]=(...a)=>{q.paint++;return args[k](...a);};
    const ctrl=api.create(stage,opt);return {...ctrl,start(o){return ctrl.start({...o,onFinish(){q.commits++;o.onFinish();},onCancel(){q.cancels++;o.onCancel();}});}};
  }}));
  const anim=Element.prototype.animate;Element.prototype.animate=function(keys,opts){
    const a=anim.call(this,keys,opts);if(this.matches('.v25-jump-edge')){a.pause();a.currentTime=opts.duration*.55;q.tracks.push(a);}return a;
  };
}
function photograph(buf){
  const p=PNG.sync.read(buf);let ink=0;for(let i=0;i<p.data.length;i+=4)if(p.data[i+1]<160)ink++;
  assert.ok(ink>200,'crop actually contains printed writing');return p.data;
}
function sameInk(a,b){
  // A new composited edge can change the rounding of the cream substrate's
  // nearly white gradient by one level. Compare every actual dark glyph pixel.
  if(a.length!==b.length)return false;
  for(let i=0;i<a.length;i+=4){
    const tolerance=Math.min(a[i+1],b[i+1])<140?0:2;
    if(Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))>tolerance)return false;
  }
  return true;
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{
  const ctx=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:390,height:844},deviceScaleFactor:2.5,reducedMotion:'reduce',serviceWorkers:'block'});
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==site||r.request().method()!=='GET')return r.abort();if(live)return r.continue();
    if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unchanged'}});
    const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
    if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.abort();
    return r.fulfill({path:f,contentType:types[path.extname(f)]||'application/octet-stream'});});
  await ctx.addInitScript(probes);const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(entry+'#GEN.3:6');await p.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready');
  await p.evaluate(()=>{const s=document.getElementById('stage');PaperImmersion.hideChrome();
    dispatchEvent(new CustomEvent('v25-paper-zoom',{detail:{factor:1.8/Number(s.dataset.scale),x:190,y:330}}));});
  await p.emulateMedia({reducedMotion:'no-preference'});
  const start=(code,ref)=>p.evaluate(([bookCode,ref])=>{const n=V25OriginalData.lookup(bookCode,ref);edgeProbe.navigate(n,{bookCode,ref});return n;},[code,ref]);
  let shot=0;const snap=async()=>{const buf=await p.screenshot({clip:{x:86,y:260,width:218,height:200},scale:'device'});
    if(process.env.EDGE_FRAMES){fs.mkdirSync(process.env.EDGE_FRAMES,{recursive:true});fs.writeFileSync(path.join(process.env.EDGE_FRAMES,++shot+'.png'),buf);}
    return photograph(buf);};
  const status=()=>p.evaluate(()=>{const b=document.getElementById('book'),s=document.getElementById('stage'),edge=s.querySelector('.v25-jump-edge'),r=edge?.getBoundingClientRect();
    return {code:s.dataset.book,spread:+s.dataset.spread,state:s.dataset.jumpState,side:edge?.dataset.side||null,width:r?.width||0,area:(r?.width||0)*(r?.height||0),
      commits:edgeProbe.commits,cancels:edgeProbe.cancels,paint:edgeProbe.paint,fullscreen:!!s.querySelector('.v25-packet-view'),camera:b.hasAttribute('data-v25-ink-camera'),
      activeBookAnimations:b.getAnimations().length,connected:edgeProbe.source?.isConnected};});
  const endStep=()=>p.evaluate(()=>edgeProbe.tracks.at(-1).finish());
  await p.evaluate(()=>{edgeProbe.source=document.querySelector('#right-paper>svg');});
  const original=await snap();await start('JHN','3:16');const lift=await status();
  assert.ok(lift.code==='GEN'&&lift.side==='right'&&lift.commits===0&&lift.paint===0&&lift.width<=22&&lift.area<3700&&lift.connected&&!lift.fullscreen&&!lift.camera&&!lift.activeBookAnimations,JSON.stringify(lift));
  assert.ok(sameInk(original,await snap()),'lifting the cue must not move or blur the ink in the reading column');
  await p.keyboard.press('Escape');const back=await status();assert.ok(back.connected&&back.state==='cancelled'&&back.code==='GEN'&&back.cancels===1&&!back.side&&!back.commits,JSON.stringify(back));
  const n=await start('JHN','3:16');await endStep();await p.waitForFunction(()=>document.getElementById('stage').dataset.book==='JHN');
  const target=await status();assert.ok(target.commits===1&&target.paint===0&&target.spread===(n&~1)&&target.side==='right'&&!target.camera&&!target.activeBookAnimations,JSON.stringify(target));
  assert.ok(await p.locator('#stage text[data-role=body][data-ref="3:16"]').count()>0,'landed on actual John 3:16');
  const printed=await snap();await endStep();await p.waitForFunction(()=>!document.querySelector('.v25-jump-edge'));
  assert.ok(sameInk(printed,await snap()),'as the edge settles, the destination print must already be the final ink pixels');
  // Reverse, pointer-skip and a reduced-motion change each commit exactly once.
  await start('GEN','6:2');assert.equal((await status()).side,'left');await p.touchscreen.tap(190,400);
  const skipped=await status();assert.ok(skipped.commits===2&&skipped.code==='GEN'&&!skipped.side,JSON.stringify(skipped));
  await start('JHN','5:2');await p.emulateMedia({reducedMotion:'reduce'});await p.waitForFunction(()=>!document.querySelector('.v25-jump-edge'));
  const reduce=await status();assert.ok(reduce.commits===3&&reduce.code==='JHN'&&!reduce.paint,JSON.stringify(reduce));
  await p.emulateMedia({reducedMotion:'no-preference'});await start('GEN','6:2');await start('EXO','3:13');
  assert.equal((await status()).code,'JHN','a superseded request never lands');
  await endStep();await p.waitForFunction(()=>document.getElementById('stage').dataset.book==='EXO');
  await endStep();await p.waitForFunction(()=>!document.querySelector('.v25-jump-edge'));
  const latest=await status();assert.ok(latest.commits===4&&latest.cancels===2&&!latest.paint&&!latest.fullscreen&&!latest.camera,JSON.stringify(latest));
  // A WebView without native animation must still deliver an ordinary reading
  // page, with no waiting timer, stuck overlay or separate thumbnail.
  await p.evaluate(()=>{Element.prototype.animate=undefined;});await start('JHN','3:16');
  const plain=await status();assert.ok(plain.code==='JHN'&&plain.commits===5&&!plain.side&&!plain.paint,JSON.stringify(plain));
  assert.deepEqual(errors,[]);console.log('PASS fixed touch directory: original ink pixel-identical on both sides; 0 painted faces, one directional margin cue, cancel/replace/forward/reverse/skip/reduce/no-WAAPI',JSON.stringify({area:lift.area,commits:plain.commits}));await ctx.close();
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
