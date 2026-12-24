'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {searchColumn,windowRange,landing,slipScale}=require('./v25/slip-core');
test('search columns respect available width, rank and magnification',()=>{
  for(const w of [320,520,640,768,820,980,1152,1350,1480,1900]){
    for(const scale of [.88,1,1.3,1.7,2.1])for(const count of [1,2,3]){
      const columns=Array.from({length:count},(_,rank)=>searchColumn(w,scale,count,rank));
      if(count===1||w<count*Math.max(275,216*scale)+(count-1)*14){
        assert.ok(columns.every(x=>x===null));continue;
      }
      for(const [rank,col] of columns.entries()){
        assert.ok(col.width>=216*scale&&col.offset>=0);
        assert.ok(col.width+col.offset<=w+.01);
        if(rank)assert.ok(col.offset>=columns[rank-1].offset+columns[rank-1].width+13.99);
      }
    }
  }
});
test('slips keep caller geometry independent of font, page numbering and DOM',()=>{
  const box={left:10,top:20,right:1200,bottom:740};
  const first={left:45,right:410,top:152,bottom:615,head:192};
  const target=landing(box,350,340,{left:125,right:160,top:190,bottom:224},[first]);
  assert.equal(target.top,first.top);assert.ok(target.left>=first.right+12);
  assert.equal(slipScale(.5,true),.88);assert.equal(slipScale(2,false),1);
  assert.deepEqual(windowRange(2,4,-1,5),{lo:1,hi:3});
});
