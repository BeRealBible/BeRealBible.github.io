'use strict';
// Use actual live pages and compare their ink extent with both Canvas paths.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{chromium}=require('playwright'),{PNG}=require('pngjs');
const root=__dirname,origin='https://title.reader.test',out=process.env.TITLE_FRAMES,url=process.argv[2]||origin+'/index.html';
const type={'.html':'text/html','.css':'text/css','.js':'application/javascript','.woff2':'font/woff2','.json':'application/json','.webp':'image/webp'};
function ink(buf){
 const im=PNG.sync.read(buf),xs=[],ys=[];
 for(let y=0;y<im.height;y++)for(let x=0;x<im.width;x++){
  const j=(y*im.width+x)*4;if(im.data[j]<160&&im.data[j+1]<160&&im.data[j+2]<160){xs.push(x);ys.push(y);}
 }
 assert.ok(xs.length>1100);return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
}
(async()=>{const b=await chromium.launch({executablePath:process.env.BROWSER_EXE});try{
 const c=await b.newContext({viewport:{width:1200,height:840},deviceScaleFactor:1,reducedMotion:'reduce',serviceWorkers:'block'});
 if(!process.argv[2])await c.route('**/*',async r=>{
  const u=new URL(r.request().url()),f=path.resolve(root,'.'+decodeURIComponent(u.pathname));
  if(u.origin!==origin||!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.abort();
  return r.fulfill({path:f,contentType:type[path.extname(f)]||'application/octet-stream'});
 });
 await c.addInitScript(()=>localStorage.setItem('paper:v25:first-guide:1','seen'));
 const p=await c.newPage();if(out)fs.mkdirSync(out,{recursive:true});
 for(const [i,code,title] of [[8,'GEN','旧约全书'],[952,'MAT','新约全书']]){
  const target=new URL(url);target.hash=code+'.1:1';await p.goto('about:blank');await p.goto(target.href);
  await p.waitForFunction(()=>document.documentElement.dataset.ruleLayout==='ready');await p.evaluate(()=>document.fonts.ready);
  const live=p.locator('#left-paper>svg');assert.equal(await live.getAttribute('data-pdf'),String(i));
  assert.equal(await live.locator('[data-v25-title-leaf]').textContent(),title);
  assert.equal(await p.locator('#right-paper>svg').getAttribute('data-pdf'),String(i+1));
  assert.equal(await p.locator('#right-paper>svg [data-v25-title-leaf]').count(),0);
  if(out)await p.screenshot({path:path.join(out,code+'-spread.png')});
  const images=await p.evaluate(i=>{
   const svg=document.querySelector('#left-paper>svg'),d=V25OriginalData,can=()=>{const c=document.createElement('canvas');c.width=480;c.height=704;return c};
   // A real browser screenshot of a unit-scale copy of the actual mounted SVG
   // keeps the exact webfont and computed font-family (no serialised SVG image).
   const host=document.createElement('div');host.id='paper-title-test';host.style.cssText='position:fixed;left:0;top:0;width:480px;height:704px;z-index:2147483647;background:white;pointer-events:none';
   const copy=svg.cloneNode(true);copy.style.cssText='width:480px;height:704px;display:block';host.appendChild(copy);document.body.appendChild(host);
   return ['paint','paintImpression'].map(fn=>{const c=can();PaperPage[fn](c,d.pages[i],i,d.books,1);return c.toDataURL().split(',')[1];});
  },i);
  const screen=await p.locator('#paper-title-test').screenshot(),ref=ink(screen);
  for(const [j,img] of images.entries()){
   const png=Buffer.from(img,'base64'),bounds=ink(png);
   assert.ok(bounds.every((x,k)=>Math.abs(x-ref[k])<=2),'title leaves the same ink extent '+JSON.stringify({ref,bounds}));
   if(out)fs.writeFileSync(path.join(out,code+'-'+['full','passing'][j]+'.png'),png);
  }
  assert.ok(ref[0]>=126&&ref[2]<=354&&ref[1]>=250&&ref[3]<=311);
  console.log('PASS real live verso, full/turn and passing ink match',title,JSON.stringify(ref));
 }await c.close();
 }finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
