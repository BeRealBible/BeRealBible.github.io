'use strict';
// Exercise the production jump clock/camera without timing wall-clock CI.
const assert=require('node:assert/strict'),M=require('./book-material.js'),Jump=require('./v25/packet-jump.js');
function film(from,to,pose){
  const w=390,h=844,scale=Math.min((w-16)/1040,(h-16)/775,1);
  const wide={scale,x:w/2-480*scale,y:h/2-362*scale,w,h},a={...wide,...pose};
  const frames=[],scheduled=new Map();let seq=0,time=0,commits=0,cancels=0,zoom=0,landedAt=null;
  const event={addEventListener(){},removeEventListener(){}};
  const pen={setTransform(){},fillRect(){},translate(){},scale(x){zoom=x;},drawImage(){}};
  const win={...event,devicePixelRatio:1,V25PaperBlock:{W:480,H:704,
    riffle:(plan,p)=>({p,layers:[]}),drawRiffle:(c,m,s)=>frames.push({time,p:s.p,zoom}),
    texture:()=>({}),releaseTexture(){},strip(){}},matchMedia:()=>event,
    requestAnimationFrame(fn){scheduled.set(++seq,fn);return seq;},cancelAnimationFrame(id){scheduled.delete(id);}};
  const doc={...event,defaultView:win,createElement:()=>({...event,style:{},setAttribute(){},getContext:()=>pen,remove(){this.isConnected=false;}})};
  const stage={ownerDocument:doc,appendChild(c){c.isConnected=true;}};
  const ctrl=Jump.create(stage,{pose:()=>a,paint(){}});
  ctrl.start({block:M.transfer(from,to,1272),onFinish(){commits++;landedAt=time;},onCancel(){cancels++;}});
  while(scheduled.size&&time<5200){
    const callbacks=[...scheduled.values()];scheduled.clear();callbacks.forEach(f=>f(time));time+=8;
  }
  assert.equal(scheduled.size,0,'an unattended jump completes');
  assert.equal(commits,1);assert.equal(cancels,0);
  const beginning=frames[0].time,end=frames.at(-1).time,lift=frames.find(f=>f.p>0).time;
  return {pull:lift-beginning,turn:landedAt-lift,focus:end-landedAt,frames,landedAt};
}
const view={scale:1.7,x:-925,y:-60};
for(const [from,to] of [[8,1228],[1228,8]]){
  const f=film(from,to,view);
  assert.ok(f.pull>=570&&f.pull<=640,'ease away from a close-up');
  assert.ok(f.turn>=1450&&f.turn<=1550,'give distant passing sheets time to separate');
  assert.ok(f.focus>=880&&f.focus<=950,'ease back to the real reading position');
  const settled=f.frames.filter(x=>x.time>=f.landedAt);
  assert.ok(settled.every((x,i)=>!i||x.zoom>=settled[i-1].zoom));
  assert.ok(Math.abs(settled.at(-1).zoom-view.scale)<.005);
}
const fit=film(8,22),near=film(8,22,view);
assert.ok(near.turn>=735&&near.turn<=800,'near sheets slow too, without taking as long as a whole book');
assert.ok(fit.pull<200&&fit.focus<200,'no long invented wait when the camera is already in place');
console.log('PASS both directions: measured clock slows paging and focus; no unnecessary wait at matching cameras');
