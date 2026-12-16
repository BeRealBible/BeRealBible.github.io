/* Ordered, per-input sync journal. No debounce; server acknowledgements are distinct from local persistence. */
(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./note-refs.js'):root.V25NoteRefs);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.V25NoteSync=api;
})(typeof window==='undefined'?globalThis:window,function(grammar){
  'use strict';
  const PREFIX='paper:v25:note-journal:',TEXT_LIMIT=100000;
  // A contiguous replacement handles insertion, paste, deletion and IME
  // without journaling a full snapshot per keystroke.
  function delta(old,next){
    let from=0,end=old.length,stop=next.length;
    while(from<end&&from<stop&&old[from]===next[from])from++;
    while(end>from&&stop>from&&old[end-1]===next[stop-1]){end--;stop--;}
    return [from,end,next.slice(from,stop)];
  }
  const apply=(text,[from,end,insert])=>text.slice(0,from)+insert+text.slice(end);
  const validEdit=e=>typeof e?.id==='string'&&Array.isArray(e.change)&&e.change.length===3&&
    Number.isSafeInteger(e.change[0])&&Number.isSafeInteger(e.change[1])&&e.change[0]>=0&&e.change[1]>=e.change[0]&&typeof e.change[2]==='string';
  const removing=s=>s?.pending[0]?.remove===true;
  function create({model,describe,storage,sessionStorage,scope,active=()=>true,transport,
    online=()=>true,id=()=>globalThis.crypto.randomUUID(),retrySoon=()=>{},spansEnabled=false,locks,makeChannel,restoreWriter}){
    let journalId=restoreWriter,releaseOwner;
    if(!journalId)try{const tag='paper:v25:note-writer';journalId=sessionStorage?.getItem(tag)||id();sessionStorage?.setItem(tag,journalId);}catch{journalId=id();}
    journalId??=id();
    const journalPrefix=PREFIX+encodeURIComponent(scope)+':',legacyKey=journalPrefix+journalId,linksKey=legacyKey+':links',
      storageKey=spansEnabled?legacyKey+':spans':linksKey,states=new Map(),listeners=new Set();
    // A manual sync can reclaim a *closed* tab's offline queue. A live writer
    // keeps ownership; never copy/steal its drafts or write around a conflict.
    if(locks&&!restoreWriter){
      const alive=new Promise(resolve=>{releaseOwner=resolve;});
      locks.request(legacyKey,()=>alive).catch(()=>{});
    }
    const descriptor=refs=>{
      const objects=Array.isArray(refs)?refs.map(grammar.decode):[];
      return describe(objects.every(Boolean)?objects:[]);
    };
    const refsOf=desc=>desc.objects.map(grammar.encode);
    const validId=key=>typeof key==='string'&&key.length<=4096&&/^[A-Z0-9.:-]+(?:\|[A-Z0-9.:-]+)*$/.test(key);
    const validDesc=desc=>desc.key&&desc.objects.length<=256&&!(desc.refs?.length>256);
    const identified=(desc,noteId)=>({...desc,noteId});
    let durable=true,refreshing=null,loaded=false;
    function persist(){
      try{
        if(!storage)throw Error();
        const journal=[...states.values()].filter(s=>s.pending.length).map(({baseDesc,revision,base,pending,blocked})=>({noteId:baseDesc.noteId,refs:refsOf(baseDesc),revision,base,pending,blocked}));
        if(journal.length)storage.setItem(storageKey,JSON.stringify(journal));
        storage.removeItem(legacyKey);
        if(spansEnabled)storage.removeItem(linksKey);
        if(!journal.length)storage.removeItem(storageKey);
        durable=true;
      }catch{durable=false;}
    }
    try{
      const data=JSON.parse(storage?.getItem(storageKey)??storage?.getItem(linksKey)??storage?.getItem(legacyKey)??'[]');
      for(const e of Array.isArray(data)?data:[]){
        if(typeof e.base!=='string'||e.base.length>TEXT_LIMIT||!Number.isSafeInteger(e.revision)||e.revision<0||!Array.isArray(e.pending)||!e.pending.length||!e.pending.every(validEdit))continue;
        if(e.pending.some(edit=>edit.remove!==undefined)&&
          !(removing(e)&&e.pending.length===1&&!e.pending[0].refs&&e.base.trim()&&
            e.pending[0].change[0]===0&&e.pending[0].change[1]===e.base.length&&e.pending[0].change[2]===''))continue;
        const initial=descriptor(e.refs),key=e.noteId??initial.key;
        if(!validDesc(initial)||!validId(key)||e.pending.some(edit=>edit.refs!==undefined&&!validDesc(descriptor(edit.refs))))continue;
        const baseDesc=identified(initial,key),last=e.pending.findLast(edit=>edit.refs!==undefined);
        const desc=last?identified(descriptor(last.refs),key):baseDesc;
        const text=removing(e)?e.base:e.pending.reduce((body,edit)=>apply(body,edit.change),e.base);if(text.length>TEXT_LIMIT)continue;
        states.set(key,{desc,baseDesc,revision:e.revision,base:e.base,text,pending:e.pending,blocked:e.blocked===true,running:false,failed:false});model.write(desc,text);
      }
    }catch{/* Damaged or locked browser storage never prevents reading or sign-in. */}
    // Android's delta reader skips the bodies of already acknowledged,
    // durable revisions. Keep their receipt separate from this session's
    // edits. An empty delta is NOT a new acknowledgement of arbitrary text.
    // Existing clients may already have trustworthy clocks on the original device.
    // Never seed a different body, stale revision, tombstone or pending local draft.
    async function reconcileTimes(rows,known){
      const delta=known instanceof Map;
      if(!model.noteTimes)return;
      const bodies=new Map(rows.map(r=>[r.note_key,r]));
      let clocks=delta?await model.noteTimes([]):rows;
      if(!active())return;
      const current=r=>{
        if(!validId(r.note_key)||!Number.isSafeInteger(r.revision)||r.revision<1||!r.times)return false;
        const body=bodies.get(r.note_key),s=states.get(r.note_key);
        if(s?.pending.length||s?.revision>r.revision)return false;
        return body?body.revision===r.revision&&!!body.body?.trim():known?.get(r.note_key)===r.revision;
      };
      const seeds=[];
      for(const r of clocks){
        if(!current(r))continue;
        const local=model.get(r.note_key),row=bodies.get(r.note_key);
        if(!local?.times||!model.isDurable(r.note_key))continue;
        if(row&&(row.body!==local.text||JSON.stringify(row.anchor_objects??row.refs)!==JSON.stringify(local.anchorObjects??local.refs)))continue;
        const c=r.times.created?null:local.times.created,u=r.times.updated?null:local.times.updated;
        if(c||u)seeds.push({k:r.note_key,r:r.revision,c,u});
      }
      for(let i=0;i<seeds.length&&active();i+=250)clocks=await model.noteTimes(seeds.slice(i,i+250));
      if(!active())return;
      for(const r of clocks){
        if(!current(r))continue;
        const row=bodies.get(r.note_key);
        if(row)row.times=r.times;
        else model.setTimes?.(r.note_key,r.times);
      }
    }
    const io=transport;
    let receipts=new Map(),checked=false,readFailed=false,reportRead=false;
    transport={...io,write:note=>io.write(note),async list(known){
      try{
        const rows=await io.list(known);
        if(!Array.isArray(rows))throw Error('Invalid note collection');
        if(active()&&model.noteTimes)await reconcileTimes(rows,known);
        if(active()){
          reportRead=readFailed||!checked;
          receipts=new Map(known);
          for(const row of rows)receipts.delete(row.note_key);
          checked=true;readFailed=false;
        }
        return rows;
      }catch(error){if(active()&&!readFailed){readFailed=true;notify();}throw error;}
    }};
    function notify(key,source){for(const listener of listeners)listener(key,source);}
    const offModel=model.listen((key,source)=>notify(key,source));
    function process(s){
      if(s.running)return s.flight;
      if(s.blocked||!s.pending.length||!active()||!online())return;
      const key=s.desc.noteId;
      s.running=true;s.failed=false;notify(key);
      // The first request starts in this call on the input event; later edits
      // are queued individually while this particular note is in flight.
      return s.flight=(async()=>{
        try{
          while(active()&&online()&&s.pending.length&&!s.blocked){
            const e=s.pending[0],body=apply(s.base,e.change),target=e.refs?identified(descriptor(e.refs),key):s.baseDesc;
            const reply=await transport.write({noteKey:key,refs:target.refs??refsOf(target),anchorObjects:target.anchorObjects,text:body,revision:s.revision,id:e.id,
              edited:e.at,created:e.created,changesRefs:!!e.refs});
            if(reply?.ok===false){
              // A refresh may not have arrived yet. Rebase only when the
              // server confirms the exact same prior text; never overwrite a
              // different edit from another reader.
              const sameRefs=reply.refs===undefined?!e.refs&&key===s.baseDesc.key:descriptor(reply.anchor_objects??reply.refs).key===s.baseDesc.key;
              if(reply.body===s.base&&sameRefs&&Number.isSafeInteger(reply.revision)&&reply.revision>s.revision){
                s.revision=reply.revision;persist();continue;
              }
              if(e.remove){
                // A removal is conditional on the note shown at confirmation.
                // Restore editing and pull the new note rather than hiding it.
                s.pending.shift();s.removeRejected=true;persist();refresh();break;
              }
              s.blocked=true;persist();break;
            }
            if(reply?.ok!==true||!Number.isSafeInteger(reply.revision)||reply.revision!==s.revision+1)throw Error('Invalid note acknowledgement');
            s.base=body;s.baseDesc=target;s.revision=reply.revision;s.pending.shift();persist();
            if(!e.remove&&!s.pending.length&&active())model.setTimes?.(key,reply.times);
            if(e.remove){s.text='';model.write(target,'','removed');}
          }
        }catch{s.failed=true;if(active())retrySoon();}
        finally{s.running=false;notify(key);}
      })();
    }
    function resume(){for(const s of states.values())process(s);}
    function merge(remote){
      if(!Array.isArray(remote))throw Error('Invalid note collection');
      if(reportRead){reportRead=false;queueMicrotask(()=>notify());}
      for(const r of remote){
        if(typeof r.body!=='string'||r.body.length>TEXT_LIMIT||!Number.isSafeInteger(r.revision)||r.revision<1)continue;
        const desc=identified(descriptor(r.anchor_objects??r.refs),r.note_key),key=desc.noteId;
        if(!validDesc(desc)||!validId(key))continue;
        const old=states.get(key);
        if(old?.pending.length||old?.revision>=r.revision)continue;
        states.set(key,{desc,baseDesc:desc,revision:r.revision,base:r.body,text:r.body,pending:[],blocked:false,running:false,failed:false,
          removeRejected:!!r.body.trim()&&old?.removeRejected});
        model.write(desc,r.body,'cloud');
      }
      // A time backfill is independent of the text revision.
      for(const r of remote){
        const s=states.get(r.note_key);
        if(r.times&&s&&!s.pending.length&&s.revision===r.revision&&s.text===r.body)model.setTimes?.(r.note_key,r.times);
      }
    }
    function refresh(){
      if(!active()||!online())return Promise.resolve(false);
      if(refreshing)return refreshing;
      refreshing=(async()=>{
        try{const data=await transport.list();if(!active())return false;merge(data);if(!loaded){loaded=true;notify();}resume();return true;}
        catch{retrySoon();return false;}finally{refreshing=null;}
      })();return refreshing;
    }
    async function drain(){
      if(!await refresh())throw Error('未能读取云端笔记');
      await Promise.all([...states.values()].map(process));
      if(!active()||!online())throw Error('账号已切换或设备离线');
      if([...states.values()].some(s=>s.blocked||s.removeRejected))throw Error('有冲突，请先查看笔记');
      if([...states.values()].some(s=>s.pending.length))throw Error('仍有笔记待同步');
    }
    let channel;const requests=new Map();
    if(!restoreWriter&&makeChannel)try{
      channel=makeChannel(journalPrefix+'flush');
      channel.onmessage=async({data:d})=>{
        if(d?.done){requests.get(d.ticket)?.(d.ok===true);return;}
        if(d?.writer!==journalId||!active()||typeof d.ticket!=='string')return;
        let ok=false;try{await drain();ok=true;}catch{}
        channel?.postMessage({done:true,ticket:d.ticket,ok});
      };
    }catch{}
    async function askWriter(writer){
      if(!channel)throw Error('另一阅读页有待同步笔记，尚未确认');
      // Only a nonce and a boolean cross tabs; never broadcast note text.
      const ticket=id();let timer;try{
        const ok=await new Promise(resolve=>{requests.set(ticket,resolve);timer=setTimeout(()=>resolve(false),12000);channel.postMessage({writer,ticket});});
        if(!ok||!active())throw Error('另一阅读页的笔记尚未确认');
      }finally{clearTimeout(timer);requests.delete(ticket);}
    }
    async function syncNow(){
      await drain();
      if(!restoreWriter){
        const foreign=new Set();
        for(let i=0;i<(storage?.length||0);i++){
          const k=storage.key(i);if(!k?.startsWith(journalPrefix))continue;
          const [writer,kind]=k.slice(journalPrefix.length).split(':');
          if(writer!==journalId&&/^[\w-]+$/.test(writer)&&(!kind||kind==='links'||kind==='spans'))foreign.add(writer);
        }
        for(const writer of foreign){
          if(!locks){await askWriter(writer);continue;}
          await locks.request(journalPrefix+writer,{ifAvailable:true},async owner=>{
            if(!owner){await askWriter(writer);return;}
            if(!active())throw Error('登录账号已切换');
            const key=journalPrefix+writer;
            if(!spansEnabled&&storage.getItem(key+':spans'))throw Error('该笔记需要支持跨章关联的版本');
            // Replay via the normal revisioned RPC, not a bulk overwrite.
            // An isolated view avoids painting a recovered queue over a live editor.
            const sink={get:()=>null,write(){},listen:()=>()=>{}};
            const old=create({model:sink,describe,storage,scope,active,transport:io,online,id,spansEnabled,restoreWriter:writer});
            try{await old.syncNow();}finally{old.dispose();}
            if([key,key+':links',key+':spans'].some(k=>storage.getItem(k)!==null))throw Error('另一个阅读页仍有未确认的笔记');
          });
        }
        if(foreign.size&&!await refresh())throw Error('未能再次核对云端笔记');
        // A manual check also accounts for notes that predate this session.
        // Fetch the full snapshot only on explicit sync if delta omitted
        // their bodies. Never assume a missing row is a confirmed note.
        const missing=()=>model.ids?.().some(key=>!states.get(key)?.revision)??false;
        if(missing()&&receipts.size){
          const rows=await transport.list();
          if(!active())throw Error('登录账号已切换');
          merge(rows);notify();
        }
        if(missing())throw Error('有本机笔记未在云端找到，已保留原文');
      }
      return true;
    }
    function init(desc,key){
      if(states.has(key))return states.get(key);
      const cached=model.get(key),base=cached?.text||'',start=identified(cached?descriptor(cached.anchorObjects??cached.refs):desc,key);
      const s={desc:start,baseDesc:start,base,text:base,revision:0,pending:[],running:false,blocked:false,failed:false};states.set(key,s);return s;
    }
    function write(desc,text,source,seen){
      const key=desc.noteId??desc.key;
      if(!active()||!validDesc(desc)||!validId(key)||typeof text!=='string'||text.length>TEXT_LIMIT)return false;
      const s=init(desc,key);
      if(removing(s))return false;
      if(s.text!==text){
        s.removeRejected=false;
        if(seen!==undefined&&s.text!==seen)s.blocked=true;
        const at=Date.now(),created=model.get(key)?.times?.created??(!s.revision&&!s.text?at:null);
        s.pending.push({id:id(),change:delta(s.text,text),at,created});s.text=text;persist();
        model.write(s.desc,text,source,at);
      }
      process(s);notify(key,source);return durable;
    }
    function reanchor(key,next,source,expected){
      if(!active()||!validId(key)||!validDesc(next))return false;
      const cached=model.get(key),s=states.get(key)??(cached?init(descriptor(cached.anchorObjects??cached.refs),key):null);
      if(!s||s.blocked||removing(s)||(expected!==undefined&&s.desc.key!==expected))return false;
      if(next.key===s.desc.key)return true;
      s.desc=identified(next,key);
      const at=Date.now();
      s.pending.push({id:id(),change:[0,0,''],refs:refsOf(next),at,created:cached?.times?.created??null});persist();
      model.write(s.desc,s.text,source,at);process(s);notify(key,source);return true;
    }
    function remove(desc,seen,source){
      const key=desc.noteId??desc.key;
      if(!active()||!validId(key)||!validDesc(desc)||!model.get(key))return false;
      const s=init(desc,key);
      if(s.blocked||s.pending.length||!s.text.trim()||s.text!==seen||s.desc.key!==desc.key)return false;
      // Existing RPCs accept an empty body as a revisioned deletion; keep
      // the visible note intact until its own deletion is acknowledged.
      s.removeRejected=false;
      s.pending.push({id:id(),change:[0,s.text.length,''],remove:true});
      persist();process(s);notify(key,source);return true;
    }
    function status(key){
      const s=states.get(key),keep=durable?'已记在本机':'浏览器存储不足，请在关页前复制正文';
      if(removing(s))return {text:s.running?'正在删除…':(durable?'等待同步删除':'未能保存删除请求，请保持此页打开'),warn:!durable||s.failed,removing:true,pending:true};
      if(s?.blocked)return {text:'另一设备修改了同一条笔记；当前文字没有覆盖云端。'+keep+'。',warn:true,pending:true};
      if(s?.pending.length){
        if(s.running)return {text:'正在同步…'+(!durable?'（'+keep+'）':''),warn:!durable,pending:true};
        return {text:keep+' · 待同步',warn:!durable||s.failed,pending:true};
      }
      if(s?.removeRejected)return {text:'这条笔记在另一设备已变更，本次未删除。',warn:true};
      if(model.get(key)){
        if(!online())return {text:'离线 · 正在查看本机笔记',warn:true};
        if(readFailed)return {text:'暂时无法读取云端笔记，请检查登录状态后重试同步。',warn:true};
        if(s?.revision)return {text:'已同步',warn:false};
        if(receipts.has(key))return {text:'上次已同步',warn:false};
        if(!checked)return {text:'正在读取云端笔记…',warn:false};
        return {text:'云端未找到这条笔记，已保留本机原文。',warn:true};
      }
      if(s?.revision)return {text:'已同步',warn:false};
      return {text:'',warn:false};
    }
    return {get:model.get,query:model.query,write,remove,reanchor,status,refresh,resume,syncNow,invalidate:model.invalidate,
      descriptor:key=>states.get(key)?.desc,ready:()=>loaded,
      body:key=>states.get(key)?.text??model.get(key)?.text??'',
      hasPending:()=>[...states.values()].some(s=>s.pending.length),
      listen(listener){listeners.add(listener);return ()=>listeners.delete(listener);},
      dispose(){releaseOwner?.();channel?.close();channel=null;offModel();listeners.clear();}};
  }
  return {create,delta,apply};
});
