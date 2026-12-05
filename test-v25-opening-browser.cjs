'use strict';
// Compatibility fixture for the retired multi-leaf opening/packet renderer.
// It explicitly calls the retained legacy API; this is NOT evidence for the
// current website's front → indexed fore-edge → target spread presentation.
// npm install playwright; npx playwright install chromium
// Optional: PLAYWRIGHT_MODULE, BROWSER_EXE, OPENING_FRAMES, OPENING_ASSET_ROOT (APK web tree), TEST_OFFLINE, or a V25 URL.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {shot,paperOutline,DURATION,MOBILE_DURATION,PAPER_FLAT}=require('./v25/opening.js');
// Lock the requested wall-clock cadence, not just the order of our samples.
const leafTime=ms=>ms*1.7,focusTime=ms=>ms*1.87;
assert.ok(Math.abs(DURATION-2567)<.01&&Math.abs(PAPER_FLAT-2340.9)<.01&&Math.abs(MOBILE_DURATION-4023.9)<.01,'desktop, fully open, and final mobile reading milestones');
const {transfer}=require('./book-material.js'),{riffle}=require('./v25/paper-block.js');
const boxPose={x:-1012.4,y:-220.2,scale:2.7,w:390,h:840};
const closed=shot(0,boxPose),lead=shot(leafTime(225),boxPose),end=shot(DURATION,boxPose);
assert.equal(closed.coverAngle,180);assert.equal(closed.paperAngle,180);assert.equal(closed.cuts,0);
assert.ok(lead.coverAngle<180);assert.equal(lead.paperAngle,180);
assert.equal(lead.scale,closed.scale);
assert.deepEqual([end.x,end.y,end.scale,end.coverAngle,end.paperAngle,end.bend,end.cuts],[-1012.4,-220.2,2.7,0,0,0,1]);
// A longer clock alone could hide the same fast swing after a longer pause.
// Check presented angular speed and a mid-travel pose, not just end times.
let fastestLid=0,fastestPaper=0;
for(let t=4;t<=PAPER_FLAT;t+=4){
  const a=shot(t-4,boxPose),b=shot(t,boxPose);
  fastestLid=Math.max(fastestLid,(a.coverAngle-b.coverAngle)/4);
  fastestPaper=Math.max(fastestPaper,(a.paperAngle-b.paperAngle)/4);
}
assert.ok(fastestLid>.22&&fastestLid<.235&&fastestPaper>.135&&fastestPaper<.143);
assert.ok(Math.abs(shot(leafTime(85+680/2),boxPose).coverAngle-90)<1e-7);
assert.ok(Math.abs(shot(leafTime(252+1125/2),boxPose).paperAngle-90)<1e-7);
assert.equal(paperOutline(0),'none');
assert.notEqual(paperOutline(.9),paperOutline(.9,true));
for(const sheets of [1,2,4,8,610]){
  const plan=transfer(0,sheets*2,1272);
  for(let t=0;t<=PAPER_FLAT;t+=4){
    const f=shot(t,boxPose),first=riffle(plan,1-f.paperAngle/180).layers[0];
    assert.ok(first.p<=f.coverOpen+1e-8,'the leading paper cannot pass through the cover');
  }
}
for(const [w,h] of [[320,590],[390,760],[844,330],[680,760],[960,780]])for(const pageSide of [0,1]){
  const p={...boxPose,w,h,left:-43,right:1024,pageSide};
  const wide=shot(0,p,true);
  if(h>w){
    const near=shot(leafTime(440),p,true),middle=shot(leafTime(890),p,true),flat=shot(PAPER_FLAT,p,true);
    assert.ok(near.coverAngle>0&&near.paperAngle>0&&wide.scale<near.scale&&near.scale<middle.scale&&middle.scale<flat.scale,'already moving closer as the cover and leaf turn');
    assert.equal(flat.paperAngle,0);assert.equal(flat.coverAngle,0);
    assert.ok(Math.abs(flat.x+480*pageSide*flat.scale)<1e-7&&Math.abs(flat.x+480*(pageSide+1)*flat.scale-w)<1e-7,'single sheet spans the portrait viewport exactly as it flattens');
    const fine=shot(PAPER_FLAT+focusTime(400),p,true);assert.ok(fine.scale>flat.scale&&fine.scale<p.scale,'continues to reading scale');
    let prev=wide;
    for(let t=8;t<MOBILE_DURATION;t+=8){
      const f=shot(t,p,true);assert.ok(f.scale+1e-8>=prev.scale);
      const printedX=s=>(w/2-s.x)/s.scale;
      assert.ok(Math.abs(printedX(f)-printedX(prev))<18,'continuous pan with no cut to the other side');
      prev=f;
    }
  }else{
    for(let t=0;t<=PAPER_FLAT;t+=17){
      const f=shot(t,p,true);
      const l=480+(p.left-480)*Math.max(0,Math.cos(f.coverAngle*Math.PI/180));
      assert.ok(f.x+l*f.scale>=0&&f.x+p.right*f.scale<=w&&f.y>=0&&f.y+704*f.scale<=h);
    }
    let last=wide.scale;
    for(let t=PAPER_FLAT;t<MOBILE_DURATION;t+=10){const f=shot(t,p,true);assert.ok(f.scale>=last&&f.coverAngle===0&&f.paperAngle===0);last=f.scale;}
  }
  const a=shot(PAPER_FLAT-1,p,true),b=shot(PAPER_FLAT,p,true),c=shot(PAPER_FLAT+1,p,true);
  const vin=Math.log(b.scale/a.scale),vout=Math.log(c.scale/b.scale);
  assert.ok(vin>.00005/1.87&&Math.abs(vout/vin-1)<.035,'positive matched zoom velocity at full opening: '+[vin,vout]);
  const center=f=>[(w/2-f.x)/f.scale,(h/2-f.y)/f.scale];for(let i=0;i<2;i++){
    assert.ok(Math.abs((center(c)[i]-center(b)[i])-(center(b)[i]-center(a)[i]))<.007,'pan velocity continuous at waypoint');}
  const e=shot(MOBILE_DURATION,p,true);assert.deepEqual([e.x,e.y,e.scale],[p.x,p.y,p.scale]);
}
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.json':'application/json','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2','.ttf':'font/ttf'};
const ready='#stage[data-spread]',opening='#stage[data-v25-opening]';
async function main(){
  let server,browser;
  try{
    let url=process.argv[2];
    const assetRoot=path.resolve(process.env.OPENING_ASSET_ROOT||__dirname);
    const offline=process.env.TEST_OFFLINE;
    if(offline)url=pathToFileURL(offline).href;
    if(!url){
      server=http.createServer((req,res)=>{
        const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
        if(process.env.OPENING_ASSET_ROOT&&/^\/android\/(?:status-bar\/(?:visible|hidden)|qap-refresh)$/.test(pathname)){
          res.writeHead(200,{'Content-Type':'application/json'}).end('{"state":"unchanged"}');return;
        }
        const file=path.resolve(assetRoot,'.'+pathname);
        if(!file.startsWith(assetRoot+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
        res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');
        fs.createReadStream(file).pipe(res);
      });
      await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
      url='http://127.0.0.1:'+server.address().port+'/index.html?v=index-25';
    }
    browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
    // The mobile film is verified from captured output pixels (including a
    // deliberately missed deadline) in test-v25-mobile-surface-browser.cjs.
    // Looking at bounding boxes of SVGs beneath it would test the wrong thing.
    for(const width of [1200]){
      const phone=width===390,height=840;
      const page=await browser.newPage({viewport:{width,height},hasTouch:phone,isMobile:phone,reducedMotion:'reduce',offline:!!offline});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      const withRef=new URL(url);withRef.hash='JHN.3:16';
      const waitReady=()=>page.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready',null,{timeout:90000});
      await page.goto(withRef.href);await waitReady();
      if(process.env.OPENING_ASSET_ROOT)assert.equal(await page.evaluate(()=>window.PAPER_ANDROID===true),true,'test actual Android assets, not web-only sources');
      assert.equal(await page.locator(opening).count(),0,'reduced motion starts at real spread');
      await page.addInitScript(()=>{
        // Do not replace a more specific synthetic clock if it was installed first.
        if(!Object.getOwnPropertyDescriptor(window,'V25Opening'))Object.defineProperty(window,'V25Opening',{configurable:true,set(api){
          Object.defineProperty(window,'V25Opening',{value:api,configurable:true});const play=api.play;
          api.play=o=>play({...o,foreedge:null});
        }});
        // Time the real (non-mocked) legacy animation separately from its visual samples.
        const frames=window.realOpeningFrames=[];
        function frame(t){
          const running=document.querySelector('#stage[data-v25-opening]');
          if(running)frames.push(t);
          if(running||!frames.length)requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });
      await page.emulateMedia({reducedMotion:'no-preference'});
      const cpuRate=phone?Number(process.env.OPENING_CPU_RATE)||1:1;
      const cdp=phone?await page.context().newCDPSession(page):null;
      if(cpuRate>1)await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpuRate});
      await page.reload();await waitReady();
      await page.waitForFunction(()=>{
        const v=getComputedStyle(document.querySelector('#left-half')).transform;if(v==='none')return false;
        const m=new DOMMatrixReadOnly(v),a=Math.acos(Math.max(-1,Math.min(1,m.m11)))*180/Math.PI;
        return a<160&&a>20;
      });
      await page.locator(opening).waitFor({state:'detached'});
      const playback=await page.evaluate(()=>{
        const v=realOpeningFrames,dt=v.slice(1).map((t,i)=>t-v[i]).sort((a,b)=>a-b);
        return {frames:v.length,p95:Math.round(dt[Math.floor(.95*dt.length)]),long:dt.filter(t=>t>50).length};
      });
      console.log(`TIMING ${width}px / ${cpuRate}x CPU: ${playback.frames} frames, p95 ${playback.p95} ms, ${playback.long} intervals >50 ms`);
      assert.ok(playback.frames>=5,'the opening paints intermediate real frames');
      if(cpuRate>1)await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
      const saved=await page.evaluate(()=>{
        const d=BIBLE_DATA,stage=document.querySelector('#stage'),spread=+stage.dataset.spread;
        for(let n=spread;n<=spread+1;n++){
          const p=d.pages[n],commands=PaperPage.commands(p,n,d.books).filter(c=>c.role!=='footer-rule');
          const unit=PaperTextSelection.indexFace(p,commands).units.find(u=>u.group.startsWith('verse:'));
          const k=['paper-bible-highlights-v1',d.books[p.b].code,n,p.start,p.end].join(':');
          PAPER_READER_STORAGE.setItem(k,JSON.stringify([unit.id]));
        }
        const position=JSON.parse(PAPER_READER_STORAGE.getItem('paper-bible-position-v1'));
        if(!position||position.ref!=='3:16')throw Error('deep link not restored');
        if(stage.dataset.paperPaint==='flat-touch'){
          // Also exercise a restored zoomed viewport rather than only page fit.
          position.zoom=4;position.centerX=770;position.centerY=350;position.focus='custom';
          PAPER_READER_STORAGE.setItem('paper-bible-position-v1',JSON.stringify(position));
        }
        return {page:position.page,ref:position.ref,spread};
      });
      await page.addInitScript(()=>{
        // Test-only clock for the opening RAF. Other reader, font and network
        // work proceeds normally. Probe real saved ink before the first shot.
        Object.defineProperty(window,'V25Opening',{configurable:true,set(api){
          Object.defineProperty(window,'V25Opening',{value:api,configurable:true});
          const play=api.play,raf=window.requestAnimationFrame,caf=window.cancelAnimationFrame;
          api.play=opts=>{opts={...opts,foreedge:null};
            const selectors=['#left-paper>svg','#right-paper>svg'];
            const svg=selectors.map(sel=>opts.book.querySelector(sel));
            const marks=svg.map(node=>node.querySelector('.paper-ink-mark--saved'));
            const annotation=svg.map(node=>{
              const dot=document.createElementNS(node.namespaceURI,'circle');
              dot.setAttribute('class','v25-test-dot');
              dot.setAttribute('cx',String(node.parentElement.id==='left-paper'?402:64));dot.setAttribute('cy','295');dot.setAttribute('r','7');dot.setAttribute('fill','#a44460');
              node.append(dot);return dot;
            });
            const frames=new Map(),tracks=new Set();let id=-1;
            const animate=Element.prototype.animate;
            const clockRAF=cb=>{frames.set(id,cb);return id--;},clockCAF=n=>{if(n<0)frames.delete(n);else caf.call(window,n);};
            function inClock(fn){
              window.requestAnimationFrame=clockRAF;window.cancelAnimationFrame=clockCAF;
              Element.prototype.animate=function(...args){
                const a=animate.apply(this,args);a.play=()=>{};tracks.add(a);return a;
              };
              try{return fn();}finally{
                Element.prototype.animate=animate;
                window.requestAnimationFrame=raf;window.cancelAnimationFrame=clockCAF;
              }
            }
            let clock=null;
            function present(t){clock=t;
              const entries=[...frames.values()];frames.clear();for(const cb of entries)inClock(()=>cb(t));
              for(const a of tracks)if(a.playState!=='idle')a.currentTime=Math.min(t,a.effect.getTiming().duration);
            }
            window.openingTest={svg,marks,annotation,selectors,present,tick(t){
              if(clock===null)present(0);
              while(clock<t)present(Math.min(clock+16,t));
            }};
            return inClock(()=>play(opts));
          };
        }});
      });
      await page.emulateMedia({reducedMotion:'no-preference'});
      await page.goto(url);await waitReady();
      assert.equal(await page.locator(opening).getAttribute('data-v25-opening'),phone?'layout':'transform');
      const framesDir=process.env.OPENING_FRAMES;
      const sample=async(t,label)=>{
        const state=await page.evaluate(t=>{
          const book=document.querySelector('#book'),stage=document.querySelector('#stage');
          const {svg,marks,annotation,selectors,tick}=openingTest;tick(t);
          const box=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};
          const degrees=e=>{const v=getComputedStyle(e).transform,m=new DOMMatrixReadOnly(v==='none'?undefined:v);return Math.acos(Math.max(-1,Math.min(1,m.m11)))*180/Math.PI;};
          return {cover:degrees(book.querySelector('.v25-front-binding')),
            angle:degrees(book.querySelector('#left-half')),
            fan:[...book.querySelectorAll('.v25-riffle-leaf')].filter(n=>getComputedStyle(n).visibility==='visible').map(degrees),
            pose:[stage.dataset.scale,stage.dataset.x,stage.dataset.y],
            spread:+stage.dataset.spread,unchanged:svg.every((s,i)=>s===book.querySelector(selectors[i])&&marks[i]===s.querySelector('.paper-ink-mark--saved')&&marks[i]&&s.contains(annotation[i])),
            alpha:getComputedStyle(book).opacity,rects:svg.map(box),ink:marks.map(box),annotation:annotation.map(box),
            stageBox:box(stage),coverBox:box(document.querySelector('.v25-front-binding')),backBox:box(document.querySelector('#reference-cover')),
            stock:svg.map(node=>node.querySelectorAll('rect.v25-stock-grain').length),
            paperCurve:getComputedStyle(svg[0].parentElement,'::before').clipPath,
            cutVisibility:[...document.querySelectorAll('.edge-index__leaf')].map(leaf=>getComputedStyle(leaf).visibility),
            arrow:getComputedStyle(svg[0].parentElement,'::after').display,
            grain:getComputedStyle(document.documentElement).getPropertyValue('--v25-binding-grain'),
            binding:getComputedStyle(document.querySelector('.v25-binding-title')).backgroundImage,
            guide:getComputedStyle(document.getElementById('paper-guide')).display,
            position:JSON.parse(PAPER_READER_STORAGE.getItem('paper-bible-position-v1'))};
        },t);
        if(framesDir){fs.mkdirSync(framesDir,{recursive:true});await page.screenshot({path:path.join(framesDir,`${width}-${label}.png`),style:'.v25-test-dot,#paper-guide{visibility:hidden!important}'});}
        assert.equal(state.alpha,'1');assert.ok(state.unchanged);assert.equal(state.spread,saved.spread);
        assert.equal(state.position.page,saved.page);assert.equal(state.position.ref,saved.ref);
        return state;
      };
      const start=await sample(0,'closed');
      assert.equal(start.angle,180);assert.equal(start.cover,180);
      assert.equal(start.guide,'none');assert.equal(start.arrow,'none');
      assert.deepEqual(start.cutVisibility,['hidden','hidden'],'closed book hides both printed cuts');
      const grainPattern=offline?/data:image\/webp;base64,/:/binding-goatskin\.webp/;
      assert.match(start.grain,grainPattern,'the grain is already decoded at the first frame');
      assert.match(start.binding,grainPattern,'the leather texture is painted on the moving binding');
      assert.equal(await page.locator('.pcz-intro').count(),0);
      const firstLift=await sample(leafTime(225),'cover-first');
      assert.ok(firstLift.cover<180);assert.equal(firstLift.angle,180);
      assert.deepEqual(firstLift.rects,start.rects,'the leaves wait while the cover lifts');
      assert.notDeepEqual(firstLift.coverBox,start.coverBox);
      assert.deepEqual(firstLift.cutVisibility,['hidden','hidden']);
      const following=await sample(leafTime(625),'paper-follows');
      assert.equal(following.angle,180,'the final printed page is still on the bed');
      assert.ok(following.fan.some(a=>a>2&&a<170),'leading paper lifts before the final page');
      const turn=await sample(leafTime(923),'opening');
      const airborne=turn.fan.filter(a=>a>1&&a<179);
      assert.ok(airborne.length>=2&&Math.max(...airborne)-Math.min(...airborne)>20,'separate leaves turn over together, at different angles');
      const landing=await sample(leafTime(1175),'almost-open');
      assert.ok(landing.angle<90&&landing.angle>1);
      assert.match(landing.paperCurve,/^path\(/);
      assert.deepEqual(landing.cutVisibility,['visible','visible']);
      assert.notDeepEqual(landing.rects[0],start.rects[0]);
      assert.notDeepEqual(landing.ink[0],start.ink[0]);
      assert.notDeepEqual(landing.annotation[0],start.annotation[0]);
      if(phone){
        const wide=await sample(PAPER_FLAT,'whole-spread');
        const [x,y,w,h]=wide.stageBox;
        for(const [bx,by,bw,bh] of [...wide.rects,wide.coverBox,wide.backBox]){
          assert.ok(bx>=x-1&&by>=y-1&&bx+bw<=x+w+1&&by+bh<=y+h+1,'full open paper and covers must fit the actual stage: '+JSON.stringify({bx,by,bw,bh,x,y,w,h}));
        }
        assert.deepEqual(wide.stock,[1,1]);assert.equal(wide.cover,0);assert.equal(wide.angle,0);
        const approach=await sample(PAPER_FLAT+focusTime(390),'approach');assert.ok(approach.rects[1][2]>wide.rects[1][2]);
      }
      const duration=phone?MOBILE_DURATION:DURATION;
      const last=await sample(duration,'last-frame'),rest=await sample(duration+17,'rest');
      assert.equal(last.angle,0);assert.equal(last.cover,0);assert.equal(last.paperCurve,'none');
      assert.deepEqual(last.cutVisibility,['visible','visible']);
      assert.equal(await page.locator(opening).count(),0);
      assert.equal(start.grain,rest.grain,'the opening did not swap the binding material');
      assert.deepEqual(last.pose,rest.pose);
      for(const [key,a] of Object.entries({rects:last.rects,ink:last.ink,annotation:last.annotation})){
        const delta=Math.max(...a.flatMap((row,i)=>row.map((v,j)=>Math.abs(v-rest[key][i][j]))));
        assert.ok(delta<.08,`handoff jumped ${key}: ${delta}px`);
      }
      await page.locator('#paper-guide').waitFor({state:'visible'});
      await page.reload();await waitReady();await page.locator(opening).waitFor();
      if(phone)await page.touchscreen.tap(width/2,height/2);else await page.mouse.click(width/2,height/2);
      assert.equal(await page.locator(opening).count(),0);
      assert.equal(await page.locator(ready).getAttribute('data-spread'),String(saved.spread));
      assert.equal(await page.locator('.paper-ink-mark--saved').count(),2);
      assert.equal(await page.locator('.text-selection-toolbar,.paper-ink-mark--focus').count(),0);
      const fanSelector='.v25-riffle-leaf,.v25-riffle-bed,.v25-riffle-live-back,.v25-block-rim';
      assert.equal(await page.locator(fanSelector).count(),0,'skip removes all transient paper');
      if(!phone){
        await page.reload();await waitReady();await page.locator(opening).waitFor();
        const cleanup=await page.evaluate(([sel,midpoint,overrun])=>{
          openingTest.tick(midpoint);
          const canvases=[...document.querySelectorAll('.v25-riffle-ink,.v25-riffle-live-back')];
          // A late frame must slow the fan, not instantly erase the whole shot.
          openingTest.present(overrun);
          const stillTurning=[...document.querySelectorAll('#stage[data-v25-opening] .v25-riffle-leaf')].some(n=>{
            const s=getComputedStyle(n);
            return s.visibility==='visible'&&s.transform!=='none'&&Math.abs(new DOMMatrixReadOnly(s.transform).m11)<.97;
          });
          Object.defineProperty(document,'hidden',{configurable:true,value:true});
          document.dispatchEvent(new Event('visibilitychange'));
          delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
          openingTest.tick(overrun+200);
          return {stillTurning,left:document.querySelectorAll(sel).length,open:!!document.querySelector('#stage[data-v25-opening]'),
            released:canvases.length>1&&canvases.every(c=>!c.isConnected&&c.width===0&&c.height===0)};
        },[fanSelector,leafTime(550),DURATION+900]);
        assert.deepEqual(cleanup,{stillTurning:true,left:0,open:false,released:true});
        assert.equal(await page.locator(ready).getAttribute('data-spread'),String(saved.spread),'resuming does not replace the reading position');
        await page.reload();await waitReady();await page.locator(opening).waitFor();
        await page.setViewportSize({width:900,height});
        await page.locator(opening).waitFor({state:'detached'});
        await page.locator('#stage').focus();await page.keyboard.press('ArrowRight');
        await page.waitForFunction(n=>+document.getElementById('stage').dataset.spread===n,saved.spread+2);
        await page.locator('.edge-index__group:not([hidden])').first().click();
        await page.locator('.edge-chapters:not([hidden])').waitFor({state:'visible'});
      }else{
        assert.ok(Math.abs(rest.position.centerY-350)<1,'restored vertical paper coordinate');
        const laneWidth=await page.evaluate(()=>{
          const s=document.querySelector('#stage'),n=+s.dataset.spread+1;
          const words=PaperPage.commands(BIBLE_DATA.pages[n],n,BIBLE_DATA.books).filter(c=>c.physicalInk&&!c.hideHatch&&['body','verse','heading','chapter'].includes(c.role)&&c.x+c.w/2>=240);
          return (Math.max(...words.map(c=>c.x+c.w))-Math.min(...words.map(c=>c.x)))*Number(s.dataset.scale)/s.clientWidth;
        });
        assert.ok(Math.abs(laneWidth-.84)<.005,'landing uses the printed width of the saved column');
        await page.reload();await waitReady();await page.evaluate(()=>{openingTest.tick(0);openingTest.tick(625);});
        await page.setViewportSize({width:742,height:400});
        await page.waitForFunction(()=>document.getElementById('stage').clientWidth>650);
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        assert.equal(await page.locator(opening).count(),1,'a mobile viewport change must not replay or cancel the opening');
        await page.evaluate(d=>{openingTest.tick(d);openingTest.tick(d+17);},MOBILE_DURATION);
        assert.equal(await page.locator(opening).count(),0,'rotated camera hands off');
      }
      assert.deepEqual(errors,[]);
      await page.close();
      console.log(`PASS ${width}px: live ink and page annotations, exact final camera, skip and reduced motion`);
    }
    if(!offline){
      const page=await browser.newPage();
      await page.route('**/binding-goatskin.webp?*',r=>r.abort());
      await page.goto(url);
      await page.locator(opening).waitFor({state:'attached'});
      assert.equal(await page.locator('html').evaluate(root=>root.style.getPropertyValue('--v25-binding-grain')),'');
      assert.match(await page.locator('.v25-binding-title').evaluate(n=>getComputedStyle(n).backgroundColor),/^rgb\(/);
      await page.locator(opening).waitFor({state:'detached'});
      await page.locator(ready).waitFor();
      await page.close();
      console.log('PASS the reader opens normally if the texture request fails');
    }
  }finally{await browser?.close();server?.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
