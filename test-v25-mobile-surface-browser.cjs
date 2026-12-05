'use strict';
// Compatibility fixture for the retired multi-leaf opening/packet renderer.
// It explicitly calls the retained legacy API; this is NOT evidence for the
// current website's front → indexed fore-edge → target spread presentation.
// Test actual compositor PNGs / a real-clock screencast, not hidden SVG boxes.
// OPENING_ASSET_ROOT may point to the reader extracted from the signed APK.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('playwright'),{PNG}=require('pngjs'),{shot,MOBILE_DURATION,PAPER_FLAT}=require('./v25/opening.js');
const root=path.resolve(process.env.OPENING_ASSET_ROOT||__dirname),out=process.env.OPENING_FRAMES;
const url='https://reader.test/index.html?v=index-25',types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.json':'application/json','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2','.ttf':'font/ttf','.gz':'application/octet-stream'};
async function fixture(b,width,height,dpr,mode){
  const ctx=await b.newContext({viewport:{width,height},deviceScaleFactor:dpr,isMobile:true,hasTouch:true,reducedMotion:'no-preference',serviceWorkers:'block'});
  await ctx.route('**/*',async r=>{
    const u=new URL(r.request().url()),p=decodeURIComponent(u.pathname);
    // Explicitly exercise the round-trip canvas fallback when the compositor module is unavailable.
    if(u.hostname!=='reader.test'||p==='/v25/opening-actors.js')return r.abort();
    if(p.startsWith('/android/'))return r.fulfill({contentType:'application/json',body:'{"state":"unchanged"}'});
    const f=path.resolve(root,'.'+p);
    if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});
    return r.fulfill({path:f,contentType:types[path.extname(f)]||'application/octet-stream'});
  });
  await ctx.addInitScript(mode=>{
    window.mode=mode;
    Object.defineProperty(window,'V25Opening',{configurable:true,set(api){
      Object.defineProperty(window,'V25Opening',{value:api});const real=api.play;
      api.play=opts=>{opts={...opts,foreedge:null};
        const q=window.probe={pose:opts.pose,painted:[],mode:window.mode},paint=opts.paintFace;
        opts.paintFace=(c,side,d,marks)=>{q.painted.push(side);return paint(c,side,d,marks);};
        const raf=window.requestAnimationFrame,caf=window.cancelAnimationFrame;
        if(q.mode==='manual'){
          // Mark intermediate *source impressions*, before deformation and
          // occlusion. The reading spread itself has no such bright pink ink.
          const leaf=opts.paintLeaf;q.between=[];
          opts.paintLeaf=(c,n,d)=>{
            leaf(c,n,d);q.between.push(n);
            const ctx=c.getContext('2d');ctx.save();ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle='#ff00d3';
            for(const x of [50,165,300,423])for(const y of [190,375])ctx.fillRect(x,y,9,9);ctx.restore();
          };
          // A coloured annotation drawn on each actual printed paper, NOT on the final screenshot.
          [0,1].forEach(side=>{const s=opts.book.querySelector((side?'#right':'#left')+'-paper svg');
            for(const [cx,cy,r,fill] of [[240,260,8,'#9c278a'],[120,215,6,'#16f549'],[360,215,6,'#16f549'],[10,30,4,side?'#144be9':'#08bec3'],[470,30,4,side?'#144be9':'#08bec3']]){
              const dot=document.createElementNS(s.namespaceURI,'circle');for(const [k,v] of Object.entries({cx,cy,r,fill}))dot.setAttribute(k,v);s.append(dot);}});
          let work,timestamp=0;
          const run=f=>{window.requestAnimationFrame=cb=>(work=cb,-1);window.cancelAnimationFrame=i=>{if(i===-1)work=null;else caf.call(window,i);};
            try{return f();}finally{window.requestAnimationFrame=raf;window.cancelAnimationFrame=caf;}};
          let boardEpoch;
          q.advance=(steps=1,ms=16)=>{for(let i=0;i<steps;i++){timestamp+=ms;const f=work;work=null;if(f)run(()=>f(timestamp));
            if(opts.stage.hasAttribute('data-v25-first-camera')){
              boardEpoch??=timestamp;
              for(const a of opts.stage.getAnimations({subtree:true}))if(a.id==='v25-first-board'&&a.playState!=='idle'){
                const t=timestamp-boardEpoch;a.pause();a.currentTime=t;
                if(a.onfinish&&t>=a.effect.getComputedTiming().endTime)run(()=>a.dispatchEvent(new Event('finish')));
              }
            }
          }};
          q.control=run(()=>real(opts));return q.control;
        }
        if(q.mode==='missing'){
          // Refuse ONLY allocation of the screen-shaped film context inside
          // play(). Do not break the baked cover, print textures or reader.
          q.denied=0;const gc=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,options){
            if(kind==='2d'&&options?.alpha===true&&Math.abs(this.width/this.height-opts.pose.w/opts.pose.h)<.003){
              q.denied++;return null;
            }return gc.apply(this,arguments);
          };
          try{return real(opts);}finally{HTMLCanvasElement.prototype.getContext=gc;}
        }
        const o=real(opts);if(q.mode==='real'&&o){
          q.started=performance.now();q.first=!opts.block.movingSheets;
          console.debug('film:start');
          // Block a real CPU frame; one busy turn may slow the film, NOT skip a phase.
          setTimeout(()=>{const start=performance.now();while(performance.now()-start<220){}},1139);
          const obs=new MutationObserver(()=>{if(opts.stage.dataset.v25Opening==='focus'&&q.focusAt===undefined)q.focusAt=performance.now();
            if(!o.active){q.ended=performance.now();console.debug('film:end');obs.disconnect();}});
          obs.observe(opts.stage,{attributes:true,attributeFilter:['data-v25-opening']});
        }
        return o;
      };
    }});
  },mode);
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  return {ctx,page,errors,ready:()=>page.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready',null,{timeout:90000})};
}
const getColor=(img,x,y)=>{const at=4*(Math.round(y)*img.width+Math.round(x));return img.data.subarray(at,at+3);};
function pixelWindow(img,box,fn){
  let yes=0,n=0;for(let y=Math.max(0,Math.ceil(box.y));y<Math.min(img.height,box.y+box.h);y++)
    for(let x=Math.max(0,Math.ceil(box.x));x<Math.min(img.width,box.x+box.w);x++){n++;if(fn(...getColor(img,x,y)))yes++;}
  assert.ok(n>=25,'sample inside captured screen');return yes/n;
}
const rect=(x,y,w,h)=>({x,y,w,h});
async function manual(b,width,height,dpr,pageSide){
  const {ctx,page,errors,ready}=await fixture(b,width,height,dpr,'manual');
  await page.emulateMedia({reducedMotion:'reduce'});await page.goto(url+'#JHN.3:16');await ready();
  assert.equal(await page.locator('.v25-opening-surface').count(),0);
  const saved=await page.evaluate(side=>{const d=BIBLE_DATA,s=document.querySelector('#stage'),start=+s.dataset.spread;
    const k='paper-bible-position-v1',p=JSON.parse(PAPER_READER_STORAGE.getItem(k));p.page=start+1-side;p.centerX=side?770:330;p.centerY=350;p.focus='custom';p.zoom=4;PAPER_READER_STORAGE.setItem(k,JSON.stringify(p));
    for(let n=start;n<start+2;n++){
      const f=d.pages[n],u=PaperTextSelection.indexFace(f,PaperPage.commands(f,n,d.books)).units.find(u=>u.group.startsWith('verse:'));
      PAPER_READER_STORAGE.setItem(['paper-bible-highlights-v1',d.books[f.b].code,n,f.start,f.end].join(':'),JSON.stringify([u.id]));
    }return start;},pageSide);
  await page.emulateMedia({reducedMotion:'no-preference'});await page.goto(url);await ready();
  const state=await page.evaluate(()=>{const s=document.querySelector('#stage'),r=s.getBoundingClientRect(),c=s.querySelector('.v25-opening-surface');
    return {pose:probe.pose,origin:[r.left,r.top],area:c.width*c.height,mode:s.dataset.v25Opening,vector:getComputedStyle(document.querySelector('#left-half')).transform,android:!!window.PAPER_ANDROID};});
  assert.equal(state.mode,'surface');assert.equal(state.vector,'none');assert.ok(state.area<=620000);
  if(process.env.OPENING_ASSET_ROOT)assert.ok(state.android);
  const [ox,oy]=state.origin,p=state.pose;
  const portrait=p.h>p.w;assert.equal(p.pageSide,pageSide,'saved visible lane, not stale selected page');
  let t=0;await page.evaluate(()=>probe.advance(3)); // both faces complete, start the one clock
  async function sample(target,label){
    if(target>t)await page.evaluate(([n,m])=>{probe.advance(n);if(m)probe.advance(1,m);},[Math.floor((target-t)/16),(target-t)%16]);t=target;
    const bytes=await page.screenshot({scale:'css'});if(out)fs.writeFileSync(path.join(out,width+'-'+label+'.png'),bytes);
    return PNG.sync.read(bytes);
  }
  const to=(f,x,y)=>[ox+f.x+f.scale*x,oy+f.y+f.scale*y];
  const closed=await sample(0,'closed'),f0=shot(0,p,true),[cx,cy]=to(f0,SPINE()+230,280);
  assert.ok(pixelWindow(closed,rect(cx-25,cy-14,50,30),(r,g,b)=>r<155&&g<125&&b<100)>.64,'closed cover is present');
  const [tx,ty]=to(f0,SPINE()+145,270);
  assert.ok(pixelWindow(closed,rect(tx,ty,210*f0.scale,116*f0.scale),(r,g,b)=>r>145&&g>111&&r-b>40)>.008,'title is visible on the closed cover');
  // Force one 650ms gap mid-flight: a dead frame must not throw the reader
  // straight to a nearly open or nearly zoomed spread.
  const leafTime=ms=>ms*1.7,focusTime=ms=>ms*1.87;
  const lifting=await sample(leafTime(480),'lifting');
  if(portrait){
    const visibleHeight=img=>{const bg=getColor(img,Math.round(ox+p.w*.08),Math.round(oy+p.h*.05));let rows=0;
      for(let y=Math.ceil(oy+p.h*.08);y<oy+p.h*.92;y++){let hits=0;for(let x=Math.ceil(ox+p.w*.08);x<ox+p.w*.92;x+=4){
        const c=getColor(img,x,y);if(Math.abs(c[0]-bg[0])+Math.abs(c[1]-bg[1])+Math.abs(c[2]-bg[2])>46)hits++;}
        if(hits>p.w/50)rows++;}return rows;};
    assert.ok(visibleHeight(lifting)>visibleHeight(closed)*1.08,'presented book grows while the cover still turns');
  }
  await page.evaluate(()=>probe.advance(1,650));t+=34;
  await sample(leafTime(640),'hinge');const density=[];
  const sides=portrait?[pageSide]:[0,1],framed=PAPER_FLAT,seamWidths=[];let measuredPageWidth=null;
  for(const target of [leafTime(1000),framed-leafTime(64),framed,framed+focusTime(64)]){
    const img=await sample(target,target===framed?(portrait?'single-page':'whole-spread'):target===leafTime(1000)?'lowering':target<framed?'arriving':'departing'),f=shot(target,p,true);
    if(target===leafTime(1000)){
      // It is physically correct for intermediate pages to cover the final
      // text here. Sample the presented film, not the final page's predicted
      // bounding boxes at the former (single slab) angle.
      const pink=pixelWindow(img,rect(ox,oy,p.w,p.h),(r,g,b)=>r>185&&g<55&&b>165);
      const pages=await page.evaluate(()=>[...new Set(probe.between)]);
      assert.ok(pink*p.w*p.h>=18&&pages.length>=2&&pages.length<=16,
        'the fan shows ink from real intermediate pages: '+JSON.stringify({pink,pages,width,height}));
      continue;
    }else{
      const positions=[120,360].map(xx=>{
        const a=pageSide?1:Math.cos(f.paperAngle*Math.PI/180),x=pageSide?480+xx:480+(xx-480)*a;
        const y=pageSide?215:215+(xx-480)*Math.sin(f.paperAngle*Math.PI/180)*.041,[px,py]=to(f,x,y),hits=[];
        for(let j=Math.max(0,Math.floor(py)-9);j<=Math.min(img.height-1,Math.ceil(py)+9);j++)for(let k=Math.max(0,Math.floor(px)-9);k<=Math.min(img.width-1,Math.ceil(px)+9);k++){
          const [r,g,b]=getColor(img,k,j);if(g>190&&r<90&&b<145)hits.push(k);}
        assert.ok(hits.length>=5,'missing printed motion marker');return hits.reduce((v,x)=>v+x,0)/hits.length;
      });
      seamWidths.push(+(positions[1]-positions[0]).toFixed(2));
      if(target!==framed)continue;
    }
    for(const side of sides)for(const xx of [115,355])for(const yy of [132,340,554]){
      const a=side?1:Math.cos(f.paperAngle*Math.PI/180),x=side?480+xx:480+(xx-480)*a;
      const y=side?yy:yy+(xx-480)*Math.sin(f.paperAngle*Math.PI/180)*.041;
      const [x0,y0]=to(f,x,y),w=122*f.scale*a,h=89*f.scale,v=rect(x0-w/2,y0-h/2,w,h);
      // In a 390px overview the entire page is only ~147px wide: real
      // sub-pixel strokes are grey. Both grey ink AND light stock must exist.
      const ink=pixelWindow(img,v,(r,g,b)=>r<207&&g<202&&b<192);
      const stock=pixelWindow(img,v,(r,g,b)=>r>240&&g>231&&b>188);
      density.push([+ink.toFixed(3),+stock.toFixed(3)]);
      assert.ok(ink>.012&&stock>.20,'actual page ink and paper present in '+JSON.stringify({target,side,xx,yy,ink,stock,v}));
    }
    if(target===framed){
      for(const side of sides){const [x,y]=to(f,side*480+240,260);assert.ok(pixelWindow(img,rect(x-3,y-3,7,7),(r,g,b)=>r>95&&g<106&&b>99)>.19,'annotation follows its printed face');}
      if(portrait){
        // Locate real coloured pixels, not the camera object's scale or a
        // hidden DOM rectangle. Different colours distinguish the target leaf.
        const [_,py]=to(f,pageSide*480,30),xs=[];
        for(let y=Math.round(py)-7;y<=Math.round(py)+7;y++)for(let x=Math.ceil(ox);x<ox+p.w;x++){
          const [r,g,b]=getColor(img,x,y);if(pageSide?r<65&&g<135&&b>175:r<55&&g>150&&b>155)xs.push(x);}
        const middle=ox+p.w/2,mean=a=>{assert.ok(a.length>3,'visible marker at physical page edge');return a.reduce((s,n)=>s+n,0)/a.length;};
        const l=mean(xs.filter(x=>x<middle)),r=mean(xs.filter(x=>x>=middle));
        measuredPageWidth=(r-l)*480/460;
        assert.ok(Math.abs(measuredPageWidth-p.w)<2&&Math.abs((r+l)/2-middle)<1.5,'entire target paper meets both screen edges: '+JSON.stringify({l,r,p}));
      }
      for(const side of sides)for(let y=28;y<660;y+=52)for(let x=20;x<451;x+=44){
        const [sx,sy]=to(f,x+480*side,y),size=Math.max(5,24*f.scale);
        const desk=pixelWindow(img,rect(sx,sy,size,size),(r,g,b)=>Math.abs(r-232)+Math.abs(g-225)+Math.abs(b-212)<=4);
        assert.ok(desk<.36,'desk-coloured hole in full spread');}
    }
  }
  assert.ok(seamWidths[1]-seamWidths[0]>.9&&seamWidths[2]-seamWidths[1]>.9,
    'presented paper must keep moving through the fully open frame, not restart after a hold: '+JSON.stringify(seamWidths));
  await sample(framed+focusTime(553),'approach');await sample(MOBILE_DURATION,'landing');await sample(MOBILE_DURATION+160,'reader');
  assert.deepEqual(await page.evaluate(()=>probe.painted),[0],'the flat right page must stay native; only the turning left face needs a texture');
  assert.equal(await page.locator('.v25-opening-surface').count(),0);assert.equal(await page.locator('.paper-ink-mark--saved').count(),2);
  const clean=()=>page.evaluate(()=>{const book=document.querySelector('#book');return !book.hasAttribute('data-v25-ink-camera')&&
    !book.style.getPropertyValue('--v25-ink-zoom')&&!book.style.getPropertyValue('--v25-ink-transform')&&
    !document.querySelector('#stage[data-v25-opening],.v25-opening-surface')&&book.querySelectorAll('.paper>svg[data-pdf]').length===2;});
  assert.ok(await clean(),'no stale motion camera, overlays or duplicate paper after normal cleanup');
  const last=await page.evaluate(()=>{const e=document.querySelector('#stage'),r=e.getBoundingClientRect(),b=document.querySelector('#left-paper>svg').getBoundingClientRect();
    return [Number(e.dataset.spread),b.x-r.x,b.y-r.y,b.width/480,JSON.parse(PAPER_READER_STORAGE.getItem('paper-bible-position-v1')).centerY];});
  assert.equal(last[0],saved);assert.ok(Math.abs(p.x-last[1])<1.5&&Math.abs(p.y-last[2])<1.5&&Math.abs(p.scale-last[3])<.004,'final frame aligns with selectable vector page: '+JSON.stringify({p,last}));
  assert.ok(Math.abs(last[4]-350)<1);assert.deepEqual(errors,[]);
  await page.reload();await ready();await page.evaluate(()=>probe.advance(27));await page.setViewportSize({width:740,height:399});
  await page.waitForFunction(()=>document.querySelector('#stage').clientWidth>700);
  await page.waitForFunction(()=>{const c=document.querySelector('.v25-opening-surface');return c&&c.width>c.height;});
  await page.touchscreen.tap(150,150);assert.ok(await clean(),'tap to skip releases the motion surface and camera');
  await page.reload();await ready();await page.locator('.v25-opening-surface').dispatchEvent('contextlost');assert.ok(await clean(),'context loss restores selectable vector paper');
  console.log('PASS presented ink, target leaf, continuous camera, saved column, rotate/skip and context loss',JSON.stringify({width,height,dpr,pageSide,measuredPageWidth,seamWidths,area:state.area,minInk:Math.min(...density.map(v=>v[0]))}));
  await ctx.close();
}
function SPINE(){return 480;}
async function firstRead(b){
  const {ctx,page,errors,ready}=await fixture(b,390,844,3,'manual');
  await page.goto(url);await ready();
  assert.equal(await page.locator('#stage').getAttribute('data-book'),'GEN');
  const m=await page.evaluate(()=>{
    const v=document.querySelector('.v25-first-film');if(!v)throw Error('missing first-read cover');
    probe.advance(4);const canvases=[...v.querySelectorAll('canvas')],ops={value:0};
    for(const c of canvases){
      const gc=c.getContext('2d');for(const name of ['drawImage','fillRect','clearRect','fillText','stroke','fill']){
        const original=gc[name];gc[name]=function(...args){ops.value++;return original.apply(this,args);};
      }
    }
    const transforms=new Set(),visible=new Set();for(let i=0;i<215;i++){
      probe.advance(1);transforms.add(canvases.map(c=>getComputedStyle(c).transform).join('/'));
      for(const [i,c] of canvases.entries())if(getComputedStyle(c).visibility==='visible'&&+getComputedStyle(c).opacity>.7)visible.add(i);
    }
    const focused=document.getElementById('stage').dataset.v25Opening;
    probe.advance(120);
    return {canvases:canvases.length,ops:ops.value,poses:transforms.size,visible:visible.size,focused,clean:!document.querySelector('.v25-first-film,[data-v25-ink-camera],[data-v25-first-film]'),
      faces:probe.painted,leaves:probe.between};
  });
  assert.deepEqual(m.faces,[0]);assert.deepEqual(m.leaves,[]);
  assert.ok(m.canvases===2&&m.poses>35&&m.visible===2&&m.ops===0&&m.focused==='focus'&&m.clean,JSON.stringify(m));
  assert.deepEqual(errors,[]);console.log('PASS fresh Genesis: two independent board faces, no drawing calls during the swing',JSON.stringify(m));await ctx.close();
}
async function firstClock(b){
  const {ctx,page,errors,ready}=await fixture(b,390,844,3,'real'),cdp=await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});await page.goto(url);await ready();
  await page.waitForFunction(()=>probe?.ended,null,{timeout:60000});
  const m=await page.evaluate(()=>({first:probe.first,coverMs:probe.focusAt-probe.started,filmMs:probe.ended-probe.started,
    active:document.querySelector('#stage').dataset.v25Opening||null}));
  // A late first rAF timestamp must never start an already partly-finished
  // flip. The compositor must show the full 1.30s physical board swing.
  assert.ok(m.first&&m.coverMs>=1270&&m.filmMs>=MOBILE_DURATION-38&&!m.active,JSON.stringify(m));
  assert.deepEqual(errors,[]);console.log('PASS cold real clock shows the complete first cover',JSON.stringify(m));await ctx.close();
}
async function realClock(b){
  const {ctx,page,errors,ready}=await fixture(b,480,1084,2,'real'),cdp=await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});let recording=false;
  page.on('console',m=>{if(m.text()==='film:start')recording=true;if(m.text()==='film:end')recording=false;});
  const frames=[],hashes=new Set(),folder=out&&path.join(out,'capture');
  if(folder)fs.mkdirSync(folder,{recursive:true});
  cdp.on('Page.screencastFrame',ev=>{cdp.send('Page.screencastFrameAck',{sessionId:ev.sessionId}).catch(()=>{});
    if(!recording)return;const bytes=Buffer.from(ev.data,'base64'),name=String(frames.length).padStart(4,'0')+'.jpg';
    frames.push({name,t:ev.metadata.timestamp});hashes.add(crypto.createHash('sha256').update(bytes).digest('hex'));
    if(folder)fs.writeFileSync(path.join(folder,name),bytes);
  });
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:78,maxWidth:480,maxHeight:1084,everyNthFrame:1});
  // Same narrative / spread as the missing tiles in the user's recording.
  await page.goto(url+'#2KI.9:14');await ready();await page.waitForFunction(()=>probe?.painted?.length===1&&!document.querySelector('.v25-opening-surface'),null,{timeout:60000});
  await cdp.send('Page.stopScreencast');assert.deepEqual(errors,[]);
  const diffs=frames.slice(1).map((f,i)=>(f.t-frames[i].t)*1000).sort((a,b)=>a-b);
  const result={frames:frames.length,distinct:hashes.size,p50ms:Math.round(diffs[Math.floor(diffs.length*.5)]),p95ms:Math.round(diffs[Math.floor(diffs.length*.95)]),maxGapMs:Math.round(Math.max(...diffs)),injectedBlockMs:220,emulatedCPU:4};
  console.log('REAL COMPOSITOR CAPTURE',JSON.stringify(result));
  if(folder)fs.writeFileSync(path.join(folder,'capture.json'),JSON.stringify({result,frames},null,2));
  assert.ok(hashes.size>=40,'insufficient distinct PRESENTED pictures in real-clock stress capture');await ctx.close();
}
(async()=>{
  if(out)fs.mkdirSync(out,{recursive:true});
  const b=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
  try{
    await firstRead(b);await firstClock(b);await manual(b,390,844,3,0);await manual(b,480,1084,2,1);await manual(b,812,420,2,0);await realClock(b);
    const {ctx,page,ready}=await fixture(b,390,844,3,'missing');await page.goto(url+'#JHN.3:16');await ready();
    assert.equal(await page.evaluate(()=>probe.denied),1,'screen-shaped opening canvas really failed');
    assert.equal(await page.locator('.v25-opening-surface,[data-v25-ink-camera]').count(),0);await page.locator('#right-paper>svg[data-pdf]').waitFor();
    await page.goto(url+'&curl=off');await ready();assert.equal(await page.locator('.v25-opening-surface').count(),0);
    await ctx.close();console.log('PASS unavailable canvas and explicit no-motion both preserve the reader');
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
