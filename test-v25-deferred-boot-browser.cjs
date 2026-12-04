'use strict';
// This HTTP server delays the *actual declared* citation-links script and no other file.
// No addInitScript, request route or mocked reader/module. HTML and every asset are unchanged.
const path=require('path'),http=require('http'),fs=require('fs/promises'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(process.env.BOOT_ROOT||__dirname),delay='v25/citation-links.js',types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.woff2':'font/woff2','.ttf':'font/ttf','.gz':'application/octet-stream'};
let resume,held,packCount=0;const gate=new Promise(r=>resume=r),hit=new Promise(r=>held=r);
const s=http.createServer(async(req,res)=>{try{
 const n=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname.slice(1))||'index.html';
 if(n.split('/').some(x=>!x||x==='..'||x==='.'))throw Error('path');
 if(n===delay){held();await gate;}
 const data=await fs.readFile(path.join(root,n));res.writeHead(200,{'content-type':types[path.extname(n)]||'application/octet-stream'});res.end(data);
 if(n.startsWith('paper-pages/'))packCount++;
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
 console.log(JSON.stringify({early,end,packCount,errors}));
 assert.equal(early.declared,'undefined');assert.ok(packCount>20);assert.equal(early.added,false,'reader executed before its declared dependency');assert.deepEqual(errors,[]);assert.equal(end.state,'ready');assert.ok(end.printed);
 console.log('PASS data and fonts prepare in parallel; a slow real deferred dependency cannot precede the desk.');
}finally{resume();await b.close();s.closeAllConnections();s.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
