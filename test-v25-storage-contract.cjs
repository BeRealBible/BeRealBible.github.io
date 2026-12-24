'use strict';
// Run with Node; no browser, real account or local user data.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {test}=require('node:test');
const path=require('node:path'),root=path.resolve(process.argv[2]||__dirname);
const {create}=require(path.join(root,'text-selection.js')),{createProfile}=require(path.join(root,'v25/account.js'));
const win={addEventListener(){}};
vm.runInNewContext(fs.readFileSync(path.join(root,'v25-original-storage.js'),'utf8'),{window:win});
const position='paper-bible-position-v1',edition='paper',suffix=':'+edition;
const rows=['GEN.1:1','GEN.1:2'].map(id=>({id}));
const key=row=>'paper-bible-highlights-v1:library:'+row.id;
const mark=row=>key(row)+'~mark~verse';
function store(){
  const data=new Map();
  return {data,get length(){return data.size;},key:i=>[...data.keys()][i],
    getItem:k=>data.get(k)??null,
    setItem(k,v){if(this.reject?.(k))throw new DOMException('full','QuotaExceededError');data.set(k,String(v));}};
}
function open(raw,version=edition){
  const storage=win.makeV25PhysicalStorage(raw,{edition:version});
  const stage={dataset:{},ownerDocument:{defaultView:win},addEventListener(){}};
  // Exercise the actual physical adapter + the same pen used by floating scripture.
  const pen=create({stage,papers:[],storage,scripture:{}}).verseHighlights;
  return {storage,pen,shown:()=>rows.map(pen.reader())};
}
test('a guest can still read and highlight if storage is absent, denied or full',()=>{
  const full=store();full.reject=()=>true;
  const denied=()=>{throw new DOMException('denied','SecurityError');};
  for(const raw of [undefined,{getItem:denied,setItem:denied},full,{...store(),setItem:()=>false}]){
    const view=open(raw);
    assert.equal(view.pen.toggle(rows).durable,false);
    assert.deepEqual(view.shown(),[true,true]);
    assert.deepEqual(open(raw).shown(),[false,false]);
  }
});
test('partly written marks and failed erasures never count as fully saved',()=>{
  const raw=store(),view=open(raw);
  raw.reject=k=>k===mark(rows[1])+suffix;
  assert.equal(view.pen.toggle(rows).durable,false);
  assert.deepEqual(view.shown(),[true,true]);
  assert.deepEqual(open(raw).shown(),[true,false]);
  raw.reject=null;
  assert.deepEqual(view.pen.toggle(rows),{remove:true,durable:true});
  assert.deepEqual(open(raw).shown(),[false,false]);
  assert.equal(view.pen.toggle(rows).durable,true);
  raw.reject=()=>true;
  assert.deepEqual(view.pen.toggle(rows),{remove:true,durable:false});
  assert.deepEqual(view.shown(),[false,false]);
  assert.deepEqual(open(raw).shown(),[true,true]);
});
test('a failed page marker cannot orphan ink and is retried after recovery',()=>{
  const raw=store(),view=open(raw),one=rows.slice(0,1);
  raw.reject=k=>k.endsWith('~used'+suffix);
  assert.equal(view.pen.toggle(one).durable,false);
  assert.deepEqual(view.shown(),[true,false]);
  assert.equal(raw.data.size,0);
  raw.reject=null;
  assert.equal(view.pen.toggle(one).durable,true);
  assert.equal(raw.getItem(key(rows[0])+'~used'+suffix),'1');
  assert.equal(view.pen.toggle(one).durable,true);
  assert.deepEqual(open(raw).shown(),[true,false]);
});
test('filling gaps retries a transient mark in the same selection',()=>{
  const raw=store(),view=open(raw);
  raw.reject=k=>k===mark(rows[0])+suffix;
  assert.equal(view.pen.toggle(rows.slice(0,1)).durable,false);
  assert.deepEqual(view.shown(),[true,false]);
  raw.reject=null;
  assert.deepEqual(view.pen.toggle(rows),{remove:false,durable:true});
  assert.deepEqual(open(raw).shown(),[true,true]);
});
test('position warns once per outage, preserves the last good bookmark, and recovers',()=>{
  const raw=store(),{storage}=open(raw),notices=[];
  storage.onPositionWarning(message=>notices.push(message));
  const save=page=>storage.setItem(position,JSON.stringify({page}));
  assert.equal(save(10),true);
  raw.reject=()=>true;
  assert.equal(save(20),false);
  storage.setItem('paper-bible-reading-history-v1','{}');
  assert.equal(save(21),false);
  assert.equal(notices.length,1);
  assert.match(notices[0],/阅读位置/);
  assert.equal(storage.getItem(position),'{"page":21}');
  assert.equal(open(raw).storage.getItem(position),'{"page":10}');
  raw.reject=null;
  assert.equal(save(22),true);
  assert.equal(open(raw).storage.getItem(position),'{"page":22}');
  raw.reject=()=>true;
  save(23);
  assert.equal(notices.length,2);
});
test('RAM is scoped to this adapter; editions, guest and two real profile adapters stay separate',()=>{
  const raw=store(),guest=open(raw);
  const profile=id=>open(createProfile(raw,{id,prefix:'lab',edition}).adapter);
  const alice=profile('A'),bob=profile('B');
  alice.pen.toggle(rows);
  assert.deepEqual(profile('A').shown(),[true,true]);
  assert.deepEqual(bob.shown(),[false,false]);
  assert.deepEqual(guest.shown(),[false,false]);
  raw.reject=()=>true;
  guest.pen.toggle(rows.slice(1));
  assert.deepEqual(guest.shown(),[false,true]);
  assert.deepEqual(open(raw,'other').shown(),[false,false]);
  assert.deepEqual(open(raw).shown(),[false,false]);
  assert.deepEqual(alice.shown(),[true,true]);
  assert.deepEqual(bob.shown(),[false,false]);
});
