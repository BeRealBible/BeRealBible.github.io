'use strict';
const assert=require('node:assert/strict');
const {selection,walk}=require('./v25/memory-cards');
const scripture=require('./v25/scripture').create({books:['GEN','EXO'].map(code=>({code,
  chapters:[1,2].map(chapter=>({chapter,verses:Array.from({length:9},(_,i)=>[i+1,i===7?'-':'正文'])}))}))},
  {books:[{code:'GEN',joined:{1007:8}}],pages:[]});
const pick=(...refs)=>selection(scripture,refs.map(ref=>({code:'GEN',ref})));
assert.equal(pick('1:1').ref,'1:1');
assert.equal(pick('1:5','1:4','1:2','1:3','1:1','1:1').ref,'1:1–5');
assert.equal(pick('1:1-6'),null);
assert.equal(pick('1:5','1:3'),null);
assert.equal(pick('1:9','2:1'),null);
assert.equal(pick('1:1','bad'),null);
assert.equal(pick('1:4-7').ref,'1:4–8');
assert.equal(pick('1:3-7'),null);
assert.equal(selection(scripture,[{code:'GEN',ref:'1:1'},{code:'EXO',ref:'1:2'}]),null);
const deck=Array.from({length:15},(_,i)=>({id:i,count:i===0?5:0}));
for(const limit of [3,5,10,0]){
  const sample=walk(deck,limit);
  assert.equal(new Set(sample).size,limit||15);
  assert.equal(deck[0].id,0);
}
assert.equal(walk(deck,3,()=>.5).includes(deck[0]),false);
assert.equal(walk(deck,0,()=>.5).at(-1),deck[0]);
assert.equal(walk(deck.slice(0,2),5).length,2);
console.log('PASS 选段、合节、边界、带权无放回抽取');
