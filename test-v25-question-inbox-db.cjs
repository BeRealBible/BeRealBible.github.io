'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const load=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const table='paper_v25_inbox.questions',rpc='public.paper_v25_submit_question',sig=rpc+'(uuid,text)';

(async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated; create role unrelated;
      alter default privileges grant all on tables to anon, authenticated;
      alter default privileges grant execute on functions to anon, authenticated;
      grant usage on schema public to public;`);
    const rows=async(q,p)=>(await db.query(q,p)).rows;
    const first=async(q,p)=>(await rows(q,p))[0];
    const as=async role=>db.exec('reset role; set role '+role);
    const submit=(id,text)=>rows('select '+rpc+'($1::uuid,$2::text)::text as response',[id,text]);
    const denied=q=>assert.rejects(db.query(q),{code:'42501'});
    await db.exec(load('supabase/migrations/20261204000200_v25_question_inbox.sql'));
    assert.deepEqual(await rows('select * from '+table),[],'no backfill');
    const capacity='paper_v25_inbox.daily_capacity';
    const used=async()=>Number((await first('select accepted from '+capacity+" where day_utc=(now() at time zone 'UTC')::date"))?.accepted||0);
    assert.equal(await used(),0);
    assert.deepEqual(await rows(`select column_name,data_type from information_schema.columns
      where table_schema='paper_v25_inbox' and table_name='daily_capacity' order by ordinal_position`),
    [{column_name:'day_utc',data_type:'date'},{column_name:'accepted',data_type:'integer'}]);
    assert.deepEqual(await rows(`select column_name,data_type from information_schema.columns
      where table_schema='paper_v25_inbox' and table_name='questions' order by ordinal_position`),
    [{column_name:'receipt_id',data_type:'uuid'},{column_name:'submitted_on',data_type:'date'},{column_name:'question_text',data_type:'text'}]);
    assert.deepEqual(await rows(`select pronargs,proargnames,prorettype::regtype::text as result,provolatile,prosecdef
      from pg_proc where pronamespace='public'::regnamespace and proname='paper_v25_submit_question'`),
    [{pronargs:2,proargnames:['submission_id','question_text'],result:'void',provolatile:'v',prosecdef:true}]);
    const {rls}=await first('select relrowsecurity as rls from pg_class where oid=$1::regclass',[table]);assert.equal(rls,true);
    const {zone}=await first("select case when extract(hour from now() at time zone 'UTC')>=10 then 'Pacific/Kiritimati' else 'Etc/GMT+12' end as zone");
    await db.query("select set_config('TimeZone',$1,false)",[zone]);
    assert.equal((await first("select current_date<>(now() at time zone 'UTC')::date as diff")).diff,true);
    const id=randomUUID(),text='  引号「问题」\t\r\n𠀀 e\u0301 <原文>；\'保持原样\'  ';
    await as('unrelated');await denied('select '+rpc+"(gen_random_uuid(),'synthetic')");
    const results=[];
    for(const role of ['anon','authenticated']){
      await as(role);
      assert.equal((await first('select has_function_privilege(current_user,$1,\'EXECUTE\') as ok',[sig])).ok,true);
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",['synthetic-'+role]);
      results.push(await submit(id,role==='anon'?text:'different text with the same UUID'));
      for(const q of ['select * from '+table,'insert into '+table+" values (gen_random_uuid(),current_date,'synthetic')",
        'update '+table+" set question_text='x'",'delete from '+table,'truncate '+table,'select * from '+capacity,
        'insert into '+capacity+' values(current_date,0)','update '+capacity+' set accepted=0','delete from '+capacity,'truncate '+capacity])await denied(q);
      await assert.rejects(db.query('select '+rpc+'($1::uuid,$2::text,$3::text)',[id,text,'metadata']),{code:'42883'});
    }
    assert.deepEqual(results,[[{response:''}],[{response:''}]],'a duplicate cannot disclose or replace the first question');
    const maxId=randomUUID(),max='𠀀'.repeat(4000);
    await submit(maxId,max);
    for(const [rid,q] of [[null,'valid'],[id,null],[randomUUID(),''],[id,'\ufeff\u3000\u00a0\t\n'],
      [id,'a'.repeat(4001)],[randomUUID(),max+'𠀀'],['00000000-0000-0000-0000-000000000000','valid']]){
      await assert.rejects(submit(rid,q),e=>e.code==='22023'&&e.message==='Invalid question submission'&&!e.detail);
    }
    await db.exec('reset role');
    assert.deepEqual(await first(`select question_text, submitted_on=(statement_timestamp() at time zone 'UTC')::date as utc
      from ${table} where receipt_id=$1`,[id]),{question_text:text,utc:true});
    assert.equal((await first('select question_text from '+table+' where receipt_id=$1',[maxId])).question_text,max);
    assert.equal((await first('select count(*)::int as n from '+table)).n,2,'no duplicate rows');
    await db.exec(load('supabase/checks/verify_v25_question_inbox.sql'));
    assert.equal((await first('select count(*)::int as n from '+table)).n,2,'operator probe rolled back');
    assert.equal(await used(),2,'duplicate, invalid input and rolled-back probe consumed no slots');
    await as('anon');
    await db.exec("select "+rpc+"(gen_random_uuid(),'synthetic boundary row') from generate_series(1,4997)");
    await submit(id,'same receipt; do not consume the last slot');
    await db.exec('reset role');assert.equal(await used(),4999);
    await as('authenticated'); const last=randomUUID();await submit(last,'last available slot');
    for(const role of ['anon','authenticated']){
      await as(role);
      for(const rid of [randomUUID(),id,last])await assert.rejects(submit(rid,'synthetic question'),e=>
        e.code==='PT429'&&e.message==='Daily question inbox is full'&&!e.detail);
    }
    await db.exec('reset role');
    assert.equal(await used(),5000);
    assert.equal((await first('select count(*)::int as n from '+table)).n,5000);
    assert.equal((await first('select question_text from '+table+' where receipt_id=$1',[id])).question_text,text);
    console.log('PASS: original text, UTC date, UUIDv4, Unicode limits, role isolation, rollback; 5000 new receipts/day, no duplicate charge or existence oracle at capacity.');
  }finally{await db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
