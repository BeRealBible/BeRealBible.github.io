(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.V25Account=api.mount(root);
})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const PROFILE='paper:v25:account:records:', SESSION='paper:v25:account:session:';
  const REMEMBERED='paper:v25:account:remembered:';
  const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const KIND=/^(?:paper-bible-position-v1|paper-bible-(?:v25-(?:compare-)?trails|reading-history)-v1)(?:$|:)|^paper-bible-highlights-v1:/;
  const read=(store,key)=>{try{return store?.getItem(key)??null;}catch{return null;}};
  const parse=value=>{try{return JSON.parse(value);}catch{return null;}};
  const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
  function configFor(location,config){
    if(!config||location.protocol!=='https:'&&!(location.protocol==='http:'&&['localhost','127.0.0.1'].includes(location.hostname)))return null;
    // Set the release flag only after GitHub confirms that this is the sole site on the origin.
    // The path guard selects the app entry; the separately verified origin is the privacy boundary.
    if(location.hostname==='xxmm1221.github.io'&&!(config.pagesIsolationVerified===true&&
      /^\/paper-bible-demo\/(?:index\.html)?$/.test(location.pathname)))return null;
    if(location.hostname==='berealbible.github.io'&&!(config.pagesIsolationVerified===true&&
      config.notesOrigin===location.origin&&/^\/(?:index\.html)?$/.test(location.pathname)))return null;
    if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.url)||!/^sb_publishable_[\w-]+$/.test(config.publishableKey))return null;
    return {url:config.url.replace(/\/$/,''),publishableKey:config.publishableKey,
      ...(config.noteTimesEnabled===true&&config.noteSpanEnabled===true&&config.noteReanchorEnabled===true?{noteTimesEnabled:true}:{}),
      ...(config.noteReanchorEnabled===true?{noteReanchorEnabled:true}:{}),
      ...(config.noteReanchorEnabled===true&&config.noteSpanEnabled===true?{noteSpanEnabled:true}:{})};
  }
  function eligible(key,edition){
    return typeof key==='string'&&key.length<=240&&/^[a-zA-Z0-9:~_@.–\-]+$/.test(key)&&key.endsWith(':'+edition)&&KIND.test(key);
  }
  function values(input,edition){
    return Object.fromEntries(Object.entries(object(input)?input:{}).filter(([key,value])=>eligible(key,edition)&&typeof value==='string'&&value.length<=131072));
  }
  function createProfile(store,{prefix,id,edition,attached=()=>true,onDirty=()=>{},onChange=()=>{},onVolatile=()=>{},nonce=()=>globalThis.crypto.randomUUID()}){
    const cacheKey=PROFILE+prefix+':'+id+':'+edition;
    let volatile=null,cachedText,cached={data:{},pending:{}},readable=false;
    const rejected=new Set(),sentFrom=new WeakMap();
    const changed=(a,b,k)=>a.data[k]!==b.data[k]||a.pending[k]!==b.pending[k];
    function load(){
      // Never treat a locked or malformed cache as permission to replace it.
      let serialized;
      try{serialized=store.getItem(cacheKey)??null;}
      catch{readable=false;return volatile||cached;}
      if(serialized===cachedText){readable=true;return volatile||cached;}
      const record=serialized===null?{data:{}}:parse(serialized);
      if(!object(record?.data)||(record.pending!==undefined&&!object(record.pending))){readable=false;return volatile||cached;}
      const data=values(record.data,edition);
      const pending=record.pending??{};
      if(Object.keys(data).length!==Object.keys(record.data).length||
         Object.entries(pending).some(([k,v])=>!Object.hasOwn(data,k)||typeof v!=='string'||!v)){
        readable=false;return volatile||cached;
      }
      const disk={data,pending};
      if(volatile){
        // Another tab may have saved a different key while we were full.
        // Carry only our unpersisted delta, never the obsolete whole profile.
        const keep=Object.keys(volatile.data).filter(k=>changed(volatile,cached,k)&&!changed(disk,cached,k));
        const merged={data:{...data},pending:{...pending}};
        for(const k of keep){
          merged.data[k]=volatile.data[k];
          if(volatile.pending[k])merged.pending[k]=volatile.pending[k];else delete merged.pending[k];
        }
        volatile=keep.length?merged:null;
      }
      readable=true;cachedText=serialized;cached=disk;
      return volatile||cached;
    }
    function persist(record,required=false){
      try{
        const next=JSON.stringify(record);
        if(!readable||(next!==cachedText&&store.setItem(cacheKey,next)===false))throw Error();
        cachedText=next;cached=record;volatile=null;return true;
      }catch{
        if(required)throw Error('此浏览器无法保存账户记录。同步未开启，请允许网站存储后重试。');
        volatile=record;onVolatile();return false;
      }
    }
    function put(key,value){
      if(!eligible(key,edition))return false;
      if(value.length>131072){rejected.add(key);onDirty();return false;}
      rejected.delete(key);
      const record=load();
      if(record.data[key]===value)return volatile?persist(record):true;
      const saved=persist({data:{...record.data,[key]:value},pending:{...record.pending,[key]:nonce()}});
      onDirty();return saved;
    }
    function importable(){
      // Consent covers a complete snapshot of this edition, not an arbitrary
      // prefix if Storage fails. Only inspect values from the reading allowlist.
      try{
        const guest={},seen=new Set(),n=store.length;
        if(!Number.isSafeInteger(n)||n<0)throw Error();
        for(let i=0;i<n;i++){
          const k=store.key(i);
          if(typeof k!=='string'||seen.has(k))throw Error();
          seen.add(k);
          if(!eligible(k,edition))continue;
          // Only ink carries subkeys. The trails prefix also has private
          // metadata partitions, not covered by guest-reading consent.
          if(!k.startsWith('paper-bible-highlights-v1:')&&k.indexOf(':')!==k.lastIndexOf(':'))continue;
          const v=store.getItem(k);
          if(typeof v!=='string'||v.length>131072)throw Error();
          guest[k]=v;
        }
        if(store.length!==n)throw Error();
        return guest;
      }catch{throw Error('未能完整读取游客记录，未开启同步。请检查本机存储后重试。');}
    }
    function requireReadable(){
      const record=load();
      if(!readable)throw Error('未能读取本机阅读档，请检查存储后重试。');
      return record;
    }
    function changes(required=false){
      const record=required?requireReadable():load(),pending={...record.pending};
      // Keep the immutable local snapshot with this request, never in the RPC.
      sentFrom.set(pending,record);
      return {pending,patch:Object.fromEntries(Object.keys(pending).map(k=>[k,record.data[k]]))};
    }
    // A's earlier PUT may have reached the server *after* B acknowledged
    // a newer value. Even a lost reply can mean it committed. Repair only
    // these keys; a stale GET is never a reason to write anything back.
    function protectLatest(patch){
      const keys=Object.keys(patch);
      if(!keys.length)return;
      const {data,pending}=requireReadable();
      const conflicts=keys.filter(k=>!pending[k]&&Object.hasOwn(data,k)&&data[k]!==patch[k]);
      if(!conflicts.length)return;
      const retry={...pending};
      for(const k of conflicts)retry[k]=nonce();
      const saved=persist({data,pending:retry});
      onDirty();
      throw Error(saved?'另一阅读页已更新阅读记录，本次同步未确认，请重试。':
        '另一阅读页已更新阅读记录，补传队列未能保存，请在关闭前检查存储后重试。');
    }
    function receive(remote,sent={},required=false,imports={}){
      if(!object(remote))throw Error('服务器未返回可识别的同步记录。');
      const old=load(),next=values(remote,edition),pending={...old.pending},before=sentFrom.get(sent);
      // paper_v25_sync returns the complete row, including every submitted value.
      // Check it before changing either the cache or the retry tokens.
      if(Object.keys(remote).some(k=>KIND.test(k)&&!Object.hasOwn(next,k))||
         // Existing cloud records win over imports. Their values can differ,
         // but each imported key must be present in the server's full row.
         Object.keys(imports).some(k=>!Object.hasOwn(next,k))||
         Object.keys(sent).some(k=>!Object.hasOwn(next,k)||next[k]!==(before||old).data[k])||
         (before&&Object.keys(before.data).some(k=>!Object.hasOwn(next,k))))
        throw Error('服务器未确认完整阅读记录，请重试。');
      for(const k of Object.keys(old.data)){
        if(sent[k]&&sent[k]===pending[k])delete pending[k];
        else if(pending[k]||sent[k]||(before&&changed(before,old,k)))next[k]=old.data[k];
      }
      const saved=persist({data:next,pending},required);
      for(const k of new Set([...Object.keys(old.data),...Object.keys(next)]))if(old.data[k]!==next[k])onChange(k);
      return saved;
    }
    // Display preferences have their own account-scoped registry. Annotation
    // keys never fall through to the guest profile, even for older migrations.
    const adapter={
      getItem:k=>!attached()?null:KIND.test(k)?load().data[k]??null:read(store,k),
      setItem(k,value){return attached()&&(KIND.test(k)?put(k,String(value)):store?.setItem(k,String(value)));},
      isPending(k){return attached()&&!!volatile&&changed(load(),cached,k);},
      // Cards project the last committed snapshot, not unsaved RAM ink.
      persistedInk(){
        if(!attached())throw Error('阅读档已切换');
        requireReadable();
        return Object.entries(cached.data).filter(([k])=>k.startsWith('paper-bible-highlights-v1:'));
      },
      get length(){return attached()?Object.keys(load().data).length:0;},key:i=>attached()?Object.keys(load().data)[i]??null:null,
    };
    return {adapter,cacheKey,importable,changes,receive,requireReadable,protectLatest,
      unconfirmed:()=>!!(rejected.size||Object.keys(load().pending).length)};
  }
  function validSession(s){
    return object(s)&&UUID.test(s.id)&&typeof s.email==='string'&&typeof s.access==='string'&&!!s.access&&
      typeof s.refresh==='string'&&!!s.refresh&&Number.isFinite(s.expiry);
  }
  function unpack(response){
    const s={id:response?.user?.id,email:response?.user?.email,access:response?.access_token,refresh:response?.refresh_token,
      expiry:Number(response?.expires_at)||Date.now()/1000+Number(response?.expires_in)};
    if(!validSession(s))throw Error('账号服务未返回有效会话。');
    return s;
  }
  function rememberLogin(location,config){
    if(location.protocol==='http:'&&['localhost','127.0.0.1'].includes(location.hostname))return true;
    // A persistent refresh token is only permitted on the sole, verified
    // official origin, never on a compatibility path or arbitrary preview.
    return location.origin==='https://berealbible.github.io'&&config?.notesOrigin===location.origin&&
      config?.pagesIsolationVerified===true&&/^\/(?:index\.html)?$/.test(location.pathname);
  }
  function sessionVault({tab,local,prefix,locks,nonce}){
    const legacy=SESSION+prefix,key=REMEMBERED+prefix;
    let unavailable=false;
    function restore(store,k){
      try{
        const raw=store?.getItem(k);
        if(raw==null)return null;
        const record=JSON.parse(raw);
        // Distinguish an explicit logout marker from an unreadable identity.
        if(!object(record)||(k===key&&!UUID.test(record.epoch||''))||
           (record.enabled!==undefined&&typeof record.enabled!=='boolean')||
           (record.session!==undefined?!validSession(record.session):!UUID.test(record.epoch||'')))throw Error();
        return record;
      }catch{unavailable=true;return null;}
    }
    const current=local&&restore(local,key);
    if(local&&!unavailable)try{
      const probe=key+':probe:'+nonce();local.setItem(probe,'1');local.removeItem(probe);
      // An explicit logout leaves a token-free marker, so another restored
      // legacy tab cannot silently re-import its copy of the old session.
      if(!current){
        const previous=restore(tab,legacy);
        if(unavailable)throw Error();
        if(previous?.session&&local.getItem(key)===null)
          local.setItem(key,JSON.stringify({session:previous.session,enabled:previous.enabled===true,epoch:nonce()}));
      }
      try{tab?.removeItem(legacy);}catch{/* The shared record now takes precedence. */}
    }catch{
      // A shared logout marker is authoritative even at quota. Fall back
      // to a legacy tab only while the shared slot is known to be empty.
      if(!current&&!unavailable){
        const latest=restore(local,key);
        if(!latest&&!unavailable)local=null;
      }
    }
    const authStore=local||tab,authKey=local?key:legacy;
    return {key:authKey,shared:!!local,get unavailable(){return unavailable;},
      read(retry=false){
        if(retry)unavailable=false; // explicit logout under the session lock only
        return unavailable?null:restore(authStore,authKey);
      },
      put(record){if(!authStore||unavailable||authStore.setItem(authKey,JSON.stringify(record))===false)throw Error();},
      clear(){if((local?local.setItem(key,JSON.stringify({epoch:nonce()})):tab?.removeItem(legacy))===false)throw Error();},
      lock:fn=>local&&locks?.request?locks.request(key,fn):Promise.resolve().then(fn)};
  }
  function createClient(fetch,config){
    async function request(path,{body,access,method='POST'}={}){
      let result;
      try{result=await fetch(config.url+path,{method,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
        signal:AbortSignal.timeout(12000),keepalive:path.startsWith('/auth/v1/logout'),headers:{apikey:config.publishableKey,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},
        ...(body!==undefined?{body:JSON.stringify(body)}:{})});}
      catch{throw Error('暂时连不上账号服务，请检查网络后重试。');}
      if(!result.ok){const error=Object.assign(Error('账号服务暂不可用，请稍后重试。'),{status:result.status});throw error;}
      return result.status===204?null:result.json();
    }
    return {
      noteTimes:(access,seeds)=>request('/rest/v1/rpc/paper_v25_note_times_v1',{access,body:{seeds}}),
      send:email=>request('/auth/v1/otp',{body:{email,create_user:true}}),
      verify:async(email,token)=>unpack(await request('/auth/v1/verify',{body:{email,token,type:'email'}})),
      refresh:async s=>unpack(await request('/auth/v1/token?grant_type=refresh_token',{body:{refresh_token:s.refresh}})),
      logout:access=>request('/auth/v1/logout?scope=local',{access}),
      readPrefs:access=>request('/auth/v1/user',{method:'GET',access}),
      writePrefs:(access,patch)=>request('/auth/v1/user',{method:'PUT',access,body:{data:patch}}),
      exchange:(access,edition,patch,imports)=>request('/rest/v1/rpc/paper_v25_sync',{access,body:{edition_key:edition,changes:patch,guest_import:imports}}),
      listNotes:access=>request('/rest/v1/rpc/paper_v25_note_list'+(config.noteSpanEnabled?'_v2':''),{access,body:{}}),
      writeNote:(access,note)=>{
        if(note.changesRefs&&!config.noteReanchorEnabled)throw Error('暂时无法同步经文关联。');
        if(note.anchorObjects&&!config.noteSpanEnabled)throw Error('暂时无法同步跨章关联。');
        return request('/rest/v1/rpc/paper_v25_note_write'+(config.noteTimesEnabled?'_v4':config.noteSpanEnabled?'_v3':config.noteReanchorEnabled?'_v2':''),{access,body:{
          ...(config.noteTimesEnabled?{created_ms:note.created??null,edited_ms:note.edited??null}:{}),
          anchor_key:note.noteKey,anchors:note.refs,note_body:note.text,expected_revision:note.revision,mutation_id:note.id,
          ...(config.noteSpanEnabled?{anchor_objects:note.anchorObjects??null}:{})}});
      },
    };
  }
  // localStorage caches in separate renderers need not become current at
  // exactly the instant a Web Lock changes hands. Record ONLY which opaque
  // generation was consumed; never put a credential, email or user ID here.
  async function rotationFence(win,key,value){
    try{return await new Promise((resolve,reject)=>{
      const open=win.indexedDB.open('paper-v25-refresh-fence',1);open.onupgradeneeded=()=>open.result.createObjectStore('last');
      open.onerror=open.onblocked=()=>reject(Error('coordination unavailable'));
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('last',value?'readwrite':'readonly'),s=tx.objectStore('last');
        const request=value?s.put(value,key):s.get(key);
        tx.oncomplete=()=>{db.close();resolve(request.result);};tx.onerror=tx.onabort=()=>{db.close();reject(Error('coordination unavailable'));};
      };
    });}catch{return null;}
  }
  function mount(win){
    const features={};
    const account=mountReader(win,features);
    // Preserve live getters: availability can change after bootstrap.
    return account&&Object.defineProperties(account,Object.getOwnPropertyDescriptors(features));
  }
  function mountReader(win,features){
    const config=configFor(win.location,win.V25_ACCOUNT_CONFIG),doc=win.document;
    if(!config||!doc.getElementById('paper-account-open'))return null;
    const $=id=>doc.getElementById('paper-account-'+id),dialog=$('dialog');
    let sessionStore,store,storageDenied=false;
    try{sessionStore=win.sessionStorage;}catch{storageDenied=!rememberLogin(win.location,win.V25_ACCOUNT_CONFIG);}
    try{store=win.localStorage;}catch{storageDenied=true;}
    const prefix=new URL(config.url).hostname,nonce=()=>win.crypto.randomUUID();
    const vault=sessionVault({tab:sessionStore,local:rememberLogin(win.location,win.V25_ACCOUNT_CONFIG)?store:null,prefix,nonce,locks:win.navigator?.locks});
    const record=storageDenied?null:vault.read();
    let session=(!vault.shared||UUID.test(record?.epoch||''))&&validSession(record?.session)?record.session:null,enabled=!!session&&record?.enabled===true;
    let epoch=session?(record.epoch||nonce()):null;
    let edition,profile,active=false,busy=false,refreshing=null,flight=null,timer=0,reauth=false,volatile=false,detached=false;
    let email='',resendAt=0,lastSync=0,message='',notice='',notesSync,allFlight=null,afterLogin=false;
    let paused=false;
    const syncStatus=doc.getElementById('paper-personal-sync-status');
    const client=createClient(win.fetch.bind(win),config);
    const show=(id,visible)=>{$(id).hidden=!visible;};
    function render(){
      show('auth',!session);show('send',!session&&!email);show('verify',!session&&!!email);
      if($('remember'))show('remember',vault.shared);
      show('profile',!!session);show('consent',!!session&&!enabled&&!paused);show('enabled',enabled&&!paused);
      $('address').textContent=session?.email||'';$('sent').textContent=email;
      $('message').textContent=message||notice;
      for(const button of dialog.querySelectorAll('button[data-account-action]'))button.disabled=busy;
      $('sync').disabled=busy||!!allFlight;
      if(!session&&email)$('resend').disabled=busy||Date.now()<resendAt;
    }
    function saveSession(s,linked,stamp,{renewed=false}={}){
      // A successful renewal consumes a generation even if the returned
      // value is unchanged. Saving consent alone does not renew a session.
      const generation=!renewed&&epoch===stamp&&s.refresh===session?.refresh?(vault.read()?.generation||nonce()):nonce();
      try{vault.put({session:s,enabled:linked,epoch:stamp,generation});}
      catch{throw Error('此浏览器无法保存登录会话，请允许网站存储后重试。');}
      const switched=epoch!==stamp||session?.id!==s.id;
      session=s;enabled=linked;epoch=stamp;reauth=false;
      if(switched)win.dispatchEvent(new CustomEvent('paper-note-scope-changed'));
    }
    function makeProfile(){
      if(paused||!session||!edition)return null;
      const owner=session.id,stamp=epoch;
      return createProfile(store,{prefix,id:owner,edition,attached:()=>!paused&&!detached&&epoch===stamp&&session?.id===owner,onDirty:()=>{
        if(!active)return;
        if(message.startsWith('已同步'))message='';
        if(syncStatus?.textContent?.startsWith('已同步'))syncStatus.textContent='';
        notice='阅读记录待同步。';schedule();
      },onVolatile:()=>{volatile=true;},onChange:key=>{
        if(active)win.dispatchEvent(new CustomEvent('paper-account-data',{detail:{key}}));
      }});
    }
    // The physical reader captures its backing once. Once initialization
    // fails, keep this instance isolated until a fresh launch, never as guest.
    Object.defineProperty(features,'identityReady',{
      get:()=>!paused&&!detached&&!storageDenied&&!vault.unavailable
    });
    features.readerUnavailable=()=>{
      paused=true;active=false;profile=null;clearTimeout(timer);
      if(!session)detached=true;
      // Unknown is not a change of owner; freeze drafts, do not delete them.
      win.dispatchEvent(new CustomEvent('paper-reader-paused'));
      // If the identity itself is known, never strand a signed-in user on
      // a shared device. Only logout remains available, not sync or consent.
      $('sync').hidden=true;$('open').hidden=!session;
      notice='本机阅读档不可用，已暂停同步。仍可退出登录。';render();
    };
    function readerStorage(raw,currentEdition){
      if(paused||detached||storageDenied||vault.unavailable||!raw||!/^[a-z0-9_\-]{1,64}$/.test(currentEdition))
        throw Error('无法确认阅读档。');
      if(!active){edition=currentEdition;store=raw;profile=makeProfile();}
      if(enabled)profile.requireReadable();
      return enabled?profile?.adapter:null;
    }
    function cleanRoute(){
      const url=new URL(win.location.href);
      for(const k of ['ref','pdf','book','ch','resume'])url.searchParams.delete(k);
      url.hash='';return url;
    }
    function reopen(){
      const url=cleanRoute();
      const open=()=>url.href===win.location.href?win.location.reload():win.location.replace(url.href);
      if(win.V25OverlayBack?.navigate)win.V25OverlayBack.navigate(open);else open();
    }
    function reconcile(forLogout=false){
      if(detached)return false;
      if(!vault.shared&&!forLogout)return true;
      if(paused&&vault.unavailable&&!forLogout)return false;
      const saved=vault.read(forLogout);
      if(vault.unavailable){
        // A denied read is not a logout. Keep the known identity for the
        // logout button, but disconnect the captured adapter (even guest).
        win.PAPER_READER_STORAGE?.detach?.();
        features.readerUnavailable();
        message=forLogout?'未能退出登录，已暂停读写。请检查本机存储后重试。':
          '未能确认本机账号，已暂停读写。请检查存储后重新打开。';
        if(syncStatus)syncStatus.textContent=message;
        render();return false;
      }
      if(!vault.shared){
        if(!session||saved?.session?.id!==session.id||(saved.epoch?saved.epoch!==epoch:saved.session.refresh!==session.refresh))
          throw Error('无法确认当前账号，请重新打开后再退出。');
        return true;
      }
      const next=UUID.test(saved?.epoch||'')&&validSession(saved?.session)?saved.session:null;
      const stamp=next?saved.epoch:null,linked=!!next&&saved.enabled===true;
      if(stamp===epoch&&next?.id===session?.id&&linked===enabled){
        if(next?.refresh!==session?.refresh)reauth=false;
        session=next;return true;
      }
      // The stage has already captured its reading adapter. Never leave a
      // previous account's paper/profile on screen after another tab changes it.
      const needsReload=paused||enabled||linked;
      active=false;clearTimeout(timer);profile=null;
      session=needsReload?null:next;enabled=false;epoch=needsReload?null:stamp;reauth=false;
      detached=needsReload;
      profile=makeProfile();email='';message='';notice='';$('import').checked=false;
      win.dispatchEvent(new CustomEvent('paper-note-scope-changed'));render();
      if(needsReload)reopen();
      return false;
    }
    async function token(){
      if(paused)throw Error('本机阅读档不可用，已暂停同步。');
      if(!reconcile()||!session||reauth)throw Error('登录已失效。请重新验证，未同步记录会留在本机。');
      if(session.expiry>Date.now()/1000+60)return session.access;
      if(!refreshing){
        const stamp=epoch;
        refreshing=vault.lock(async()=>{
          const fenced=vault.shared&&win.navigator?.locks;
          const previous=fenced?await rotationFence(win,vault.key):null;
          for(let n=0;;n++){
            if(!reconcile()||epoch!==stamp||!session||reauth)throw Error('登录已切换或失效，请重试。');
            if(session.expiry>Date.now()/1000+60)return session.access;
            if(previous?.epoch!==stamp||previous.used!==(vault.read()?.generation||stamp))break;
            if(n===30)throw Error('本机尚未取得更新后的登录状态。请重新打开网页再同步；若仍提示，请用原邮箱重新登录。不要清除网站数据。');
            await new Promise(resolve=>win.setTimeout(resolve,40));
          }
          const prior=session,used=vault.read()?.generation||stamp;
          const superseded=()=>session.refresh!==prior.refresh||(vault.read()?.generation||stamp)!==used;
          try{
            const next=await client.refresh(prior);
            if(!reconcile()||epoch!==stamp||next.id!==prior.id)throw Error('登录已切换，请重试。');
            // If LockManager is unavailable, a neighboring tab may already
            // have saved the rotated token. Never replace its newer record.
            if(superseded())return session.access;
            saveSession(next,enabled,stamp,{renewed:true});
            if(fenced)await rotationFence(win,vault.key,{epoch:stamp,used});
            return next.access;
          }catch(e){
            if([400,401,403].includes(e.status)){
              if(!reconcile()||epoch!==stamp)throw Error('登录已切换，请重试。');
              if(superseded())return session.access;
              reauth=true;throw Error('登录已失效。请退出后重新验证，未同步记录会留在本机。');
            }
            throw e;
          }
        }).finally(()=>{refreshing=null;});
      }
      return refreshing;
    }
    async function sync({activating=false,importGuest=false}={}){
      if(flight)return flight;
      if(!profile||!session||!enabled&&!activating)return;
      clearTimeout(timer);timer=0;
      const target=profile,id=session.id,stamp=epoch;
      flight=(async()=>{
        const access=await token();
        if(!reconcile()||session?.id!==id||profile!==target||epoch!==stamp)return;
        const {patch,pending}=target.changes(activating);
        const imports=importGuest?target.importable():{};
        let result,failure;
        try{result=await client.exchange(access,edition,patch,imports);}
        catch(error){failure=error;}
        if(!reconcile()||session?.id!==id||profile!==target||epoch!==stamp)return;
        target.protectLatest(patch);
        if(failure)throw failure;
        volatile=!target.receive(result,pending,activating,imports);
        if(target.unconfirmed())throw Error('仍有修改未确认，请重试。');
        lastSync=Date.now();notice=volatile?'浏览器存储受限；离线时的修改可能无法保留。':'已同步 · '+new Date(lastSync).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
        return true;
      })().catch(e=>{notice=e.status===401||e.status===403?'同步未授权，请确认登录和后台配置。':e.message;throw Error(notice);})
        .finally(()=>{flight=null;if(profile===target&&enabled&&!reauth&&Object.keys(target.changes().pending).length)schedule(10000);render();});
      return flight;
    }
    function background(){if(!doc.hidden&&reconcile()&&active&&enabled&&!reauth)sync().catch(()=>{});}
    function schedule(ms=2500){
      if(!active||!enabled||reauth)return;
      clearTimeout(timer);timer=setTimeout(background,ms);
    }
    function readerReady(){
      if(paused||detached)return;
      // Account-only passage bookmarks; never activate the opt-in reading
      // profile. Check the same identity and session epoch as private notes.
      win.V25MemorySync?.bind((scope,edits,seeds)=>
        notesCall(scope,access=>client.exchange(access,'memory-v1',edits,seeds)));
      active=enabled&&!!profile;
      $('open').hidden=false;$('sync').hidden=false;render();
      if(active){background();win.setInterval(background,60000);}
    }
    function perform(action){
      if(busy)return;
      busy=true;message='';render();
      Promise.resolve().then(action).catch(e=>message=e.message).finally(()=>{busy=false;render();});
    }
    async function send(address){
      try{await client.send(address);}
      catch(e){if(e.status)throw Error(e.status===429?'发送太频繁，请稍后再试。':'验证码未能发送，请检查邮箱，或稍后重试。');throw e;}
      email=address;resendAt=Date.now()+60000;message='验证码已发送，也可以检查垃圾邮件。';
      $('code').value='';render();$('code').focus();win.setTimeout(render,60100);
    }
    function openDialog(){
      $('open').closest('dialog')?.close();if(!dialog.open)dialog.showModal();render();
    }
    async function syncAll(){
      if(paused||!session||allFlight)return;
      const stamp=epoch,status=t=>{if(!paused&&epoch===stamp){if(syncStatus)syncStatus.textContent=t;message=t;}};
      if(win.navigator.onLine===false){status('离线，未同步。联网后请重试。');return;}
      const tasks=[['笔记',async()=>{if(await notesSync?.()!==true)throw Error('笔记尚未就绪');}],
        ['设置',async()=>{if(await win.V25Preferences?.sync()!==true)throw Error('设置尚未就绪');}]];
      if(enabled)tasks.push(['阅读记录',async()=>{if(await sync()!==true)throw Error('阅读记录尚未确认');}]);
      status('正在同步…');
      tasks.splice(2,0,['背经卡片',async()=>{if(await win.V25MemorySync?.sync()!==true)throw Error('背经卡片尚未就绪');}]);
      // Validate the common session first. A failed renewal is one login
      // issue, not an independent failure of each collection.
      const work=token().then(()=>{
        if(!reconcile()||epoch!==stamp||!session)throw Error('登录账号已切换，请重试。');
        return Promise.allSettled(tasks.map(([,f])=>Promise.resolve().then(f)));
      });allFlight=work;render();
      try{const results=await work,errors=results.flatMap((r,i)=>r.status==='rejected'?[tasks[i][0]+'（'+r.reason.message+'）']:[]);
        for(const [index,model] of [[1,win.V25Preferences],[2,win.V25MemorySync]]){
          if(results[index].status==='fulfilled'&&model?.hasPending?.())errors.push(tasks[index][0]+'（有新的修改待同步）');
        }
        if(enabled&&!errors.length&&profile?.unconfirmed())errors.push('阅读记录（有新的修改待同步）');
        if(enabled&&volatile)errors.push('阅读记录（本机存储受限，离线修改可能无法保留）');
        status(errors.length?'未全部同步：'+errors.join('、')+'。':'已同步：'+tasks.map(([k])=>k).join('、')+'。');
      }catch(e){status('未同步：'+e.message);}
      finally{if(allFlight===work)allFlight=null;render();}
    }
    $('open').addEventListener('click',openDialog);
    $('close').addEventListener('click',()=>dialog.close());
    dialog.addEventListener('close',()=>{afterLogin=false;});
    $('send').addEventListener('submit',e=>{e.preventDefault();perform(()=>send($('email').value.trim()));});
    $('verify').addEventListener('submit',e=>{
      e.preventDefault();perform(async()=>{
        let s;
        try{s=await client.verify(email,$('code').value.trim());}
        catch(e){if(e.status)throw Error(e.status===429?'验证太频繁，请稍后再试。':'验证码不正确或已过期。');throw e;}
        await vault.lock(()=>{if(!detached)saveSession(s,false,nonce());});
        if(detached)return;
        profile=makeProfile();email='';$('email').value='';$('code').value='';
        $('import').checked=false;message=vault.shared?'已登录。此浏览器会保持登录；共用设备请主动退出。':'已登录。当前环境只在此标签页保持登录。';
        if(afterLogin){afterLogin=false;await syncAll();}
      });
    });
    $('resend').addEventListener('click',()=>{if(email&&Date.now()>=resendAt)perform(()=>send(email));});
    $('change').addEventListener('click',()=>{email='';$('code').value='';message='';render();$('email').focus();});
    $('enable').addEventListener('click',()=>perform(async()=>{
      if(!profile)throw Error('请先等书页载入。');
      const stamp=epoch;
      await sync({activating:true,importGuest:$('import').checked});
      await vault.lock(()=>{
        if(!reconcile()||epoch!==stamp||!session)throw Error('登录已切换，请重试。');
        saveSession(session,true,stamp);reopen();
      });
    }));
    $('sync').addEventListener('click',()=>{if(!session){afterLogin=true;openDialog();}else syncAll();});
    $('logout').addEventListener('click',()=>perform(async()=>{
      const stamp=epoch,owner=session?.id;
      if(flight)await flight.catch(()=>{});
      await vault.lock(()=>{
        if(!reconcile(true)||epoch!==stamp||!session||session.id!==owner)return;
        const current=session,wasActive=active;
        try{vault.clear();}catch{throw Error('本机未能退出登录，请检查存储后重试。请勿清除未同步的数据。');}
        active=false;clearTimeout(timer);
        session=null;enabled=false;epoch=null;profile=null;reauth=false;notice='';
        win.dispatchEvent(new CustomEvent('paper-note-scope-changed'));
        Promise.resolve(client.logout(current.access)).catch(()=>{});
        if(wasActive||paused)reopen();else{$('import').checked=false;message='已退出。';}
      });
    }));
    win.addEventListener('paper-personal-dirty',()=>{
      if(!session)return;
      if(syncStatus?.textContent?.startsWith('已同步'))syncStatus.textContent='';
      if(message.startsWith('已同步'))message='';
      if(notice.startsWith('已同步'))notice='';
      render();
    });
    win.addEventListener('online',background);
    doc.addEventListener('visibilitychange',()=>{if(Date.now()-lastSync>15000)background();});
    win.addEventListener('pageshow',()=>reconcile());
    win.addEventListener('storage',e=>{
      if(vault.shared&&(e.key===vault.key||e.key===null))reconcile();
      if(active&&e.key===profile?.cacheKey)win.dispatchEvent(new CustomEvent('paper-account-data'));
    });
    // Augment the common facade without replacing Android's delta transport.
    // Isolated account-only partition, like memory-v1. No guest import or reading profile.
    features.noteKinds=(scope,edits)=>notesCall(scope,access=>client.exchange(access,'note-kinds-v1',edits,{}));
    if(config.noteTimesEnabled)features.noteTimes=(scope,seeds)=>notesCall(scope,access=>client.noteTimes(access,seeds));
    const noteScope=()=>session?prefix+':'+session.id:null;
    async function notesCall(scope,callback){
      if(!session||noteScope()!==scope)throw Error('请先登录 BeRealBible 账号。');
      const stamp=epoch,access=await token();
      if(!reconcile()||epoch!==stamp||noteScope()!==scope)throw Error('登录账号已切换。');
      const result=await callback(access);
      if(!reconcile()||epoch!==stamp||noteScope()!==scope)throw Error('登录账号已切换。');
      return result;
    }
    function bindPreferences(){
      if(syncStatus)syncStatus.textContent='';
      const prefs=win.V25Preferences,id=session?.id,scope=noteScope();
      const checked=user=>{if(!id||user?.id!==id)throw Error('设置所属账号不匹配。');return object(user.user_metadata)?user.user_metadata:{};};
      prefs?.bind(scope,scope?{read:()=>notesCall(scope,client.readPrefs).then(checked),
        write:patch=>notesCall(scope,access=>client.writePrefs(access,patch)).then(checked)}:null);
    }
    win.addEventListener('paper-note-scope-changed',bindPreferences);bindPreferences();
    return {readerStorage,readerReady,openDialog,setNoteSync:f=>{notesSync=f;},noteReanchorEnabled:config.noteReanchorEnabled===true,noteSpanEnabled:config.noteSpanEnabled===true,get usingProfile(){return enabled&&!!profile;},get notesScope(){return noteScope();},
      noteTransport(scope){return {list:()=>notesCall(scope,client.listNotes),write:note=>notesCall(scope,access=>client.writeNote(access,note))};}};
  }
  return {configFor,createClient,createProfile,mount,eligible,rememberLogin,sessionVault};
});
