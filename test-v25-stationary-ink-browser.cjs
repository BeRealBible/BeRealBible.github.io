'use strict';
// Photograph the actual first mobile opening. Exclude only the moving cover
// and controls from the comparison; thousands of actual ink pixels must be
// present and remain identical to those in the final, interactive reading view.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{PNG}=require('pngjs');
const root=path.resolve(process.env.OPENING_ASSET_ROOT||__dirname),out=process.env.STILL_FRAMES;
const live=process.argv[2],u=new URL(live||'https://still.test/index.html');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml'};
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});try{
  const c=await b.newContext({isMobile:true,hasTouch:true,viewport:{width:390,height:844},deviceScaleFactor:2,reducedMotion:'no-preference',serviceWorkers:'block'});
  await c.route('**/*',async r=>{const url=new URL(r.request().url());if(r.request().method()!=='GET'||url.origin!==u.origin)return r.abort();
    if(live)return r.continue();
    const f=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.abort();
    return r.fulfill({path:f,contentType:types[path.extname(f)]||'application/octet-stream'});});
  await c.addInitScript(()=>{const orig=Element.prototype.animate;
    Element.prototype.animate=function(...args){const a=orig.apply(this,args);
      if(this.matches('#reader-rule-loading.v25-cover-exit')){window.photo=a;a.pause();a.currentTime=a.effect.getComputedTiming().duration*.52;}
      return a;};});
  const p=await c.newPage();await p.goto(u.href,{waitUntil:'commit'});await p.waitForFunction(()=>window.photo&&document.documentElement.dataset.ruleLayout==='ready',null,{timeout:90000});
  const pose=()=>p.evaluate(()=>{const s=document.getElementById('stage'),r=s.querySelector('#right-paper>svg').getBoundingClientRect(),a=document.querySelector('.v25-cover-exit')?.getBoundingClientRect();
    const g=document.querySelector('#paper-guide:not([hidden])')?.getBoundingClientRect();
    return {book:s.dataset.book,opening:s.dataset.v25Opening,ink:!!s.querySelector('#right-paper [data-ref="1:1"]'),r:[r.left,r.top,r.right,r.bottom],guide:g&&[g.left,g.top,g.right,g.bottom],
      cover:a&&[a.left,a.top,a.right,a.bottom]};});
  const pre=await pose();assert.ok(pre.book==='GEN'&&pre.ink&&pre.opening==='reading-cut'&&pre.cover,'a real in-motion Genesis frame');
  const first=await p.screenshot({scale:'device'});assert.ok((await pose()).cover,'capture before cleanup');
  await p.evaluate(()=>photo.finish());await p.waitForFunction(()=>!document.querySelector('.v25-cover-exit'));const post=await pose();assert.deepEqual(pre.r,post.r);
  const second=await p.screenshot({scale:'device'}),a=PNG.sync.read(first),z=PNG.sync.read(second);assert.equal(a.width,z.width);
  const d=a.width/390;let ink=0,unchanged=0;
  for(let y=1;y<z.height-1;y++)for(let x=1;x<z.width-1;x++){
    const X=x/d,Y=y/d,[l,t,r,b]=pre.r,[cl,ct,cr,cb]=pre.cover;
    // New readers get an independent guide after the opening; it isn't ink.
    if([pre.guide,post.guide].some(g=>g&&X>=g[0]-12&&X<=g[2]+12&&Y>=g[1]-12&&Y<=g[3]+12))continue;
    if(X<Math.max(18,l+18)||X>Math.min(370,r-18)||Y<Math.max(45,t+45)||Y>Math.min(695,b-45)||
      (X>cl-12&&X<cr+12&&Y>ct-18&&Y<cb+20))continue;
    const i=(y*z.width+x)*4;if(z.data[i+1]>145)continue;ink++;
    if(Math.abs(a.data[i]-z.data[i])+Math.abs(a.data[i+1]-z.data[i+1])+Math.abs(a.data[i+2]-z.data[i+2])<=6)unchanged++;
  }
  const rate=unchanged/ink,obs={ink,unchanged,rate,cover:pre.cover,paper:pre.r};
  if(out){fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'mid.png'),first);fs.writeFileSync(path.join(out,'read.png'),second);fs.writeFileSync(path.join(out,'same-ink.json'),JSON.stringify(obs)+'\n');}
  assert.ok(ink>1900&&rate>.985,JSON.stringify(obs));console.log('PASS stationary scripture in presented opening',JSON.stringify(obs));await c.close();
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
