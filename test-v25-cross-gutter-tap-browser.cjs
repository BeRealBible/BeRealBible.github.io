'use strict';
// Exercise real printed text with browser pointer events. Only static reader GETs leave the test.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const target=process.argv[2]||__dirname,remote=/^https?:\/\//.test(target),beta=process.argv.includes('--beta');
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.json':'application/json','.ttf':'font/ttf','.woff2':'font/woff2','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png'};
const split='3:6',neighbor='3:7',paper='#stage .paper > svg';
const ink=(pdf,ref)=>paper+'[data-pdf="'+pdf+'"] text[data-role=body][data-ref="'+ref+'"]';
const left=ink(10,split),right=ink(11,split),different=ink(11,neighbor);
async function fixture(){
  const root=path.resolve(target);
  const server=http.createServer(async(req,res)=>{try{
    let n=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(n.endsWith('/'))n+='index.html';
    const f=path.resolve(root,'.'+n);
    if(!f.startsWith(root+path.sep))throw Error('outside reader');
    const b=await fs.readFile(f);res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Access-Control-Allow-Origin':'*'});res.end(b);
  }catch{res.writeHead(404);res.end();}});
  await new Promise((ok,bad)=>server.once('error',bad).listen(0,'127.0.0.1',ok));return server;
}
async function run(browser,base,width){
  const mobile=width<500,context=await browser.newContext({viewport:{width,height:840},hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce',serviceWorkers:'block'});
  try{
    const entry=new URL(base);
    await context.route('**/*',route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin!==entry.origin||!['GET','HEAD'].includes(req.method())||
        !(u.pathname===entry.pathname||/\.(?:html?|js|css|json|woff2?|ttf|svg|webp|png|ico|bin|wasm|gz)$/i.test(u.pathname)))return route.abort();
      return route.continue();
    });
    const page=await context.newPage();await page.addInitScript(()=>{try{localStorage.setItem('paper:v25:first-guide:1','seen');}catch{}});
    entry.searchParams.set('ref','GEN.3:6');entry.searchParams.set('curl','off');
    await page.goto(entry.href);
    if(beta)await page.locator('iframe').first().waitFor();
    const reader=beta?page.frameLocator('iframe').first():page, $=s=>reader.locator(s),stage=$('#stage');
    await $('html[data-rule-layout=ready]').waitFor({state:'attached',timeout:90000});
    await $('#fit-book').evaluate(n=>n.click());
    if(beta){
      await stage.evaluate(()=>{window.PaperImmersion.hideChrome();document.querySelector('#paper-guide [data-skip]')?.click();});
    }
    await stage.evaluate(()=>window.PaperImmersion.hideChrome());
    await page.waitForTimeout(350);
    const cdp=mobile?await context.newCDPSession(page):null;
    async function tap(selector,{hold=false,double=false}={}){
      const p=await $(selector).evaluateAll(ns=>{
        // Prefer a full character to tiny punctuation near another touch target.
        const hit=ns.filter(n=>/\p{Script=Han}/u.test(n.textContent)).map(n=>{
          const b=n.getBoundingClientRect();return {n,x:(b.left+b.right)/2,y:(b.top+b.bottom)/2,w:b.width,h:b.height};
        }).sort((a,b)=>b.w*b.h-a.w*a.h).find(({n,x,y,w})=>w>2&&document.elementFromPoint(x,y)===n);
        return hit&&{x:hit.x,y:hit.y};
      });
      assert.ok(p,'visible, hit-testable ink: '+selector);
      if(cdp){
        for(let i=0;i<(double?2:1);i++){
          await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});
          if(hold)await page.waitForTimeout(520);
          await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        }
      }else if(double)await page.mouse.dblclick(p.x,p.y,{delay:30});
      else{
        await page.mouse.move(p.x,p.y);await page.mouse.down();
        if(hold)await page.waitForTimeout(520);
        await page.mouse.up();
      }
    }
    assert.ok(await $(left).count());assert.ok(await $(right).count());
    const focus='[data-paper-emphasis="focus"]',selected='[data-paper-emphasis="selected"]';
    const exact=async(mode,selectors)=>{
      const all=await $(paper+' text[data-role=body]'+mode).count();
      let expected=0;
      for(const s of selectors){
        const n=await $(s).count();assert.ok(n);
        assert.equal(await $(s+mode).count(),n,'every printed glyph: '+s+'; '+JSON.stringify(
          await stage.evaluate((el,mode)=>({gesture:el.dataset.lastGesture,spread:el.dataset.spread,refs:[...new Set(
            [...el.querySelectorAll('text[data-role=body]'+mode)].map(n=>n.dataset.ref))]}),mode)));
        expected+=n;
      }
      assert.equal(all,expected,'only the expected verse ink is emphasized');
    };
    await tap(left);await exact(focus,[left,right]);
    assert.equal(await $('.paper-selection-tools').count(),0,'single tap does not open selection');
    assert.equal(await $('.paper-ink-mark--focus rect').count(),0,'no backdrop for single tap');
    await page.waitForTimeout(410);
    await tap(different);await exact(focus,[different]);
    await page.waitForTimeout(410);
    await tap(right);await exact(focus,[left,right]);
    await page.waitForTimeout(410);
    await tap(right,{double:true});
    assert.equal(await stage.getAttribute('data-last-gesture'),'toolbar-double-tap');
    await exact(focus,[left,right]);
    await stage.evaluate(()=>window.PaperImmersion.hideChrome());
    await page.waitForTimeout(410);
    await tap(left,{hold:true});await $('.paper-selection-tools').waitFor();
    await exact(selected,[left,right]);assert.equal(await $(paper+' text[data-role=body]'+focus).count(),0);
    assert.equal(await stage.evaluate(()=>window.V25Preferences.get('engine')),'metaso');
    console.log(JSON.stringify({width,beta,split:'GEN.3:6',parts:[await $(left).count(),await $(right).count()],doubleTap:true,longPress:true}));
  }finally{await context.close();}
}
(async()=>{let browser,server;try{
  server=remote?null:await fixture();const base=remote?target:'http://127.0.0.1:'+server.address().port+(beta?'/beta/':'/');
  browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  for(const width of [1280,390])await run(browser,base,width);
}finally{await browser?.close();server?.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
