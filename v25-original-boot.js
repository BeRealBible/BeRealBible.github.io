/* The paper supplies the content; the original V25 controller still owns the desk. */
(async()=>{
 'use strict';
 const root=document.documentElement,loading=document.querySelector('#reader-rule-loading'),note=loading.querySelector('p');
 const D=window.V25OriginalData,q=new URL(location.href),asset=document.querySelector('#v25-desk-controller').getAttribute('href');
 function loadScript(url,message){
  return new Promise((resolve,reject)=>{
   const script=document.createElement('script');
   script.src=url;script.onload=resolve;script.onerror=()=>reject(Error(message));
   document.head.append(script);
  });
 }
 // Decode the optional leather grain while paper data and fonts load. If it
 // misses the first shot, use matte colour throughout; never pop in late or
 // make the reader wait on decoration.
 const grainURL=document.getElementById('v25-binding-grain')?.href;
 let grainReady=false;
 if(grainURL){
  const grain=new Image();
  if(!grain.decode)grain.onload=()=>{grainReady=true;};
  grain.src=grainURL;
  grain.decode?.().then(()=>{grainReady=true;},()=>{});
 }
 // This parser-deferred bootstrap is allowed to start fetching the paper and
 // preparing its fonts now. The dynamically inserted desk, however, needs
 // ALL of the HTML's deferred modules, including citation-links further down.
 // Subscribe now (before any await) so even a warm load cannot miss the event.
 const nav=window.performance?.getEntriesByType?.('navigation')?.[0];
 const declaredReady=document.readyState==='complete'||nav?.domContentLoadedEventStart>0
   ?Promise.resolve():new Promise(ok=>document.addEventListener('DOMContentLoaded',ok,{once:true}));
 const start=performance.now();
 try{
  const keys=Object.keys(D.packs).map(Number),resident=new Set(),pending=new Map();
  const printed=n=>D.pages[n]?.b>=0,keyOf=n=>Math.floor(n/32);
  function loadKey(k,priority='high'){
    if(resident.has(k))return Promise.resolve();if(pending.has(k))return pending.get(k);
    const job=(async()=>{let last;for(let i=0;i<3;i++){
      try{
        const r=await fetch('./paper-pages/'+D.packs[k],{cache:'force-cache',priority});if(!r.ok)throw Error('HTTP '+r.status);
        const raw=await r.json();
        for(let n=k*32;n<(k+1)*32;n++)if(printed(n)&&!raw[n&~1]?.[n&1])throw Error('缺少印页 '+n);
        D.installPack(k,raw);resident.add(k);return;
      }catch(e){last=e;if(i!==2)await new Promise(ok=>setTimeout(ok,450*(i+1)));}
    }throw last;})();
    pending.set(k,job);job.then(()=>pending.delete(k),()=>pending.delete(k));return job;
  }
  const pageKeys=nums=>[...new Set(nums.filter(printed).map(keyOf))];
  const ready=nums=>pageKeys(nums).every(k=>resident.has(k));
  const ensure=nums=>Promise.all(pageKeys(nums).map(k=>loadKey(k)));
  // Quotations of split verses use the adjoining physical ink synchronously.
  // Include only actual continuations, even across a 32-page bundle boundary.
  const spreads=new Map();
  function pagesFor(sp){
    if(spreads.has(sp))return spreads.get(sp);
    const ids=[sp,sp+1];
    for(const [edge,step] of [[sp,-1],[sp+1,1]]){
      if(!printed(edge))continue;
      let groups=new Set(D.tags(edge).filter(t=>t.role==='body').map(t=>t.group));
      for(let n=edge+step;groups.size&&D.pages[n]?.b===D.pages[edge].b;n+=step){
        groups=new Set(D.tags(n).filter(t=>t.role==='body'&&groups.has(t.group)).map(t=>t.group));
        if(groups.size)ids.push(n);
      }
    }spreads.set(sp,ids);return ids;
  }
  function warm(){
    if(navigator.connection?.saveData)return;
    const failed=new Set(),stage=document.querySelector('#stage');let timer=0,busy=false;
    async function next(){
      if(busy||document.hidden)return;
      const st=document.querySelector('#stage');
      if(st?.dataset.v25ForeedgePhase||st?.dataset.jumpState==='running'||['dragging','automatic','settling-forward','settling-back'].includes(st?.dataset.foldState)){later();return;}
      const at=keyOf(Number(st?.dataset.spread)||0),k=keys.filter(k=>Math.abs(k-at)<=1&&!resident.has(k)&&!failed.has(k)).sort((a,b)=>Math.abs(a-at)-Math.abs(b-at))[0];
      if(k===undefined){if(resident.size===keys.length)D.finalize();return;}
      busy=true;try{await loadKey(k,'low');}catch{failed.add(k);}busy=false;later();
    }
    function later(){clearTimeout(timer);timer=setTimeout(()=>{try{if(window.requestIdleCallback){requestIdleCallback(next,{timeout:1800});return;}}catch{/* Timer already yielded; allow demand loading. */}
      next();},170);}
    if(stage)new MutationObserver(later).observe(stage,{attributes:true,attributeFilter:['data-spread']});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)later();});
    later();
  }
  const local=window.PAPER_ANDROID===true;
  const meta=D.meta,end=D.books.at(-1)?.last,genesis=D.lookup('GEN','1:1');
  // Retain the blank verso facing Genesis as the OT title; exclude only the
  // earlier empty spreads. Never renumber an original printed face or bookmark.
  const first=Number.isInteger(genesis)&&genesis%2===1&&
    meta.pages.slice(0,genesis).every(p=>p.blank&&p.b<0)?genesis-1:0;
  meta.readingFirstSpread=first;
  // Stop navigation at the last printed scripture, preserving both leaf faces
  // and the remaining tail stock for the desk renderer.
  if(Number.isInteger(end)&&end>0&&end<=D.count&&meta.pages.slice(end+1).every(p=>p.blank&&p.b<0))meta.readingLastPage=end;
  let raw;try{raw=localStorage}catch{}
  let accountStorage,readingOnly=false;
  function isolate(){
    // An unknown owner is not a guest. The physical adapter still supports
    // this reading session in RAM without migrations, disk writes or sync.
    readingOnly=true;raw=undefined;
    const status=document.getElementById('paper-personal-sync-status');
    if(status)status.textContent='未能确认本机阅读档，本次阅读记录无法保存，已暂停同步。请检查存储后重新打开。';
    window.V25Account?.readerUnavailable?.();
  }
  try{
    if(window.V25_ACCOUNT_CONFIG?.url&&window.V25Account===undefined)throw Error('账号模块未载入');
    accountStorage=window.V25Account?.readerStorage(raw,meta.edition);
    if(!accountStorage&&window.V25Account?.usingProfile)isolate();
  }catch{isolate();}
  // Reader profiles accept only marks for this edition. Never scan the guest's
  // legacy keys or write its completed-migration markers from a signed-in view.
  // Per-profile alias migration is idempotent (source and destination checked).
  const migrationKey=k=>k.startsWith('v25-saved-ink-migration-v2:')||k.startsWith('v25-notes:');
  const backing=accountStorage?{getItem:k=>migrationKey(k)?null:accountStorage.getItem(k),
    setItem(k,v){if(!migrationKey(k))return accountStorage.setItem(k,v);},
    isPending:k=>!migrationKey(k)&&accountStorage.isPending?.(k)===true,
    persistedInk:()=>accountStorage.persistedInk(),
    key:i=>accountStorage.key(i),get length(){return accountStorage.length;}}:raw;
  // Older entry points still supply this script. A fresh reader should
  // neither request it nor execute it from cache. Fail before any migration
  // writes if an old page number cannot be translated on this launch.
  if(!accountStorage&&!window.BIBLE_DATA&&window.makeV25PhysicalStorage.needsLegacy(backing,meta.edition)){
   await loadScript(document.getElementById('v25-legacy-data').href,'旧版纸页索引未载入');
   if(!window.BIBLE_DATA?.pages)throw Error('旧版纸页索引不完整');
  }
  const storage=window.makeV25PhysicalStorage(backing,meta,window.BIBLE_DATA);
  window.PAPER_READER_STORAGE=storage;
  const hash=q.hash.slice(1),pv=q.searchParams.get('pdf'),ref=q.searchParams.get('ref'),book=q.searchParams.get('book'),ch=q.searchParams.get('ch');
  function route(key){if(!key)return null;if(/^\d{1,4}$/.test(key)){const p=+key;if(p<first)return {p:genesis,code:'GEN',ref:'1:1'};return p>0&&p<=D.count?{p:Math.min(p,meta.readingLastPage??D.count)}:null}
   const a=/^([A-Z0-9]{3})\.(\d+)(?::(\d+))?$/.exec(key);if(!a)return null;
   const b=D.books.find(b=>b.code===a[1]),r=a[2]+':'+(a[3]||1),p=a[3]?D.lookup(a[1],r):b?.chapters.find(c=>c.chapter===+a[2])?.page;
   return Number.isInteger(p)?{p,code:a[1],ref:r}:null}
  let dest=route(hash)||route(ref)||route(pv);
  if(!dest&&book){const b=D.books.find(b=>b.name===book||b.code===book);if(b)dest=route(b.code+'.'+(Number(ch)||1))}
  if(!dest&&!accountStorage&&q.searchParams.get('resume')==='paper'){try{dest=route(raw?.getItem('paper-bible:physical:reading:v1'))}catch{}}
  let saved;try{saved=JSON.parse(storage.getItem('paper-bible-position-v1'))}catch{}
  const savedAt=Number.isFinite(saved?.spread)?saved.spread:saved?.page;
  if(!dest&&(!Number.isFinite(savedAt)||savedAt<first))dest=route('GEN.1:1');
  if(dest){window.PAPER_INITIAL_PAGE=dest.p;window.PAPER_INITIAL_SPREAD=dest.p&~1;if(dest.code)window.PAPER_INITIAL_REF={bookCode:dest.code,page:dest.p,ref:dest.ref}}
  const maxSpread=Math.min((meta.readingLastPage??meta.pages.length-1)&~1,(meta.pages.length-2)&~1);
  const sp=Math.max(first,Math.min(maxSpread,dest?.p??savedAt??genesis))&~1;
  window.BIBLE_DATA=meta;
  // A legacy mark migration may consult ink anywhere in the old edition. Never
  // mark it complete against missing paper. Guests without old marks need only
  // their opening spread. Android keeps its native delivery path.
  let legacy=false;try{if(!local&&!accountStorage&&!raw?.getItem('v25-saved-ink-migration-v2:'+meta.edition))
    for(let i=0;i<(raw?.length||0);i++){const k=raw.key(i);if(k?.startsWith('paper-bible-highlights-v1:')&&!k.endsWith(':'+meta.edition)){legacy=true;break;}}}catch{}
  if(!local)window.V25PaperDelivery=Object.freeze({initialSpread:sp,pagesFor,ready,ensure});
  const inkReady=local?Promise.all([D.load(sp),D.load(sp+1)]):legacy?(async()=>{let at=0;await Promise.all(Array.from({length:6},async()=>{while(at<keys.length)await loadKey(keys[at++]);}));D.finalize();})():ensure(pagesFor(sp));
  window.V25PrintFonts?.restore();
  await Promise.all([inkReady,window.PaperPage.preparePhysicalFonts([sp,sp+1],inkReady)]);
  if(!accountStorage)storage.migrateHighlights();storage.migrateNoteHighlightIds();
  if(grainReady)root.style.setProperty('--v25-binding-grain',`url(${JSON.stringify(grainURL)})`);
  await declaredReady;
  await loadScript(asset,'V25 书桌未载入');
  if(!document.querySelector('#stage[data-spread][data-reader-bound="true"] .paper svg[data-pdf]'))throw Error('V25 书桌未就绪');
  window.PAPER_RULE_LAYOUT={edition:meta.edition,pages:meta.pages.length,durationMs:performance.now()-start};
  root.dataset.ruleLayout='ready';root.dataset.physicalEdition=D.sha;
  if(!local)setTimeout(warm,3600);
  if(!readingOnly)try{window.V25Account?.readerReady();}catch{storage.detach();isolate();}
 }catch(e){root.dataset.ruleLayout='unavailable';loading.setAttribute('role','alert');note.textContent='书页未能打开，请重试。';console.error('V25 原纸阅读器',e)}
})();
