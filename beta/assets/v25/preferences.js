/* Only reviewed display preferences belong here. Never persist or sync a question or a note in this registry. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.V25Preferences=api.mount(root);
})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const providers=Object.freeze({
    google:['Google','https://www.google.com/search','q'],
    metaso:['秘塔 AI 搜索','https://metaso.cn/','q'],
    wenxin:['百度文心','https://chat.baidu.com/search','word'],
    yuanbao:['腾讯元宝','https://so.qq.com/iaimode/search','query']
  });
  const fields={engine:Object.keys(providers),marks:['1','0'],opening:['page','float']};
  const defaults={engine:'metaso',marks:'1',opening:'page'};
  const meta=k=>'paper_v25_pref_'+k,allowed=(k,v)=>Object.hasOwn(fields,k)&&fields[k].includes(v);
  function create({storage,legacy=()=>null,change=()=>{},soon=()=>{},nonce=()=>globalThis.crypto.randomUUID()}){
    const base='paper:v25:preferences:1:',ram=new Map();
    let scope='',epoch=0,io=null,flight=null;
    const key=(s=scope)=>base+(s||'guest');
    function load(s=scope){
      let o;try{o=JSON.parse(ram.get(key(s))??storage?.getItem(key(s))??'{}');}catch{}
      const data={},dirty={};
      for(const k of Object.keys(fields))if(allowed(k,o?.data?.[k])){
        data[k]=o.data[k];if(typeof o?.dirty?.[k]==='string')dirty[k]=o.dirty[k];
      }
      return {data,dirty};
    }
    function save(record,s=scope){
      const k=key(s),str=JSON.stringify(record);try{if(!storage)throw Error();storage.setItem(k,str);ram.delete(k);}catch{ram.set(k,str);}
    }
    function guest(k){const v=load('').data[k]??legacy(k);return allowed(k,v)?v:undefined;}
    function get(k){return load().data[k]??guest(k)??(Object.hasOwn(defaults,k)?defaults[k]:undefined);}
    function set(k,v){
      if(!allowed(k,v))return false;
      const r=load();if(r.data[k]===v)return true;
      r.data[k]=v;if(scope)r.dirty[k]=nonce();
      save(r);change();if(scope)soon();return true;
    }
    function bind(id,transport){
      if((id||'')===scope)return;
      ++epoch;scope=id||'';io=transport;flight=null;change();if(scope)soon();
    }
    async function sync(){
      if(!io)throw Error('请先登录后同步设置。');
      if(flight)return flight;
      const stamp=epoch,transport=io;
      const check=()=>{if(epoch!==stamp)throw Error('登录账号已切换。');};
      const work=(async()=>{
        let remote=await transport.read();check();
        while(true){
          const r=load(),patch={};
          for(const k of Object.keys(fields)){
            if(r.dirty[k])patch[meta(k)]=r.data[k];
            // An older guest setting seeds only a missing cloud field. Never replace an existing account preference on login.
            else if(!allowed(k,remote[meta(k)])){const v=r.data[k]??guest(k);if(v!==undefined)patch[meta(k)]=v;}
          }
          if(Object.keys(patch).length){remote=await transport.write(patch);check();
            if(Object.entries(patch).some(([k,v])=>remote[k]!==v))throw Error('设置未得到云端确认。');}
          const next=load(),before=JSON.stringify(next);
          for(const k of Object.keys(fields)){
            if(next.dirty[k]!==r.dirty[k])continue;
            if(allowed(k,remote[meta(k)])){next.data[k]=remote[meta(k)];delete next.dirty[k];}
          }
          if(JSON.stringify(next)!==before){save(next);change();}
          if(!Object.keys(next.dirty).length)return true;
        }
      })();
      flight=work;try{return await work;}finally{if(flight===work)flight=null;}
    }
    return {providers,defaultEngine:defaults.engine,get,set,bind,sync,isOwnKey:k=>k===key()||(!scope&&k===null)};
  }
  function mount(win){
    let storage,timer;try{storage=win.localStorage;}catch{}
    const change=()=>win.dispatchEvent(new win.Event('paper-preferences-changed'));
    const api=create({storage,change,nonce:()=>win.crypto.randomUUID(),legacy(k){
      try{if(k==='marks')return storage?.getItem('paper-bible-study-marks-v1');
        if(k==='opening')return win.PAPER_READER_STORAGE?.getItem('paper-bible-index-opening-v1');}catch{}
      return null;
    },soon(){clearTimeout(timer);timer=setTimeout(()=>api.sync().catch(()=>{}),300);}});
    win.addEventListener('storage',e=>{if(api.isOwnKey(e.key)||e.key===null)change();});
    win.addEventListener('online',()=>{if(win.V25Account?.notesScope)api.sync().catch(()=>{});});
    win.document.addEventListener('visibilitychange',()=>{if(!win.document.hidden&&win.V25Account?.notesScope)api.sync().catch(()=>{});});
    api.choice=k=>({get:()=>api.get(k),set:v=>api.set(k,v),subscribe(update){
      const changed=()=>update(api.get(k));win.addEventListener('paper-preferences-changed',changed);
      changed();return ()=>win.removeEventListener('paper-preferences-changed',changed);
    }});
    return api;
  }
  return {create,mount,providers,defaultEngine:defaults.engine};
});
