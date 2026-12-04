'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {indexFace}=require('./text-selection.js');
let strokes=[],order=[];
const ctx={save(){},restore(){},setTransform(){},transform(){},fillRect(){},fillText(t,x,y){strokes.push([t,x,y,this.font,this.fillStyle]);order.push(t);},
  measureText:()=>({width:100,actualBoundingBoxAscent:80,actualBoundingBoxDescent:20}),createLinearGradient:()=>({addColorStop(){}})};
const scope={window:{PaperPage:{}},document:{createElement:()=>({getContext:()=>ctx})},atob};
for(const f of ['data/bible-source.js','v25-original-data.js','v25-heading-frames.js','v25-live-rows.js','v25-paper-errata.js','v25-original-render.js'])
  vm.runInNewContext(fs.readFileSync(f,'utf8'),scope,{filename:f});
const d=scope.window.V25OriginalData,P=scope.window.PaperPage,canvas={getContext:()=>ctx};
const cases=[[8,'GEN','旧约全书'],[952,'MAT','新约全书']];
assert.deepEqual(d.pages.map((p,i)=>P.titleForFace(p,i,d.books)).filter(Boolean).join('/'),'旧约全书/新约全书');
for(const [i,code,title] of cases){
  d.installPack(i>>5,JSON.parse(fs.readFileSync('paper-pages/'+d.packs[i>>5])));
  const p=d.pages[i],right=d.pages[i+1],pageJSON=JSON.stringify(p),rightJSON=JSON.stringify(d.get(i+1));
  assert.equal(d.lookup(code,'1:1'),i+1);assert.ok(right.firstOfBook&&right.start==='1:1');
  assert.equal(p.blank,true);assert.equal(d.get(i),null);assert.equal(P.titleForFace(p,i,d.books),title);
  const svg=P.svg(p,i,d.books),text=svg.match(/<text\b[^>]*>([^<]*)<\/text>/g);
  assert.equal(text.length,1);assert.ok(text[0].endsWith('>'+title+'</text>'));assert.match(text[0],/pointer-events="none"/);
  assert.match(svg,new RegExp('aria-label="'+title+'扉页'));assert.match(text[0],/data-clip="127 353 253 309"/);
  assert.doesNotMatch(svg,/data-role=|data-ref=|data-physical-idx=/);
  assert.equal(P.commands(p,i,d.books).length,0);assert.equal(indexFace(p,P.commands(p,i,d.books)).units.length,0);
  strokes=[];order=[];P.paint(canvas,p,i,d.books,1,{beforeInk:()=>order.push('under'),afterInk:()=>order.push('over')});
  const full=strokes;assert.equal(order.join(''),'under'+title+'over');assert.deepEqual(full.map(s=>s[1]),[153,211,269,327]);
  assert.ok(full.every(s=>s[2]===302&&s[3].startsWith('48px ')));
  strokes=[];P.paintImpression(canvas,p,i,d.books,.48);assert.deepEqual(strokes,full);
  assert.equal(P.titleForFace({...p,blank:false},i,d.books),'');assert.equal(P.titleForFace(right,i,d.books),'');
  const sha=d.sha;d.sha='different-edition';assert.equal(P.titleForFace(p,i,d.books),'');d.sha=sha;
  const get=d.get;d.get=n=>n===i?[i,1578,2442,[[20,20,48,44,'注']],[]]:get(n);
  assert.equal(P.titleForFace(p,i,d.books),'','do not cover recovered marginalia');d.get=get;
  assert.equal(JSON.stringify(p),pageJSON);assert.equal(JSON.stringify(d.get(i+1)),rightJSON);
  assert.ok(P.commands(right,i+1,d.books).some(c=>c.ref==='1:1'));assert.doesNotMatch(P.svg(right,i+1,d.books),/data-v25-title-leaf/);
}
console.log('PASS two verified blank versos only; real right-hand scripture and selection unchanged; title matches static, full and passing paints');
