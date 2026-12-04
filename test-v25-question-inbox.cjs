'use strict';
// Synthetic only: exercise the real selection form, with inert mock controls
// and no real browser, personal data, credentials, backend or external engine.
const test=require('node:test'),assert=require('node:assert/strict');
const {create,tooLong}=require('./v25/question-inbox.js'),{makeSearchForm}=require('./text-selection.js');
const site='https://berealbible.github.io',api='https://hynbvjhzzavlyavhymva.supabase.co',key='sb_publishable_synthetic_key';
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
    return {form,field,site:byText('提交给本站并搜索'),only:byText('仅搜索'),cancel:byText('取消'),status:all.find(x=>x.className==='paper-inbox-status'),
      message:all.find(x=>x.textContent.includes('完整问题将保存'))};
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
  ]){const x=fixture();mod(x);assert.equal(create(x.win),null);assert.equal(x.requests.length,0);const f=x.form();assert.equal(f.site,undefined);assert.equal(f.only,undefined);}
});
test('only the explicit trusted site button posts; body is exactly UUID + unmodified question; external engine remains separate',async()=>{
  const x=fixture(),f=x.form();assert.equal(f.site.type,'button');assert.equal(f.only.type,'submit');assert.ok(!f.field.name);
  assert.match(f.message.textContent,/姓名、联系方式/);assert.match(f.message.textContent,/完整问题将保存/);
  const original='  合成例句？\n𠮷\t结尾  ';f.field.value=original;f.field.emit('input');f.field.emit('keydown',{key:'Enter'});
  await click(f.site,false);assert.equal(x.requests.length+x.opened.length,0);
  f.field.emit('compositionstart');await click(f.site);f.field.emit('compositionend');assert.equal(x.requests.length+x.opened.length,0);
  f.form.requestSubmit();f.form.requestSubmit(f.only);f.field.emit('keydown',{key:'Enter',ctrlKey:true});assert.equal(x.requests.length,0);assert.equal(x.opened.length,3);
  await click(f.site);assert.deepEqual(x.order.slice(-2),['open','site']);assert.match(f.status.textContent,/本站已保存/);
  const [url,options]=x.requests[0];assert.equal(url,api+'/rest/v1/rpc/paper_v25_submit_question');
  assert.deepEqual(JSON.parse(options.body),{submission_id:'00000000-0000-4000-8000-000000000001',question_text:original});
  assert.deepEqual(options.headers,{apikey:key,'Content-Type':'application/json'});assert.deepEqual([options.method,options.credentials,options.redirect,options.referrerPolicy,options.cache],['POST','omit','error','no-referrer','no-store']);
  assert.ok(options.signal instanceof AbortSignal);assert.equal(new URL(x.opened.at(-1)[0]).searchParams.get('q'),'合成引用：绝不提交本站\n\n'+original.trim());
  await click(f.site);assert.equal(x.requests.length,1,'already accepted, unchanged form is not written a second time');
  f.form.requestSubmit(f.only);assert.match(f.status.textContent,/本次仅搜索，未提交给本站/);f.form.dispose();await click(f.site);assert.equal(x.requests.length,1);
});
test('4000 Unicode code points including astral characters is inclusive; over limit is never truncated and can still be searched externally',async()=>{
  const x=fixture(),f=x.form(),limit='𠮷'.repeat(4000);assert.ok(!tooLong(limit)&&tooLong(limit+'。'));
  f.field.value=limit+'。';await click(f.site);assert.match(f.status.textContent,/4000/);assert.equal(x.requests.length+x.opened.length,0);
  f.form.requestSubmit(f.only);assert.equal(x.opened.length,1);assert.equal(x.requests.length,0);
  f.field.value=limit;f.field.emit('input');await click(f.site);assert.equal(JSON.parse(x.requests[0][1].body).question_text,limit);
  f.field.value='  \n ';await click(f.site);assert.equal(x.requests.length,1);
  const stale=x.form(()=>false);stale.field.value='合成';await click(stale.site);assert.equal(x.requests.length,1);
});
test('ambiguous failures cannot claim success: no automatic retries, explicit resend reuses UUID; draft changes and closing discard it',async()=>{
  const x=fixture(),f=x.form();let done;
  x.win.fetch=(...args)=>{x.requests.push(args);return new Promise(r=>{done=r;});};f.field.value='合成：第一次';
  const first=click(f.site);assert.equal(f.site.disabled,true);assert.match(f.status.textContent,/正在提交/);
  await click(f.site);assert.equal(x.requests.length,1);f.form.requestSubmit(f.only);assert.match(f.status.textContent,/此前的提交/);
  done({ok:true,status:202});await first;assert.equal(f.site.disabled,false);assert.match(f.status.textContent,/未能确认本站是否已保存/);assert.match(f.status.textContent,/仅搜索.*不提交/);
  assert.equal(x.requests.length,1);let p=click(f.site);assert.equal(x.requests[1][1].body,x.requests[0][1].body);done({ok:true,status:204});await p;
  f.field.value='合成：第二次';f.field.emit('input');p=click(f.site);
  assert.notEqual(JSON.parse(x.requests[2][1].body).submission_id,JSON.parse(x.requests[1][1].body).submission_id);
  f.form.dispose();done({ok:true,status:204});await p;const next=x.form();next.field.value=f.field.value;p=click(next.site);done({ok:true,status:204});await p;
  assert.notEqual(JSON.parse(x.requests[2][1].body).submission_id,JSON.parse(x.requests[3][1].body).submission_id);
});
