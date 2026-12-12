'use strict';
// node test-v25-directory-focus-browser.cjs [http://127.0.0.1:PORT/]
// Without a URL, serve the local production assets directly to isolated browser
// contexts. No recording, account, cloud connection or POST. BROWSER_EXE,
// PLAYWRIGHT_MODULE and DIRECTORY_FOCUS_ASSETS are optional.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(process.env.DIRECTORY_FOCUS_ASSETS||__dirname),url=new URL(process.argv[2]||'https://paper.test/'),http=!!process.argv[2];
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2','.json':'application/json','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png'};
async function test(browser,phone){
 const c=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1600,height:980},deviceScaleFactor:phone?2:1,isMobile:phone,hasTouch:phone,serviceWorkers:'block',reducedMotion:'no-preference'});
 try{
  await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==url.origin||r.request().method()!=='GET')return r.abort();
   if(http)return r.continue();const file=path.resolve(root,'.'+decodeURIComponent(u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname));
   return file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()?r.fulfill({path:file,contentType:mime[path.extname(file)]||'application/octet-stream'}):r.abort();
  });
  await c.addInitScript(phone=>{localStorage.setItem('paper:v25:first-guide:1','seen');
   localStorage.setItem('paper-bible-position-v1:physical-821d',JSON.stringify({spread:266,page:267,bookCode:'1SA',zoom:phone?6:1,focus:phone?'custom':'fit',centerX:604,centerY:256}));
  },phone);
  const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url.href,{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.PaperImmersion&&document.documentElement.dataset.ruleLayout==='ready'&&document.getElementById('stage')?.dataset.book==='1SA');
  // Exercise actual directory -> book -> chapter buttons in both contexts.
  async function choose(code,ch,expect){
   await p.evaluate(()=>PaperImmersion.showChrome());await p.getByRole('button',{name:phone?'目录与搜索':'目录',exact:true}).click();
   await p.locator('#v25-book-directory-groups [data-book="'+code+'"]').click();
   const sheet=p.locator('.edge-chapters:not([hidden])');await sheet.locator('[data-opening="page"]').click();
   await p.waitForFunction(()=>document.getElementById('stage').dataset.directoryPan!=='running');
   const target=await p.evaluate(([code,ch])=>{
    const stage=document.getElementById('stage'),cover=document.getElementById('reference-cover'),book=document.getElementById('book');
    const dest=BIBLE_DATA.books.find(b=>b.code===code).chapters.find(x=>x.chapter===ch).page&~1;
    const q=window.dirTest={from:+stage.dataset.spread,packet:0,focus:0,ms:0,drift:0,handoff:null,lastFocus:null};
    const rect=node=>{const r=node.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom];},rim=rect(cover);
    function sample(t){if(q!==window.dirTest||q.done)return;
     const paper=document.querySelector('.v25-cut-world'),a=book.getAnimations().find(x=>x.id==='v25-directory-focus');
     q.drift=Math.max(q.drift,...rect(cover).map((v,i)=>Math.abs(v-rim[i])));
     if(paper){q.packet++;q.lastPaper={t,r:rect(paper)};}
     if(a){const r=rect(book);q.firstFocus??=r;q.focus++;q.ms=a.effect.getTiming().duration;
      if(q.focus===1&&q.lastPaper&&t-q.lastPaper.t<50)q.handoff=Math.hypot(r[0]-q.lastPaper.r[0],r[1]-q.lastPaper.r[1]);
      q.lastFocus={r,t};}
     requestAnimationFrame(sample);
    }sample(performance.now());return dest;
   },[code,ch]);
   await sheet.locator('[data-chapter="'+ch+'"]').click();
   await p.waitForFunction(dest=>{const d=document.getElementById('stage').dataset;return +d.spread===dest&&d.jumpState==='committed'&&!document.querySelector('.v25-cut-shot')&&!document.getElementById('book').getAnimations().some(a=>a.id==='v25-directory-focus');},target,{timeout:25000});
   const s=await p.evaluate(()=>{const q=dirTest;q.done=true;const r=document.getElementById('book').getBoundingClientRect(),v=q.lastFocus;
    return {from:q.from,packet:q.packet,focus:q.focus,ms:q.ms,travel:q.firstFocus?Math.hypot(r.x-q.firstFocus[0],r.y-q.firstFocus[1]):0,
     drift:q.drift,handoff:q.handoff,end:v&&performance.now()-v.t<80?Math.hypot(r.x-v.r[0],r.y-v.r[1]):null};});
   const msg=JSON.stringify({phone,code,ch,target,...s});
   if(expect==='reduce'){assert.equal(s.packet+s.focus,0,msg);return;}
   if(expect==='same'){assert.equal(target,s.from,msg);assert.equal(s.packet,0,msg);}
   else{if(expect==='near')assert.equal(target,s.from+2,msg);assert.ok(s.packet>1,msg);}
   if(phone){assert.ok(s.travel>50&&s.focus>=4&&s.ms>=830&&s.ms<=1680,msg);if(s.handoff!==null)assert.ok(s.handoff<5,msg);if(s.end!==null)assert.ok(s.end<4,msg);}
   else{assert.equal(s.focus,0,msg);assert.ok(s.drift<1.1,msg);}
   console.log((phone?'phone':'desk'),code,ch,expect,'paper frames',s.packet,'focus',s.ms+'ms','end drift',s.end);
  }
  await choose('PSA',1,'far');await choose('PSA',5,'same');await choose('PSA',6,'near');
  await p.emulateMedia({reducedMotion:'reduce'});await choose('GEN',1,'reduce');assert.deepEqual(errors,[]);
 }finally{await c.close();}
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{
 await test(b,true);await test(b,false);console.log('PASS directory paper, live final focus, stationary full desk, reduced motion');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
