'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const core = require('./v25/reader-core.js');

test('idle preheat belongs to one spread; cancellation, rejection and unavailable scheduler are safe',async()=>{
  const jobs=new Map(),paint=[];
  let id=0,blocked=false,busy=false,resolve;
  function schedule(fn,delay){jobs.set(++id,{fn,delay});return id;}
  function tick(delay){
    assert.equal(jobs.size,1);
    const [[key,job]]=jobs;assert.equal(job.delay,delay);jobs.delete(key);
    job.fn({timeRemaining:()=>5});
  }
  const queue=core.warmQueue({later:schedule,clear:key=>jobs.delete(key),
    idle:(fn,ms)=>{if(blocked)throw Error('idle denied');return schedule(fn,ms);},
    drop:key=>jobs.delete(key),now:()=>0});
  const fire=(work,preload=true)=>queue.start({work,live:()=>true,busy:()=>busy,preload});
  fire(function*(){yield new Promise(r=>{resolve=r;});paint.push('stale');});
  tick(290);tick(48);
  fire(function*(){paint.push('fresh');});
  resolve();await Promise.resolve();busy=true;
  tick(290);tick(48);busy=false;tick(240);tick(48);
  assert.deepEqual(paint,['fresh']);assert.equal(jobs.size,0);
  fire(function*(){throw Error('metrics unavailable');},false);
  tick(700);tick(undefined);assert.equal(jobs.size,0);
  fire(function*(){yield Promise.reject(Error('pack failed'));paint.push('wrong');});
  tick(290);tick(48);await Promise.resolve();assert.equal(jobs.size,0);
  fire(function*(){});tick(290);queue.stop();assert.equal(jobs.size,0);
  blocked=true;fire(function*(){});tick(290);
  assert.equal(jobs.size,0);assert.equal(queue.failures(),3);
  assert.deepEqual(paint,['fresh']);
});

test('render compatibility never grants native controls; touch is not a size', () => {
  const select = options=>core.environment({v25:true, coarse:false, ua:'Android', ...options});
  assert.deepEqual(select({}), {flatTouch:true, desktop:false, native:false});
  assert.deepEqual(select({host:true}), {flatTouch:true,desktop:false,native:true});
  assert.equal(select({host:'true'}).native,false);
  const convertible = select({ua:'Windows',coarse:true});
  assert.deepEqual(convertible,{flatTouch:true,desktop:true,native:false});
  const board = (w,h,env=select({}),multi=false)=>core.showCase({w,h},env,multi);
  assert.equal(board(719,900,convertible),false);
  assert.equal(board(720,900,convertible),true);
  assert.equal(board(720,500),false);
  assert.equal(board(959,500),false);
  assert.equal(board(960,500),true);
  assert.equal(board(960,960),false);
  assert.equal(board(599,900,select({ua:'Windows'})),false);
  assert.equal(board(600,800,select({ua:'Windows'})),true);
  assert.equal(board(390,700,convertible,true),true);
});

test('preserve camera unless explicitly routed; delivered spread wins over stale position', () => {
  const saved={page:10,spread:11,zoom:2};
  const entry=extra=>core.initialPosition({saved,first:2,last:12,...extra});
  assert.deepEqual(entry({}),{saved,spread:10,readingSide:0});
  assert.deepEqual(entry({delivered:8}),{saved,spread:8,readingSide:1});
  assert.deepEqual(entry({delivered:8,spread:100,page:12}),{saved:null,spread:12,readingSide:0});
  assert.deepEqual(entry({spread:-4}),{saved:null,spread:2,readingSide:1});
  assert.deepEqual(entry({saved:null}),{saved:null,spread:2,readingSide:1});
  const pos=core.bookmark({spread:10,readingSide:1,last:10,pose:{zoom:2,cx:12,cy:3,focus:'fit'},
    location:{page:10,ref:'1:1'},bookName:'创世记',precise:{page:9},edition:'test'});
  assert.deepEqual(pos,{spread:10,page:10,zoom:2,centerX:12,centerY:3,focus:'fit',
    bookName:'创世记',ref:'1:1',explicitRef:false,edition:'test'});
});

test('viewport intersection stays in local paper coordinates during resize', () => {
  const frame=vv=>core.visibleFrame({w:390,h:844},{left:5,top:10},vv);
  assert.deepEqual(frame(null),{left:0,top:0,right:390,bottom:844,w:390,h:844});
  assert.deepEqual(frame({offsetLeft:10,offsetTop:40,width:400,height:500}),
    {left:5,top:30,right:390,bottom:530,w:385,h:500});
  assert.equal(frame({offsetLeft:5,offsetTop:10,width:0,height:0}),null);
  const e={left:-20,right:980,bottom:720};
  assert.equal(core.fit({w:559,h:900},e),529/1000);
  assert.equal(core.fit({w:560,h:900},e),440/1000);
});

test('shelf: pair owner, strict thresholds and a retired callback after reset',()=>{
  const scheduled=[],cleared=[],hidden=[];
  const taps=core.shelfTaps({later:(fn,ms)=>scheduled.push({fn,ms})-1,
    clear:id=>cleared.push(id),hide:spread=>hidden.push(spread)});
  const ink=(t,extra={})=>taps.tap({x:0,y:0,t,spread:4,scale:1,defer:false,...extra});
  assert.equal(ink(1,{defer:true}),'defer');
  assert.equal(scheduled[0].ms,340);
  assert.equal(ink(336,{x:12}),'show');
  scheduled[0].fn();assert.deepEqual(cleared,[0]);assert.deepEqual(hidden,[]);
  for(const second of [{pointerType:'touch'},{scale:2},{spread:8},{x:12.1},{t:11},{t:347}]){
    taps.reset();assert.equal(ink(11),'pass');assert.equal(ink(44,second),'pass');
  }
  taps.reset();ink(12,{pointerType:'touch'});
  assert.equal(ink(200,{pointerType:'touch',y:30}),'show');
  ink(501,{defer:true});taps.reset();ink(501,{defer:true});
  scheduled[1].fn();assert.deepEqual(hidden,[]);
  scheduled[2].fn();scheduled[2].fn();assert.deepEqual(hidden,[4]);
});

test('handoff: A to B to A cannot claim an obsolete request, even after a late error',()=>{
  const owner=core.handoff();
  assert.equal(owner.cancel(),false);
  const a=owner.begin(),b=owner.begin();
  assert.equal(a(),false);
  assert.equal(owner.cancel(),true);
  const again=owner.begin();
  assert.equal(a(),false);assert.equal(b(),false);assert.equal(again(),true);
  assert.equal(again(),false);assert.equal(owner.cancel(),false);
});
