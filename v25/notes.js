/* Plain private notes. Never a QAP question/answer or a cloud-sync storage key. */
(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./note-refs.js'):root.V25NoteRefs);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.V25Notes=api;
})(typeof window==='undefined'?globalThis:window,function(grammar){
  'use strict';
  const PREFIX='paper-bible-v25-private-notes-v1:';
  const LIMIT=100000;
  // The order is also the wire code. Old records need neither migration nor a write.
  const KINDS=Object.freeze(['感动','备注','摘抄','其他']);
  const kindOf=value=>KINDS.includes(value)?value:KINDS[0];
  const kindFields=item=>({...(item.kind!==KINDS[0]?{kind:item.kind}:{}),
    ...(item.kindPending?{kindPending:item.kindPending}:{})});
  const validId=id=>typeof id==='string'&&id.length<=4096&&/^[A-Z0-9.:-]+(?:\|[A-Z0-9.:-]+)*$/.test(id);
  function enabled(location,configuredOrigin,pagesIsolationVerified){
    if(location.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(location.hostname))return true;
    if(location.protocol!=='https:'||location.origin!==configuredOrigin)return false;
    // The publish flag attests to origin isolation; a different path is not enough.
    if(location.hostname==='berealbible.github.io')return pagesIsolationVerified===true&&
      /^\/(?:index\.html)?$/.test(location.pathname);
    return location.hostname!=='xxmm1221.github.io'||(pagesIsolationVerified===true&&
      /^\/paper-bible-demo\/(?:index\.html)?$/.test(location.pathname));
  }
  const validTime=t=>Number.isSafeInteger(t)&&t>0&&t<8640000000000000;
  // Only two durable clocks. Ignore the retired per-day list in old caches and ZIPs.
  function times(raw){
    return {created:validTime(raw?.created)?raw.created:null,updated:validTime(raw?.updated)?raw.updated:null};
  }
  function createStore({storage,scope,describe,createIndex}){
    const prefix=PREFIX+encodeURIComponent(scope)+':', keyFor=id=>prefix+encodeURIComponent(id);
    const drafts=new Map(), listeners=new Set();
    let snapshot=null;
    const links=desc=>({refs:desc.refs??desc.objects.map(grammar.encode),
      ...(desc.anchorObjects?{anchorObjects:desc.anchorObjects}:{})});
    function decode(key,value){
      try{
        const raw=JSON.parse(value);
        if(!raw||typeof raw.text!=='string'||!raw.text.trim()||raw.text.length>LIMIT||!Array.isArray(raw.refs))return null;
        const objects=(raw.anchorObjects??raw.refs).map(grammar.decode);if(!objects.every(Boolean))return null;
        const desc=describe(objects),id=raw.id??desc.key;
        return desc.key&&validId(id)&&keyFor(id)===key?{id,...links(desc),label:desc.fullTitle,text:raw.text,kind:kindOf(raw.kind),
          ...(typeof raw.kindPending==='string'&&KINDS.includes(raw.kind??KINDS[0])?{kindPending:raw.kindPending}:{}),
          ...(raw.times?{times:times(raw.times)}:{})}:null;
      }catch{return null;}
    }
    function load(){
      if(snapshot)return snapshot;
      const items=new Map();
      try{for(let i=0,n=storage?.length??0;i<n;i++){
        const key=storage.key(i);if(key==null)throw Error('Interrupted note scan');
        if(!key.startsWith(prefix))continue;
        const value=storage.getItem(key);if(value==null)throw Error('Missing note during scan');
        const item=decode(key,value);if(item)items.set(item.id,item);
      }}catch{
        // A partial index must not authorize a replacement or be cached
        // until a storage event. Retry on the next query; keep RAM drafts.
        items.clear();
        for(const [id,item] of drafts)if(item)items.set(id,item);
        return {items,index:null,incomplete:true};
      }
      for(const [id,item] of drafts)if(item)items.set(id,item);else items.delete(id);
      snapshot={items,index:null};return snapshot;
    }
    function notify(id,source){for(const listener of listeners)listener(id,source);}
    function write(desc,text,source,editAt){
      const id=desc.noteId??desc.key;
      if(!desc.key||!validId(id)||desc.objects.length>256||desc.refs?.length>256||typeof text!=='string'||text.length>LIMIT)return false;
      const data=load(),was=data.items.get(id),key=keyFor(id);
      if(data.incomplete)return false;
      const item=text.trim()?{id,...links(desc),label:desc.fullTitle,text}:null;
      if(!item&&!was&&!drafts.has(id))return true;
      if(item&&was?.text===text&&JSON.stringify(was.anchorObjects??was.refs)===JSON.stringify(item.anchorObjects??item.refs)&&!drafts.has(id))return true;
      if(item){
        // Editing text or moving the anchor must never undo a separate classification.
        item.kind=was?.kind??kindOf(desc.kind);
        const pending=was?was.kindPending:desc.kindPending;
        if(pending)item.kindPending=pending;
        const prev=times(was?.times);
        if(validTime(editAt)){
          item.times={created:was?prev.created:editAt,updated:editAt};
        }else if(was?.times){
          // Replaying the journal or fetching an old note is not an edit.
          item.times=source==='cloud'?{...prev,updated:null}:prev;
        }
      }
      let durable=false;
      try{
        if(!storage)throw Error();
        const result=item?storage.setItem(key,JSON.stringify({...(id===desc.key?{}:{id}),...links(desc),text:item.text,times:item.times,...kindFields(item)})):storage.removeItem(key);
        if(result===false)throw Error('Note not persisted');
        drafts.delete(id);durable=true;
      }catch{drafts.set(id,item);}
      if(item)data.items.set(id,item);else data.items.delete(id);
      data.index=null;notify(id,source);return durable;
    }
    function setKind(id,kind,source,pending){
      const item=load().items.get(id);
      if(!item||!KINDS.includes(kind)||!storage||drafts.has(id))return false;
      if(item.kind===kind&&item.kindPending===pending)return true;
      try{
        const key=keyFor(id),saved=JSON.parse(storage.getItem(key));
        // Another tab may have saved an edit before its storage event reaches us.
        if(saved?.text!==item.text||kindOf(saved.kind)!==item.kind||saved.kindPending!==item.kindPending||
          JSON.stringify(saved.anchorObjects??saved.refs)!==JSON.stringify(item.anchorObjects??item.refs))return false;
        delete saved.kind;delete saved.kindPending;
        if(storage.setItem(key,JSON.stringify({...saved,...kindFields({kind,kindPending:pending})}))===false)return false;
      }catch{return false;}
      item.kind=kind;
      if(pending)item.kindPending=pending;else delete item.kindPending;
      notify(id,source);return true;
    }
    function setTimes(id,raw){
      const item=load().items.get(id);
      if(!item||!storage||drafts.has(id)||!raw)return;
      const incoming=times(raw),prev=times(item.times);
      const next={created:incoming.created??prev.created,updated:incoming.updated??prev.updated};
      if(next.created===prev.created&&next.updated===prev.updated)return;
      try{
        const key=keyFor(id),saved=JSON.parse(storage.getItem(key));
        if(saved?.text!==item.text||JSON.stringify(saved.anchorObjects??saved.refs)!==JSON.stringify(item.anchorObjects??item.refs))return;
        if(storage.setItem(key,JSON.stringify({...saved,times:next}))===false)return;
        item.times=next;notify(id,'cloud');
      }catch{/* Re-read on next sync; never replace an unsaved draft. */}
    }
    function ids(options){
      // Decide completeness on this scan. A second load could succeed after
      // a transient read failure and silently legitimize a partial list.
      const data=load();
      if(options?.requireComplete&&data.incomplete)return null;
      return [...data.items.keys()];
    }
    return {KINDS,setKind,setTimes,get:id=>load().items.get(id),ids,query(objects){const data=load();return (data.index??=createIndex([...data.items.values()])).query(objects);},
      write,readable:()=>!load().incomplete,isDurable:id=>!drafts.has(id),
      listen(listener){listeners.add(listener);return ()=>listeners.delete(listener);},
      invalidate(key){if(key==null||key.startsWith(prefix)){snapshot=null;notify();}}};
  }
  // Derive tags, never migrate the body or add fields to backups / sync.
  // Count tokens, not unique values: a repeated prefix still uses a slot.
  const TAG_LIMIT=3;
  function tagTokens(text){
    const token=/(#[^\s#]+)[ \u3000]+/uy,found=[];
    for(let i=0;i<TAG_LIMIT;i++){
      const match=token.exec(text);
      if(!match)break;
      const [,name]=match,start=match.index;
      found.push({name,start,end:start+name.length,next:token.lastIndex});
    }
    return found;
  }
  function tags(text){
    return [...new Set(tagTokens(text).map(token=>token.name))];
  }
  // Only the text to the left of a collapsed caret participates. Adding a
  // prefix before existing prose must not consume the first word of the note.
  function pendingTag(text,caret,end){
    if(caret!==end||caret<1||caret>text.length)return null;
    const prefix=text.slice(0,caret),tokens=tagTokens(prefix);
    if(tokens.length===TAG_LIMIT)return null;
    const start=tokens.at(-1)?.next||0;
    if(prefix[start]!=='#')return null;
    const query=prefix.slice(start+1);
    if(/[\s#]/u.test(query))return null;
    return {start,end:caret+Number(text[caret]===' '||text[caret]==='\u3000'),query};
  }
  // Build only from the active model. A return ticket can point to (id,i)
  // without copying private tag names to reader history.
  function tagIndex(items){
    const index=new Map();
    for(const {id,text} of items)tags(text).forEach((name,i)=>{
      const row=index.get(name);
      if(row)row.count++;
      else index.set(name,{name,count:1,id,i});
    });
    return [...index.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'zh-CN'));
  }
  // query() deliberately keeps whole-chapter and verse-level cues distinct.
  // Here a whole chapter intersects every verse; split cross-chapter anchors
  // into their canonical ranges before querying once per candidate chapter.
  function related(model,desc){
    const refs=desc.refs??desc.objects.map(grammar.encode);
    if(!refs.length)return [];
    const chapters=refs.map(([code,ch])=>({code,ch}));
    return model.query(chapters).filter(item=>item.id!==desc.noteId&&item.refs.some(a=>
      refs.some(b=>a[0]===b[0]&&a[1]===b[1]&&(a.length===2||b.length===2||a[2]<=b[3]&&b[2]<=a[3]))));
  }
  return {enabled,createStore,LIMIT,times,KINDS,tags,tagTokens,pendingTag,tagIndex,related};
});
