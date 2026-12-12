/* Plain private notes. Never a QAP question/answer or a cloud-sync storage key. */
(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./note-refs.js'):root.V25NoteRefs);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.V25Notes=api;
})(typeof window==='undefined'?globalThis:window,function(grammar){
  'use strict';
  const PREFIX='paper-bible-v25-private-notes-v1:';
  const LIMIT=100000;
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
  const day=t=>{const d=new Date(t);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());};
  // Calendar days, not ten keystrokes. Retain only the last edit per day,
  // plus the original creation and latest update independently of this window.
  function times(raw={},now=Date.now()){
    const dates=new Map(),start=day(now)-9*86400000;
    for(const t of Array.isArray(raw.days)?raw.days:[]){
      if(!validTime(t))continue;
      const key=day(t);
      if(key>=start&&key<=day(now)&&t>(dates.get(key)||0))dates.set(key,t);
    }
    return {created:validTime(raw.created)?raw.created:null,updated:validTime(raw.updated)?raw.updated:null,
      days:[...dates.values()].sort((a,b)=>b-a)};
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
        return desc.key&&validId(id)&&keyFor(id)===key?{id,...links(desc),label:desc.fullTitle,text:raw.text,
          ...(raw.times?{times:times(raw.times)}:{})}:null;
      }catch{return null;}
    }
    function load(){
      if(snapshot)return snapshot;
      const items=new Map();
      try{for(let i=0,n=storage?.length??0;i<n;i++){
        const key=storage.key(i);if(!key?.startsWith(prefix))continue;
        const item=decode(key,storage.getItem(key));if(item)items.set(item.id,item);
      }}catch{/* Cache still retains unsaved drafts for the current reading session. */}
      for(const [id,item] of drafts)if(item)items.set(id,item);else items.delete(id);
      snapshot={items,index:null};return snapshot;
    }
    function notify(id,source){for(const listener of listeners)listener(id,source);}
    function write(desc,text,source,editAt){
      const id=desc.noteId??desc.key;
      if(!desc.key||!validId(id)||desc.objects.length>256||desc.refs?.length>256||typeof text!=='string'||text.length>LIMIT)return false;
      const data=load(),was=data.items.get(id),key=keyFor(id);
      const item=text.trim()?{id,...links(desc),label:desc.fullTitle,text}:null;
      if(!item&&!was&&!drafts.has(id))return true;
      if(item&&was?.text===text&&JSON.stringify(was.anchorObjects??was.refs)===JSON.stringify(item.anchorObjects??item.refs)&&!drafts.has(id))return true;
      if(item){
        const prev=times(was?.times,validTime(editAt)?editAt:Date.now());
        if(validTime(editAt)){
          item.times=times({created:was?prev.created:editAt,updated:editAt,days:[editAt,...prev.days]},editAt);
        }else if(was?.times){
          // Replaying the journal or fetching an old note is not an edit.
          item.times=source==='cloud'?{...prev,updated:null}:prev;
        }
      }
      let durable=false;
      try{
        if(!storage)throw Error();
        if(item)storage.setItem(key,JSON.stringify({...(id===desc.key?{}:{id}),...links(desc),text:item.text,times:item.times}));else storage.removeItem(key);
        drafts.delete(id);durable=true;
      }catch{drafts.set(id,item);}
      if(item)data.items.set(id,item);else data.items.delete(id);
      data.index=null;notify(id,source);return durable;
    }
    return {get:id=>load().items.get(id),ids:()=>[...load().items.keys()],query(objects){const data=load();return (data.index??=createIndex([...data.items.values()])).query(objects);},
      write,isDurable:id=>!drafts.has(id),
      listen(listener){listeners.add(listener);return ()=>listeners.delete(listener);},
      invalidate(key){if(key==null||key.startsWith(prefix)){snapshot=null;notify();}}};
  }
  return {enabled,createStore,LIMIT,times};
});
