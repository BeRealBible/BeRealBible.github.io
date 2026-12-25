'use strict';
// node test-v25-print-columns.cjs [--all]. No DOM, no account and no clock.
const assert = require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const src=__dirname, load=n=>require(path.join(src,n));
const profile=load('v25/line-layout.js'), core=load('v25/reader-core.js');
const content=load('v25/scripture.js').createContent(load('data/bible-source.js'));
const sandbox={atob};sandbox.window=sandbox;
vm.runInNewContext(fs.readFileSync(path.join(src,'v25-original-data.js'),'utf8'),sandbox);
const idx=sandbox.V25OriginalData, unit=704/profile.PAGE_HEIGHT, ox=(480-unit*profile.PAGE_WIDTH)/2;
const probe=[578,522,724,502,104,528,1169,1032,10];
const all=process.argv.includes('--all');
let pages=0,lanes=0,slots=0,wide=0,chapter=0,rubric=0;
const seen=new Set();
for(const file of Object.values(idx.packs)){
  const pack=JSON.parse(fs.readFileSync(path.join(src,'paper-pages',file),'utf8'));
  for(const p of Object.values(pack).flat()){
    if(!p||(!all&&!probe.includes(p.n)))continue;
    const tags=idx.tags(p.n), data=profile.decode(p,content,tags).line11;
    for(const row of data.rows.rows)for(const id of row.members){
      const w=data.words[id];
      assert.equal(w.printColumn,row.column,'print row owner page '+p.n+' slot '+id);
      slots++;
    }
    const cmds=data.words.map((w,i)=>{
      const [x,y,a,h]=w.box,role=tags[i].role;
      if(role==='chapter')chapter++;
      if(w.superscription)rubric++;
      return {physicalInk:true,role,x:ox+x*unit,y:y*unit,w:a*unit,h:h*unit,hideHatch:w.hideHatch,
        text:w.text,printColumn:w.printColumn,superscription:w.superscription};
    });
    const side=p.n%2,cols=core.printedColumns(cmds,side,profile);
    assert.equal(cols.length,2,p.n);
    if(p.n===578){
      assert.equal(cmds[357].text,'。');assert.equal(cmds[357].printColumn,0);
      assert(cmds[357].x+cmds[357].w/2>240,'actual cross-midpoint example');
      assert.equal(cmds[552].printColumn,1);assert(cmds[552].superscription);
    }
    for(const lane of cols){
      assert.equal(lane.id,side*2+lanes%2);
      assert(Math.abs(lane.right-lane.left-652*unit)<1e-8);
      for(const [w,isWide,share] of [[412,false,.84],[600,true,.72]]){
        const v={w,left:17};
        const f=core.columnFrame(lane,v,isWide,profile,.3,3.2);
        assert(Math.abs(f.scale-w*share/(652*unit))<1e-9);
        const lo=f.x+lane.inkLeft*f.scale-v.left,hi=v.w+v.left-f.x-lane.inkRight*f.scale;
        if(Math.min(lo,hi)<-.01){wide++; console.error('outside',p.n,lane.id,lo,hi);}
        const cap=core.columnFrame(lane,{w:1600,left:0},true,profile,.5,3.2);
        assert.equal(cap.scale,3.2);
      }
      lanes++;
    }
    if(probe.includes(p.n))seen.add(p.n);
    pages++;
  }
}
assert.equal(seen.size,probe.length);
if(all){assert.equal(pages,1233);assert.equal(lanes,2466)}
assert(chapter&&rubric);
assert.equal(wide,0);
console.log(JSON.stringify({pages,lanes,slots,wide,chapter,rubric}));
