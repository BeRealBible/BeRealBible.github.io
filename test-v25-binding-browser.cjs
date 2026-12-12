'use strict';
// Hold actual directory frames at the ends and in flight; do not replace the
// renderer, the book model or the navigation. Local fixtures or GET-only web.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const url=new URL(process.argv[2]||'https://paper.test/'),shots=process.env.V25_BINDING_SHOTS;
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2','.json':'application/json','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png'};
async function check(browser,touch){
  const viewport=touch?{width:590,height:640}:{width:1440,height:960};
  const ctx=await browser.newContext({viewport,deviceScaleFactor:2,isMobile:touch,hasTouch:touch,serviceWorkers:'block',reducedMotion:'reduce'});
  try{
    await ctx.route('**/*',r=>{
      const u=new URL(r.request().url());if(u.origin!==url.origin||r.request().method()!=='GET')return r.abort();
      if(process.argv[2])return r.continue();
      const file=path.resolve(__dirname,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
      if(!file.startsWith(__dirname+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.abort();
      return r.fulfill({path:file,contentType:mime[path.extname(file)]||'application/octet-stream'});
    });
    await ctx.addInitScript(()=>localStorage.setItem('paper:v25:first-guide:1','seen'));
    const p=await ctx.newPage(),errors=[],kind=touch?'fold':'desk';
    p.on('pageerror',e=>errors.push(e.message));
    const shot=async(name,clip)=>{if(shots){fs.mkdirSync(shots,{recursive:true});await p.screenshot({path:path.join(shots,kind+'-'+name+'.png'),clip});}};
    url.searchParams.set('ref',touch?'ISA.18:1':'2KI.18:1');
    await p.goto(url.href,{waitUntil:'domcontentloaded',timeout:90000});
    await p.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready'&&window.PaperImmersion);
    await p.locator('#stage[data-v25-opening]').waitFor({state:'detached'});
    await p.evaluate(()=>{document.getElementById('fit-book').click();PaperImmersion.hideChrome();});
    const stage=p.locator('#stage'),book=p.locator('#book');
    const area=async(el)=>{
      const r=await el.boundingBox();
      return {x:0,y:Math.max(0,r.y+r.height-54),width:viewport.width,height:Math.min(88,viewport.height-(r.y+r.height-54))};
    };
    await shot('rest',await area(book));
    const metrics=await p.evaluate(()=>({
      code:document.getElementById('stage').dataset.book,
      feet:[...document.querySelectorAll('.natural-paper-edge .bound-foot')].map(el=>{
        const side=el.dataset.side,band=document.querySelector('#edge-index-host .edge-index__band[data-side="'+side+'"]');
        const edge=el.querySelector('path');
        return {depth:+el.dataset.paperDepth,extent:+el.dataset.bottomExtent,
          gap:Math.abs(el.getBoundingClientRect()[side]-band.getBoundingClientRect()[side]),
          joined:edge.isPointInFill(new DOMPoint(479.95,1.65))&&!edge.isPointInFill(new DOMPoint(479.95,2))};
      }),
      case:document.getElementById('stage').hasAttribute('data-fixed-binding')
    }));
    console.log(kind,'rest',JSON.stringify(metrics));
    assert.equal(metrics.code,touch?'ISA':'2KI');
    assert.equal(metrics.feet.length,2);
    assert(Math.abs(metrics.feet[0].depth+metrics.feet[1].depth-36)<.001);
    assert(metrics.feet.every(f=>f.extent>0&&f.extent<=4.5&&f.gap<1&&f.joined),'paper must meet at spine and extend to outer cuts');
    if(touch)await p.evaluate(()=>document.getElementById('zoom-in').click());
    await p.emulateMedia({reducedMotion:'no-preference'});
    await p.evaluate(()=>PaperImmersion.showChrome());
    await p.getByRole('button',{name:touch?'目录与搜索':'目录',exact:true}).click();
    await p.locator('#v25-book-directory-groups [data-book="JHN"]').click();
    const sheet=p.locator('.edge-chapters:not([hidden])');
    await sheet.locator('[data-opening="page"]').click();
    await p.waitForFunction(()=>document.getElementById('stage').dataset.directoryPan!=='running');
    await p.evaluate(()=>{
      const raf=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=fn=>{
        if(fn.name!=='step')return raf(fn);
        if(!document.querySelector('.v25-cut-shot'))return raf(t=>{window.frameTime=t;fn(t);});
        window.continueTurn=fn;return -1;
      };
    });
    await sheet.locator('[data-chapter="3"]').click();
    await p.waitForFunction(()=>!!window.continueTurn,null,{timeout:15000});
    const advance=async n=>p.evaluate(n=>{
      for(let i=0;i<n&&window.continueTurn;i++){
        const step=window.continueTurn;window.continueTurn=null;
        window.frameTime+=20;step(window.frameTime);
      }
    },n);
    const shotWorld=p.locator('.v25-cut-world');
    // Hold the wide shot before the first sheet can cover the sampled edge.
    await advance(touch?8:0);
    await shot('start');await shot('turn-foot',await area(shotWorld));
    const rim=()=>p.evaluate(()=>{
      const world=document.querySelector('.v25-cut-world'),box=world.getBoundingClientRect(),s=box.width/960;
      const canvas=document.querySelector('.v25-cut-shot canvas.v25-packet-view'),c=canvas.getContext('2d'),r=canvas.getBoundingClientRect();
      const sample=(x,y)=>c.getImageData(Math.floor((x-r.x)*canvas.width/r.width),Math.floor((y-r.y)*canvas.height/r.height),1,1).data[3];
      return {alpha:[sample(box.left-3*s,box.y+box.height/2),sample(box.right+3*s,box.y+box.height/2),
        sample(box.x+box.width*.25,box.y-3*s),sample(box.x+box.width*.25,box.bottom+6*s)],
        feet:world.querySelectorAll('.d-foot .bound-foot').length};
    });
    const settled=await rim();
    console.log(kind,'turn',JSON.stringify(settled));
    assert.deepEqual(settled.alpha,[0,0,0,0],'no second binding or paper walls around the printed pages');
    assert.equal(settled.feet,2);
    await advance(13);await shot('flying');
    await advance(55);
    await p.waitForFunction(()=>!document.querySelector('.v25-cut-shot')&&document.getElementById('stage').dataset.jumpState==='committed');
    await p.waitForFunction(()=>!document.getElementById('book').getAnimations().some(a=>a.id==='v25-directory-focus'));
    assert.equal(await stage.getAttribute('data-book'),'JHN');assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  try{for(const touch of [true,false])await check(browser,touch);}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
