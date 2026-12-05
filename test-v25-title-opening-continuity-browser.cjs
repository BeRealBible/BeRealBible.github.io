'use strict';
// Compatibility fixture for the retired multi-leaf opening/packet renderer.
// It explicitly calls the retained legacy API; this is NOT evidence for the
// current website's front → indexed fore-edge → target spread presentation.
// Photograph the presented scene (not SVG fill attributes). Hold only the
// opening's private RAF; Chrome still paints and composites every photograph.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),{PNG}=require('pngjs');
const root=path.resolve(process.env.TITLE_ASSET_ROOT||__dirname),out=process.env.TITLE_CONTINUITY_FRAMES;
const origin='https://title-paper.test',base=process.argv[2]||origin+'/',mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.webp':'image/webp','.svg':'image/svg+xml'};
function clock(){
  Object.defineProperty(window,'V25Opening',{configurable:true,set(api){
    Object.defineProperty(window,'V25Opening',{configurable:true,writable:true,value:api});
    const original=api.play;api.play=function(o){o={...o,foreedge:null};
      const q=new Map(),raf=requestAnimationFrame,caf=cancelAnimationFrame;let last=0,id=0;
      function owned(fn){window.requestAnimationFrame=cb=>(q.set(--id,cb),id);
        window.cancelAnimationFrame=n=>n<0?q.delete(n):caf.call(window,n);
        try{return fn();}finally{window.requestAnimationFrame=raf;window.cancelAnimationFrame=caf;}}
      const ctrl=owned(()=>original(o));
      function frame(t){const batch=[...q.values()];q.clear();owned(()=>batch.forEach(cb=>cb(t)));
        for(const a of o.stage.getAnimations({subtree:true}))if((a.id==='v25-first-board'||a.id.startsWith('v25-opening-actors-'))&&a.playState!=='idle'){
          a.pause();a.currentTime=t;
          if(a.onfinish&&t>=a.effect.getComputedTiming().endTime)owned(()=>a.dispatchEvent(new Event('finish')));
        }}
      for(let i=0;i<4;i++)frame(0);
      const mobile=o.mobile??o.layoutZoom,shot=t=>api.shot(t,o.pose,mobile);
      const mid=Array.from({length:Math.ceil(api.PAPER_FLAT/4)},(_,i)=>i*4).find(t=>Math.cos(shot(t).coverAngle*Math.PI/180)>=.7);
      window.film={flat:api.PAPER_FLAT,end:mobile?api.MOBILE_DURATION:api.DURATION,mid,sheets:o.block.movingSheets,
        get active(){return ctrl?.active;},get shot(){return shot(last);},
        to(t){while(last<t){last=Math.min(last+16,t);frame(last);}}};return ctrl;
    };
  }});
}
const median=a=>a.slice().sort((x,y)=>x-y)[a.length>>1],round=n=>Math.round(n*1000)/1000;
function at(im,x,y){x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=im.width||y>=im.height)return null;return [...im.data.subarray((y*im.width+x)*4,(y*im.width+x)*4+3)];}
const lum=rgb=>.299*rgb[0]+.587*rgb[1]+.114*rgb[2];
function sample(p,x,y){return at(p.img,p.map.x+x*p.map.s,p.map.y+y*p.map.s);}
function paper(p){
  const patches=[];
  for(const [x,y] of [[100,155],[275,150],[380,180],[105,470],[270,530],[380,485]]){
    const colors=[];for(let i=-6;i<=6;i+=2)for(let j=-6;j<=6;j+=2){const c=sample(p,x+i,y+j);if(c)colors.push(c);}
    if(colors.length>20)patches.push(colors[0].map((_,k)=>median(colors.map(c=>c[k]))));
  }
  assert.ok(patches.length>=3,'too little visible title paper to sample');return patches[0].map((_,k)=>median(patches.map(c=>c[k])));
}
function gutter(p){
  const shades=[];for(const y of [145,190,345,435,545]){
    const each=xs=>xs.map(x=>sample(p,x,y)).filter(Boolean).map(lum);
    const strip=each(Array.from({length:17},(_,i)=>472+i)),beside=each([443,445,447,512,514,516]);
    if(strip.length===17&&beside.length===6)shades.push(median(beside)-Math.min(...strip));
  }assert.ok(shades.length>=3,'gutter not presented');return round(median(shades));
}
function titleInk(p){
  // Exclude the binding, gutter, desk and printed right page; the only dark
  // ink in this band is the four actual title glyphs. Measure SCREEN pixels.
  const {x,y,s}=p.map,cos=Math.max(.2,p.map.cos),cols=[];
  for(let i=Math.ceil(x+(480-467*cos)*s);i<x+(480-22*cos)*s;i++){
    let n=0;for(let j=Math.ceil(y+240*s);j<y+325*s;j++){const c=at(p.img,i,j);if(c&&c[0]<140&&c[1]<130&&c[2]<125)n++;}
    if(n)cols.push([i,n]);
  }
  if(!cols.length)return {pixels:0};
  const sum=cols.reduce((n,c)=>n+c[1],0);
  return {pixels:sum,center:round((cols.reduce((n,c)=>n+c[0]*c[1],0)/sum-x)/s),width:round((cols.at(-1)[0]-cols[0][0]+1)/s)};
}
function printDiff(a,b){
  // Actual same-camera body type, not the surrounding blank page. Count
  // large value shifts among glyphs + their anti-aliased edges only.
  const {x,y,s}=b.map,values=[],cells=new Map();let diff=0,all=0;
  const x0=Math.max(2,Math.ceil(x+510*s)),y0=Math.max(4,Math.ceil(y+94*s));
  for(let j=y0;j<Math.min(b.img.height-4,y+570*s);j++){
    for(let i=x0;i<Math.min(b.img.width-2,x+683*s);i++){
      const l=lum(at(a.img,i,j)),r=lum(at(b.img,i,j));
      const k=((j-y0)>>3)*512+((i-x0)>>3);let t=cells.get(k);if(!t)cells.set(k,t=[0,0,0]);t[0]+=l;t[1]+=r;t[2]++;
      all++;if(Math.min(l,r)>212)continue;const d=Math.abs(r-l);values.push(d);if(d>30)diff++;
    }
  }
  assert.ok(values.length>250&&all>500,'right typography ROI lacks visible body text');
  // Independent canvas and vector antialiasing differs at tiny touch font
  // sizes. Check deposition/distribution of ink on an 8px grid instead.
  const blocks=[...cells.values()].filter(v=>v[2]===64),avg=k=>blocks.reduce((n,t)=>n+t[k],0)/blocks.length;
  const ma=avg(0),mb=avg(1);let xy=0,xx=0,yy=0;
  for(const [a,b] of blocks){xy+=(a-ma)*(b-mb);xx+=(a-ma)**2;yy+=(b-mb)**2;}
  return {inkPixels:values.length,largeDelta:round(diff/values.length),meanDelta:round(values.reduce((s,v)=>s+v,0)/values.length),inkCorrelation:round(xy/Math.sqrt(xx*yy))};
}
async function run(browser,mobile,book){
  const label=(mobile?'touch':'desktop')+'-'+book,ctx=await browser.newContext({viewport:mobile?{width:844,height:420}:{width:1200,height:840},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'no-preference'});
  try{
    if(!process.argv[2])await ctx.route('**/*',r=>{const u=new URL(r.request().url()),file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
      return u.origin===origin&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()?r.fulfill({path:file,contentType:mime[path.extname(file)]||'application/octet-stream'}):r.abort();});
    await ctx.addInitScript(clock);const pg=await ctx.newPage(),errors=[];pg.on('pageerror',e=>errors.push(e.message));
    const target=new URL(book==='MAT'?'#MAT.1:1':'',base);await pg.goto(target.href,{waitUntil:'domcontentloaded'});
    await pg.waitForFunction(()=>window.film?.active&&document.documentElement.dataset.ruleLayout==='ready',{},{timeout:90000});
    const settle=()=>pg.evaluate(async()=>{await document.fonts.ready;for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);});
    async function snap(phase){
      await settle();const map=await pg.evaluate(({mobile,phase})=>{
        const st=document.getElementById('stage'),r=st.getBoundingClientRect(),f=film.shot;
        const svg=document.querySelector('#right-paper>svg'),rect=svg.getBoundingClientRect();
        if(mobile&&film.active)return {x:r.x+f.x,y:r.y+f.y,s:f.scale,cos:Math.cos(f.coverAngle*Math.PI/180),surface:!!document.querySelector('.v25-opening-surface')};
        return {x:rect.x-rect.width,y:rect.y,s:rect.width/480,cos:phase==='mid'?Math.cos(f.coverAngle*Math.PI/180):1,surface:false};
      },{mobile,phase});
      const buf=await pg.screenshot({scale:'css'});if(out)fs.writeFileSync(path.join(out,label+'-'+phase+'.png'),buf);return {map,img:PNG.sync.read(buf)};
    }
    const to=phase=>pg.evaluate(phase=>film.to(phase==='cleanup'?film.end+400:phase==='end'?film.end-.1:film[phase]),phase);
    const sheets=await pg.evaluate(()=>film.sheets);await to('mid');const mid=await snap('mid');
    await to('flat');const flat=await snap('flat');await to('end');const end=await snap('end');
    assert.ok(await pg.evaluate(()=>film.active),'last film frame must still be shown');await to('cleanup');
    assert.ok(!await pg.evaluate(()=>film.active));await pg.evaluate(()=>document.querySelector('#paper-guide:not([hidden]) [data-act=skip]')?.click());
    const handoff=await snap('handoff');await pg.evaluate(()=>document.getElementById('fit-book').click());
    await pg.waitForTimeout(520);const fit=await snap('fit');
    const title=await pg.locator('#left-paper>svg [data-v25-title-leaf]').textContent();
    const flatRGB=paper(flat),restRGB=paper(fit),endRGB=paper(end),handoffRGB=paper(handoff),midInk=titleInk(mid),flatInk=titleInk(flat),restInk=titleInk(fit);
    const m={label,title,sheets,flatRGB,restRGB,paperDelta:Math.max(...flatRGB.map((v,k)=>Math.abs(v-restRGB[k]))),
      handoffPaperDelta:Math.max(...endRGB.map((v,k)=>Math.abs(v-handoffRGB[k]))),
      gutter:[gutter(flat),gutter(fit)],midInk,flatInk,restInk,midCos:round(mid.map.cos),rightPrint:printDiff(end,handoff),
      endPose:end.map,handoffPose:handoff.map,maps:{mid:mid.map,flat:flat.map,fit:fit.map},errors};
    console.log(label,JSON.stringify(m));return m;
  }finally{await ctx.close();}
}
(async()=>{
  if(out)fs.mkdirSync(out,{recursive:true});const b=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
  const metrics=[];try{for(const mob of [false,true])for(const book of ['GEN','MAT'])metrics.push(await run(b,mob,book));}finally{await b.close();}
  if(out)fs.writeFileSync(path.join(out,'metrics.json'),JSON.stringify(metrics,null,2));
  const failures=[];for(const m of metrics){
    const ok=(condition,message)=>{if(!condition)failures.push(m.label+': '+message);};
    const genesis=m.label.endsWith('GEN'),touch=m.label.startsWith('touch');
    ok(m.title===(genesis?'旧约全书':'新约全书')&&(genesis?m.sheets===0:m.sheets>0),'wrong ink or wrong physical opening');
    ok(m.paperDelta<=10&&m.handoffPaperDelta<=10,'flat title stock changes colour at rest: '+m.flatRGB+' → '+m.restRGB);
    ok(m.gutter.every(v=>v>8),'spine lost its dark crease: '+m.gutter);
    ok(m.flatInk.pixels>65&&m.restInk.pixels>65,'no physical title before/after settling');
    if(genesis)ok(m.midInk.pixels>40&&m.midInk.center-m.flatInk.center>29,'lettering stayed on a flat background while the board opened');
    ok(Math.abs(m.endPose.x-m.handoffPose.x)<.25&&Math.abs(m.endPose.y-m.handoffPose.y)<.25&&Math.abs(m.endPose.s-m.handoffPose.s)*960<.25,'camera moved at cleanup');
    if(touch)ok(m.rightPrint.inkCorrelation>.60,'canvas body lines do not correspond to the live ink after the blend');
    else ok(m.rightPrint.largeDelta<.12,'same-camera body print changes raster/appears doubled: '+JSON.stringify(m.rightPrint));
    ok(m.errors.length===0,'page error: '+m.errors);
  }assert.deepEqual(failures,[]);console.log('PASS title stock, ink, moving pastedown and crease through the opening handoff');
})().catch(e=>{console.error(e);process.exitCode=1;});
