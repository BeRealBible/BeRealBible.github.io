'use strict';
// Synthetic only: exercise the real selection form, with inert mock controls
// and no real browser, personal data, credentials, backend or external engine.
const test=require('node:test'),assert=require('node:assert/strict');
const {create,tooLong}=require('./v25/question-inbox.js'),{makeSearchForm}=require('./text-selection.js');
const site='https://berealbible.github.io',api='https://hynbvjhzzavlyavhymva.supabase.co',key='sb_publishable_synthetic_key';
const caution='AI搜索引擎的回答可能偏向广义福音派观点，并有可能出现错误，请谨慎参考。';
function fixture(){
  const script={id:'paper-question-inbox',dataset:{enabled:'true'}},requests=[],opened=[],order=[];let seq=0;
  function el(tag){
    return {tag,ownerDocument:doc,children:[],listeners:new Map(),dataset:{},style:{},textContent:'',value:'',
      append(...x){this.children.push(...x);},appendChild(x){this.append(x);},insertBefore(x,p){this.children.splice(this.children.indexOf(p),0,x);},
      setAttribute(){},focus(){},addEventListener(n,f){this.listeners.set(n,f);},removeEventListener(n,f){if(this.listeners.get(n)===f)this.listeners.delete(n);},
      emit(type,args={}){return this.listeners.get(type)?.({type,currentTarget:this,preventDefault(){},...args});},requestSubmit(submitter){return this.emit('submit',{submitter});}};
  }
  const doc={currentScript:script,getElementById:()=>script,createElement:el},win={location:{origin:site,pathname:'/'},document:doc,
    V25_ACCOUNT_CONFIG:{url:api,notesOrigin:site,pagesIsolationVerified:true,publishableKey:key},navigator:{},crypto:{randomUUID:()=>'00000000-0000-4000-8000-'+String(++seq).padStart(12,'0')},
    AbortController,setTimeout,clearTimeout,open(...args){order.push('open');opened.push(args);return null;},
    fetch(...args){order.push('site');requests.push(args);return Promise.resolve({ok:true,status:204});}};
  for(const prop of ['V25Account','localStorage','sessionStorage','PAPER_READER_STORAGE'])Object.defineProperty(win,prop,{get(){throw Error('must not read '+prop);}});
  function form(valid=()=>true){
    win.V25QuestionInbox=create(win);const {form,field}=makeSearchForm(doc,win,'合成引用：绝不提交本站',{valid,cancel:()=>{}});
    const flat=n=>[n,...n.children.flatMap(flat)],all=flat(form),byText=t=>all.find(x=>x.textContent===t);
    return {form,field,button:byText('秘塔 AI 搜索'),actions:all.filter(x=>x.type==='submit'),
      cancel:byText('取消'),byText,status:all.find(x=>x.className==='paper-inbox-status'),hints:all.filter(x=>x.tag==='small'&&!x.hidden).map(x=>x.textContent)};
  }
  return {win,doc,script,requests,opened,order,form};
}
const click=(b,user=true)=>b.emit('click',{isTrusted:user});
test('fail closed except the exact approved site, backend and release switch; no personal storage',()=>{
  const a=fixture();a.win.location.pathname='/index.html';assert.ok(create(a.win));
  for(const mod of [
    x=>x.win.location.origin='http://berealbible.github.io',x=>x.win.location.origin='https://berealbible.github.io.fake.example',
    x=>x.win.location.origin='https://appassets.androidplatform.net',x=>x.win.location.pathname='/v25/index.html',
    x=>x.script.dataset.enabled='false',x=>x.doc.currentScript=null,x=>x.doc.getElementById=()=>null,x=>x.script.id='paper-question-counts',
    x=>x.win.V25_ACCOUNT_CONFIG.pagesIsolationVerified=false,x=>x.win.V25_ACCOUNT_CONFIG.notesOrigin='https://other.example',
    x=>x.win.V25_ACCOUNT_CONFIG.url='https://other.supabase.co',x=>x.win.V25_ACCOUNT_CONFIG.publishableKey='sb_secret_synthetic',
  ]){const x=fixture();mod(x);assert.equal(create(x.win),null);assert.equal(x.requests.length,0);const f=x.form();assert.deepEqual(f.hints,[caution]);assert.equal(f.status,undefined);assert.equal(f.button.type,'submit');}
});
const shortcut=(f,key='ctrlKey',extra={})=>f.field.emit('keydown',{key:'Enter',[key]:true,isTrusted:true,...extra});
test('one authentic search sends only UUID + the unmodified question, and opens the selected engine first',async()=>{
  const x=fixture(),f=x.form();assert.deepEqual(f.actions,[f.button]);assert.deepEqual(f.hints,[caution]);assert.ok(f.cancel&&!f.field.name);
  assert.equal(f.byText('提交给本站并搜索'),undefined);assert.equal(f.byText('仅搜索'),undefined);
  const original='  合成例句？\n𠮷\t结尾  ';f.field.value=original;f.field.emit('input');f.field.emit('keydown',{key:'Enter',isTrusted:true});
  await click(f.button,false);f.form.requestSubmit();f.form.requestSubmit(f.button);
  await shortcut(f,'ctrlKey',{isTrusted:false});await shortcut(f,'ctrlKey',{repeat:true});
  f.field.emit('compositionstart');await click(f.button);await shortcut(f);f.field.emit('compositionend');
  assert.equal(x.requests.length+x.opened.length,0);
  await click(f.button);assert.deepEqual(x.order,['open','site']);assert.equal(f.status.hidden,true);
  const [url,options]=x.requests[0];assert.equal(url,api+'/rest/v1/rpc/paper_v25_submit_question');
  assert.deepEqual(JSON.parse(options.body),{submission_id:'00000000-0000-4000-8000-000000000001',question_text:original});
  assert.deepEqual(options.headers,{apikey:key,'Content-Type':'application/json'});assert.deepEqual([options.method,options.credentials,options.redirect,options.referrerPolicy,options.cache],['POST','omit','error','no-referrer','no-store']);
  assert.ok(options.signal instanceof AbortSignal);assert.equal(new URL(x.opened[0][0]).hostname,'metaso.cn');assert.equal(new URL(x.opened[0][0]).searchParams.get('q'),'合成引用：绝不提交本站\n\n'+original.trim());
  await click(f.button);assert.equal(x.opened.length,2);assert.equal(x.requests.length,1,'an accepted question is not stored twice');
  for(const [i,key] of ['ctrlKey','metaKey'].entries()){f.field.value=original+i;f.field.emit('input');await shortcut(f,key);}
  assert.equal(x.opened.length,4);assert.equal(x.requests.length,3);
  f.field.value=original;f.field.emit('input');await shortcut(f);assert.equal(x.requests.length,3);
  f.form.dispose();await click(f.button);await shortcut(f);assert.equal(x.opened.length,5);
});
test('4000 Unicode code points inclusive; oversized questions still open externally without ever posting/truncating',async()=>{
  const x=fixture(),f=x.form(),limit='𠮷'.repeat(4000);assert.ok(!tooLong(limit)&&tooLong(limit+'。'));
  f.field.value=limit+'。';await click(f.button);assert.match(f.status.textContent,/4000/);assert.equal(x.requests.length,0);assert.equal(x.opened.length,1);
  assert.ok(new URL(x.opened[0][0]).searchParams.get('q').endsWith(limit+'。'));
  f.field.value=limit;f.field.emit('input');await click(f.button);assert.equal(JSON.parse(x.requests[0][1].body).question_text,limit);
  f.field.value='  \n ';await click(f.button);assert.equal(x.requests.length,1);assert.equal(x.opened.length,2);
  const stale=x.form(()=>false);stale.field.value='合成';await click(stale.button);assert.equal(x.requests.length,1);
});
test('in-flight sends do not block searches; failures do not retry; same-form manual retries reuse UUID until disposal',async()=>{
  const x=fixture(),f=x.form(),done=[];
  x.win.fetch=(...args)=>{x.requests.push(args);return new Promise(r=>done.push(r));};f.field.value='合成：第一次';
  const first=click(f.button);assert.ok(!f.button.disabled&&f.status.hidden);
  await click(f.button);assert.equal(x.requests.length,1);assert.equal(x.opened.length,2);
  f.field.value='合成：另一个';f.field.emit('input');const other=click(f.button);
  assert.equal(x.requests.length,2);assert.equal(x.opened.length,3);
  done[0]({ok:true,status:202});await first;assert.ok(f.status.hidden,'stale result must not cover newer question');
  done[1]({ok:true,status:204});await other;
  f.field.value='合成：第一次';f.field.emit('input');const p=click(f.button);assert.equal(x.requests[2][1].body,x.requests[0][1].body);
  done[2]({ok:false,status:403});await p;assert.match(f.status.textContent,/未能确认问题是否已保存/);
  await Promise.resolve();assert.equal(x.requests.length,3);
  const retry=shortcut(f);assert.equal(x.requests[3][1].body,x.requests[0][1].body);
  done[3]({ok:true,status:200});await retry;assert.ok(f.status.hidden);
  f.form.dispose();const next=x.form();next.field.value=f.field.value;const again=click(next.button);done[4]({ok:true,status:204});await again;
  assert.notEqual(JSON.parse(x.requests[4][1].body).submission_id,JSON.parse(x.requests[3][1].body).submission_id);
});
