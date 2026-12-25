'use strict';
const assert=require('node:assert/strict');
const {selection,walk}=require('./v25/memory-cards');
const scripture=require('./v25/scripture').create({joined:{GEN:{1007:8}},books:['GEN','EXO'].map(code=>({code,
  chapters:[1,2].map(chapter=>({chapter,verses:Array.from({length:9},(_,i)=>[i+1,i===7?'-':'正文'])}))}))},
  {books:[{code:'GEN'},{code:'EXO',joined:{1007:8}}],pages:[]});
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
// Both the printed selection and the editor can pass overlapping aliases.
const joined=pick('1:9','1:8','1:5-7','1:7');
assert.equal(joined.id,'GEN.1:5–9');
assert.deepEqual(joined.rows.map(row=>row.ref),['1:5','1:6','1:7','1:9']);
assert.deepEqual(selection(scripture,joined.rows),joined);
assert.equal(pick(),null);
assert.equal(selection(scripture,[{code:'EXO',ref:'1:7'},{code:'EXO',ref:'1:9'}]),null,
  'a missing verse is not a joined verse');
const deck=Array.from({length:15},(_,i)=>({id:i,count:i===0?5:0}));
for(const limit of [3,5,10,0]){
  const sample=walk(deck,limit);
  assert.equal(new Set(sample).size,limit||15);
  assert.equal(deck[0].id,0);
}
assert.equal(walk(deck,3,()=>.5).includes(deck[0]),false);
assert.equal(walk(deck,0,()=>.5).at(-1),deck[0]);
assert.equal(walk(deck.slice(0,2),5).length,2);
// Active readers suspend statistics and pass equal weights. Draws must not
// reorder the underlying journal, clone its entries, or repeat a card.
const equal=Object.freeze([0,1,2].map(id=>Object.freeze({id,count:0})));
const draw=limit=>{const values=[.8,.1,.4];return walk(equal,limit,()=>values.shift());};
assert.deepEqual(draw(0),[equal[1],equal[2],equal[0]]);
assert.equal(draw(1)[0],equal[1]);
assert.deepEqual(walk([],3),[]);
console.log('PASS 选段、合节、边界、带权无放回抽取');
