'use strict';
// Real V25 controls + real input; only the animation clock is held. Verify
// the motion at intermediate times, not just that the right spread appears.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const url=process.argv[2]||'https://pace.test/index.html',types={'.html':'text/html','.js':'application/javascript','.json':'application/json','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp'};
const near=(x,y,delta=.007)=>assert.ok(Math.abs(x-y)<=delta,`${x} ≠ ${y} ± ${delta}`);
async function check(browser,touch){
  const context=await browser.newContext({viewport:{width:touch?390:1280,height:840},isMobile:touch,hasTouch:touch,reducedMotion:'reduce',serviceWorkers:'block'});
  try{
    if(!process.argv[2])await context.route('**/*',r=>{
      const u=new URL(r.request().url()),f=path.resolve(__dirname,'.'+decodeURIComponent(u.pathname));
      if(u.hostname!=='pace.test'||!f.startsWith(__dirname+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.abort();
      return r.fulfill({path:f,contentType:types[path.extname(f)]||'application/octet-stream'});
    });
    const pg=await context.newPage(),errors=[];pg.on('pageerror',e=>errors.push(e.message));
    await pg.addInitScript(()=>localStorage.setItem('paper:v25:first-guide:1','seen'));
    await pg.goto(url+'#GEN.4:1',{waitUntil:'domcontentloaded'});
    await pg.locator('html[data-rule-layout="ready"]').waitFor({state:'attached',timeout:90000});
    const click=id=>pg.evaluate(id=>document.getElementById(id).click(),id);
    const pose=()=>pg.evaluate(()=>{const d=document.getElementById('stage').dataset;return {p:+d.foldProgress,fold:d.foldState,pan:d.directoryPan,spread:+d.spread,x:+d.x,y:+d.y,scale:+d.scale};});
    await click('fit-book');
    const initial=await pose();await click('next');assert.equal((await pose()).spread,initial.spread+2,'reduced motion is synchronous');await click('prev');
    await pg.emulateMedia({reducedMotion:'no-preference'});
    await pg.evaluate(()=>{
      let now=performance.now(),next=0;const queue=new Map(),oldCancel=window.cancelAnimationFrame.bind(window);
      window.paceNativeFrame=window.requestAnimationFrame.bind(window);
      Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
      window.requestAnimationFrame=f=>{queue.set(--next,f);return next;};
      window.cancelAnimationFrame=id=>id<0?queue.delete(id):oldCancel(id);
      window.paceFrame=dt=>{now+=dt;const batch=[...queue.values()];queue.clear();for(const f of batch)f(now);};
    });
    const tick=dt=>pg.evaluate(dt=>{while(dt>16){paceFrame(16);dt-=16;}paceFrame(dt);},dt);
    const key=async k=>{await pg.locator('#stage').focus();await pg.keyboard.press(k);};
    for(const [action,spread] of [[()=>click('next'),initial.spread+2],[()=>key('ArrowLeft'),initial.spread]]){
      const from=(await pose()).spread;await action();
      const first=(265/.6)*.2;await tick(first);
      near((await pose()).p,(1-Math.cos(.2*Math.PI))/2); // 9.5%, not 49% in the opening fifth
      await tick(265-first);const held=await pose();assert.equal(held.spread,from);assert.equal(held.fold,'settling-forward');
      near(held.p,(1-Math.cos(.6*Math.PI))/2);
      await tick(174);assert.equal((await pose()).spread,from);await tick(4);assert.equal((await pose()).spread,spread);
    }
    if(touch){
      const client=await context.newCDPSession(pg),send=async(type,points=[])=>{
        await client.send('Input.dispatchTouchEvent',{type,touchPoints:points});
        // Native moves may be coalesced until the next compositor frame.
        // Do not mistake input still in transit for a different drag distance.
        await pg.evaluate(()=>new Promise(done=>paceNativeFrame(()=>paceNativeFrame(done))));
      };
      const frame=await pg.locator('#stage').boundingBox(),f=await pose(),x=Math.round(frame.x+f.x+950*f.scale),y=Math.round(frame.y+f.y+351*f.scale);
      const radius=(x-frame.x-f.x)/f.scale-480,den=2*radius*f.scale;
      for(const returning of [false,true]){
        const from=(await pose()).spread;
        await send('touchStart',[{x,y}]);await send('touchMove',[{x:x-40,y}]);await tick(16);
        const a=(await pose()).p;near(a,40/den,.008);
        await send('touchMove',[{x:x-82,y}]);await tick(16);near((await pose()).p,82/den,.008);
        if(returning){await send('touchMove',[{x:x-44,y}]);await tick(16);}
        const start=(await pose()).p;await tick(100);near((await pose()).p,start,.0002);
        await send('touchEnd');const to=returning?0:1,duration=(140+125*Math.abs(to-start))/.6;
        await tick(duration*.5);near((await pose()).p,start+(to-start)*.875,.003);assert.equal((await pose()).spread,from);
        await tick(duration*.5+2);const end=await pose();assert.equal(end.fold,returning?'returned':'committed');assert.equal(end.spread,from+(returning?0:2));
      }
    }
    // A deliberate directory pan is the same camera clock used for moving
    // between columns or returning to the start of the spread. No zoom or
    // extra landing/pause is appended. Nothing is written to reading history.
    await click('focus-left');for(let i=0;i<4;i++)await click('zoom-in');
    const old=await pose();await pg.evaluate(()=>PaperImmersion.showChrome());
    await pg.getByRole('button',{name:touch?'目录与搜索':'目录',exact:true}).evaluate(n=>n.click());
    await pg.locator('#v25-book-directory-groups [data-book="2CO"]').evaluate(n=>n.click());
    assert.equal((await pose()).pan,'running');
    await tick(415);const mid=await pose();await tick(413);assert.equal((await pose()).pan,'running');
    await tick(3);const end=await pose();assert.equal(end.pan,'committed');
    assert.ok(Math.abs(end.x-old.x)>25);near(mid.x,(old.x+end.x)/2,1.1);
    assert.equal(old.scale,end.scale);assert.equal(old.spread,end.spread);
    assert.deepEqual(errors,[]);
    console.log('PASS '+(touch?'touch':'desktop')+' automatic leaf 442ms / focus 830ms, exact camera endpoint, reduced motion'+(touch?', 1:1 held drag + partial release and return':''));
  }finally{await context.close();}
}
(async()=>{const b=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});try{await check(b,false);await check(b,true);}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
