/* The paper supplies the content; the original V25 controller still owns the desk. */
(async()=>{
 'use strict';
 const root=document.documentElement,loading=document.querySelector('#reader-rule-loading'),note=loading.querySelector('p');
 const D=window.V25OriginalData,q=new URL(location.href),old=window.BIBLE_DATA,asset=document.querySelector('#v25-desk-controller').getAttribute('href');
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
  const parts=Object.entries(D.packs);let at=0;
  async function read(k,name){let last;for(let i=0;i<3;i++){try{const r=await fetch('./paper-pages/'+name,{cache:'force-cache'});if(!r.ok)throw Error('HTTP '+r.status);D.installPack(k,await r.json());return}catch(e){last=e;if(i!==2)await new Promise(ok=>setTimeout(ok,450*(i+1)))}}throw last}
  async function worker(){for(;;){const i=at++;if(i>=parts.length)break;await read(...parts[i]);}}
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
  let accountStorage;try{accountStorage=window.V25Account?.readerStorage(raw,meta.edition);}catch{/* Guest reading must not depend on the account service. */}
  const storage=window.makeV25PhysicalStorage(accountStorage||raw,meta,old);
  window.PAPER_READER_STORAGE=storage;storage.migrateHighlights();storage.migrateNoteHighlightIds();
  const hash=q.hash.slice(1),pv=q.searchParams.get('pdf'),ref=q.searchParams.get('ref'),book=q.searchParams.get('book'),ch=q.searchParams.get('ch');
  function route(key){if(!key)return null;if(/^\d{1,4}$/.test(key)){const p=+key;if(p<first)return {p:genesis,code:'GEN',ref:'1:1'};return p>0&&p<=D.count?{p:Math.min(p,meta.readingLastPage??D.count)}:null}
   const a=/^([A-Z0-9]{3})\.(\d+)(?::(\d+))?$/.exec(key);if(!a)return null;
   const b=D.books.find(b=>b.code===a[1]),r=a[2]+':'+(a[3]||1),p=a[3]?D.lookup(a[1],r):b?.chapters.find(c=>c.chapter===+a[2])?.page;
   return Number.isInteger(p)?{p,code:a[1],ref:r}:null}
  let dest=route(hash)||route(ref)||route(pv);
  if(!dest&&book){const b=D.books.find(b=>b.name===book||b.code===book);if(b)dest=route(b.code+'.'+(Number(ch)||1))}
  if(!dest&&q.searchParams.get('resume')==='paper'){try{dest=route(raw?.getItem('paper-bible:physical:reading:v1'))}catch{}}
  let saved;try{saved=JSON.parse(storage.getItem('paper-bible-position-v1'))}catch{}
  const savedAt=saved?.spread??saved?.page;
  if(!dest&&(!Number.isFinite(savedAt)||savedAt<first))dest=route('GEN.1:1');
  if(dest){window.PAPER_INITIAL_PAGE=dest.p;window.PAPER_INITIAL_SPREAD=dest.p&~1;if(dest.code)window.PAPER_INITIAL_REF={bookCode:dest.code,page:dest.p,ref:dest.ref}}
  const sp=Math.max(first,(dest?.p??saved?.page??saved?.spread??genesis)&~1);
  window.BIBLE_DATA=meta;
  const inkReady=local?Promise.all([D.load(sp),D.load(sp+1)]):Promise.all(Array.from({length:6},worker)).then(()=>D.finalize());
  await Promise.all([inkReady,window.PaperPage.preparePhysicalFonts([sp,sp+1],inkReady)]);
  if(grainReady)root.style.setProperty('--v25-binding-grain',`url(${JSON.stringify(grainURL)})`);
  await declaredReady;
  await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=asset;script.onload=resolve;script.onerror=()=>reject(Error('V25 书桌未载入'));document.head.append(script)});
  if(!document.querySelector('#stage[data-spread] .paper svg[data-pdf]'))throw Error('V25 书桌未就绪');
  window.PAPER_RULE_LAYOUT={edition:meta.edition,pages:meta.pages.length,durationMs:performance.now()-start};
  root.dataset.ruleLayout='ready';root.dataset.physicalEdition=D.sha;
  try{window.V25Account?.readerReady();}catch{/* An unavailable account must not close the book. */}
 }catch(e){root.dataset.ruleLayout='unavailable';loading.setAttribute('role','alert');note.textContent='书页未能打开，请重试。';console.error('V25 原纸阅读器',e)}
})();
