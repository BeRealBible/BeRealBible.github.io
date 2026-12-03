'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
let painted=[];
const ctx={measureText(t){const s=this.font?.includes('1000px')?10:1;
  if(t==='。')return {width:100*s,actualBoundingBoxLeft:-6*s,actualBoundingBoxRight:23*s,actualBoundingBoxAscent:8*s,actualBoundingBoxDescent:7*s};
  return {width:100*s,actualBoundingBoxLeft:0,actualBoundingBoxRight:100*s,actualBoundingBoxAscent:82*s,actualBoundingBoxDescent:18*s}},
  fillRect(){},save(){},restore(){},setTransform(){},transform(){},createLinearGradient(){return {addColorStop(){}}},fillText:t=>painted.push(t)};
const w={window:{PaperPage:{}},atob,document:{createElement:()=>({getContext:()=>ctx})}};
for(const f of ['v25-original-data.js','v25-heading-frames.js','v25-live-rows.js','v25-paper-errata.js','v25-original-render.js'])vm.runInNewContext(fs.readFileSync(f,'utf8'),w,{filename:f});
const d=w.window.V25OriginalData,p=w.window.PaperPage;
for(const n of [49,50,108,384,545]){const k=n>>5;d.installPack(k,JSON.parse(fs.readFileSync('paper-pages/'+d.packs[k],'utf8')))}
function result(n){return p.commands(d.pages[n],n,d.books)}
const on49=result(49).filter(w=>w.ref==='41:50'&&w.role==='body').map(w=>w.text).join('');
assert.ok(on49.endsWith('两个儿'));assert.equal(result(50).slice(5,8).map(w=>w.text).join(''),'子。51');
for(const [n,idx,cx,cy,diam] of [[50,6,192.5,241.5,13],[108,1061,1183.5,2145.5,13],[384,719,1319.5,945,13],[545,686,954.5,2298.5,13]]){
 const c=result(n)[idx],raw=d.get(n),s=Math.min(480/raw[1],704/raw[2]),ox=(480-raw[1]*s)/2,oy=(704-raw[2]*s)/2;
 assert.equal(c.text,'。');assert.equal(c.index,idx);
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${n}/${idx}: ${a} != ${b}`);
 near(c.sx*17,diam*s);near(c.sy*15,diam*s);
 near(c.tx+6*c.sx+diam*s/2,ox+cx*s);near(c.ty-8*c.sy+diam*s/2,oy+cy*s);
 for(let j=0;j<4;j++)assert.equal(c.box[j],raw[3][idx][j],'physical geometry is immutable');
}
assert.equal(d.get(545)[3][686][4],'0');
// Right shape, wrong edition: the one text exception must not leak.
const live=d.sha;d.sha='different-edition';p.clearPhysicalMetrics();assert.equal(result(545)[686].text,'0');d.sha=live;p.clearPhysicalMetrics();
painted=[];p.paint({getContext:()=>ctx},d.pages[545],545,d.books,1);assert.ok(painted.join('').endsWith('可以力量复原。'));
console.log('Round full stops retained original slots and split GEN 41:50; exact guarded PSA OCR fix seen in Canvas.');
