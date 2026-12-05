'use strict';
// Compatibility fixture for the retired multi-leaf opening/packet renderer.
// It explicitly calls the retained legacy API; this is NOT evidence for the
// current website's front → indexed fore-edge → target spread presentation.
// Fresh guest, the actual web boot and actual presented pixels. Hold only
// the opening's private RAF so its cover/flat/reading frames are repeatable.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),{PNG}=require('pngjs');
const local='https://testament.test/',base=process.argv[2]||local,out=process.env.TESTAMENT_FRAMES;
const mime={'.html':'text/html','.js':'application/javascript','.json':'application/json','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml'};
const near=(a,b,e=.01)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
function watchFilm(){
  Object.defineProperty(window,'V25Opening',{configurable:true,set(api){
    Object.defineProperty(window,'V25Opening',{value:api,configurable:true,writable:true});
    const play=api.play;api.play=opts=>{opts={...opts,foreedge:null};
      const q=window.testFilm={block:opts.block,pose:opts.pose,intermediate:[],air:0,activeFrames:0,flat:api.PAPER_FLAT};
      const B=window.V25PaperBlock,sample=B.riffle;B.riffle=function(...args){const f=sample(...args);
        q.air=Math.max(q.air,f.layers.filter(l=>l.p>0&&l.p<1).length);return f;};
      const leaf=opts.paintLeaf;if(leaf)opts.paintLeaf=function(canvas,page,...rest){q.intermediate.push(page);return leaf(canvas,page,...rest);};
      const native=window.requestAnimationFrame,cancel=window.cancelAnimationFrame,queue=new Map();let id=0,now=0;
      function onClock(fn){window.requestAnimationFrame=cb=>(queue.set(--id,cb),id);
        window.cancelAnimationFrame=n=>n<0?queue.delete(n):cancel.call(window,n);
        try{return fn();}finally{window.requestAnimationFrame=native;window.cancelAnimationFrame=cancel;}}
      const ctrl=onClock(()=>play(opts));q.started=!!ctrl?.active;
      function frame(t){const a=[...queue.values()];queue.clear();onClock(()=>a.forEach(cb=>cb(t)));
        for(const anim of opts.stage.getAnimations({subtree:true})){
          if(anim.playState==='idle'||!(anim.id==='v25-first-board'||anim.id.startsWith('v25-opening-actors-')))continue;
          anim.pause();anim.currentTime=t;
          if(anim.onfinish&&t>=anim.effect.getComputedTiming().endTime)onClock(()=>anim.dispatchEvent(new Event('finish')));
        }if(ctrl?.active)q.activeFrames++;}
      for(let i=0;i<4;i++)frame(0);
      q.to=t=>{while(now<t){now=Math.min(now+16,t);frame(now);}};
      q.end=()=>q.to(Math.max(api.MOBILE_DURATION,api.DURATION)+320);
      return ctrl;
    };
  }});
}
async function state(pg){
  return pg.evaluate(()=>{
    const d=document.querySelector('#stage').dataset,b=window.testFilm||{},s=JSON.parse(PAPER_READER_STORAGE.getItem('paper-bible-position-v1')||'null');
    return {spread:+d.spread,code:d.book,indices:['left','right'].map(side=>+document.querySelector('#'+side+'-paper>svg[data-pdf]').dataset.pdf),
      leftText:document.querySelector('#left-paper svg').textContent.replace(/\s+/g,''),init:window.PAPER_INITIAL_REF||null,saved:s,
      id:document.querySelector('#reading-history .rh-item[data-current]')?.dataset.id,prev:document.getElementById('prev').disabled,
      block:b.block,air:b.air,intermediate:b.intermediate,started:b.started,activeFrames:b.activeFrames,opening:d.v25Opening};
  });
}
function proof(name,buf){if(out){fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,name+'.png'),buf);}return PNG.sync.read(buf);}
function changed(a,b){
  const A=PNG.sync.read(a),B=PNG.sync.read(b);assert.deepEqual([A.width,A.height],[B.width,B.height]);
  let n=0;for(let i=0;i<A.data.length;i+=4)if(Math.abs(A.data[i]-B.data[i])+Math.abs(A.data[i+1]-B.data[i+1])+Math.abs(A.data[i+2]-B.data[i+2])>45)n++;
  return n;
}
async function staticTitle(pg,title,name){
  await pg.evaluate(async()=>{
    // The cold start has already been verified. For a photograph of the
    // actual paper, dismiss the guest guide with its own action, then fit.
    document.querySelector('#paper-guide:not([hidden]) [data-act=skip]')?.click();
    document.getElementById('fit-book').click();
    await document.fonts.ready;
  });
  const glyph=pg.locator('#left-paper>svg text').filter({hasText:title});assert.equal(await glyph.count(),1);
  const presented=()=>pg.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  // The camera/resize observer, font pass and page render can run after the
  // boot's ready flag, especially when snapshots are not written to disk.
  await glyph.evaluate(async e=>{
    let previous='',stable=0;
    for(let frame=0;frame<90&&stable<3;frame++){
      await new Promise(requestAnimationFrame);
      // render() may replace the SVG in a valid warm start: look up the live
      // title each time, not the node that happened to exist at boot.
      const t=document.querySelector('#left-paper>svg [data-v25-title-leaf]'),b=t?.getBoundingClientRect();
      const signature=b&&[b.x,b.y,b.width,b.height].map(n=>n.toFixed(2)).join(',');
      if(b&&b.width>20&&b.height>5&&b.left>=0&&b.top>=0&&b.right<=innerWidth&&b.bottom<=innerHeight&&signature===previous)stable++;else stable=0;
      previous=signature;
    }
    if(stable<3)throw Error('the actual title never settled inside the reading viewport');
  });
  await presented();
  const box=await glyph.boundingBox();assert.ok(box&&box.width>22&&box.height>6);
  const x=Math.max(0,Math.floor(box.x)-1),y=Math.max(0,Math.floor(box.y)-1),clip={x,y,width:Math.min(Math.ceil(box.x+box.width)+1,pg.viewportSize().width)-x,height:Math.min(Math.ceil(box.y+box.height)+1,pg.viewportSize().height)-y};
  const a=proof(name+'-screen',await pg.screenshot({scale:'css',clip}));
  // A scoped rule also covers replacement of that same title node, without
  // hiding the underlying paper or any other text. Verify visible → blank
  // → visible at the SAME coordinates and allow a real paint after each edit.
  const style=await pg.addStyleTag({content:'#left-paper>svg [data-v25-title-leaf]{visibility:hidden!important}'});
  let flat;try{await presented();flat=PNG.sync.read(await pg.screenshot({scale:'css',clip}));}finally{await style.evaluate(n=>n.remove());}
  await presented();const shown=PNG.sync.read(await pg.screenshot({scale:'css',clip}));
  let ink=0;for(let i=0;i<a.data.length;i+=4)if([a,shown].every(s=>flat.data[i]-s.data[i]>28&&flat.data[i+1]-s.data[i+1]>28))ink++;
  assert.ok(ink>35,'hiding/restoring only '+title+' did not change its visible ink: '+ink);return ink;
}
async function run(browser,touch){
  const name=touch?'touch-landscape':'desktop',ctx=await browser.newContext({viewport:touch?{width:844,height:420}:{width:1200,height:840},
    hasTouch:touch,isMobile:touch,deviceScaleFactor:1,reducedMotion:'no-preference',serviceWorkers:'block'});
  try{
    if(!process.argv[2])await ctx.route('**/*',r=>{
      const u=new URL(r.request().url()),file=path.resolve(__dirname,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
      if(u.origin!==new URL(local).origin||!file.startsWith(__dirname+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.abort();
      return r.fulfill({path:file,contentType:mime[path.extname(file)]||'application/octet-stream'});
    });
    await ctx.addInitScript(watchFilm);const pg=await ctx.newPage(),errors=[];pg.on('pageerror',e=>errors.push(e.message));
    const open=async q=>{await pg.goto('about:blank');const target=new URL(q||'',base);await pg.goto(target.href,{waitUntil:'domcontentloaded'});
      await pg.locator('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:90000});};
    const snap=s=>pg.screenshot({scale:'css',path:out?path.join(out,name+'-'+s+'.png'):undefined});
    if(out)fs.mkdirSync(out,{recursive:true});
    await open('');let s=await state(pg);
    assert.equal(s.code,'GEN');assert.equal(s.saved.ref,'1:1');assert.deepEqual(s.indices,[8,9]);
    assert.equal(s.block.movingSheets,0,'first opening must not flip four pre-Genesis blank sheets');assert.ok(s.started);
    const ref=await pg.evaluate(()=>[V25OriginalData.lookup('GEN','1:1'),V25OriginalData.lookup('MAT','1:1'),V25OriginalData.lookup('JHN','3:16')]);
    assert.deepEqual(ref.slice(0,2),[9,953],'do not renumber the original PDF');
    const closed=await snap('closed');await pg.evaluate(()=>testFilm.to(testFilm.flat*.36));assert.ok((await state(pg)).opening);const lifting=await snap('board-lifting');
    await pg.evaluate(()=>testFilm.to(testFilm.flat));const flat=await snap('open-book');
    assert.ok(changed(closed,lifting)>800&&changed(lifting,flat)>800,'cover opens visibly even though no paper flies');
    if(touch){
      // The left-hand title is genuinely on the viewport canvas BEFORE the
      // live SVG is uncovered, in a landscape frame containing both pages.
      const clip=await pg.evaluate(()=>{
        const el=[...document.querySelectorAll('#left-paper>svg text')].find(n=>n.textContent==='旧约全书'),b=el.getBBox(),r=document.querySelector('#stage').getBoundingClientRect();
        const f=V25Opening.shot(testFilm.flat,testFilm.pose,true);
        return {x:Math.floor(r.x+f.x+b.x*f.scale),y:Math.floor(r.y+f.y+b.y*f.scale),width:Math.ceil(b.width*f.scale),height:Math.ceil(b.height*f.scale)};
      });
      assert.ok((await state(pg)).opening,'photo must be taken before the reader handoff');
      const pixels=proof(name+'-title-on-opening-canvas',await pg.screenshot({scale:'css',clip}));
      let ink=0;for(let i=0;i<pixels.data.length;i+=4)if(pixels.data[i]<175&&pixels.data[i+1]<170)ink++;
      assert.ok(ink>35,'the actual opening canvas is blank instead of showing the title: '+ink);
    }
    await pg.evaluate(()=>testFilm.end());s=await state(pg);
    assert.ok(!s.opening&&s.activeFrames>20);assert.equal(s.air,0);assert.deepEqual(s.intermediate,[]);assert.equal(s.saved.page,9);
    const oldInk=await staticTitle(pg,'旧约全书',name+'-OT');
    assert.ok((await state(pg)).prev,'previous control disabled on first selectable spread');
    await pg.locator('#stage').focus();await pg.keyboard.press('ArrowLeft');
    await pg.evaluate(()=>document.getElementById('prev').click());assert.equal((await state(pg)).spread,8);
    if(touch){
      const [x,y]=await pg.locator('#stage').evaluate(el=>{const d=el.dataset,r=el.getBoundingClientRect();return [r.x+(+d.x)+12*(+d.scale),r.y+(+d.y)+350*(+d.scale)];});
      const cd=await ctx.newCDPSession(pg);
      for(const [type,dx] of [['touchStart',0],['touchMove',40],['touchMove',100],['touchEnd',0]])
        await cd.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:x+dx,y}]});
      await pg.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const atEdge=await state(pg);assert.deepEqual(atEdge.indices,[8,9]);assert.ok(atEdge.prev);
      assert.equal(await pg.locator('#book.curl-active').count(),0,'a reverse swipe cannot pick up excluded leaves');
    }
    await pg.emulateMedia({reducedMotion:'reduce'});await pg.evaluate(()=>document.getElementById('next').click());
    assert.equal((await state(pg)).spread,10);await pg.evaluate(()=>document.getElementById('prev').click());assert.equal((await state(pg)).spread,8);
    await open('#MAT.1:1');s=await state(pg);
    assert.ok(!s.started&&!s.opening);assert.equal(s.code,'MAT');assert.equal(s.saved.ref,'1:1');assert.deepEqual(s.indices,[952,953]);
    const newInk=await staticTitle(pg,'新约全书',name+'-NT');
    // Exact deep links beat a saved bookmark. A later visit WITHOUT a deep
    // link must restore the user's existing book, precise verse and camera.
    await open('#JHN.3:16');s=await state(pg);assert.equal(s.code,'JHN');assert.equal(s.saved.page,ref[2]);assert.equal(s.saved.ref,'3:16');
    await pg.evaluate(()=>{for(let i=0;i<2;i++)document.getElementById('zoom-in').click();});const saved=await state(pg);
    await open('');s=await state(pg);assert.equal(s.code,'JHN');assert.equal(s.saved.page,saved.saved.page);assert.equal(s.saved.ref,'3:16');
    assert.equal(s.id,saved.id);near(s.saved.zoom,saved.saved.zoom);near(s.saved.centerX,saved.saved.centerX,.1);near(s.saved.centerY,saved.saved.centerY,.1);
    if(!touch){
      // A real chapter jump makes a second history row; returning through
      // the old one restores its identity, not the new first-read default.
      await pg.evaluate(()=>{
        document.getElementById('location-button').click();
        document.querySelector('#book-picker-opening [data-opening=page]').click();
        document.getElementById('book-picker-books').children[BIBLE_DATA.books.findIndex(b=>b.code==='MAT')].click();
        [...document.querySelector('#book-picker-chapters').children].find(n=>n.textContent==='第 1 章').click();
      });
      assert.equal((await state(pg)).code,'MAT');
      await pg.locator('.rh-chip[data-id="'+saved.id+'"]').evaluate(n=>n.click());
      s=await state(pg);assert.equal(s.code,'JHN');assert.equal(s.saved.ref,'3:16');assert.equal(s.id,saved.id);
      await open('?pdf=3');s=await state(pg);assert.deepEqual(s.indices,[8,9]);assert.ok(s.prev);assert.equal(s.saved.ref,'1:1');
      await open('?pdf=953');s=await state(pg);assert.deepEqual(s.indices,[952,953]);
      await open('#0');s=await state(pg);assert.deepEqual(s.indices,[8,9]);assert.equal(s.saved.ref,'1:1');
      // Only an obsolete bookmark in the removed prefix receives the first-read fallback.
      await pg.evaluate(()=>{const key='paper-bible-position-v1',p=JSON.parse(PAPER_READER_STORAGE.getItem(key));
        Object.assign(p,{spread:2,page:3,ref:'',bookName:'',zoom:2.5,centerX:4,centerY:4});PAPER_READER_STORAGE.setItem(key,JSON.stringify(p));});
      await open('');s=await state(pg);assert.deepEqual(s.indices,[8,9]);assert.equal(s.saved.page,9);assert.equal(s.saved.ref,'1:1');
    }
    assert.deepEqual(errors,[]);console.log('PASS '+name+' fresh cover→GEN 1:1, zero flying paper, visible OT/NT ink '+oldInk+'/'+newInk+', PDF coordinates and saved book/verse');
  }finally{await ctx.close();}
}
(async()=>{const b=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});try{await run(b,false);await run(b,true);}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
