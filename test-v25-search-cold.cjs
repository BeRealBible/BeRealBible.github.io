// Cold finder: bound the amount of work without a timing threshold tied to one CPU.
'use strict';
const assert=require('node:assert/strict');
const words=require('./v25/words.js');
const legacy=text=>Array.from(text,c=>c.normalize('NFKC').toLowerCase().replace(/\s+/gu,'')).join('');
const sample='神爱世人，甚至将他的独生子赐给他们，叫一切信他的，不至灭亡，反得永生。';
for(const text of [sample,'恩典　平安！“上帝”〈创〉〔神〕', 'ＡｂＣ 与ａＢＣ　１２：３',
                    'ΟΣ ＢΣ', 'e\u0301Ａ\u030A', '한', '😃 𠀀👩‍💻', 'ǰﬃİℳ', 'a\ud800X\udc00']){
  assert.equal(words.key(text),legacy(text),JSON.stringify(text));
}
assert.deepEqual(words.ranges('𠀀　ＡＢcﬃ', ['ab','ffi']),[[3,5],[6,7]]);
function countFolds(run){
  const normalize=String.prototype.normalize;
  let calls=0;
  try{
    String.prototype.normalize=function(...args){calls++;return normalize.apply(this,args);};
    run();
  }finally{String.prototype.normalize=normalize;}
  return calls;
}
let calls=countFolds(()=>words.key(sample.repeat(10)));
assert.ok(calls<=1,'normalizing ordinary scripture should not issue '+calls+' per-character calls');
console.log('PASS per-code-point search parity and bounded normalization work');

const {catalogue}=require('./v25/search-core.js'),{create}=require('./v25/scripture.js');
const fixture={edition:'test',joined:{GEN:{1003:4,1007:8}},books:[
  {code:'GEN',short:'创',name:'创世记',chapters:[{chapter:1,verses:[
    [1,'甲'],[2,'乙'],[3,'恩典 与平安'],[4,'-'],[5,' '],[6,'-'],[7,'恩点'],[8,'乙甲']
  ]}]},
  {code:'EXO',short:'出',name:'出埃及记',chapters:[{chapter:2,verses:[[1,'恩典'],[2,'爱']]}]}
]};
let lookups=0;
const paper={lookup(code,ref){lookups++;return code==='GEN'?+ref.slice(2):null;}};
const find=catalogue(fixture,null,create(fixture,paper));
assert.equal(lookups,0);
find.warm();
assert.equal(lookups,0,'warming text cannot eagerly resolve the entire print edition');
const hits=find('恩典');
assert.deepEqual(hits.map(r=>[r.code,r.ref,r.display,r.page]),
  [['GEN','1:3','1:3–4',3],['EXO','2:1','2:1',null]]);
assert.equal(lookups,hits.length,'resolve only returned hits');
assert.equal(find('恩典 平安')[0],hits[0]);
assert.equal(lookups,hits.length,'reuse resolved pages including null');
assert.equal(find('创1:4')[0],hits[0]);
assert.equal(find('恩点')[0].display,'1:7','an invalid join does not consume a verse');
assert.equal(find('-').length,0);
const fragments={edition:'print',contentEdition:'test',fragments:{
  GEN:[{id:'A',page:15,units:['GEN.1:3']},{id:'B',page:16,units:['GEN.1:3']}]
}};
assert.equal(catalogue(fixture,null,create(fixture,fragments))('恩典')[0].page,15);
console.log('PASS warm-up and cold queries resolve only returned pages, preserving joins and fragments');

// A text-only cold hit should not require folding every verse, even before
// the first slice runs. Raw rejection must not lose compatibility mappings.
const verses=Array.from({length:500},(_,i)=>[i+1,'以色列人，平平安安。']);
verses.push([501,'\uFA19　爱世人'],[502,'神爱世人']);
const book={code:'GEN',short:'创',name:'创世记',chapters:[{chapter:1,verses}]};
const corpus={edition:'test',books:[book]};
const cold=catalogue(corpus,null,create(corpus));
let first;
calls=countFolds(()=>{first=cold('神爱');});
assert.deepEqual(first.map(r=>[r.ref,r.key]),[['1:501','神爱世人'],['1:502','神爱世人']]);
assert.ok(calls<20,'fold hits and ambiguous strings, not every unrelated verse: '+calls);
assert.equal(cold('以色列').length,500);
assert.ok(cold('平按').bySound);
console.log('PASS cold literal, compatibility glyphs and homophone fallback');

// Compare a cold projection with the normal reading view, not with another
// projection. This also checks every scripture string against the old key.
const source=require('./data/bible-source.js');
const projection=create(source,paper),reading=create(source,paper);
let checked=0;
for(const {code} of source.books){
  const rows=reading.index(code).rows;
  let i=0;
  projection.visitSearchRows(code,(ref,text,display,page)=>{
    const row=rows[i++];
    assert.equal(ref,row.ref);assert.equal(text,row.text);assert.equal(display,row.display);
    assert.equal(page===undefined?projection.searchPage(code,ref):page,row.page);
    assert.equal(words.key(text),legacy(text),code+' '+ref);
    checked++;
  });
  assert.equal(i,rows.length);
}
console.log('PASS cold projection and exact legacy keys for',checked,'rows');
