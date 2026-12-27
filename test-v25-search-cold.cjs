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
const normalize=String.prototype.normalize;
let calls=0;
try{
  String.prototype.normalize=function(...args){calls++;return normalize.apply(this,args);};
  words.key(sample.repeat(10));
}finally{String.prototype.normalize=normalize;}
assert.ok(calls<=1,'normalizing ordinary scripture should not issue '+calls+' per-character calls');
console.log('PASS per-code-point search parity and bounded normalization work');
