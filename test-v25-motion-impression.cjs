'use strict';
// Photographic midpoint ink must use exactly this real physical page, not
// repeated destination text. Compare the concatenated actual paint commands
// while also proving that the lightweight path does not fit every character.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
let drawn=[],measured=0,transforms=[],shape,extra=[];
const ctx={measureText(){measured++;return {width:100,actualBoundingBoxAscent:82,actualBoundingBoxDescent:18}},
 save(){},restore(){},fillRect(...a){extra.push(a)},transform(){},setTransform(...a){assert.ok(a.every(Number.isFinite));shape=a;transforms.push(a);},
 createLinearGradient(){return {addColorStop(){}}},fillText(t){drawn.push([t,shape])}};
const env={window:{PaperPage:{}},atob,document:{createElement:()=>({getContext:()=>ctx})}};
for(const f of ['data/bible-source.js','v25-original-data.js','v25-heading-frames.js','v25-live-rows.js','v25-paper-errata.js','v25-original-render.js']){
 vm.runInNewContext(fs.readFileSync(f,'utf8'),env,{filename:f});
}
const win=env.window,api=win.PaperPage,d=win.V25OriginalData,canvas={getContext:()=>ctx},stats=[];
const code='d0879f1d68d147f910c8f6d741ed8ebdb3f5677b057526ededc4d1620e7e7380';
assert.equal(d.sha,code);
function capture(fn,i){
 api.clearPhysicalMetrics();drawn=[];measured=0;transforms=[];extra=[];
 fn(canvas,d.pages[i],i,d.books,1);
 return {ink:drawn.map(x=>x[0]).join(''),runs:drawn.slice(),metrics:measured};
}
for(const i of [0,9,50,108,150,354,545,959,1154,1201,1244]){
 if(i&&d.packs[i>>5])d.installPack(i>>5,JSON.parse(fs.readFileSync('paper-pages/'+d.packs[i>>5])));
 const raw=d.get(i),before=JSON.stringify(raw);
 const full=capture(api.paint,i),quick=capture(api.paintImpression,i);
 assert.equal(quick.ink,full.ink,'same corrected printed stream on page '+i);
 assert.equal(JSON.stringify(raw),before,'raw print untouched');
 if(!raw){assert.equal(quick.ink,'');continue;}
 const density=quick.runs.length/full.runs.length;
 assert.ok(density<.6,'expected row strokes, not individual glyphs '+JSON.stringify({i,density}));
 assert.ok(quick.metrics<Math.max(10,full.metrics*.12),'no per-glyph measurement');
 const merged=quick.runs.filter(([s])=>s.length>=5);assert.ok(merged.length>1);
 const f=Math.min(480/raw[1],704/raw[2]),ox=(480-raw[1]*f)/2,oy=(704-raw[2]*f)/2;
 for(const [s,m] of merged){
   // Most beginnings are exact physical ink slots (allow revised punctuation).
   assert.ok(m[4]>=ox-1&&m[4]<=480&&m[5]>=oy-1&&m[5]<=704,'preserved physical page frame');
 }
 if(i===150){
   for(const [str,x,y] of [['要自立为王辖管我们吗',136,230],['有将我们领到流奶',131,289]]){
     const run=quick.runs.find(([t])=>t.startsWith(str));assert.ok(run,str);
     assert.ok(Math.abs(run[1][4]-(ox+x*f))<1&&Math.abs(run[1][5]-(oy+y*f))<3,'row anchored to original column and physical y');
   }
 }
 stats.push([i,full.runs.length,quick.runs.length,quick.metrics]);
}
// If a proof's sealed word box is no longer the same edition, do not
// apply only part of an insertion. Both rendering routes must fail closed.
const proof=win.V25QuoteInkProof,valid=capture(api.paintImpression,50).ink;
const mutant=JSON.parse(JSON.stringify(proof));mutant.pages[50].g[0][1][0]+=1;win.V25QuoteInkProof=mutant;
const rejected=capture(api.paintImpression,50).ink;
assert.notEqual(valid,rejected);assert.equal(rejected,capture(api.paint,50).ink);
win.V25QuoteInkProof=proof;
console.log('PASS corrected physical page streams and original run locations; [page,full draws,motion draws,motion measures]',JSON.stringify(stats));
