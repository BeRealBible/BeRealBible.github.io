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
      requireValid(flag?/^[01]$/.test(value):/^(?:0|-?[1-9]\d{0,15})$/.test(value)&&Number.isSafeInteger(Number(value)));
    }
    return map;
  }
  const observed=new WeakMap(),readTickets=new WeakMap();
  const mirror=scope=>win.localStorage.getItem(base+(scope||'guest'));
  function legacy(scope,text=mirror(scope)){
    const rows=JSON.parse(text||'[]');
    requireValid(Array.isArray(rows));
    for(const row of rows){
      requireValid(object(row)&&Number.isSafeInteger(row.count)&&row.count>=0);
      check(idOf(row));
    }
    return rows;
  }
  // v1 is an unversioned RPC. "Not sent" and "may have committed" must
  // NEVER share a retry path. Upgrade an old pending map as one uncertain
  // group: v1 did not record whether it had already reached the server.
  const uid=()=> (win.crypto||globalThis.crypto).randomUUID();
  const any=map=>Object.keys(map).length>0;
  const equal=(x,y)=>Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>x[k]===y[k]);
  const pairs=map=>[...new Set(Object.keys(map).map(k=>k.slice(prefix.length,-suffix.length).replace(/^pin:/,'')))]
    .map(id=>({card:key(id),pin:pin(id)}));
  const entries=(map,keys)=>Object.fromEntries(keys.flatMap(k=>Object.hasOwn(map,k)?[[k,map[k]]]:[]));
  const keysOf=changes=>pairs(changes).flatMap(p=>[p.card,p.pin]);
  const folded=ops=>ops.reduce((out,op)=>Object.assign(out,op.changes),{});
  const projected=s=>({...s.seed,...s.remote,...folded(s.inflight?.operations||[]),...folded(s.queue)});
  function operation(s,changes,baseline,kind='edit'){
    const localSequence=++s.sequence;
    requireValid(Number.isSafeInteger(localSequence)&&any(changes));
    return {opId:uid(),localSequence,kind,baselineKnown:s.baselineKnown,
      affectedKeys:pairs(changes),before:entries(baseline,keysOf(changes)),changes};
  }
  function validate(s,scope){
    requireValid(s.schema===2&&s.owner===scope&&s.edition==='memory-v1'&&
      typeof s.baselineKnown==='boolean'&&typeof s.revision==='string'&&Number.isSafeInteger(s.sequence)&&s.sequence>=0&&
      Array.isArray(s.queue)&&Array.isArray(s.conflicts)&&
      (s.inflight===null||object(s.inflight)&&typeof s.inflight.id==='string'));
    const seen=new Set(),ids=new Set();
    for(const group of [s.inflight,...s.conflicts].filter(Boolean)){
      requireValid(Array.isArray(group.operations)&&group.operations.length&&typeof group.id==='string');
    }
    for(const op of [...s.queue,...s.conflicts.flatMap(c=>c.operations),...(s.inflight?.operations||[])]){
      requireValid(object(op)&&typeof op.opId==='string'&&op.opId.length>0&&!ids.has(op.opId)&&
        Number.isSafeInteger(op.localSequence)&&op.localSequence>0&&op.localSequence<=s.sequence&&!seen.has(op.localSequence)&&
        ['seed','edit','legacy','confirmed'].includes(op.kind)&&typeof op.baselineKnown==='boolean'&&
        any(checked(op.changes))&&JSON.stringify(op.affectedKeys)===JSON.stringify(pairs(op.changes)));
      seen.add(op.localSequence);ids.add(op.opId);checked(op.before);
      const allowed=new Set(keysOf(op.changes));
      requireValid(Object.keys(op.before).every(k=>allowed.has(k)));
    }
    // Keep the old wire-visible field empty. Otherwise a v1 tab could
    // push a v2 journal's not-yet-reviewed queue without its preflight.
    requireValid(!any(s.pending));
    return s;
  }
  function state(scope){
    const text=win.localStorage.getItem(journal+scope);
    const s=text===null?{remote:{},seed:{},pending:{},counts:{}}:JSON.parse(text);
    requireValid(object(s)&&object(s.counts));checked(s.remote);checked(s.seed);checked(s.pending);
    const legacyText=text===null?mirror(scope):null;
    observed.set(s,{text,legacyText});
    if(Object.hasOwn(s,'schema')){
      if(any(s.pending)){
        // A mixed-version tab appended its own untracked v1 attempt.
        // Preserve it as uncertain, not as a ready-to-retry operation.
        const foreign=s.pending;s.pending={};validate(s,scope);
        const old=operation(s,foreign,s.remote,'legacy');
        s.inflight={id:uid(),operations:[...(s.inflight?.operations||[]),old]};
        s.revision='';
      }
      return validate(s,scope);
    }
    if(text===null)legacy(scope,legacyText).forEach((r,i)=>{
      const id=idOf(r);
      s.seed[key(id)]??=String(-1-i);
      if(r.pinned)s.seed[pin(id)]='1';
      if(r.count)s.counts[id]=Math.max(s.counts[id]||0,r.count);
    });
    Object.assign(s,{schema:2,owner:scope,edition:'memory-v1',sequence:0,revision:'',
      baselineKnown:false,queue:[],inflight:null,conflicts:[]});
    if(text!==null&&(any(s.pending)||any(s.seed))){
      const changes={...s.seed,...s.pending};
      s.inflight={id:uid(),operations:[operation(s,changes,s.remote,'legacy')]};
      s.seed={};s.pending={};
    }
    return s;
  }
  function visible(s){
    const all=projected(s),rows=[];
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
    const scope=owner(),s=scope?state(scope):null;
    const source=s?observed.get(s):{text:null,legacyText:mirror(null)};
    const rows=s?visible(s):legacy(null,source.legacyText);
    const ticket={scope,epoch:generation,...source};
    readTickets.set(rows,ticket);
    for(const row of rows)readTickets.set(row,ticket);
    return rows;
  }
  function checkRead(scope,s,rows,basis){
    const current=s?observed.get(s):{text:null,legacyText:mirror(null)};
    const seen=new Set();
    // Even an empty replacement (or all-new cloned rows) is a write based
    // on a snapshot. Never infer that snapshot at save time.
    if(!Array.isArray(basis)||!readTickets.has(basis))retry();
    for(const object of [basis,rows,...rows]){
      const ticket=readTickets.get(object);
      if(!ticket||seen.has(ticket))continue;
      seen.add(ticket);
      if(ticket.scope!==scope||ticket.epoch!==generation||
        ticket.text!==current.text||ticket.legacyText!==current.legacyText)retry();
    }
  }
  function hasPending(){
    const scope=owner();if(!scope)return false;
    try{
      const s=state(scope);
      return !!(failed||s.queue.length||s.inflight||s.conflicts.length||any(s.seed));
    }catch{return true;}
  }
  const retry=()=>{throw Error('另一阅读页已更新背经卡片，本次同步未确认，请重试。');};
  const changed=()=>win.dispatchEvent(new win.Event('paper-memory-changed'));
  function persist(scope,s){
    if(scope!==owner())retry();
    const before=observed.get(s);
    const text=JSON.stringify(validate(s,scope));
    // Catch interleaving callbacks, including old tabs that never set
    // revision. This is an optimistic guard, not a cross-process CAS.
    if(!before||win.localStorage.getItem(journal+scope)!==before.text||
      (before.text===null&&mirror(scope)!==before.legacyText))retry();
    if(before.text===text)return;
    win.localStorage.setItem(journal+scope,text);
    if(win.localStorage.getItem(journal+scope)!==text)retry();
    observed.set(s,{text,legacyText:null});
    try{win.localStorage.setItem(base+scope,JSON.stringify(visible(s)));}catch{}
  }
  function checkpoint(scope,s,before){
    s.revision=uid();persist(scope,s);
    if(JSON.stringify(before)!==JSON.stringify(visible(s)))changed();
  }
  function save(rows,basis){
    const scope=owner(),s=scope?state(scope):null;
    checkRead(scope,s,rows,basis);
    if(!scope){win.localStorage.setItem(base+'guest',JSON.stringify(rows));return;}
    const before=new Map(visible(s).map(r=>[idOf(r),r])),patch={},seen=new Set();
    let stamp=Date.now();
    for(const row of rows){
      const id=idOf(row),old=before.get(id);check(id);
      requireValid(!seen.has(id));seen.add(id);
      if(!old){
        if(String(stamp)===s.remote[key(id)])stamp--;
        patch[key(id)]=String(stamp--);
        patch[pin(id)]=row.pinned?'1':'0';
      }else if(!!old.pinned!==!!row.pinned)patch[pin(id)]=row.pinned?'1':'0';
      before.delete(id);
    }
    for(const id of before.keys()){
      patch[key(id)]='0';patch[pin(id)]='0';delete s.counts[id];
    }
    if(!any(patch))return;
    const addresses=new Set(keysOf(patch));
    if(s.conflicts.some(c=>keysOf(decisionGoal(c).changes).some(k=>addresses.has(k))))unresolved();
    s.queue.push(operation(s,patch,projected(s)));
    persist(scope,s);pending();schedule(0);
  }
  // Connected components preserve a range replacement as a unit, including
  // any later edits to either endpoint. Unrelated cards can keep syncing.
  function components(operations){
    const groups=new Set(),byCard=new Map();
    for(const op of operations){
      const linked=new Set(op.affectedKeys.map(p=>byCard.get(p.card)).filter(Boolean));
      const group=linked.values().next().value||[];
      for(const other of linked)if(other!==group){
        groups.delete(other);
        for(const item of other){
          group.push(item);for(const p of item.affectedKeys)byCard.set(p.card,group);
        }
      }
      groups.add(group);group.push(op);
      for(const p of op.affectedKeys)byCard.set(p.card,group);
    }
    return [...groups].map(group=>group.sort((a,b)=>Number(b.kind==='seed')-Number(a.kind==='seed')||a.localSequence-b.localSequence));
  }
  function intent(ops){
    const changes=folded(ops),affectedKeys=pairs(changes),before={},seen=new Set();
    for(const op of ops)for(const p of op.affectedKeys)if(!seen.has(p.card)){
      seen.add(p.card);Object.assign(before,entries(op.before,[p.card,p.pin]));
    }
    return {before,affectedKeys,changes,target:{...before,...changes}};
  }
  const matches=(intent,remote)=>equal(intent.target,entries(remote,keysOf(intent.changes)));
  // X -> Y -> Z while offline: Y was never created on the server.
  // Keep raw operations for diagnosis, but neither show a fictitious
  // deletion nor let "use local" delete someone else's independently added Y.
  function cancelled(goal,ops,card,attempted=[]){
    const old=goal.before[card];
    return goal.changes[card]==='0'&&(!old||old==='0')&&
      ops.some(o=>o.changes[card]&&o.changes[card]!=='0')&&
      !ops.some(o=>Object.hasOwn(o.changes,card)&&(o.kind==='legacy'||attempted.includes(o.opId)));
  }
  function decisionGoal(group){
    const goal=intent(group.operations);
    for(const {card,pin} of goal.affectedKeys)
      if(cancelled(goal,group.operations,card,group.attempted))
        for(const map of [goal.before,goal.changes,goal.target]){delete map[card];delete map[pin];}
    goal.affectedKeys=pairs(goal.changes);
    return goal;
  }
  function suspend(s,operations,reason,sent=[]){
    s.conflicts.push({id:uid(),reason,operations,attempted:sent.map(o=>o.opId)});
  }
  function recover(s,remote){
    const uncertain=new Set(s.inflight.operations.map(op=>op.opId)),queue=[];
    for(const group of components([...s.inflight.operations,...s.queue])){
      const sent=group.filter(op=>uncertain.has(op.opId));
      // A same-value successor must face its OWN preflight. Equality is
      // convergence only; v1 cannot prove that an attempt committed.
      if(!sent.length||matches(intent(sent),remote))
        queue.push(...group.filter(op=>!uncertain.has(op.opId)));
      else suspend(s,group,'回执不明，云端与本机目标不同',sent);
    }
    s.inflight=null;s.queue=queue.sort((a,b)=>a.localSequence-b.localSequence);
  }
  function prepare(s,remote){
    const operations=[],seeds={},changes={};
    // Initial account-local v1 rows are missing-key imports, never an
    // overwrite. A tombstone also excludes an obsolete imported pin.
    for(const {card,pin} of pairs(s.seed)){
      if(Object.hasOwn(remote,card)){
        // Only two legacy (negative ordinal) imports can supply each
        // other's missing pin. Never attach a seed pin to a newer member.
        if(Number(remote[card])<0&&s.seed[pin]==='1'&&!Object.hasOwn(remote,pin)){
          seeds[card]=remote[card];seeds[pin]='1';
        }
        continue;
      }
      for(const k of [card,pin])if(!Object.hasOwn(remote,k)&&Object.hasOwn(s.seed,k))seeds[k]=s.seed[k];
    }
    s.seed={};
    if(any(seeds))operations.push(operation(s,seeds,remote,'seed'));
    const snapshot={...seeds,...remote};
    for(const group of components(s.queue)){
      const goal=intent(group),patch={...goal.changes};
      const adding=goal.affectedKeys.some(({card})=>Object.hasOwn(patch,card)&&patch[card]!=='0');
      let conflict=false;
      for(const {card,pin} of goal.affectedKeys){
        const previous=goal.before[card],actual=snapshot[card];
        if(Object.hasOwn(patch,card)){
          // Only cancel a *never dispatched* creation. A previously
          // live card, an uncertain attempt or a pure deletion is
          // not a cancellation. Never tombstone another device's new card.
          if(cancelled(goal,group,card)){
            delete patch[card];delete patch[pin];continue;
          }
          if(patch[card]==='0'&&actual==='0'){
            // A range edit cannot silently become a standalone add when
            // another device deleted its original endpoint in the meantime.
            if(adding&&previous!==actual)conflict=true;
            delete patch[card];delete patch[pin];continue;
          }
          if(previous!==actual||(goal.before[pin]||'0')!==(snapshot[pin]||'0')||
             (!group.every(op=>op.baselineKnown)&&remote[card]!==undefined))conflict=true;
        }else{
          // Never send a member key on behalf of a pin. A removed card or
          // different incarnation cannot inherit an old pin.
          if(!actual||actual==='0'||actual!==previous||snapshot[pin]===patch[pin]){
            delete patch[pin];continue;
          }
          if((goal.before[pin]||'0')!==(snapshot[pin]||'0'))conflict=true;
        }
      }
      if(group.some(op=>op.kind==='confirmed')){
        const keys=keysOf(patch);
        if(!equal(entries(goal.before,keys),entries(remote,keys)))conflict=true;
      }
      if(conflict)suspend(s,group,'其他设备已改动同一组卡片');
      else if(any(patch)){
        // Only an entire redundant operation may be omitted. If a batch
        // still has live work, store the exact sent delta for recovery.
        const compact=Object.keys(patch).length!==Object.keys(goal.changes).length;
        if(compact)operations.push(operation(s,patch,snapshot));
        else operations.push(...group);
        Object.assign(changes,patch);
      }
    }
    s.queue=[];
    if(!operations.length)return null;
    // The deployed v1 RPC performs guest_import || old || changes in ONE
    // row-locked SQL statement. Do not split paired keys across requests.
    s.inflight={id:uid(),operations};
    return {changes,seeds};
  }
  function complete(map,remote){
    for(const k of Object.keys(map))requireValid(Object.hasOwn(remote,k));
  }
  function latest(scope,sent,read){
    const s=state(scope);
    if(s.revision!==sent.revision||s.inflight?.id!==sent.inflight?.id||!equal(s.remote,sent.remote)){
      const idle=state=>!state.inflight&&!state.queue.length&&!state.conflicts.length&&!any(state.seed);
      // Two tabs may initialize the very same empty read concurrently.
      // An old write, a pending edit or a differing snapshot never qualifies.
      if(!read||!idle(sent)||!idle(s)||!equal(read,s.remote))retry();
    }
    return s; // local saves can append; never backfill pending from old state
  }
  const unresolved=()=>{throw Error('卡片同步冲突已暂停；请在账号页点同步，确认本机或云端版本。');};
  async function exchange(scope,epoch){
    const current=()=>epoch===generation&&owner()===scope;
    while(current()){
      const start=state(scope);
      // Give an old v1 pending map a stable identity before any read.
      if(start.inflight&&!start.revision)checkpoint(scope,start,visible(start));
      const remote=await transport(scope,{},{});
      if(!current())return false;
      checked(remote);
      const s=latest(scope,start,remote),before=visible(s);
      complete(s.remote,remote);
      if(s.sequence!==start.sequence)continue; // read again for edits made during preflight
      const recovering=!!s.inflight;
      if(recovering)recover(s,remote);
      const dirty=recovering||!s.baselineKnown||!equal(s.remote,remote)||s.queue.length||any(s.seed);
      s.remote=remote;s.baselineKnown=true;
      const attempt=recovering?null:prepare(s,remote);
      if(dirty)checkpoint(scope,s,before);
      if(!current())return false;
      if(!attempt){
        if(s.queue.length)continue; // new opId, independent read after recovery
        if(s.conflicts.length)unresolved();
        return true;
      }
      // The durable group, not equality of one field, owns acknowledgement.
      latest(scope,s);
      const reply=await transport(scope,attempt.changes,attempt.seeds);
      if(!current())return false;
      const fresh=latest(scope,s),prior=visible(fresh);
      checked(reply);complete(remote,reply);
      for(const component of components(fresh.inflight.operations))
        requireValid(matches(intent(component),reply));
      fresh.inflight=null;fresh.remote=reply;checkpoint(scope,fresh,prior);
      if(!fresh.queue.length){
        if(fresh.conflicts.length)unresolved();
        return true;
      }
    }
    return false;
  }
  // Manual confirmation only. Capture the remote values the user actually
  // saw, then re-check scope, epoch, group identity AND both keys per card.
  const reviews=new WeakMap();
  function conflicts(){
    const scope=owner();if(!scope)return [];
    const s=state(scope);
    return s.conflicts.map(c=>{
      const goal=decisionGoal(c),cloud=entries(s.remote,keysOf(goal.changes));
      const info={...c,...goal,cloud};
      reviews.set(info,{scope,generation,id:c.id,cloud:JSON.stringify(cloud),ops:JSON.stringify(c.operations)});
      return info;
    });
  }
  function resolve(info,decision){
    const ticket=reviews.get(info),scope=owner(),stale=()=>{throw Error('卡片或账号已变化，请重新确认。');};
    if(!ticket||ticket.scope!==scope||ticket.generation!==generation)stale();
    requireValid(decision==='remote'||decision==='local');
    const s=state(scope),index=s.conflicts.findIndex(c=>c.id===ticket.id);
    if(index<0)stale();
    const before=visible(s),ops=s.conflicts[index].operations,goal=decisionGoal(s.conflicts[index]);
    if(JSON.stringify(ops)!==ticket.ops||JSON.stringify(entries(s.remote,keysOf(goal.changes)))!==ticket.cloud)stale();
    if(decision==='local'){
      const patch={...goal.changes};let stamp=Date.now();
      for(const {card,pin} of goal.affectedKeys){
        if(!Object.hasOwn(patch,card)){
          if(!s.remote[card]||s.remote[card]==='0'||s.remote[card]!==goal.before[card])stale();
        }else{
          if(patch[card]!=='0')patch[card]=String(stamp--);
          patch[pin]=patch[card]==='0'?'0':goal.target[pin]||'0';
        }
      }
      s.queue.push(operation(s,patch,s.remote,'confirmed'));
    }
    s.conflicts.splice(index,1);
    checkpoint(scope,s,before);reviews.delete(info);pending();schedule(0);
  }
  let review;
  function dismiss(){if(review){review.remove();review=null;}}
  function promptConflict(event){
    const trigger=event.target?.closest?.('#paper-account-sync, #sheet [data-act="sync"]');
    if(!event.isTrusted||!trigger||trigger.disabled||!owner()||!win.document.body)return;
    let info;try{[info]=conflicts();}catch{return;}
    if(!info)return;
    const dialog=win.document.createElement('dialog');
    if(!dialog.showModal)return;
    const add=(tag,text)=>{
      const el=win.document.createElement(tag);el.textContent=text;dialog.append(el);return el;
    };
    dialog.setAttribute('aria-label','确认背经卡片冲突');
    dialog.style.cssText='max-width:min(92vw,36rem);max-height:85dvh;overflow:auto;padding:1rem;background:Canvas;color:CanvasText';
    add('strong','本机和云端的背经卡片不同');
    add('p',info.reason+'。此组需一起确认；选择本机将新建操作，不会重发旧请求。');
    let canLocal=true;
    for(const {card,pin} of info.affectedKeys){
      const status=m=>!m[card]||m[card]==='0'?'无卡片':m[pin]==='1'?'已置顶':'未置顶';
      add('p',card.slice(prefix.length,-suffix.length)+'　'+(Object.hasOwn(info.changes,card)?'卡片':'置顶')+
        '：本机 '+status(info.target)+' / 云端 '+status(info.cloud));
      if(!Object.hasOwn(info.changes,card)&&(!info.cloud[card]||info.cloud[card]==='0'||info.cloud[card]!==info.before[card]))canLocal=false;
    }
    const issue=add('p','');issue.setAttribute('role','status');
    for(const [label,decision] of [['稍后确认',null],['采用云端','remote'],['采用本机','local']]){
      if(decision==='local'&&!canLocal)continue;
      const button=add('button',label);
      button.type='button';button.style.cssText='min-height:44px;padding:.5rem;margin:.25rem';
      button.addEventListener('click',e=>{
        if(!e.isTrusted||review!==dialog)return;
        if(!decision){dismiss();return;}
        try{resolve(info,decision);}catch(error){issue.textContent=error.message;return;}
        dismiss();if(trigger.isConnected)trigger.click();
      });
    }
    dismiss();review=dialog;win.document.body.append(dialog);
    dialog.addEventListener('close',()=>{if(review===dialog)dismiss();});
    try{dialog.showModal();}catch{dismiss();return;}
    event.preventDefault();event.stopImmediatePropagation();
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
    win.addEventListener('paper-note-scope-changed',()=>{dismiss();generation++;flight=null;failed=false;schedule(0);});
    win.addEventListener('storage',e=>{if(owner()&&e.key===journal+owner()){if(hasPending())pending();changed();}});
    win.document.addEventListener('click',promptConflict,true);
    win.addEventListener('online',()=>schedule(0));
    win.addEventListener('pageshow',()=>schedule(0));
    win.document.addEventListener('visibilitychange',()=>schedule(0));
    schedule(0);
  }
  function bind(send){transport=send;schedule(0);}
  return {connect,bind,records,save,sync,hasPending,conflicts,resolve};
});
