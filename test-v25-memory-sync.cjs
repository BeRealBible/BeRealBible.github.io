'use strict';
// Run with node from the web or Android candidate checkout. All scopes, storage,
// browser events and network responses are synthetic. No external dependencies.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const factory = require(path.resolve(process.cwd(), 'v25/memory-sync.js'));
const A = 'local-test:aaaaaaaa-0000-4000-8000-000000000001';
const B = 'local-test:bbbbbbbb-0000-4000-8000-000000000002';
const legacy = scope => 'paper:v25:memory:1:' + (scope || 'guest');
const card = (code, ref, count=0) => ({code,ref,count});
const x = card('GEN','1:1–2'), y = card('PSA','23:1'), z = card('JHN','3:16–17');
const id = r => r.code + '.' + r.ref;
const key = (r,pinned=false) => 'paper-bible-v25-trails-v1:memory:' + (pinned?'pin:':'') + id(r) + ':memory-v1';
const pin = r => key(r,true);
const marked = r => ({...r,pinned:true});
const listed = (d,...rows) => assert.deepEqual(d.api.records().map(id).sort(),rows.map(id).sort());
const synced = async d => assert.equal(await d.api.sync(),true);
function storage() {
  const disk = new Map();
  return {
    failWrites:false, get length(){return disk.size;}, key:i=>[...disk.keys()][i]??null,
    getItem:k=>disk.get(k)??null, removeItem:k=>disk.delete(k),
    setItem(k,v){if(this.failWrites)throw Error('Quota exceeded');disk.set(k,String(v));}
  };
}
function cloud() {
  const states = new Map(), calls = [];
  const read = scope => ({...states.get(scope)});
  // The deployed RPC uses guest_import || previous_state || changes (jsonb).
  // guest_import here consists exclusively of the signed-in legacy library.
  function apply(scope,changes,seed) {
    const body = {...seed,...read(scope),...changes};
    states.set(scope,body);
    return {...body};
  }
  return {calls,read,apply};
}
function device(server,scope=A,rows,disk=storage()) {
  if(rows)disk.setItem(legacy(scope),JSON.stringify(rows));
  const win = new EventTarget(), document = new EventTarget(), timers = new Map();
  let serial=0;
  Object.assign(document,{hidden:false,getElementById:()=>null});
  const d={win,disk,timers,changed:0,reply:null};
  const acct={
    notesScope:scope,
    async memoryExchange(owner,changes,seed){
      assert.ok(owner && owner===acct.notesScope,'no guest or foreign upload');
      for(const part of [changes,seed])for(const [k,v] of Object.entries(part)){
        assert.match(k,/^paper-bible-v25-trails-v1:memory:(?:pin:)?[A-Z0-9]{3}\.\d+:\d+(?:–\d+)?:memory-v1$/);
        assert.equal(typeof v,'string');
      }
      const sent=structuredClone({owner,changes,seed});
      server.calls.push(sent);
      if(!win.navigator.onLine)throw Error('Offline');
      const result=()=>server.apply(sent.owner,sent.changes,sent.seed);
      return d.reply?d.reply(result,sent):result();
    }
  };
  Object.assign(win,{Event,CustomEvent,document,localStorage:disk,V25Account:acct,navigator:{onLine:true},
    setTimeout(f,ms){timers.set(++serial,{f,ms});return serial;},clearTimeout:n=>timers.delete(n)});
  win.addEventListener('paper-memory-changed',()=>d.changed++);
  d.login=s=>{acct.notesScope=s;win.dispatchEvent(new Event('paper-note-scope-changed'));};
  d.api=factory(win);
  d.api.connect(()=>true);d.api.bind(acct.memoryExchange);
  return d;
}
test('only a visible card deck requests fast sync, not a shared highlight view',async()=>{
  const d=device(cloud());
  for(const [open,ink,delay] of [[false,false,30000],[true,false,5000],[true,true,30000]]){
    d.win.document.getElementById=id=>id==='memory-deck'?{open,hasAttribute:name=>ink&&name==='data-highlights'}:null;
    await synced(d);
    assert.deepEqual([...d.timers.values()].map(t=>t.ms),[delay]);
  }
});
function holdNext(d) {
  // Server has applied the request; only the response is delayed.
  const ready=Promise.withResolvers(), gate=Promise.withResolvers();
  const writing=d.api.hasPending();
  d.reply=(result,{changes})=>{
    if(writing&&!Object.keys(changes).length)return result();
    d.reply=null;
    const snapshot=result();
    ready.resolve();
    return gate.promise.then(()=>snapshot);
  };
  const done=d.api.sync();
  return {ready:ready.promise,release:gate.resolve,done};
}
test('v1 merge: both device orders, overlapping and repeated ranges, original order and local counts',async()=>{
  for(const reverse of [false,true]){
    const s=cloud(), web=device(s,A,[{...x,count:3},y,{...x,count:2}]), app=device(s,A,[z,marked(x)]);
    const [first,second]=reverse?[app,web]:[web,app];
    assert.deepEqual(web.api.records().map(id),[id(x),id(y)]);
    await synced(first);
    const original=s.read(A)[key(x)];
    await synced(second);await synced(first);await synced(second);
    for(const d of [web,app]){
      listed(d,x,y,z);
      assert.equal(d.api.records().find(r=>id(r)===id(x)).pinned,true);
    }
    assert.deepEqual(web.api.records(),[...app.api.records()].map(r=>id(r)===id(x)?{...r,count:3}:r));
    assert.equal(s.read(A)[key(x)],original,'existing cloud membership wins over imported seed');
    assert.equal(Object.keys(s.read(A)).length,4);
    assert.ok(s.calls.every(c=>!Object.keys(c.changes).length),'old cards are never replacement edits');
    assert.ok(first.changed>0,'remote additions signal the open library');
  }
});
test('empty account and empty new device do not erase another device',async()=>{
  const s=cloud(), empty=device(s);
  await synced(empty);listed(empty);assert.deepEqual(s.read(A),{});
  const web=device(s,A,[x]);await synced(web);await synced(empty);listed(empty,x);
  const blank=device(s,A,[]);await synced(blank);listed(blank,x);
  assert.deepEqual(s.calls.at(-1).changes,{});
});
test('guest is local only; login, account switch and logout keep three libraries distinct',async()=>{
  const s=cloud(), d=device(s,null,[x]);
  d.api.save([z,x],d.api.records());assert.equal(await d.api.sync(),false);
  assert.equal(s.calls.length,0);assert.equal(d.timers.size,0);
  d.login(A);listed(d);d.api.save([y],d.api.records());await synced(d);
  assert.equal(s.read(A)[key(x)],undefined);assert.equal(s.read(A)[key(z)],undefined);
  d.login(B);listed(d);await synced(d);assert.deepEqual(s.read(B),{});
  d.login(null);listed(d,z,x);d.login(A);listed(d,y);
});
test('offline queue survives reload; replay adds, pins and deletes without losing remote additions',async()=>{
  const s=cloud(), old=device(s,A,[x,y]);await synced(old);
  old.win.navigator.onLine=false;
  old.api.save([z,marked(y)],old.api.records());
  await assert.rejects(old.api.sync(),/Offline/);listed(old,z,y);
  const remote=card('ROM','8:28'), app=device(s,A,[remote]);await synced(app);
  const reopened=device(s,A,undefined,old.disk);listed(reopened,z,y);await synced(reopened);
  const replay=s.calls.at(-1).changes;
  assert.equal(replay[key(x)],'0');assert.equal(replay[pin(y)],'1');assert.ok(replay[key(z)]);
  await synced(app);listed(app,y,z,remote);assert.equal(app.api.records().find(r=>id(r)===id(y)).pinned,true);
  await synced(reopened);assert.deepEqual(s.calls.at(-1).changes,{},'acknowledged mutations drain');
});
test('edits made during a request are not acknowledged by its stale response',async()=>{
  const s=cloud(), d=device(s,A,[x,y]);await synced(d);
  d.api.save([marked(x),y],d.api.records());
  const flight=holdNext(d);await flight.ready;
  assert.equal(s.read(A)[pin(x)],'1');
  d.api.save([z,x],d.api.records()); // cancel the very pin in flight, add a new card, delete another
  const parallel=d.api.sync();
  assert.equal(s.calls.length,4,'concurrent callers share a preflight and one mutation');
  flight.release();assert.deepEqual(await Promise.all([flight.done,parallel]),[true,true]);
  assert.equal(s.calls.length,6);
  assert.equal(s.read(A)[pin(x)],'0');assert.equal(s.read(A)[key(y)],'0');
  const observer=device(s);await synced(observer);listed(observer,x,z);
  assert.deepEqual(observer.api.records(),d.api.records());
});
test('unpin and deletion beat stale first imports; pin edits never rewrite membership',async()=>{
  const s=cloud(), owner=device(s,A,[marked(x),y]);await synced(owner);
  owner.api.save([x,y],owner.api.records());await synced(owner);
  assert.deepEqual(s.calls.at(-1).changes,{[pin(x)]:'0'});
  const late=device(s,A,[marked(x)]);await synced(late);
  assert.ok(!late.api.records().find(r=>id(r)===id(x)).pinned);
  owner.api.save([y],owner.api.records());await synced(owner);
  const older=device(s,A,[marked(x),z]);await synced(older);listed(older,y,z);
  late.api.save([marked(x),y],late.api.records());await synced(late);listed(late,y,z);
  assert.equal(s.read(A)[key(x)],'0','a late pin cannot resurrect a deleted card');
  await synced(owner);owner.api.save([x,...owner.api.records()],owner.api.records());await synced(owner);
  assert.ok(!owner.api.records().find(r=>id(r)===id(x)).pinned,'re-add must not inherit an orphaned pin');
});
test('old replies after switching accounts cannot populate the other library or clear old pending edits',async()=>{
  const s=cloud(), d=device(s,A,[x]);await synced(d);
  d.api.save([z,x],d.api.records());const flight=holdNext(d);await flight.ready;
  d.login(B);listed(d);d.api.save([y],d.api.records());await synced(d);
  const before=s.read(B), changes=d.changed;
  flight.release();assert.equal(await flight.done,false);
  assert.equal(d.changed,changes);listed(d,y);assert.deepEqual(s.read(B),before);
  d.login(A);listed(d,x,z);await synced(d);assert.deepEqual(s.calls.at(-1).changes,{});
  assert.equal(s.calls.filter(c=>c.changes[key(z)]).length,1,'lost ack is probed only');
  assert.equal(s.read(A)[key(y)],undefined);assert.equal(s.read(B)[key(x)],undefined);
});
test('A to B to A before a reply invalidates that response even though the account id matches again',async()=>{
  const s=cloud(), d=device(s,A,[x]);await synced(d);
  const other=device(s,A,[z]);await synced(other);
  const delayed=holdNext(d);await delayed.ready;
  d.login(B);d.login(A);delayed.release();
  assert.equal(await delayed.done,false);listed(d,x);
  await synced(d);listed(d,x,z);
});
test('failed, truncated, malformed and inconsistent acknowledgments preserve the local deck and retry queue',async()=>{
  for(const reply of [
    ()=>{throw Error('transport unavailable');},
    ()=>null,()=>[],()=>({}),
    result=>({...result(),[key(z)]:'bad'}),
    result=>({...result(),[pin(x)]:'2'}),
    result=>({...result(),[key(x)]:'333'}),
    result=>({...result(),'paper-bible-position-v1:physical-821d':'1'}),
    result=>{const partial=result();delete partial[key(y)];return partial;}
  ]){
    const s=cloud(), d=device(s,A,[x,y]);await synced(d);
    d.api.save([z,y],d.api.records());const saved=d.api.records();
    d.reply=(send,{changes})=>Object.keys(changes).length?reply(send):send();
    await assert.rejects(d.api.sync());
    assert.deepEqual(d.api.records(),saved);
    assert.equal(s.calls.at(-1).changes[key(x)],'0');assert.equal(d.api.hasPending(),true);
    const retry=device(s,A,undefined,d.disk);
    if(s.read(A)[key(z)]){await synced(retry);listed(retry,y,z);}
    else{await assert.rejects(retry.api.sync(),/冲突/);assert.equal(retry.api.conflicts().length,1);}
    assert.deepEqual(s.calls.at(-1).changes,{},'recovery checks state, never rewrites');
    assert.equal(s.calls.filter(c=>c.changes[key(x)]==='0').length,1);
  }
});
test('broken local data or quota failure must not erase a known-good library',async()=>{
  const s=cloud(), d=device(s,A,[x]);await synced(d);
  d.disk.failWrites=true;
  assert.throws(()=>d.api.save([],d.api.records()),/Quota/);listed(d,x);
  const bad=device(s,A,[y]);bad.disk.setItem(legacy(A),'[');
  await assert.rejects(bad.api.sync());assert.equal(bad.disk.getItem(legacy(A)),'[');
  assert.equal(s.calls.length,2);assert.ok(s.read(A)[key(x)]);
});
test('connecting, editing, returning online and resuming a visible page queue automatic sync',async()=>{
  const s=cloud(),d=device(s);
  const scheduled=()=>[...d.timers.values()].some(t=>t.ms===0);
  assert.ok(scheduled());await synced(d);
  d.api.save([x],d.api.records());assert.ok(scheduled());
  d.win.navigator.onLine=false;
  d.api.save([x,y],d.api.records());assert.equal(d.timers.size,0);
  d.win.navigator.onLine=true;d.win.dispatchEvent(new Event('online'));
  assert.ok(scheduled());await synced(d);
  d.win.document.hidden=true;d.win.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(d.timers.size,0);
  d.win.document.hidden=false;d.win.document.dispatchEvent(new Event('visibilitychange'));
  assert.ok(scheduled());
  d.login(null);assert.equal(d.timers.size,0);
});
test('cloud committed before network loss: reload probes the exact mutations, no second write',async()=>{
  const s=cloud(), d=device(s,A,[x]);await synced(d);
  d.api.save([marked(z)],d.api.records());
  d.reply=(send,{changes})=>{const r=send();if(Object.keys(changes).length)throw Error('Response lost');return r;};
  await assert.rejects(d.api.sync(),/Response lost/);
  const sent=s.calls.at(-1).changes;
  const next=device(s,A,undefined,d.disk);await synced(next);
  assert.equal(sent[key(x)],'0');assert.ok(sent[key(z)]);
  assert.deepEqual(s.calls.at(-1).changes,{});
  assert.equal(s.calls.filter(c=>c.changes[key(z)]).length,1);
  assert.deepEqual(next.api.records(),[marked(z)]);
  const observer=device(s);await synced(observer);
  assert.deepEqual(observer.api.records(),[marked(z)]);
});
