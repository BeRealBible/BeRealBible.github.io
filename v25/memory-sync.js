/* A separate, account-only collection of passage bookmarks. The existing
   profile RPC atomically applies missing keys, then explicit edits, under
   the user's row lock. Never send a snapshot as a replacement deck. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory;
  else root.V25MemorySync=factory(root);
})(globalThis,function(win){
  'use strict';
  const base='paper:v25:memory:1:',journal='paper:v25:memory-sync:1:';
  const prefix='paper-bible-v25-trails-v1:memory:',suffix=':memory-v1';
  const key=id=>prefix+id+suffix,pin=id=>key('pin:'+id),idOf=r=>r.code+'.'+r.ref;
  const address=/^([A-Z0-9]{3})\.([1-9]\d{0,2}:[1-9]\d{0,2}(?:–[1-9]\d{0,2})?)$/;
  const owner=()=>win.V25Account?.notesScope||null;
  const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
  const requireValid=ok=>{if(!ok)throw Error('背经卡片数据不完整，已保留本机记录');};
  let valid=()=>true,generation=0,flight=null,timer,transport,connected=false,failed=false;
  const pending=()=>win.dispatchEvent(new win.Event('paper-personal-dirty'));
  function check(id){
    const match=address.exec(id);
    requireValid(match&&valid({code:match[1],ref:match[2]}));
  }
  function checked(map){
    requireValid(object(map));
    for(const [name,value] of Object.entries(map)){
      requireValid(name.startsWith(prefix)&&name.endsWith(suffix)&&typeof value==='string');
      const id=name.slice(prefix.length,-suffix.length),flag=id.startsWith('pin:');
      check(flag?id.slice(4):id);
      requireValid(flag?/^[01]$/.test(value):/^-?\d{1,16}$/.test(value)&&Number.isSafeInteger(Number(value)));
    }
    return map;
  }
  function legacy(scope){
    const rows=JSON.parse(win.localStorage.getItem(base+(scope||'guest'))||'[]');
    requireValid(Array.isArray(rows));
    for(const row of rows){
      requireValid(object(row)&&Number.isSafeInteger(row.count)&&row.count>=0);
      check(idOf(row));
    }
    return rows;
  }
  function state(scope){
    const text=win.localStorage.getItem(journal+scope);
    if(text!==null){
      const s=JSON.parse(text);
      requireValid(object(s)&&object(s.counts));
      checked(s.remote);checked(s.seed);checked(s.pending);
      return s;
    }
    // v1 has only a newest-first array. Preserve that relative order rather
    // than inventing dates. Only positive old pins seed a missing flag.
    const s={remote:{},seed:{},pending:{},counts:{}};
    legacy(scope).forEach((r,i)=>{
      const id=idOf(r);
      s.seed[key(id)]??=String(-1-i);
      if(r.pinned)s.seed[pin(id)]='1';
      if(r.count)s.counts[id]=Math.max(s.counts[id]||0,r.count);
    });
    return s;
  }
  function visible(s){
    const all={...s.seed,...s.remote,...s.pending},rows=[];
    for(const [k,value] of Object.entries(all)){
      const id=k.slice(prefix.length,-suffix.length);
      if(id.startsWith('pin:')||value==='0')continue;
      const [code,ref]=id.split('.');
      const row={code,ref,count:s.counts[id]||0};
      if(all[pin(id)]==='1')row.pinned=true;
      rows.push(row);
    }
    return rows.sort((a,b)=>Number(all[key(idOf(b))])-Number(all[key(idOf(a))])||(idOf(a)<idOf(b)?-1:1));
  }
  function records(){
    const scope=owner();
    return scope?visible(state(scope)):legacy(null);
  }
  // Manual sync waits for several independent collections. Recheck the queue
  // at the end, not only when this collection's earlier RPC finished.
  function hasPending(){
    const scope=owner();if(!scope)return false;
    try{
      const s=state(scope);
      return failed||Object.keys(s.pending).length>0||Object.keys(s.seed).length>0;
    }catch{return true;}
  }
  function persist(scope,s){
    // One durable write includes visible rows AND the offline queue. The
    // legacy mirror is for older tabs; it is never re-imported after success.
    const text=JSON.stringify(s);
    if(win.localStorage.getItem(journal+scope)===text)return;
    win.localStorage.setItem(journal+scope,text);
    try{win.localStorage.setItem(base+scope,JSON.stringify(visible(s)));}catch{}
  }
  function save(rows){
    const scope=owner();
    if(!scope){win.localStorage.setItem(base+'guest',JSON.stringify(rows));return;}
    const s=state(scope),before=new Map(visible(s).map(r=>[idOf(r),r]));
    let stamp=Date.now();
    for(const row of rows){
      const id=idOf(row),old=before.get(id);check(id);
      if(!old){
        const restoring=(s.pending[key(id)]??s.remote[key(id)])==='0';
        s.pending[key(id)]=String(stamp--);
        if(restoring||row.pinned)s.pending[pin(id)]=row.pinned?'1':'0';
      }else if(!!old.pinned!==!!row.pinned)s.pending[pin(id)]=row.pinned?'1':'0';
      before.delete(id);
    }
    for(const id of before.keys()){
      s.pending[key(id)]='0';s.pending[pin(id)]='0';delete s.counts[id];
    }
    persist(scope,s);if(Object.keys(s.pending).length)pending();schedule(0);
  }
  const changed=()=>win.dispatchEvent(new win.Event('paper-memory-changed'));
  // Without shared Web Locks another tab may already have committed a
  // newer edit. Do not replace that receipt (including a deletion) with
  // an older snapshot. A late write or lost reply needs a durable retry.
  function latest(scope,sent,reply){
    const s=state(scope);
    let stale=false,repair=false;
    for(const [k,value] of Object.entries(s.remote)){
      const wrote=Object.hasOwn(sent.pending,k);
      if(value===reply?.[k]||value===sent.remote[k]&&!wrote)continue;
      if(Object.hasOwn(s.pending,k)){
        // Normal in-flight edits are drained by exchange. If the pending
        // value came back around to ours over a new receipt, keep it too.
        if(value!==sent.remote[k]&&s.pending[k]===sent.pending[k])stale=true;
        continue;
      }
      stale=true;
      if(wrote&&sent.pending[k]!==value){s.pending[k]=value;repair=true;}
    }
    if(repair)persist(scope,s);
    if(stale)throw Error('另一阅读页已更新背经卡片，本次同步未确认，请重试。');
    return s;
  }
  async function exchange(scope,epoch){
    const current=()=>epoch===generation&&owner()===scope;
    while(current()){
      const sent=state(scope);
      let remote;
      try{remote=await transport(scope,sent.pending,sent.seed);}
      catch(error){if(current())latest(scope,sent,null);throw error;}
      if(!current())return false;
      const s=latest(scope,sent,remote);
      checked(remote);
      // A truncated response, wrong edition or empty fallback is NOT deletion.
      for(const map of [sent.remote,sent.seed,sent.pending])
        for(const k of Object.keys(map))requireValid(Object.hasOwn(remote,k));
      for(const [k,v] of Object.entries(sent.pending))requireValid(remote[k]===v);
      const before=visible(s);
      for(const [k,v] of Object.entries(sent.pending))if(s.pending[k]===v)delete s.pending[k];
      s.seed={};s.remote=remote;
      persist(scope,s);
      if(JSON.stringify(before)!==JSON.stringify(visible(s)))changed();
      if(!Object.keys(s.pending).length)return true; // edits during flight are sent next
    }
    return false;
  }
  function schedule(delay){
    win.clearTimeout(timer);
    if(connected&&owner()&&!win.document.hidden&&win.navigator.onLine!==false)
      timer=win.setTimeout(()=>sync().catch(()=>{}),delay);
  }
  function sync(){
    const scope=owner(),epoch=generation;
    if(!scope||!connected||!transport)return Promise.resolve(false);
    if(flight)return flight;
    const run=()=>exchange(scope,epoch);
    // Restricted contexts can reject access before returning a promise.
    // Keep entry into the local deck independent from network coordination.
    let work;
    try{work=win.navigator.locks?win.navigator.locks.request(journal+scope,run):run();}
    catch(error){work=Promise.reject(error);}
    flight=work.then(ok=>{
      if(epoch===generation&&ok)failed=false;
      return ok;
    },error=>{
      if(epoch===generation&&owner()===scope){failed=true;pending();}
      if(error?.name==='SecurityError'||error?.name==='QuotaExceededError')
        throw Error('本机存储或权限受限，请检查后重试。');
      throw error;
    }).finally(()=>{
      if(epoch!==generation)return;
      flight=null;
      const dialog=win.document.getElementById('memory-deck');
      schedule(dialog?.open&&!dialog.hasAttribute('data-highlights')?5000:30000);
    });
    return flight;
  }
  function connect(validate){
    valid=validate;if(connected)return;connected=true;
    win.addEventListener('paper-note-scope-changed',()=>{generation++;flight=null;failed=false;schedule(0);});
    win.addEventListener('storage',e=>{if(owner()&&e.key===journal+owner()){if(hasPending())pending();changed();}});
    win.addEventListener('online',()=>schedule(0));
    win.addEventListener('pageshow',()=>schedule(0));
    win.document.addEventListener('visibilitychange',()=>schedule(0));
    schedule(0);
  }
  function bind(send){transport=send;schedule(0);}
  return {connect,bind,records,save,sync,hasPending};
});
