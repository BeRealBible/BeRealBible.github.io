'use strict';
// node test-v25-slip-landing-browser.cjs [web root or merged Android assets/web] [evidence directory]
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fs.realpathSync(process.argv[2]||__dirname),out=process.argv[3];
const android=fs.existsSync(path.join(root,'android-host.js')),origin='https://landing.invalid';
const overlap=(a,b)=>Math.min(a.x+a.width,b.x+b.width)>Math.max(a.x,b.x)&&Math.min(a.y+a.height,b.y+b.height)>Math.max(a.y,b.y);
async function run(browser,width,height){
  const touch=width<600,ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,
    reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false});
  try{
    await ctx.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin!==origin||r.request().method()!=='GET')return r.abort();
      if(u.pathname.startsWith('/android/'))return r.fulfill({json:{state:'unavailable'}});
      const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
      if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.realpathSync(file).startsWith(root+path.sep))return r.fulfill({status:404,body:''});
      return r.fulfill({path:file});
    });
    await ctx.routeWebSocket('**/*',ws=>ws.close());
    const page=await ctx.newPage(),errors=[],$=s=>page.locator(s),press=el=>touch?el.tap():el.click();
    page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6000);
    await page.addInitScript(()=>localStorage.setItem('paper:v25:first-guide:1','seen'));
    await page.goto(origin+'/?ref=GEN.1:1&curl=off',{timeout:90000});
    await $('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:90000});
    assert.equal(await page.evaluate(()=>window.PAPER_ANDROID===true),android);
    const preview=$('#v25-scripture-preview'),pin=$('#v25-compare'),button=$('#landing-test');
    const shot=async tag=>{if(out)await page.screenshot({path:path.join(out,width+'-'+tag+'.png')});};
    const close=()=>page.evaluate(()=>V25ScriptureWindows.preview.close());
    await page.evaluate(()=>{
      document.getElementById('fit-book').click();
      const b=document.createElement('button');b.id='landing-test';b.textContent='创 1:2';b.className='scripture-cite';
      b.style.cssText='position:fixed;z-index:55;width:54px;height:28px;left:42%;top:46%;background:#fff4da';
      b.onclick=()=>V25ScriptureWindows.openCitation({locations:[{code:'GEN',ref:'1:2'}]},{anchor:b});
      document.body.append(b);
    });
    await press(button);
    const cue=await button.boundingBox(),first=await preview.boundingBox();
    assert.ok(!overlap(cue,first),'do not cover the citation');
    if(!touch)assert.ok(first.x>=cue.x+cue.width&&Math.abs(first.y+first.height/2-cue.y-cue.height/2)<2,
      'wide: read beside the citation, on the same line '+JSON.stringify({cue,first}));
    else assert.ok(first.y+first.height<=cue.y-8&&Math.abs(first.x+first.width/2-cue.x-cue.width/2)<2,
      'narrow: read above the finger when there is room '+JSON.stringify({cue,first}));
    assert.equal(await $('.slip-arrival').count(),0,'reduced motion');
    await shot('beside');await close();
    for(const [left,top] of [[4,4],[width-60,4],[4,height-100],[width-60,height-100]]){
      await button.evaluate((b,[x,y])=>Object.assign(b.style,{left:x+'px',top:y+'px'}),[left,top]);
      await press(button);
      const box=await preview.boundingBox(),from=await button.boundingBox();
      assert.ok(box.x>=7&&box.x+box.width<=width-7&&box.y>=7&&box.y+box.height<=height-7&&!overlap(from,box),JSON.stringify({from,box}));
      await close();
    }
    await button.evaluate(b=>b.remove());
    // A selection button actually goes away before the reader is used.
    await page.evaluate(()=>V25ScriptureWindows.open({code:'GEN',ref:'1:2'}));
    const scroll=pin.locator('.compare-slip__scroll');
    await scroll.press('Shift+Space');
    const more=pin.locator('[data-float]');
    await more.waitFor();
    await page.emulateMedia({reducedMotion:'no-preference'});
    // Select a different verse to create a second window, not a duplicate.
    await pin.locator('[data-exit]').press('Enter');
    await scroll.evaluate(el=>{el.scrollTop=el.querySelector('[data-ref="1:8"]').offsetTop;});
    await page.waitForTimeout(150);await scroll.press('Shift+Space');
    const source=await more.boundingBox(),before=await pin.boundingBox();
    await page.evaluate(()=>{
      window.proof=[];
      // Capture the real first keyframe before a slow test machine can miss it.
      const animate=Element.prototype.animate;
      Element.prototype.animate=function(...args){
        const a=animate.apply(this,args);
        if(this.matches('.slip-arrival,.compare-slip')){
          const k=a.effect.getKeyframes();
          const sheet=this.matches('.slip-arrival');
          const first=new DOMMatrix(k[0].transform);
          proof.push({sheet,duration:a.effect.getTiming().duration,keys:Object.keys(k[0]),
            x:first.e+this.offsetWidth*first.a/2,y:first.f+this.offsetHeight*first.d/2});
        }
        return a;
      };
    });
    await press(more);
    const other=$('#v25-compare-alt');await other.waitFor();
    const box=await other.boundingBox(),proof=await page.evaluate(()=>window.proof);
    assert.deepEqual(await pin.boundingBox(),before,'do not move the first window');
    assert.ok(!overlap(before,box),'use free space first '+JSON.stringify({box,before}));
    assert.ok(touch?Math.abs(before.x-box.x)<2:Math.abs(before.y-box.y)<2,'align the pair');
    const flight=proof.find(p=>p.sheet);
    assert.ok(flight&&flight.duration>=150&&flight.duration<=260,JSON.stringify(proof));
    assert.ok(Math.abs(flight.x-source.x-source.width/2)<4&&Math.abs(flight.y-source.y-source.height/2)<4,JSON.stringify({source,flight}));
    assert.ok(proof.every(p=>p.keys.every(k=>['offset','computedOffset','easing','composite','transform','opacity'].includes(k))));
    await page.waitForTimeout(300);assert.equal(await $('.slip-arrival').count(),0);
    await shot('pair');
    const title=other.locator('.compare-slip__title');
    await title.press(box.x>width/2?'ArrowLeft':'ArrowRight');
    const moved=await other.boundingBox();
    assert.notDeepEqual(moved,box);
    await page.evaluate(()=>window.dispatchEvent(new Event('v25-camera-changed')));
    assert.deepEqual(await other.boundingBox(),moved);
    assert.equal(await page.evaluate(()=>document.querySelector('#v25-compare-alt').getAnimations().length),0,'no replay');
    // Check geometry at mid-flight, then interrupt without waiting for a timer.
    const sample=await page.evaluate(()=>{
      const reader=V25ScriptureWindows,anchor=document.createElement('button');
      anchor.textContent='约 3:16';anchor.style.cssText='position:fixed;left:36%;top:30%;height:24px;width:60px';
      document.body.append(anchor);
      const show=()=>reader.openCitation({locations:[{code:'JHN',ref:'3:16'}]},{anchor});
      show();
      const paper=document.querySelector('.slip-arrival'),panel=reader.preview.panel;
      const animations=[...paper.getAnimations(),...panel.getAnimations()];
      for(const a of animations){a.pause();a.currentTime=65;}
      const frame=paper.getBoundingClientRect(),dest=panel.getBoundingClientRect();
      const sample={width:frame.width,final:dest.width,pointer:getComputedStyle(paper).pointerEvents,
        transform:getComputedStyle(panel).transform,opacity:Number(getComputedStyle(panel).opacity)};
      panel.dispatchEvent(new PointerEvent('pointerdown'));
      sample.stopped=!paper.isConnected&&!panel.getAnimations().length;
      reader.preview.close();show();reader.preview.close();anchor.remove();
      return sample;
    });
    assert.ok(sample.stopped&&sample.pointer==='none'&&sample.transform==='none',JSON.stringify(sample));
    assert.ok(sample.width>44&&sample.width<sample.final&&sample.opacity>0&&sample.opacity<1,JSON.stringify(sample));
    assert.equal(await $('.slip-arrival').count(),0,'close interrupts the flight');
    assert.deepEqual(errors,[]);
    console.log('PASS',width,android?'Android':'web',JSON.stringify({cue,first,before,box,proof}));
  }finally{await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  try{for(const width of android?[412]:[1366,390])await run(browser,width,width>600?900:844);}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
