'use strict';
// Two isolated simulated clients. Actual reader, sync queue, RPC payloads and SQL; no network.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const moduleAt=(dir,m)=>require(path.resolve(dir,'v25',m+'.js'));
const {describeSelection,createReferenceIndex}=moduleAt(__dirname,'study-qa');
const describe=objects=>describeSelection(objects,[{code:'GEN',name:'Genesis',short:'Gen'}]);
const desc=describe([{code:'GEN',ch:1,lo:24}]);
function mem(){const m=new Map();return {get length(){return m.size},key:i=>[...m.keys()][i],getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}}
(async()=>{
 const db=new PGlite(),scope=randomUUID(),second=randomUUID(),t=Date.UTC(2020,0,1);
 const query=async(q,args=[])=>(await db.query(q,args)).rows;
 try{
 await db.exec("create role authenticated;create role anon;create schema auth;create function auth.uid() returns uuid language sql stable as $$select current_setting('request.jwt.claim.sub')::uuid$$;create table auth.users(id uuid primary key);grant usage on schema auth to authenticated");
 await db.query('insert into auth.users values ($1),($2)',[scope,second]);
 const root=path.join(__dirname,'supabase/migrations');
 for(const f of fs.readdirSync(root).sort().filter(v=>v.includes('v25_note'))){
   if(f.endsWith('note_times.sql'))await db.query("insert into public.paper_v25_notes(user_id,note_key,refs,body,revision,last_mutation) values ($1,'OLD','[[\"GEN\",1,24,24]]','before',1,$2)",[scope,randomUUID()]);
   await db.exec(fs.readFileSync(path.join(root,f),'utf8'));
 }
 const user=async id=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
 await db.exec('set role authenticated');await user(scope);
 let sendCount=0,deltaReads=0,first;
 const fake=async(url,o)=>{
   const n=JSON.parse(o.body||'{}'),u=new URL(url),p=u.searchParams;
   let result;
   if(u.pathname.endsWith('/paper_v25_note_list_v2'))result=(await query('select public.paper_v25_note_list_v2() as rows'))[0].rows;
   else if(u.pathname.endsWith('/paper_v25_notes')){
     if(p.get('select')==='note_key,revision'){deltaReads++;result=await query('select note_key,revision from public.paper_v25_notes order by note_key');}
     else result=(await query('select note_key,refs,body,revision,anchor_objects from public.paper_v25_notes')).filter(r=>p.get('note_key').includes('"'+r.note_key+'"'));
   }else if(u.pathname.endsWith('/paper_v25_note_times_v1')){
     result=(await query('select public.paper_v25_note_times_v1($1::jsonb) as rows',[JSON.stringify(n.seeds)]))[0].rows;
   }else if(u.pathname.endsWith('/paper_v25_note_write_v4')){
     const args=[n.anchor_key,JSON.stringify(n.anchors),n.note_body,n.expected_revision,n.mutation_id,n.anchor_objects,n.created_ms,n.edited_ms];
     sendCount++;first??=args;
     result=(await query('select public.paper_v25_note_write_v4($1,$2,$3,$4,$5,$6,$7,$8) as row',args))[0].row;
   }else throw Error('unexpected request');
   return {ok:true,status:200,json:async()=>result};
 };
 const device=(dir,storage,online=()=>true,android=false)=>{
   const {createClient}=moduleAt(dir,'account'),{createStore}=moduleAt(dir,'notes'),{create}=moduleAt(dir,'note-sync');
   const client=createClient(fake,{url:'https://sim.invalid',noteSpanEnabled:true,noteReanchorEnabled:true,noteTimesEnabled:true});
   const model=createStore({storage,scope,describe,createIndex:createReferenceIndex});
   model.noteTimes=seeds=>client.noteTimes(null,seeds);
   return create({storage,scope,describe,sessionStorage:mem(),id:randomUUID,online,deltaSync:android,spansEnabled:true,
      transport:{list:known=>client.listNotes(null,known),write:n=>client.writeNote(null,n)},model});
 };
 const disk=mem(),original=moduleAt(__dirname,'notes').createStore({storage:disk,scope,describe,createIndex:createReferenceIndex});
 original.write({...desc,noteId:'OLD'},'before',null,t);
 const a=device(__dirname,disk);assert.ok(await a.refresh());
 const times=(d,k=desc.key)=>d.get(k)?.times;
 assert.deepEqual(times(a,'OLD'),{created:t,updated:t});
 const bDisk=mem(),dir=process.argv[2]||__dirname,android=!!process.argv[2];
 let online=true,b=device(dir,bDisk,()=>online,android);
 assert.ok(await b.refresh());assert.deepEqual(times(b,'OLD'),times(a,'OLD'));
 assert.equal((await query("select revision from public.paper_v25_notes where note_key='OLD'"))[0].revision,1);
 online=false;assert.ok(b.write(desc,'offline edit','local'));
 const before=times(b);assert.ok(before.created&&before.updated&&!('days' in before));assert.equal(sendCount,0);
 online=true;await b.syncNow();assert.equal(sendCount,1);assert.deepEqual(times(b),before);
 await a.refresh();assert.equal(a.get(desc.key).text,'offline edit');assert.deepEqual(times(a),before);
 const retry=(await query('select public.paper_v25_note_write_v4($1,$2,$3,$4,$5,$6,$7,$8) as row',[...first.slice(0,6),t,t]))[0].row;
 assert.deepEqual(retry.times,before);
 const bad=(await query('select public.paper_v25_note_write_v4($1,$2,$3,$4,$5,$6,$7,$8) as row',[...first.slice(0,2),'conflict',0,randomUUID(),null,t,t]))[0].row;
 assert.equal(bad.ok,false);
 b.dispose();await db.query("update public.paper_v25_notes set created_at=to_timestamp($1),updated_at=to_timestamp($1) where note_key='OLD'",[(t+5000)/1000]);
 b=device(dir,bDisk,()=>online,android);assert.ok(await b.refresh());
 assert.deepEqual(times(b,'OLD'),{created:t+5000,updated:t+5000});if(android)assert.ok(deltaReads>0);
 assert.ok(a.write(desc,'next edit','local'));await a.syncNow();await b.refresh();
 assert.equal(times(b).created,before.created);assert.ok(times(b).updated>before.updated);assert.deepEqual(times(b),times(a));
 await db.query('select public.paper_v25_note_times_v1($1::jsonb)',[JSON.stringify([{k:'OLD',r:1,c:t,u:t}])]);
 await a.refresh();assert.equal(times(a,'OLD').updated,t+5000);
 await db.query("select public.paper_v25_note_write_v3('OLD','[[\"GEN\",1,24,24]]','legacy edit',1,$1,null)",[randomUUID()]);
 await a.refresh();assert.equal(times(a,'OLD').created,t+5000);assert.ok(times(a,'OLD').updated>t+5000);
 a.dispose();b.dispose();await user(second);
 assert.deepEqual((await query("select public.paper_v25_note_times_v1('[]') as rows"))[0].rows,[]);
 await db.exec('reset role;set role anon');
 await assert.rejects(query("select public.paper_v25_note_times_v1('[]')"),{code:'42501'});
 console.log('PASS two-device timestamps, offline edits, retries, conflict, metadata-only refresh, seed, legacy client and account isolation',android?'merged Android':'web');
 }finally{await db.close()}
})().catch(e=>{console.error(e.message,e.stack?.split('\n').slice(1,4));process.exitCode=1});
