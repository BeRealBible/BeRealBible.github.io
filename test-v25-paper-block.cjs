'use strict';
const assert=require('node:assert/strict');
const M=require('./book-material.js'),B=require('./v25/paper-block.js'),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
for(const pages of [0,1,2,3,4,7,128,1253,1254,1947]){
  const last=M.compute(Infinity,pages).maxSpread;
  const samples=[-20,0,2,4,Math.floor(last/4)*2,last-2,last,last+200];
  for(const from of samples)for(const to of samples){
    const a=M.compute(from,pages),b=M.compute(to,pages),m=M.transfer(from,to,pages),r=M.transfer(to,from,pages);
    assert.equal(m.leftSheets+m.movingSheets+m.rightSheets,Math.ceil(pages/2));
    assert.equal(m.leftSheets+(m.direction<0?m.movingSheets:0),a.leftSheets);
    assert.equal(m.rightSheets+(m.direction>0?m.movingSheets:0),a.rightSheets);
    assert.equal(m.leftSheets+(m.direction>0?m.movingSheets:0),b.leftSheets);
    assert.equal(m.rightSheets+(m.direction<0?m.movingSheets:0),b.rightSheets);
    near(m.leftDepth+m.movingDepth+m.rightDepth,a.totalDepth);near(m.movingDepth,r.movingDepth);
    near(m.direction,-r.direction);
    for(const x of [0,.1,.3,.5,.66,.92,1]){
      const frame=B.riffle(m,x),air=frame.layers.filter(l=>l.p>0&&l.p<1);
      assert.ok(frame.layers.length<=8,'bounded work, even across the whole book');
      assert.ok(frame.layers.every(l=>Number.isInteger(l.sheets)&&l.sheets>0&&l.p>=0&&l.p<=1));
      near(frame.layers.reduce((sum,l)=>sum+l.sheets,0),m.movingSheets);
      near(frame.leftSheets+air.reduce((n,l)=>n+l.sheets,0)+frame.rightSheets,a.totalSheets);
      near(frame.leftDepth+air.reduce((n,l)=>n+l.depth,0)+frame.rightDepth,a.totalDepth);
      for(const l of frame.layers)near(l.depth,l.sheets*m.sheetDepth);
      if(x===0||x===1){
        const rest=x===0?a:b;near(frame.leftSheets,rest.leftSheets);near(frame.rightSheets,rest.rightSheets);
        assert.equal(air.length,0,'no airborne stock at rest');
      }
    }
  }
}
const one=M.transfer(4,6,1200),many=M.transfer(4,1004,1200);
// The first readable spread keeps absolute face IDs 8/9. Four PDF lead-in
// sheets are outside this edition's book, on every path and in both directions.
const genesis=M.compute(8,1272,[{first:9},{first:953}],8);
assert.equal(genesis.totalSheets,632);assert.equal(genesis.leftSheets,0);
assert.equal(genesis.rightSheets,632);assert.equal(genesis.bookStates[0].sheet,0);
assert.equal(M.sampleTurn(8,-1,20,.5,1272,[],8).spread,8);
for(const [from,to] of [[0,8],[8,952],[952,8],[8,1228],[1228,8],[1268,1260]]){
  const plan=M.transfer(from,to,1272,8),start=Math.max(from,8);
  assert.deepEqual([plan.from,plan.to,plan.movingSheets],[start,to,Math.abs(start-to)/2]);
  for(const p of [0,.25,.5,.75,1]){
    const f=B.riffle(plan,p),air=f.layers.filter(l=>l.p>0&&l.p<1);
    assert.equal(f.leftSheets+f.rightSheets+air.reduce((n,l)=>n+l.sheets,0),632);
    assert.ok(f.layers.every(l=>Math.min(l.frontPage,l.backPage)>=9));
  }
}
near(many.movingDepth,one.movingDepth*500);assert.equal(M.transfer(12,12,1200).movingDepth,0);
for(const [from,to] of [[4,6],[6,4]]){
  const m=M.transfer(from,to,1200);
  for(const t of [0,.2,.5,.8,1]){
    const g=B.geometry(m,t);assert.ok(g.front.concat(g.back).flat().every(Number.isFinite));
    for(const back of [false,true]){
      const a=g.point(0,0,back),b=g.point(1,0,back),h=g.point(.5,0,back);
      near(a[0],B.W);near(a[1],0); // sewn gutter stays pinned
      if(t===.5){
        assert.ok(Math.hypot(h[0]-(a[0]+b[0])/2,h[1]-(a[1]+b[1])/2)>4,'a flexible leaf has an actual curved profile');
        near(Math.abs(g.front[1][0]-g.back[1][0]),m.movingDepth);
      }
    }
  }
}
for(const count of [1,2,3,7,500])for(const dir of [-1,1]){
  const from=dir>0?4:1004,m=M.transfer(from,from+dir*2*count,1200);
  const start=B.riffle(m,0),seen=new Set();let prev=start,overlap=false,splitEnds=false;
  if(count<=3)assert.equal(start.layers.length,count,'short turns release individual leaves');
  for(let tick=1;tick<=100;tick++){
    const f=B.riffle(m,tick/100),air=f.layers.filter(l=>l.p>0&&l.p<1);
    assert.deepEqual(f.layers.map(l=>[l.index,l.sheets]),start.layers.map(l=>[l.index,l.sheets]));
    for(let i=0;i<f.layers.length;i++){
      assert.ok(f.layers[i].p>=prev.layers[i].p,'no lift or landing runs backwards');
      if(i)assert.ok(f.layers[i-1].p>=f.layers[i].p,'the next page never overtakes the last');
    }
    if(air.length>=2&&Math.max(...air.map(l=>l.p))-Math.min(...air.map(l=>l.p))>.12)overlap=true;
    if(f.layers[0]?.p===1&&f.layers.at(-1)?.p===0&&air.length)splitEnds=true;
    for(const l of air)seen.add(l.index);
    prev=f;
  }
  assert.equal(seen.size,start.layers.length,'each leaf or representative group really turns');
  if(count>1)assert.ok(overlap,'interleaved, visibly different angles rather than a single rigid packet');
  if(count===500)assert.ok(splitEnds,'some stock has landed while some has not yet lifted');
}
console.log('PASS conserved left/air/right stock throughout; successive lift, separated angles, ordered landing, both directions and bounded work');
