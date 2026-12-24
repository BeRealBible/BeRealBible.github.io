'use strict';
// This HTTP server delays the *actual declared* citation-links script and no other file.
// No addInitScript, request route or mocked reader/module. HTML and every asset are unchanged.
const path=require('path'),http=require('http'),fs=require('fs/promises'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(process.env.BOOT_ROOT||__dirname),delay='v25/citation-links.js',types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.woff2':'font/woff2','.ttf':'font/ttf','.gz':'application/octet-stream'};
const packs=[];
let denyLegacy=false,legacyRequests=0;
let resume,held;const gate=new Promise(r=>resume=r),hit=new Promise(r=>held=r);
const s=http.createServer(async(req,res)=>{try{
 const n=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname.slice(1))||'index.html';
 if(n.split('/').some(x=>!x||x==='..'||x==='.'))throw Error('path');
 if(n===delay){held();await gate;}
 if(n==='bible-data.js'){
  legacyRequests++;
  if(denyLegacy){res.writeHead(503);res.end();return;}
 }
 const data=await fs.readFile(path.join(root,n));res.writeHead(200,{'content-type':types[path.extname(n)]||'application/octet-stream'});res.end(data);
 if(n.startsWith('paper-pages/'))packs.push(path.basename(n));
}catch{res.writeHead(404);res.end();}});
(async()=>{await new Promise(r=>s.listen(0,'127.0.0.1',r));const b=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
try{const p=await b.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.stack));
 const u='http://127.0.0.1:'+s.address().port+'/';await p.goto(u,{waitUntil:'commit'});await hit;
 // The genuine data pack & preparation promises must still work while the
 // final declared dependency is pending. A fast skin load makes its existing
 // post-prepare inline CSS observable as well.
 await p.waitForFunction(()=>window.PAPER_READER_STORAGE&&document.documentElement.style.getPropertyValue('--v25-binding-grain')&&document.fonts.status==='loaded',null,{timeout:45000});
 await p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
 const early=await p.evaluate(()=>({added:!!document.querySelector('script[src*="v25/reader.js"]'),declared:typeof window.V25CitationLinks,layout:document.documentElement.dataset.ruleLayout,dom:document.readyState}));
 resume();await p.waitForLoadState('domcontentloaded');
 await p.waitForFunction(()=>['ready','unavailable'].includes(document.documentElement.dataset.ruleLayout),null,{timeout:45000});
 const end=await p.evaluate(()=>({state:document.documentElement.dataset.ruleLayout,book:document.querySelector('#stage')?.dataset.book,printed:!!document.querySelector('#stage .paper svg[data-pdf]')}));
 // A fresh reader needs *only* the first spread. A legacy annotation still
 // requires every pack before migration; exercise both real launch paths.
 const inventory=await p.evaluate(()=>window.V25OriginalData.packs);
 assert.deepEqual(packs,[inventory[0]],'fresh start eagerly loaded unrelated paper');
 assert.equal(legacyRequests,0,'a new reader must never request prototype page data');
 console.log(JSON.stringify({early,end,packs,errors}));
 assert.equal(early.declared,'undefined');assert.equal(early.added,false,'reader executed before its declared dependency');assert.deepEqual(errors,[]);assert.equal(end.state,'ready');assert.ok(end.printed);
 await p.evaluate(()=>{localStorage.clear();localStorage.setItem('paper-bible-highlights-v1:GEN:9:1:1:1:10:rules-3','[]');});
 // The first pack can come from HTTP cache on reload. Count distinct deliveries
 // and check every actual printed face, not requests alone.
 await p.reload({waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready',null,{timeout:45000});
 assert.ok(packs.length>20);assert.deepEqual([...new Set(packs)].sort(),Object.values(inventory).sort());
 assert.ok(await p.evaluate(()=>{
   const db=window.V25OriginalData;
   return db.pages.every((face,i)=>face.b<0||!!db.get(i));
 }),'migration must have the printed data in memory');
 assert.deepEqual(errors,[]);
 console.log('PASS migration: all '+new Set(packs).size+' packs available');
 assert.equal(legacyRequests,0,'rules-3 ink uses paper packs, not prototype data');
 // A failed response must not consume the migration or overwrite an old
 // edition bookmark. The next launch retries; subsequent opens need no old JS.
 const pos='paper-bible-position-v1',marker='v25-saved-ink-migration-v2:',original=JSON.stringify({page:941});
 const edition=await p.evaluate(()=>V25OriginalData.meta.edition);
 await p.evaluate(({pos,original})=>{localStorage.clear();localStorage.setItem(pos,original);},{pos,original});
 const state=()=>p.evaluate(({pos,edition,marker})=>[localStorage.getItem(pos),localStorage.getItem(pos+':'+edition),localStorage.getItem(marker+edition)],{pos,edition,marker});
 const reload=async expected=>{
   await p.reload({waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>['ready','unavailable'].includes(document.documentElement.dataset.ruleLayout),null,{timeout:45000});
   assert.equal(await p.evaluate(()=>document.documentElement.dataset.ruleLayout),expected);
 };
 denyLegacy=true;await reload('unavailable');
 assert.equal(legacyRequests,1);assert.deepEqual(await state(),[original,null,null]);
 denyLegacy=false;await reload('ready');
 assert.equal(legacyRequests,2);
 const [old,restored]=await state();
 assert.equal(old,original);assert.equal(JSON.parse(restored).page,953);
 await reload('ready');assert.equal(legacyRequests,2);
 assert.equal((await state())[0],original);assert.deepEqual(errors,[]);
 console.log('PASS prototype: failed load preserved bookmark; restored 941 → 953; no subsequent request');
 console.log('PASS data and fonts prepare in parallel; a slow real deferred dependency cannot precede the desk.');
}finally{resume();await b.close();s.closeAllConnections();s.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
