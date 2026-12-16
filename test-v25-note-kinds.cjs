'use strict';
// Synthetic clients and the real account RPC in a fresh in-memory PostgreSQL.
// No browser profile, production credentials, or network access.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const {randomUUID}=require('node:crypto');
const {createStore,KINDS}=require('./v25/notes.js');
const {describeSelection,createReferenceIndex}=require('./v25/study-qa.js');
const describe=objects=>describeSelection(objects,[{code:'GEN',name:'创世记',short:'创'}]);
const desc=describe([{code:'GEN',ch:1,lo:1}]),refs=[['GEN',1,1,1]],scope=randomUUID(),other=randomUUID();
const key='N:FEDCBA',old='GEN.1:1',note={...desc,noteId:key},body='只放在笔记正文\n不进类型索引';
function disk(){
  const data=new Map();
  return {data,get length(){return data.size;},key:i=>[...data.keys()][i],getItem:k=>data.get(k)??null,
    setItem(k,v){if(this.blocked)throw Error('quota');data.set(k,v);},removeItem:k=>data.delete(k)};
}
const create=storage=>createStore({storage,scope,describe,createIndex:createReferenceIndex});
async function main(){
  assert.deepEqual(KINDS,['感动','备注','摘抄','其他']);
  const store=disk(),legacyKey='paper-bible-v25-private-notes-v1:'+scope+':'+encodeURIComponent(old);
  const raw=JSON.stringify({id:old,text:'旧笔记',refs});
  store.setItem(legacyKey,raw);
  const local=create(store);
  assert.equal(local.get(old).kind,'感动');assert.equal(local.query(desc.objects)[0].kind,'感动');
  assert.equal(local.setKind(old,'unknown'),false);assert.equal(local.setKind('N:MISSING','摘抄'),false);
  assert.equal(local.setKind(old,'感动'),true);assert.equal(store.getItem(legacyKey),raw);
  store.blocked=true;assert.equal(local.setKind(old,'其他'),false);assert.equal(local.get(old).kind,'感动');
  store.blocked=false;
  const db=new PGlite(),edition='note-kinds-v1';
  try{
    await db.exec("create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);"+
      "grant usage on schema auth to authenticated;create function auth.uid() returns uuid language sql stable as $$select current_setting('request.jwt.claim.sub')::uuid$$");
    await db.query('insert into auth.users values ($1),($2)',[scope,other]);
    await db.exec(fs.readFileSync(path.join(__dirname,'supabase/migrations/20261123000100_v25_account.sql'),'utf8'));
    const user=id=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    const rpc=async(name=edition,patch={})=>(await db.query("select public.paper_v25_sync($1,$2::jsonb,'{}') as result",[name,JSON.stringify(patch)])).rows[0].result;
    await db.exec('set role anon');await assert.rejects(rpc(),{code:'42501'});
    await db.exec('reset role;set role authenticated');await user(scope);
    const cloud=new Map([[old,{note_key:old,body:'旧笔记',refs,revision:1}]]);
    const mutations=[],calls=[];
    let fail=false,gate,online=true,active=true,delta=false;
    function device(storage,sessionStorage,dir=__dirname){
      const mod=file=>require(path.resolve(dir,'v25',file+'.js'));
      const model=mod('notes').createStore({storage,scope,describe,createIndex:createReferenceIndex});
      model.noteKinds=async edits=>{
        calls.push(edits);
        if(fail)throw Error('connection lost');
        const reply=await rpc(edition,edits);
        if(gate)await gate();
        return reply;
      };
      return mod('note-sync').create({model,describe,storage,sessionStorage,scope,active:()=>active,online:()=>online,
        id:randomUUID,spansEnabled:true,deltaSync:true,transport:{
          async list(known){
            if(known instanceof Map&&known.size)delta=true;
            return [...cloud.values()].filter(r=>known?.get(r.note_key)!==r.revision);
          },
          async write(n){
            mutations.push(n);
            const row={body:n.text,refs:n.refs,revision:n.revision+1,note_key:n.noteKey};
            cloud.set(n.noteKey,row);return {ok:true,revision:row.revision};
          }
        }});
    }
    const tab=disk();let a=device(store,tab);
    await a.refresh();assert.equal(store.getItem(legacyKey),raw);assert.deepEqual(await rpc(),{});
    online=false;
    assert.equal(a.write({...note,kind:'摘抄'},body),true);
    assert.equal(a.get(key).kind,'摘抄');assert.equal(a.get(key).text,body);
    const clocks=a.get(key).times;
    a.dispose();a=device(store,tab);
    assert.equal(a.get(key).kind,'摘抄');assert.ok(a.hasPending());
    online=true;await a.syncNow();assert.equal(a.hasPending(),false);
    assert.equal(mutations.length,1);assert.equal(mutations[0].text,body);assert.ok(!('kind' in mutations[0]));
    assert.deepEqual(Object.values(await rpc()),['2']);
    const second=process.argv[2]||__dirname,b=device(disk(),disk(),second);
    await b.refresh();assert.equal(b.get(key).kind,'摘抄');assert.equal(b.get(old).kind,'感动');
    assert.equal(b.get(old).times,undefined);
    fail=true;assert.equal(a.setKind(key,'备注'),true);
    await assert.rejects(a.syncNow(),/类型/);assert.ok(a.status(key).pending);
    a.dispose();a=device(store,tab);assert.equal(a.get(key).kind,'备注');
    fail=false;await a.syncNow();
    assert.equal(b.setKind(old,'其他'),true);await b.syncNow();await a.refresh();
    assert.equal(a.get(old).kind,'其他');assert.equal(b.get(key).kind,'备注');
    assert.equal(a.get(old).times,undefined);assert.deepEqual(a.get(key).times,clocks);assert.equal(mutations.length,1);
    let start,finish;const entered=new Promise(ok=>{start=ok;});
    gate=()=>new Promise(ok=>{gate=null;finish=ok;start();});
    a.setKind(key,'其他');await entered;a.setKind(key,'感动');finish();
    await a.syncNow();await b.refresh();
    assert.equal(b.get(key).kind,'感动');assert.equal(a.get(key).kind,'感动');assert.equal(mutations.length,1);
    assert.equal(a.setKind(key,'摘抄'),true);await a.syncNow();
    assert.ok(a.write({...note,kind:'感动'},body+'!'));
    assert.ok(a.reanchor(key,describe([{code:'GEN',ch:2}])));await a.syncNow();
    assert.equal(a.get(key).kind,'摘抄');assert.equal(a.get(key).text,body+'!');assert.deepEqual(a.get(key).refs,[['GEN',2]]);
    assert.ok(a.remove({...describe([{code:'GEN',ch:2}]),noteId:key},body+'!'));await a.syncNow();
    assert.deepEqual(Object.values(await rpc()).sort(),['0','3']);await b.refresh();
    assert.equal(b.get(key),undefined);assert.equal(b.get(old).kind,'其他');
    for(const patch of calls)for(const [name,value] of Object.entries(patch)){
      assert.match(name,/^paper-bible-v25-trails-v1:kind:[a-f0-9]{64}:note-kinds-v1$/);
      assert.match(value,/^[0-3]$/);
    }
    active=false;assert.equal(a.setKind(old,'感动'),false);
    assert.deepEqual(await rpc('physical-821d'),{});assert.deepEqual(await rpc('memory-v1'),{});
    await user(other);assert.deepEqual(await rpc(),{});
    a.dispose();b.dispose();
    console.log('PASS note kinds: unchanged legacy data, offline restart, failed and concurrent edits, explicit reset, clocks, re-anchor, deletion, RLS and independent partitions',delta?'Android delta':'web');
  }finally{await db.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
