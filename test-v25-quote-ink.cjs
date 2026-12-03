'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const paint=[];
const ctx={measureText:()=>({width:100,actualBoundingBoxAscent:82,actualBoundingBoxDescent:18}),fillRect(){},save(){},restore(){},setTransform(){},transform(){},createLinearGradient(){return {addColorStop(){}}},fillText:t=>paint.push(t)};
const env={window:{PaperPage:{}},atob,document:{createElement:()=>({getContext:()=>ctx})}};
for(const f of ['data/bible-source.js','v25-original-data.js','v25-heading-frames.js','v25-live-rows.js','v25-paper-errata.js','v25-original-render.js'])vm.runInNewContext(fs.readFileSync(f,'utf8'),env,{filename:f});
const win=env.window,d=win.V25OriginalData,g=win.PaperPage,n=50,page=d.pages[n];
d.installPack(1,JSON.parse(fs.readFileSync('paper-pages/'+d.packs[1])));
const raw=d.get(n),sealed=JSON.stringify(raw);
const canon=win.BIBLE_SOURCE.books.find(b=>b.code==='GEN').chapters[40].verses;
const verse=nr=>canon.find(v=>v[0]===nr)[1].replace(/\s+/gu,'');
const decode=s=>s.replace(/&(amp|lt|gt|quot|#39);/g,(_,x)=>({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'"}[x]));
function read(){
 const svg=g.svg(page,n,d.books),arr=[...svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)].filter(m=>!m[1].includes('visibility="hidden"')).map(m=>decode(m[2]));
 paint.length=0;g.paint({getContext:()=>ctx},page,n,d.books,1);assert.deepEqual(paint,arr);return {s:arr.join(''),svg};
}
const {s,svg}=read();
assert.ok(s.includes('51'+verse(51)+'52'+verse(52)+'53'),'both complete verses, including both quote pairs, must agree with electronic CUV');
for(const [i,box] of [[37,'145 328 17 13'],[84,'145 506 17 13']]){
 assert.equal(raw[3][i][4],'神');
 assert.ok(new RegExp('data-print-slot="'+box+'"[^>]*>“</text><text [^>]*data-physical-idx="'+i+'"[^>]*>神</text>').test(svg),'opening quote in actual paper slot, just before 神');
}
assert.equal(raw[3][27][4],'"');assert.equal(JSON.stringify(raw),sealed);
const original=win.V25QuoteInkProof,baseText=()=>{g.clearPhysicalMetrics();return read().s};
win.V25QuoteInkProof=null;const old=baseText();assert.ok(!old.includes('因为他说：“神使我忘了'));
const mutant=JSON.parse(JSON.stringify(original));mutant.pages[n].g[0][1][0]+=1;win.V25QuoteInkProof=mutant;
assert.equal(baseText(),old,'a mismatched raw slot must not partially patch this page');win.V25QuoteInkProof=original;
assert.equal(baseText(),s);
// A text-only seal would pass if a correctly encoded double quote were squeezed
// back into half its width. Read the actual SVG boxes and pin their paper audit.
const boxes=[],installed=new Set([1]);
for(const [key,q] of Object.entries(original.pages)){
 const pn=Number(key),grp=pn>>5;
 const shapes=q.e.filter(([j,ch,box])=>['“','”'].includes(ch)&&q.g.some(([idx,,was,b])=>idx===j&&was===ch&&box.some((x,k)=>x!==b[k])));
 if(!shapes.length)continue;
 if(!installed.has(grp)){d.installPack(grp,JSON.parse(fs.readFileSync('paper-pages/'+d.packs[grp])));installed.add(grp)}
 const print=g.svg(d.pages[pn],pn,d.books);
 for(const [j,ch] of shapes){
  const m=print.match(new RegExp('data-physical-idx="'+j+'" data-x="([^"]+)" data-y="([^"]+)" data-w="([^"]+)" data-h="([^"]+)"[^>]*>'+ch+'</text>'));
  assert.ok(m,'visible double quote at '+pn+'/'+j);boxes.push([pn,j,ch,...m.slice(1).map(Number)]);
 }
}
boxes.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);assert.equal(boxes.length,97);
assert.equal(require('node:crypto').createHash('sha256').update(JSON.stringify(boxes)).digest('hex'),'c4319003eb15747c115e5a67dd093f59f412eb2094995098817527b24ae31bc7','printed shape of one of the 97 reviewed double quotes changed');
console.log('GEN 41:51–52 agree with CUV in SVG and Canvas; both missing opening marks restored to the original print slots; mismatched sources fail closed.');
