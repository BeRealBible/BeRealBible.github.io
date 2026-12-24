/* Library cursor, temporary fold ticket and private note recovery are
   independent. An unsaved editor takes precedence over the reader opening. */
(()=>{
  'use strict';
  const android=window.PAPER_ANDROID===true;
  const key='paper:v25:memory-fold:1',last='paper:v25:destination:1',ttl=16000;
  const root=document.documentElement;
  const libraries=['deck','highlights','notes'];
  let paused=false;
  function identity(){
    const account=window.V25Account;
    if(paused||account?.identityReady===false||!account&&window.V25_ACCOUNT_CONFIG?.url)return null;
    return account?.notesScope||(android?'guest':null);
  }
  const linked=()=>!!window.V25Account?.usingProfile;
  // A durable cursor has its own schema. Never persist a fold payload here:
  // no picked set, range draft, note text, query, preview or open popover.
  function cursor(surface,state){
    if(!state||typeof state!=='object'||Array.isArray(state))return null;
    if(surface==='notes'){
      const {current,round,onlyStars,range,tagSource,untagged,sort,full,offset,limit,sequence,listTop,listAnchor,fraction}=state;
      if(typeof full!=='boolean'||!['recent','old','bible','walk'].includes(sort)||
          current!=null&&typeof current!=='string')return null;
      return {current,round,onlyStars,range,tagSource,untagged,sort,full,offset,limit,sequence,listTop,
        listAnchor:listAnchor&&{id:listAnchor.id,y:listAnchor.y},fraction};
    }
    const {order,limit,batchStart,bookScope,draw,card,selected,first,offset,scroll,listTop}=state;
    if(!['recent','walk'].includes(order)||![0,3,5,10].includes(limit)||
        order==='walk'&&!Array.isArray(draw)||card!=null&&typeof card!=='string')return null;
    return {order,limit,batchStart,bookScope,draw,card,selected,first,offset,scroll,listTop};
  }
  const read=k=>{try{return JSON.parse(localStorage.getItem(k));}catch{return null;}};
  const remove=k=>{try{return localStorage.removeItem(k)!==false;}catch{return false;}};
  // WebView can still have unflushed localStorage after Home + process
  // reclamation. Give just the cursor one transactional slot, independent
  // of notes, highlights, the card journal and the short-lived fold ticket.
  let db,revision=0,queued=null;
  // The WebView has a single editor journal. Web tabs must not share one.
  // No account credentials, search state or unfiltered routes belong here.
  const tabKey='paper:v25:tab-editors:1',guards='paper:v25:retired-editors:1';
  const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
  function route(){
    const ref=/^(?:[A-Z0-9]{3}\.\d{1,3}(?::\d{1,3})?|\d{1,4})$/;
    const query=location.search.slice(1).split('&').filter(k=>{
      const [name,value]=k.split('=');
      return ['ref','pdf','book','ch'].includes(name)&&ref.test(value)&&k===name+'='+value;
    });
    return query.join('&')+(ref.test(location.hash.slice(1))?location.hash:'');
  }
  function editor({slot,id,newEntry,source='paper',origin,refs,text,seen,originalKey,kind,originalKind,listTop,editReturn,tab,
    start,end,direction,top,page,focus}){
    if(!['paper','library','quick'].includes(source)||typeof slot!=='string'||typeof text!=='string'||!Array.isArray(refs))return null;
    const kinds=!android&&window.V25Notes?.KINDS;
    return {slot,id,newEntry,source,origin,refs,text,seen,originalKey,listTop,tab,start,end,direction,top,page,focus,
      ...(kinds&&kinds.includes(kind)?{kind}:{}),...(kinds&&kinds.includes(originalKind)?{originalKind}:{}),
      editReturn:editReturn&&{id:editReturn.id,top:editReturn.top}};
  }
  function warn(code){
    const message=code==='clear'?'本机草稿未能清除，请检查存储后重新打开。':'本机草稿存储不可用，请勿关闭。';
    // A cleanup failure belongs to a retired slot, not the next editor.
    const event=code==='clear'?'paper-draft-clear-failed':'paper-draft-unavailable';
    window.dispatchEvent(Object.assign(new Event(event),{detail:{code,message}}));
    if(code!=='clear')return;
    // Logout must stay available. A regular account render clears its own
    // status, so give failed cleanup an independent accessible message.
    const dialog=document.getElementById?.('paper-account-dialog');
    if(dialog?.open){
      let alert=dialog.querySelector('[data-draft-warning]');
      if(!alert){alert=document.createElement('p');alert.dataset.draftWarning='';alert.setAttribute('role','alert');(dialog.querySelector('.paper-account-body')||dialog).append(alert);}
      alert.textContent=message;alert.scrollIntoView?.({block:'nearest'});
    }else{
      const feedback=document.getElementById?.('gesture-feedback');
      if(feedback){
        feedback.textContent=message;feedback.classList.remove('idle');
        window.setTimeout?.(()=>{if(feedback.textContent===message)feedback.classList.add('idle');},6500);
      }
    }
  }
  // A discarded slot must not come back after a rolled-back transaction.
  // Only short-lived random slot IDs cross the tab boundary, never an owner
  // or the draft. Reap just this transaction's IDs on successful cleanup.
  const revoked=new Set();
  function markers(){
    const raw=localStorage.getItem(guards);
    if(!raw)return new Set();
    const ids=JSON.parse(raw);
    if(!Array.isArray(ids)||!ids.every(id=>typeof id==='string'&&uuid.test(id)))throw Error('invalid retirement marker');
    return new Set(ids);
  }
  function mark(slots,add){
    if(!slots.length)return true;
    try{
      const ids=markers();
      for(const slot of slots)if(uuid.test(slot))add?ids.add(slot):ids.delete(slot);
      if(ids.size>64)return false;
      return ids.size?localStorage.setItem(guards,JSON.stringify([...ids]))!==false:remove(guards);
    }catch{return false;}
  }
  const editors=new Map(),retired=new Set();
  let recovering=[],draftScope,editorScope,editorEpoch=0,editorsRead=false,sequence=0;
  function journal(){
    // An open connection is not a successful read. Never replace an
    // unread editor slot after an abort, blocked open or late timeout.
    if(!editorsRead||editors.size&&editorScope!==identity())return false;
    const epoch=editorEpoch,removed=[...revoked],request=++sequence;
    const cleared=()=>{
      if(request===sequence&&mark(removed,false))for(const id of removed)revoked.delete(id);
    };
    const failed=()=>{
      if(request!==sequence)return;
      if(removed.length){
        mark(removed,true);warn('clear');
      }else if(epoch===editorEpoch&&editors.size&&editorScope===identity())warn('write');
    };
    try{
      const record={scope:editorScope,items:[...editors.values()]};
      if(!android){
        const ok=editors.size?sessionStorage.setItem(tabKey,JSON.stringify(record)):sessionStorage.removeItem(tabKey);
        if(ok===false)throw Error('session unavailable');
        cleared();return true;
      }
      if(!db)throw Error('closed');
      mark(removed,true);
      const tx=db.transaction('cursor','readwrite',{durability:'strict'}),table=tx.objectStore('cursor');
      if(editors.size)table.put({...record,address:route()},'editors');
      else table.delete('editors');
      tx.onabort=failed;tx.oncomplete=cleared;
      return true;
    }catch{failed();return false;}
  }
  function draft(id,value,owner){
    const scope=identity();
    if(!scope||owner!==undefined&&(owner??'guest')!==scope||retired.has(id)||editors.size&&editorScope!==scope)return false;
    if(!editorsRead||recovering.length)return false;
    if(!editors.size)editorScope=scope;
    if(value){
      const item=editor(value);
      if(!item||item.slot!==id)return false;
      editors.set(id,item);
    }else{
      if(!editors.delete(id))return true;
      revoked.add(id);
    }
    return journal();
  }
  function prepare(state){
    if(!state){editorsRead=true;return;}
    if(typeof state.scope!=='string'||!Array.isArray(state.items)||state.items.some(item=>!item||!editor(item))||
        new Set(state.items.map(item=>item.slot)).size!==state.items.length)return;
    draftScope=state.scope;recovering=state.items;editorsRead=true;
    if(android&&(state.route!=null?state.route!==location.search+location.hash:state.address!==route()))draftScope=null;
  }
  function readTab(){
    try{prepare(JSON.parse(sessionStorage.getItem(tabKey)));}
    catch{warn('read');}
  }
  function recover(open){
    // Account bootstrap is deferred; never guess guest before it has run.
    const scope=identity();
    if(!scope)return false;
    if(!android&&!editorsRead)readTab();
    if(!editorsRead||!recovering.length)return false;
    let blocked;
    try{blocked=markers();}catch{editorsRead=false;warn('read');return false;}
    const epoch=editorEpoch,items=recovering;recovering=[];editorScope=scope;
    let resumed=false;
    for(const raw of items){
      const item=editor(raw);
      if(draftScope!==scope||blocked.has(item.slot)){revoked.add(item.slot);retired.add(item.slot);continue;}
      editors.set(item.slot,item); // A temporarily unavailable model is not a discard.
    }
    if(revoked.size){if(blocked.size)warn('clear');journal();}
    for(const item of [...editors.values()]){
      if(scope!==identity()||epoch!==editorEpoch)break;
      try{resumed=open(item)||resumed;}catch{/* a corrupt editor cannot block the reader */}
    }
    return resumed;
  }
  function commit(value){
    if(!db){queued=value;return;}
    try{
      const tx=db.transaction('cursor','readwrite',{durability:'strict'});
      tx.objectStore('cursor').put(value,'last');
      tx.onabort=()=>{if(revision===value.when)queued=value;};
      tx.oncomplete=()=>{if(revision===value.when)queued=null;};
    }catch{queued=value;}
  }
  function openSlot(){
    return new Promise(resolve=>{
      let done=false;
      // A cold WebView can still be parsing scripts when a short timer
      // expires. Blocked/error resolve immediately. A late successful open
      // must still accept subsequent writes, never change a running page.
      const timer=setTimeout(()=>finish(null),6000);
      function finish(value){
        if(done)return;
        done=true;clearTimeout(timer);resolve(value);
      }
      try{
        const request=indexedDB.open('paper-v25-destination',1);
        request.onupgradeneeded=()=>request.result.createObjectStore('cursor');
        request.onerror=request.onblocked=()=>finish(null);
        request.onsuccess=()=>{
          const conn=request.result;
          conn.onversionchange=()=>{conn.close();db=null;};
          db=conn;
          if(done){if(queued)commit(queued);return;}
          try{
            const tx=conn.transaction('cursor'),item=tx.objectStore('cursor').get('last');
            const edits=tx.objectStore('cursor').get('editors');
            tx.onabort=()=>finish(null);
            tx.oncomplete=()=>finish({cursor:item.result,edits:edits.result});
          }catch{finish(null);}
        };
      }catch{finish(null);}
    });
  }
  function store(data){
    // A committed return to reading must outrank an older, still present
    // WebView storage snapshot just as a newer library destination does.
    const value={...data,when:revision=Math.max(Date.now(),revision+1)};
    commit(value);
    try{return localStorage.setItem(last,JSON.stringify(value))!==false;}catch{return false;}
  }
  function reading(){store({surface:'reading'});remove(key);}
  function destination(committed){
    const fold=read(key),fast=read(last);
    const saved=committed&&(!Number.isSafeInteger(fast?.when)||committed.when>=fast.when)?committed:fast;
    if(Number.isSafeInteger(saved?.when))revision=saved.when;
    const consumed=remove(key);
    if(saved?.surface==='reading')return null;
    if(location.hash||location.search){if(saved)reading();return null;}
    const age=Date.now()-fold?.when;
    if(consumed&&age>=0&&age<ttl&&Number.isFinite(fold.width)&&fold.width>0&&innerWidth>0&&
        Math.abs(innerWidth-fold.width)>=Math.max(64,Math.min(innerWidth,fold.width)*.16)&&
        (!saved||saved.owner===fold.owner)&&libraries.includes(fold.surface)){
      return {...fold,temporary:true};
    }else if(libraries.includes(saved?.surface)&&typeof saved.scope==='string'&&typeof saved.linked==='boolean'){
      const state=cursor(saved.surface,saved.state);
      if(state)return {surface:saved.surface,scope:saved.scope,linked:saved.linked,state};
    }
    if(saved)reading();
    return null;
  }
  // Decide before either the ordinary or the cached cover can be painted.
  // Run alongside the existing guest vault and release on error or timeout.
  let pending=null,loading=android,invalidated=false;
  async function init(){
    if(!android)return;
    root.setAttribute('data-memory-handoff','');
    // This deferred script can precede the account module. Only the Android
    // handoff waits; neither the DOM event nor guest startup waits on us.
    if(window.V25Account===undefined&&window.V25_ACCOUNT_CONFIG===undefined&&['loading','interactive'].includes(document.readyState))
      await new Promise(done=>document.addEventListener('DOMContentLoaded',done,{once:true}));
    const committed=identity()?await openSlot():null;
    if(identity()){
      if(committed)prepare(committed.edits);
      if(invalidated){clearEditors();reading();}
      else pending=destination(committed?.cursor);
    }
    loading=false;
    if(!pending&&!recovering.length)root.removeAttribute('data-memory-handoff');
  }
  const ready=init();
  function finish(){
    if(!android)return;
    if(pending){pending=null;if(identity())reading();}
    root.removeAttribute('data-memory-handoff');
  }
  function clearEditors(){
    // Blur/scroll checkpoints can arrive after the previous view closed.
    for(const id of editors.keys())revoked.add(id);
    for(const item of recovering)if(typeof item?.slot==='string')revoked.add(item.slot);
    for(const id of revoked)retired.add(id);
    recovering=[];editorEpoch++;editors.clear();
    if(revoked.size&&editorsRead)journal();
  }
  window.addEventListener('paper-reader-paused',()=>{
    paused=true;pending=null;recovering=[];editorEpoch++;editorsRead=false;editors.clear();finish();
  });
  window.addEventListener('paper-note-scope-changed',()=>{
    if(paused)return;
    if(!android&&!editorsRead&&identity())readTab();
    invalidated=true;pending=null;clearEditors();
    if(!android)return;
    finish();reading();
  });
  function attach(dialog,scope,snapshot,reopen,surface='deck'){
    if(!android)return;
    let writing=false,beat,delay,settle,width=innerWidth,previous;
    const name=()=>typeof surface==='function'?surface():surface;
    const owner=performance.timeOrigin+'-'+Math.random();
    function stop(){
      writing=false;
      clearInterval(beat);clearTimeout(delay);delay=null;clearTimeout(settle);
    }
    function clear(){
      const active=writing;
      stop();
      previous=null;
      const current=read(last);
      if(active&&identity()&&(!current||current.owner===owner))reading();
    }
    function record(){
      if(!writing||!dialog.open||!identity())return;
      try{
        const state=snapshot();
        if(!state)return;
        const page=name(),base={owner,surface:page,scope:identity(),linked:linked()};
        const data=cursor(page,state);
        if(!data)return;
        const value=JSON.stringify({...base,state:data});
        if(value!==previous){
          previous=store({...base,state:data})?value:null;
        }else if(db&&queued)commit(queued);
        localStorage.setItem(key,JSON.stringify({...base,when:Date.now(),width,scope:scope(),state}));
      }catch{} // A quota error cannot interrupt reading or saving a card.
    }
    function changed(){
      if(!writing||document.hidden)return;
      clearTimeout(delay);delay=setTimeout(()=>{delay=null;record();},0);
    }
    function observe(){
      if(!dialog.open)return clear();
      if(writing)return;
      writing=true;width=innerWidth;
      record();
      beat=setInterval(()=>{if(!document.hidden)record();},6500);
    }
    // Some WebViews are destroyed without pagehide. Record changes while
    // visible, not just on pause, and don't let a retired view keep writing.
    new MutationObserver(observe).observe(dialog,{attributes:true,attributeFilter:['open']});
    window.addEventListener('storage',e=>{if((e.key===key||e.key===last)&&writing)stop();});
    window.addEventListener('paper-note-scope-changed',clear);
    window.addEventListener('pagehide',record);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)record();else changed();});
    window.addEventListener('resize',()=>{
      if(!writing)return;
      // An outgoing view can receive the new width just before destruction.
      clearTimeout(settle);
      settle=setTimeout(()=>{if(!document.hidden){width=innerWidth;record();}},1100);
    });
    dialog.addEventListener('scroll',()=>{
      if(writing&&!document.hidden&&!delay)delay=setTimeout(()=>{delay=null;record();},140);
    },true);
    dialog.addEventListener('click',changed,true);
    function restore(){
      if(!pending||!identity())return false;
      const matches=typeof surface==='function'?['deck','highlights'].includes(pending.surface):pending.surface===surface;
      if(!matches)return false;
      const transfer=pending;
      pending=null;
      let restored=false;
      try{
        const same=transfer.temporary?transfer.scope===scope():transfer.scope===identity();
        restored=same&&(transfer.linked==null||transfer.linked===linked())&&reopen(transfer.state,transfer.surface);
        return restored;
      }catch{
        if(dialog.open)dialog.close();
        return false;
      }finally{
        if(!restored)reading();
      }
    }
    return {changed,restore};
  }
  window.V25MemoryFold={get pending(){return loading||!!pending||!!recovering.length;},ready,attach,finish,draft,recover};
})();
