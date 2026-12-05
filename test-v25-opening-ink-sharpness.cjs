'use strict';
// Compatibility fixture for the retired multi-leaf opening/packet renderer.
// It explicitly calls the retained legacy API; this is NOT evidence for the
// current website's front → indexed fore-edge → target spread presentation.
// Compare actual, device-pixel Chromium screenshots with the same mounted
// selectable text at exactly the same projected pose. Neither an element's
// visibility nor the dimensions of its backing canvas prove legibility.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{PNG}=require('pngjs');
const root=path.resolve(process.env.OPENING_ASSET_ROOT||__dirname),out=process.env.OPENING_FRAMES;
const {shot,PAPER_FLAT,MOBILE_DURATION}=require(path.join(root,'v25/opening.js'));
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.json':'application/json','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2','.ttf':'font/ttf','.svg':'image/svg+xml'};
const live=process.argv[2],entry=(()=>{const u=new URL(live||'https://reader.test/index.html');return u.href;})(),site=new URL(entry).origin,W=390,H=844,DPR=3;
function measure(img,r){
  let total=0,ink=0,area=0,grad=0,dx2=0,black=0;
  for(let y=r.y+1;y<r.y+r.height-1;y++)for(let x=r.x+1;x<r.x+r.width-1;x++){
    const i=(y*img.width+x)*4,g=img.data[i+1],a=img.data[i+5],b=img.data[i+1+img.width*4];
    const d=Math.max(0,230-g);total++;ink+=d*d;if(d>32)area++;if(g<115)black++;
    const e=(g-a)**2+(g-b)**2;grad+=e;dx2+=Math.max(0,e-900);
  }
  // Normalize the squared derivative by ink energy. Mere global contrast
  // differences affect both equally. Blurred outlines lose high frequencies.
  return {edge:grad/ink,strong:dx2/ink,dark:black/total,ink:area/total};
}
// Crisp but unrelated words aren't a match. Allow fractional CSS placement
// (a few physical pixels) and measure normalized ink-pattern correlation.
function registered(a,b,r){
  let best=-1;
  for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){
    let sumA=0,sumB=0,aa=0,bb=0,ab=0,n=0;
    for(let y=r.y+5;y<r.y+r.height-5;y+=6)for(let x=r.x+5;x<r.x+r.width-5;x+=6){
      const g=230-a.data[(y*a.width+x)*4+1],h=230-b.data[((y+dy)*b.width+x+dx)*4+1];
      sumA+=g;sumB+=h;aa+=g*g;bb+=h*h;ab+=g*h;n++;
    }
    best=Math.max(best,(ab-sumA*sumB/n)/Math.sqrt((aa-sumA**2/n)*(bb-sumB**2/n)));
  }
  return best;
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{
  const c=await b.newContext({isMobile:true,hasTouch:true,viewport:{width:W,height:H},deviceScaleFactor:DPR,serviceWorkers:'block',reducedMotion:'reduce'});
  await c.route('**/*',async r=>{const u=new URL(r.request().url());if(r.request().method()!=='GET'||u.origin!==site)return r.abort();
    if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unchanged'}});
    const f=path.resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.abort();
    if(live)return r.continue(); // clean synthetic session; same-origin static GETs only
    return r.fulfill({path:f,contentType:types[path.extname(f)]||'application/octet-stream'});
  });
  await c.addInitScript(()=>{
    localStorage.setItem('paper:v25:first-guide:1','seen');
    Object.defineProperty(window,'V25Opening',{configurable:true,set(api){
      Object.defineProperty(window,'V25Opening',{value:api});const play=api.play;
      api.play=opts=>{opts={...opts,foreedge:null};
        const q=window.inkProbe={pose:opts.pose,faces:[],leaves:[]};
        const origRAF=requestAnimationFrame,origCAF=cancelAnimationFrame;let clock=0,frame;
        const isolate=fn=>{window.requestAnimationFrame=cb=>(frame=cb,-88);window.cancelAnimationFrame=id=>id===-88?(frame=null):origCAF.call(window,id);
          try{return fn();}finally{window.requestAnimationFrame=origRAF;window.cancelAnimationFrame=origCAF;}};
        for(const [name,log] of [['paintFace',q.faces],['paintLeaf',q.leaves]]){
          const orig=opts[name];opts[name]=(...args)=>{log.push(args[1]);return orig(...args);};
        }
        q.step=(ms=16)=>{clock+=ms;const x=frame;frame=null;if(x)isolate(()=>x(clock));
          if(opts.stage.hasAttribute('data-v25-first-camera'))for(const a of opts.stage.getAnimations({subtree:true})){
            if((a.id==='v25-first-board'||a.id.startsWith('v25-opening-actors-'))&&a.playState!=='idle'){
              a.pause();a.currentTime=clock;
              // Synchronous artificial ticks must also deliver the finish
              // event which a real document timeline sends between frames.
              if(a.onfinish&&clock>=a.effect.getComputedTiming().endTime)isolate(()=>a.dispatchEvent(new Event('finish')));
            }
          }
        };
        q.control=isolate(()=>play(opts));return q.control;
      };
    }});
  });
  const page=await c.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const ready=()=>page.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready',null,{timeout:90000});
  const first=process.env.FIRST_READ_SHARPNESS==='1';
  if(!first){await page.goto(entry+'#JHN.3:16');await ready();
    await page.evaluate(()=>{const k='paper-bible-position-v1',s=PAPER_READER_STORAGE,p=JSON.parse(s.getItem(k));
    Object.assign(p,{page:+document.getElementById('stage').dataset.spread+1,centerX:824,centerY:356,zoom:12,focus:'custom'});s.setItem(k,JSON.stringify(p));});
  }
  await page.emulateMedia({reducedMotion:'no-preference'});await page.goto(entry);await ready();
  const state=await page.evaluate(()=>{const s=document.querySelector('#stage'),r=s.getBoundingClientRect();return {p:inkProbe.pose,offset:[r.left,r.top],android:!!window.PAPER_ANDROID};});
  const {p,offset}=state;assert.ok((first?p.scale>0:p.scale>1.45)&&p.pageSide===1,'real first/restored reading lane: '+JSON.stringify(state));
  const times=[...(first?[1100]:[]),.76*PAPER_FLAT,.94*PAPER_FLAT,PAPER_FLAT,...[.27,.60,.87].map(n=>PAPER_FLAT+(MOBILE_DURATION-PAPER_FLAT)*n)].map(Math.round);
  const snaps=[];let previous=0;await page.evaluate(()=>{inkProbe.step(0);inkProbe.step(0);inkProbe.step(0);});
  if(out)fs.mkdirSync(out,{recursive:true});
  for(const t of times){
    await page.evaluate(d=>{for(;d>0;d-=16)inkProbe.step(Math.min(d,16));},t-previous);previous=t;
    assert.ok(await page.evaluate(()=>inkProbe.control.active),'shot is from a moving film, not after cleanup');
    let f=shot(t,p,true);
    if(first&&t===1100){
      // The first cover is still moving, and the startup seam correction
      // still applies. Compare identical actually presented paper coordinates.
      const r=await page.locator('#right-paper>svg').boundingBox(),s=r.width/480;
      assert.ok(Math.abs(s-f.scale)<.06,'seam follows the expected camera');
      f={...f,scale:s,x:r.x-offset[0]-s*480,y:r.y-offset[1]};
    }
    const buf=await page.screenshot({scale:'device'});
    snaps.push({t,f,buf});if(out)fs.writeFileSync(path.join(out,t+'-moving.png'),buf);
  }
  const paints=await page.evaluate(()=>{const q=inkProbe;q.control.finish();return {faces:q.faces,leaves:q.leaves};});
  assert.ok(paints.faces.length<=8&&paints.leaves.length<=16,'cache bounded: hundreds of film ticks must not repaint all page text');
  const samples=[];
  for(const {t,f,buf} of snaps){
    // Use the ORIGINAL inline SVG from the reader for the static reference.
    // Render at native layout zoom, not a transform-scaled screenshot.
    const paper=await page.evaluate(f=>{
      const book=document.getElementById('book');Object.assign(book.style,{zoom:String(f.scale),left:f.x/f.scale+'px',top:f.y/f.scale+'px',transform:'none'});
      const r=document.querySelector('#right-paper>svg').getBoundingClientRect();
      return {x:r.x,y:r.y,w:r.width,h:r.height};
    },f);
    assert.ok(Math.abs(paper.x-(offset[0]+f.x+480*f.scale))<2,'reference at same paper x');
    assert.ok(Math.abs(paper.y-(offset[1]+f.y))<2,'reference at same paper y');
    // Early on the free leaf may still cross the left edge of the stationary
    // right page: compare only its outer, exposed column at that instant.
    const ref=await page.screenshot({scale:'device'}),x=Math.ceil(DPR*Math.max(paper.x+(t===times[0]?260:38)*f.scale,W*.06)),
      y=Math.ceil(DPR*Math.max(paper.y+66*f.scale,H*.20)),
      right=Math.floor(DPR*Math.min(paper.x+440*f.scale,W*.94)),bottom=Math.floor(DPR*Math.min(paper.y+640*f.scale,H*.79));
    const r={x,y,width:right-x,height:bottom-y};assert.ok(r.width>180&&r.height>220,'sufficient printed text sample');
    const a=PNG.sync.read(buf),b=PNG.sync.read(ref),actual=measure(a,r),original=measure(b,r);
    const row={t,scale:+f.scale.toFixed(3),ratio:+(actual.edge/original.edge).toFixed(3),strong:+(actual.strong/original.strong).toFixed(3),
      correlation:+registered(a,b,r).toFixed(3),actual,original,r};
    if(out)fs.writeFileSync(path.join(out,t+'-reference.png'),ref);
    console.log('presented vs static',JSON.stringify(row));samples.push(row);
  }
  if(out)fs.writeFileSync(path.join(out,'opening-ink.json'),JSON.stringify({state,paints,samples},null,2));
  assert.ok(samples.every(s=>s.actual.ink>.025&&s.original.ink>.025),'sample must contain real printed letters');
  assert.ok(samples.every(s=>s.ratio>.76&&s.strong>.72&&s.correlation>.70),'the same letters must retain native edge definition before the paper lies flat and throughout the approach');
  assert.deepEqual(errors,[]);await c.close();
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
