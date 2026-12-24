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
  function create({storage,legacy=()=>null,change=()=>{},soon=()=>{},pending=()=>{},nonce=()=>globalThis.crypto.randomUUID()}){
    const base='paper:v25:preferences:1:',ram=new Map();
    let scope='',epoch=0,io=null,flight=null,failed=false;
    const key=(s=scope)=>base+(s||'guest');
    const object=o=>o&&typeof o==='object'&&!Array.isArray(o);
    function load(s=scope){
      // A read failure is not a new account. Never save a partial snapshot
      // over an unreadable queue, or replace another tab's edit with our RAM.
      const cached=ram.get(key(s));
      let source,o;
      try{
        if(s&&!storage)return null;
        source=storage?.getItem(key(s))??null;
        if(s&&cached&&cached.source!==source)return null;
        const text=cached?.text??source;
        o=text===null?{data:{},dirty:{}}:JSON.parse(text);
      }catch{return null;}
      if(!object(o?.data)||!object(o.dirty))return null;
      for(const [k,token] of Object.entries(o.dirty))
        if(!allowed(k,o.data[k])||typeof token!=='string'||!token)return null;
      const data={},dirty={};
      for(const k of Object.keys(fields))if(allowed(k,o.data[k])){
        data[k]=o.data[k];if(o.dirty[k])dirty[k]=o.dirty[k];
      }
      return {data,dirty,source};
    }
    function save({data,dirty,source}){
      const k=key(),text=JSON.stringify({data,dirty});
      try{
        if(!storage||storage.setItem(k,text)===false)throw Error();
        ram.delete(k);return true;
      }catch{ram.set(k,{text,source});return false;}
    }
    function guest(k){const v=load('')?.data[k]??legacy(k);return allowed(k,v)?v:undefined;}
    function get(k){return load()?.data[k]??guest(k)??(Object.hasOwn(defaults,k)?defaults[k]:undefined);}
    function hasPending(){
      if(!scope)return false;
      const r=load();return failed||!r||ram.has(key())||Object.keys(r.dirty).length>0;
    }
    function set(k,v){
      if(!allowed(k,v))return false;
      const r=load();
      if(!r){if(scope)pending();return false;}
      if(r.data[k]===v)return true;
      r.data[k]=v;if(scope)r.dirty[k]=nonce();
      save(r);if(scope)pending();change();if(scope)soon();return true;
    }
    function bind(id,transport){
      if((id||'')===scope)return;
      ++epoch;scope=id||'';io=transport;flight=null;failed=false;change();if(scope)soon();
    }
    async function sync(){
      if(!io)throw Error('请先登录后同步设置。');
      if(flight)return flight;
      const stamp=epoch,transport=io;
      const check=()=>{if(epoch!==stamp)throw Error('登录账号已切换。');};
      const current=()=>{const r=load();if(!r)throw Error('未能读取本机设置，请检查存储后重试。');return r;};
      // An edit can be made AND acknowledged in another tab while our GET
      // or PUT is in flight. An empty dirty map then is not our receipt.
      function latest(sent,reply,patch){
        check();
        const next=current();
        let stale=false,repair=false;
        for(const k of Object.keys(fields)){
          const value=next.data[k],field=meta(k);
          if(next.dirty[k]||(!sent.dirty[k]&&sent.data[k]===value)||reply?.[field]===value)continue;
          stale=true;
          // A late PUT may have overwritten even the other tab's confirmed
          // value on the server. Requeue only those fields we attempted.
          if(value!==undefined&&patch&&Object.hasOwn(patch,field)&&patch[field]!==value){
            next.dirty[k]=nonce();repair=true;
          }
        }
        if(repair&&!save(next))throw Error('设置待重新确认，请在关闭前检查本机存储后重试。');
        if(stale)throw Error('另一阅读页已更新设置，本次同步未确认，请重试。');
        return next;
      }
      const work=(async()=>{
        const initial=current();
        let remote=await transport.read(),r=latest(initial,remote);
        while(true){
          const patch={};
          for(const k of Object.keys(fields)){
            if(r.dirty[k])patch[meta(k)]=r.data[k];
            // An older guest setting seeds only a missing cloud field. Never replace an existing account preference on login.
            else if(!allowed(k,remote[meta(k)])){const v=r.data[k]??guest(k);if(v!==undefined)patch[meta(k)]=v;}
          }
          if(Object.keys(patch).length){
            try{remote=await transport.write(patch);}
            catch(error){latest(r,null,patch);throw error;}
          }
          const next=latest(r,remote,patch),before=JSON.stringify(next);
          if(Object.entries(patch).some(([k,v])=>remote?.[k]!==v))throw Error('设置未得到云端确认。');
          for(const k of Object.keys(fields)){
            if(next.dirty[k]!==r.dirty[k])continue;
            if(allowed(k,remote[meta(k)])){next.data[k]=remote[meta(k)];delete next.dirty[k];}
          }
          const changed=JSON.stringify(next)!==before;
          if(changed||ram.has(key())){
            const saved=save(next);
            if(changed)change();
            if(!saved)throw Error('未能保存本机设置，请检查存储后重试。');
          }
          if(!Object.keys(next.dirty).length)return true;
          r=current();
        }
      })();
      flight=work;
      try{const ok=await work;check();failed=false;return ok;}
      catch(e){if(epoch===stamp){failed=true;pending();}throw e;}
      finally{if(flight===work)flight=null;}
    }
    return {providers,defaultEngine:defaults.engine,get,set,bind,sync,hasPending,isOwnKey:k=>k===key()||(!scope&&k===null)};
  }
  function mount(win){
    let storage,timer;try{storage=win.localStorage;}catch{}
    const change=()=>win.dispatchEvent(new win.Event('paper-preferences-changed'));
    const pending=()=>win.dispatchEvent(new win.Event('paper-personal-dirty'));
    const api=create({storage,change,pending,nonce:()=>win.crypto.randomUUID(),legacy(k){
      try{if(k==='marks')return storage?.getItem('paper-bible-study-marks-v1');
        if(k==='opening')return win.PAPER_READER_STORAGE?.getItem('paper-bible-index-opening-v1');}catch{}
      return null;
    },soon(){clearTimeout(timer);timer=setTimeout(()=>api.sync().catch(()=>{}),300);}});
    win.addEventListener('storage',e=>{if(api.isOwnKey(e.key)||e.key===null){if(api.hasPending())pending();change();}});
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
