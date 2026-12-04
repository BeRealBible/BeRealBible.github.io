'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const code=fs.readFileSync('v25/motion-ink.js','utf8'),tiny=(text,x=4)=>({text,box:[x,6,8,9,text],index:0,weight:400}),
 page=words=>({words,pre:new Map(),post:new Map()}),sleep=()=>new Promise(r=>setTimeout(r,2));
function scene(reduced,decoder=true){
 const pref={matches:reduced};let streams=0;
 const w={matchMedia:()=>pref};const e={window:w,atob,Response,Blob,DecompressionStream:decoder?class extends DecompressionStream{
  constructor(...args){super(...args);streams++;}
 }:undefined};
 vm.runInNewContext(code,e);return {w,api:w.V25MotionAtlas,pref,streams:()=>streams};
}
function ctx(w=64,h=28){
 return {canvas:{width:w,height:h},createImageData:(a,b)=>({data:new Uint8ClampedArray(a*b*4)}),
  putImageData(v){this.img=v.data;},fillRect(){},createLinearGradient(){return{addColorStop(){}}},
  save(){},restore(){},setTransform(){},fillText(t){this.text.push(t);},text:[],
  measureText(){return {width:100,actualBoundingBoxAscent:82,actualBoundingBoxDescent:18}}};
}
async function ready(s){for(let i=0;i<500&&!s.api.ready;i++)await sleep();assert.ok(s.api.ready);}
(async()=>{
 const s=scene(true),c=ctx(),words=page([tiny('神'),tiny('爱',20)]);
 assert.equal(s.streams(),0);assert.equal(s.api.paint(c,words,150,1,0,0),false);assert.equal(s.streams(),0);
 s.pref.matches=false;assert.equal(s.api.paint(c,words,150,1,0,0),false);await ready(s);
 assert.equal(s.streams(),1);assert.equal(s.api.paint(c,words,150,1,0,0),true);
 for(const y of [0,5,15,27])assert.ok([...Array(64)].every((_,x)=>c.img[(y*64+x)*4]>190));
 for(const x of [4,20])assert.ok([...Array(9)].some((_,y)=>[...Array(8)].some((_,i)=>c.img[((6+y)*64+x+i)*4]<180)));
 const excluded=['𬸊','𣎴','𮙋','🚂'],fall=[];
 assert.equal(s.api.paint(c,page(excluded.map((t,i)=>tiny(t,i*10))),1,1,0,0,z=>fall.push(z.text)),true);
 assert.deepEqual(fall,excluded,'all omitted original forms and future unknowns reach exact local fallback');
 assert.equal(s.api.paint(c,page([tiny('神🚂')]),1,1,0,0),false,'never rasterise a partial unrecognised multi-character slot');
 const unavailable=scene(false,false);
 assert.equal(unavailable.api.paint(c,words,1,1,0,0),false,'unsupported decompression falls back without throwing');
 // Use the actual adapter on one ink-dense original printed page, not just a synthetic layout.
 const e={window:s.w,atob,document:{createElement:()=>({getContext:()=>ctx()})}};
 s.w.PaperPage={};for(const f of ['data/bible-source.js','v25-original-data.js','v25-heading-frames.js','v25-live-rows.js','v25-paper-errata.js','v25-original-render.js'])
  vm.runInNewContext(fs.readFileSync(f,'utf8'),e,{filename:f});
 const d=s.w.V25OriginalData;d.installPack(150>>5,JSON.parse(fs.readFileSync('paper-pages/'+d.packs[150>>5])));
 const surf=ctx(230,338);s.w.PaperPage.paintImpression({getContext:()=>surf},d.pages[150],150,d.books,.48);
 assert.equal(surf.text.length,0,'no real-time text rasterisation for the fully covered page');assert.ok(surf.img);
 console.log('PASS licensed bitmap-only real page + real physical ink positions + explicit rare/unknown fallback + reduced motion + optional decoder');
})().catch(e=>{console.error(e);process.exitCode=1});
