/* Text selection and blank-space swiping share a single pointer arbiter. */
(() => {
  'use strict';
  if(window.PAPER_READER_ERROR)return;
  const $=id=>document.getElementById(id),D=window.BIBLE_DATA;
  const Page=window.PaperPage,Material=window.PaperBookMaterial;
  const stage=$('stage'),book=$('book'),papers=[$('left-paper'),$('right-paper')];
  const quickDirectory=$('v25-book-directory');
  const core=window.V25ReaderCore;
  const v25=document.documentElement.dataset.readerBuild==='index-25';
  const platform=core.environment({v25,coarse:matchMedia('(pointer: coarse)').matches,
    ua:navigator.userAgent,host:window.PAPER_ANDROID});
  const {flatTouch}=platform;
  if(flatTouch)stage.dataset.paperPaint='flat-touch';
  const curl=v25?new URLSearchParams(location.search).get('curl'):null;
  // The ordinary physical V25 entry includes the tested full reader. An
  // explicit no-motion route and the system's accessibility setting remain.
  const smoothProfile=v25&&(D.physical===true||curl==='smooth');
  const noTurnMotion=curl==='off';
  const smoothTurn=smoothProfile&&!noTurnMotion&&(!flatTouch||CSS.supports('zoom','1'));
  if(smoothProfile)stage.dataset.edgeProfile='slim';
  if(smoothTurn)stage.dataset.turnStyle='smooth';
  const reduceMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Only the physical web reader changes pace. Dragging still uses the
  // pointer's exact progress; only the automatic remainder is stretched.
  const calmWeb=v25&&D.physical===true&&!platform.native;
  // Use the same interaction profile as the finder even after unfolding.
  const phoneWeb=()=>document.documentElement.hasAttribute('data-phone-finder');
  // Size the printed SVG at reading resolution on desktops too. Keeping a
  // permanent transform layer can enlarge tiles cached at the previous zoom.
  const layoutInk=(flatTouch||calmWeb)&&CSS.supports('zoom','1');
  if(layoutInk&&!flatTouch)stage.dataset.paperPaint='flat-desktop';
  const leafReleaseSpeed=calmWeb ? .6 : 1,focusTravelMs=calmWeb ? 830 : 460;
  const FIRST_SPREAD=D.readingFirstSpread??0,LAST_PAGE=D.readingLastPage??D.pages.length-1;
  const TEXT_HOLD_MS=360,MOVE_SLOP=8,SWIPE_MIN=30,MAX_SCALE=3.2,PAN_PAD=18,MAX_SPREAD=Math.min(LAST_PAGE&~1,(D.pages.length-2)&~1);
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  let spread=FIRST_SPREAD,scale=1,fitScale=1,x=0,y=0,focus='fit',view={w:0,h:0};
  let fold=null,foldFrame=0,foldDragFrame=0,holdTimer=null,feedbackTimer=null,gesture=null,chapters=null,jumpState=null;
  let finder=null,searchAnchor=null,compare=null,flow=null;
  let saved=null,storage,queuedTurns=[],readingSide=1,selection=null,history=null,preciseRef=null,controllerReady=false;
  const pointers=new Map();
  const indexSurface='.edge-index__band,.edge-index__group';
  let suppressIndexClick=null, coverZoom=null, opening=null;
  let startShortcut=null,startShortcutTimer=0,startShortcutSpread=null,startPanFrame=0,startPanKind=null,startPanLayer=null;
  let panPaintFrame=0,coastFrame=0;
  let columnShortcut=null,columnShortcutTimer=0,columnOffer=null,columnGeometry=null,columnReading=null;
  let watchingShortcuts=false,visibleFrame=null;
  let adaptButton=null,adaptTimer=0,adaptRightEdge=null;
  // The minimal reader hides ordinary gesture hints. Persistence failures
  // must survive the next navigation message, including in flowing mode.
  let warningTimer;
  function storageWarning(message){
    let warning=$('reader-save-warning');
    if(!warning){
      warning=document.createElement('div');
      warning.id='reader-save-warning';
      warning.setAttribute('role','status');
      document.body.append(warning);
    }
    warning.textContent=message;
    clearTimeout(warningTimer);
    warningTimer=setTimeout(()=>warning.remove(),4800);
  }
  try{
    storage=window.PAPER_READER_STORAGE||window.localStorage;
    saved=JSON.parse(storage?.getItem('paper-bible-position-v1')||'null');
  }catch{storageWarning('未能读取上次阅读位置，请检查本机存储');}
  storage?.onPositionWarning?.(storageWarning);
  storage?.onHistoryWarning?.(storageWarning);
  if(storage?.pendingInk)storageWarning('发现早期版次高亮，原记录已保留。请回到原版完成迁移。');
  ({saved,spread,readingSide}=core.initialPosition({saved,first:FIRST_SPREAD,last:MAX_SPREAD,
    delivered:window.V25PaperDelivery?.initialSpread,spread:window.PAPER_INITIAL_SPREAD,page:window.PAPER_INITIAL_PAGE}));
  const svgPage=index=>Page.svg(D.pages[index],index,D.books);
  const delivery=window.V25PaperDelivery;
  // The packaged store keeps loaded raw pages for this document. Track
  // only page ids acknowledged by its async API, not the size/format of
  // generated bundles. Probing with get() would do synchronous file I/O.
  const packaged=!delivery&&platform.native&&window.V25OriginalData;
  const available=packaged?.load?new Set():null;
  const turnSupply=delivery||(available&&{
    pagesFor:n=>[n,n+1],
    ready:ids=>ids.every(n=>available.has(n)),
    async ensure(ids){
      const pages=await Promise.all(ids.map(n=>packaged.load(n)));
      for(const n of ids)available.add(n);
      // A directory shot may span more than the permanent eight-page LRU.
      // Reuse only this delivery's decoded slots, never grow the store.
      return new Map(ids.map((n,i)=>[n,pages[i]]));
    }
  });
  let inkWait=null;
  function cancelInk(completed=false){
    if(!inkWait)return;
    if(completed!==true)queuedTurns=[];
    clearTimeout(inkWait.timer);
    inkWait=null;
  }
  // Older/cancelled network replies must not move the bookmark. Stay on the
  // current, readable spread until all actual ink used by THIS action is ready.
  function waitInk(ids,continueAction,supply=turnSupply){
    if(!supply||supply.ready(ids))return false;
    cancelInk();
    const ticket=inkWait={from:spread};
    const current=()=>ticket===inkWait&&ticket.from===spread&&!document.hidden;
    ticket.timer=setTimeout(()=>{if(current())feedback('正在载入所选书页…',1100);},300);
    function settle(action,loaded){
      if(ticket!==inkWait)return;
      const apply=current();
      cancelInk(apply&&action===continueAction);
      if(apply)action(loaded);
    }
    supply.ensure(ids).then(loaded=>settle(continueAction,loaded),()=>settle(()=>feedback('书页未能载入，请再试一次')));
    return true;
  }
  window.addEventListener('pagehide',cancelInk);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelInk();});
  let lastTurnDirection=1;
  const warming=core.warmQueue({
    later:(fn,ms)=>setTimeout(fn,ms),clear:id=>clearTimeout(id),now:()=>performance.now(),
    idle:(fn,ms)=>window.requestIdleCallback(fn,ms?{timeout:ms}:undefined),
    drop:id=>window.cancelIdleCallback?.(id)
  });
  window.addEventListener('pagehide',warming.stop);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)warming.stop();});
  // Each bed owns exactly one interactive article. Keep the two adjacent
  // spreads in the SAME zoom context, outside .paper, clipped and unpainted.
  // Promoting the article (not moving its SVG) preserves the browser's glyph
  // layout. Never park user annotations or include standby pages in hit tests.
  const standby=new Map(),edgeMargin=28;
  const retained=smoothTurn&&D.physical&&layoutInk;
  let printEpoch=0;
  function discardFaces(){
    printEpoch++;
    for(const node of standby.values())node.remove();
    standby.clear();
  }
  function keepNeighbours(){
    for(const [n,node] of standby)if(Math.abs((n&~1)-spread)!==2){
      node.remove();standby.delete(n);
    }
  }
  function standbyFace(n){
    if(standby.has(n))return;
    const host=document.createElement('article');
    host.setAttribute('aria-hidden','true');host.dataset.turnStandby='';
    host.innerHTML=svgPage(n);
    const svg=host.firstElementChild;
    if(!svg||Number(svg.dataset.pdf)!==n)return;
    papers[n&1].parentNode.appendChild(host);
    standby.set(n,host);
  }
  const pausedControls=new WeakMap();
  function resumeControls(host){
    const controls=pausedControls.get(host);
    if(!controls)return;
    pausedControls.delete(host);
    for(const [el,tab] of controls){
      if(tab===null)el.removeAttribute('tabindex');
      else el.setAttribute('tabindex',tab);
    }
  }
  function switchBed(side,next){
    const previous=papers[side];
    const id=previous.id,label=previous.getAttribute('aria-label');
    previous.removeAttribute('id');previous.removeAttribute('aria-label');
    // A cut-off page has no hit region. Silence it for assistive tech and
    // disable its few controls, not the entire inherited SVG style tree.
    previous.className='';previous.setAttribute('aria-hidden','true');previous.dataset.turnOrigin='';
    // SVG controls do not reflect HTMLElement.inert. Disable tab stops,
    // restoring the exact attribute before any badge group can be reused.
    const controls=[];
    for(const el of previous.querySelectorAll('button,[tabindex],a[href]')){
      controls.push([el,el.getAttribute('tabindex')]);el.setAttribute('tabindex','-1');
    }
    if(controls.length)pausedControls.set(previous,controls);
    next.removeAttribute('data-turn-standby');next.removeAttribute('data-turn-origin');
    next.id=id;next.className='paper '+id;next.removeAttribute('aria-hidden');
    resumeControls(next);
    if(label)next.setAttribute('aria-label',label);
    papers[side]=next;
    return previous;
  }
  function retire(host,n,keep){
    resumeControls(host);
    const svg=host.firstElementChild;
    if(!keep||!svg||Number(svg.dataset.pdf)!==n){host.remove();return;}
    for(const layer of host.querySelectorAll('[data-footnote-anchor],.paper-ink-mark,.vf-word-layer,[data-qap-paper-cues],[data-chapter-counts],[data-reader-note-layer],[data-reader-strokes]'))layer.remove();
    for(const el of svg.querySelectorAll('.vf-found,.vf-word,[data-paper-emphasis],[data-note-mark],[data-qap-mark]')){
      el.classList.remove('vf-found','vf-word');
      for(const attr of ['data-paper-emphasis','data-note-mark','data-qap-mark'])el.removeAttribute(attr);
    }
    host.removeAttribute('data-turn-origin');host.dataset.turnStandby='';
    standby.set(n,host);
  }
  function liftBed(side,n){
    // A fast second turn may outrun idle preparation. Keep the outgoing
    // page intact for an immediate reversal even on a cold miss.
    if(retained&&!standby.has(n)&&papers[side].parentNode?.appendChild)standbyFace(n);
    const next=standby.get(n);
    if(!next)return null;
    standby.delete(n);
    return switchBed(side,next);
  }
  function* prepareTurns(at){
    const left=x<view.w&&x+edgeMargin*scale>0;
    const right=x+960*scale>0&&x+(960-edgeMargin)*scale<view.w;
    const spine=x+480*scale;
    const first=left!==right?(right?1:-1):spine<0?1:spine>view.w?-1:lastTurnDirection;
    const turns=[];
    for(const dir of [first,-first]){
      const target=at+2*dir;
      if(target<FIRST_SPREAD||target>MAX_SPREAD)continue;
      // Respect the web delivery queue (including save-data and continuations).
      // The native reader may asynchronously read its own packaged neighbours.
      if(delivery&&!delivery.ready(delivery.pagesFor(target)))continue;
      if(available)yield turnSupply.ensure(turnSupply.pagesFor(target));
      const under=dir>0?target+1:target,back=dir>0?target:target+1;
      if(!standby.has(under)||!standby.has(back))yield* Page.warmLeafMetrics([under,back]);
      standbyFace(under);yield;
      turns.push({dir,front:dir>0?at+1:at,back});
    }
    yield* renderer.warm(turns,left===right&&spine>0&&spine<view.w);
    for(const {back} of turns){standbyFace(back);yield;}
    // Keep the reader's existing delivery and idle deadlines. Prime public
    // verse bounds last, one already decoded face at a time, never its marks.
    for(const {back,dir} of turns)for(const n of [back,back+dir]){
      selection?.warmPrint?.(D.pages[n],n,D.books);yield;
    }
  }
  function warmNeighbour(){
    warming.stop();
    const usable=()=>!flow?.active&&!reduceMotion()&&!document.hidden;
    if(!retained||!renderer.warm||!Page.warmLeafMetrics||!window.requestIdleCallback||!usable())return;
    const at=spread;
    warming.start({preload:true,
      live:()=>at===spread&&usable(),
      busy:()=>!!(opening?.active||gesture||fold||jumpState||startPanKind||pointers.size||coastFrame),
      work:()=>prepareTurns(at)
    });
  }
  const chapterPreview=window.PaperChapterPreview.create(window.BIBLE_SOURCE);
  const moving=window.V25PaperMarks?.create({stage,book,data:D,selected:()=>selection,
    hand:()=>typeof markInk==='undefined'?null:markInk,study:()=>study});
  const markFace=(n,retained=false)=>moving?.face(n,retained);
  const renderer=window.PaperSheetRenderer.vector(book,svgPage,
    (canvas,index,ratio,sourceWindow)=>Page.paint(canvas,D.pages[index],index,D.books,ratio,{sourceWindow}),!!D.physical,retained,markFace);
  if(retained){
    const reset=()=>{discardFaces();warmNeighbour();};
    document.fonts?.addEventListener?.('loadingdone',e=>{if(window.PaperSheetRenderer.printChanged(e))reset();});
    window.addEventListener('v25-theme-change',reset);
    window.addEventListener('v25-print-change',reset);
    document.addEventListener('visibilitychange',reset);
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',reset);
    window.addEventListener('v25-camera-changed',warmNeighbour);
  }
  const desk=window.PaperBookDesk?.create(stage,$('desk-surface'));let deskKey=null,table=null;
  const paintPassingLeaf=(canvas,i,ratio)=>{
    Page.paintImpression(canvas,D.pages[i],i,D.books,ratio);
    markFace(i)?.compose(canvas,ratio);
  };
  const jumpPaint={firstSpread:FIRST_SPREAD,pose:()=>({x,y,scale,...view,board:boardPose()}),paintLeaf:paintPassingLeaf,markFace,
    paint:(canvas,i,d,bound)=>{
      const layers=markFace(i);
      Page.paint(canvas,D.pages[i],i,D.books,d,bound?{...layers,sourceWindow:{x:0,y:0,w:480,h:704}}:layers);}};
  const pageJump=window.V25PacketJump.create(stage,jumpPaint),boundJump=window.V25PacketJump.createBound(stage,jumpPaint);
  const index=window.PaperEdgeIndex.create($('edge-index-host'),{books:D.books,pageCount:D.pages.length,firstSpread:FIRST_SPREAD,onSelect:openEdgeChapters,depthScale:smoothProfile ? .70 : 1,splitLeaves:!!window.V25Opening});
  const readingPage=()=>{
    const a=D.pages[spread+1-readingSide],b=D.pages[spread+readingSide];
    return b.b>=0&&!b.blank&&b.start?b:a.b>=0&&!a.blank&&a.start?a:b;
  };
  const currentBook=()=>D.books[Math.max(0,readingPage().b)]||D.books[0];
  // A page may start in one chapter and contain the opening of the next.
  // Keep the requested verse while on this face; page-turn commits reset it.
  function readingLocation(){
    if(flow?.active&&flow.location())return flow.location();
    const p=readingPage(),b=currentBook(),page=p===D.pages[spread]?spread:spread+1;
    const ref=preciseRef?.page===page&&preciseRef.bookCode===b.code&&preciseRef.ref||p.start||'';
    return {page,bookName:b.name,bookCode:b.code,ref};
  }
  function record(row){if(row){deskKey=row.id;table?.update(row);}}
  function advanceHistory(){record(history?.advance(readingLocation()));}
  if(saved?.explicitRef&&saved.ref&&saved.bookName===currentBook().name&&saved.page===readingLocation().page){
    preciseRef={page:saved.page,bookCode:currentBook().code,ref:saved.ref};
  }
  if(window.PAPER_INITIAL_REF&&window.PAPER_INITIAL_REF.page===readingLocation().page){
    preciseRef=window.PAPER_INITIAL_REF;
    // Deep links have the same resize contract as a precise search jump,
    // until the first deliberate pan/zoom. A normal bookmark is not a link.
    if(window.location?.hash||new URLSearchParams(window.location?.search).has('ref'))searchAnchor=preciseRef;
  }
  const capturePose=()=>({zoom:scale/fitScale,cx:(view.w/2-x)/scale,cy:(view.h/2-y)/scale,focus});
  function save(){
    if(flow?.active)return; // The hidden paper camera cannot own a flowing bookmark.
    if(!controllerReady)return; // transient setup/overview is never a reading position
    const position=core.bookmark({spread,readingSide,last:LAST_PAGE,pose:capturePose(),
      bookName:currentBook().name,location:readingLocation(),precise:preciseRef,edition:D.edition});
    try{storage?.setItem('paper-bible-position-v1',JSON.stringify(position));}
    catch{storageWarning('未能保存阅读位置，重新打开时可能回到之前的位置');}
  }
  function feedback(text,delay=2200){
    clearTimeout(feedbackTimer);$('gesture-feedback').textContent=text;$('gesture-feedback').classList.remove('idle');
    if(delay)feedbackTimer=setTimeout(()=>$('gesture-feedback').classList.add('idle'),delay);
  }
  // A book has one case. The presence/absence of a printed thumb notch
  // at either extreme changes the exposed paper, not the size of its boards.
  let fullCutWidth=null;
  function boardLayout(bounds=index.getBounds()){
    if(!core.showCase(view,platform,table?.multiple()))return null;
    if(fullCutWidth===null){
      const b=window.PaperEdgeIndex.layout(D.books,D.pages.length,(D.pages.length/2)&~1,smoothProfile ? .7 : 1,FIRST_SPREAD).bounds;
      fullCutWidth=b.leftExtent+b.rightExtent;
    }
    return core.boardLayout(bounds,fullCutWidth);
  }
  function boardPose(){return core.boardPose(boardLayout(),view,x,y,scale);}
  // Keep the original piece of leather in desk coordinates throughout the entire
  // opened scene. Re-rasterizing a textured child of a page that is sliding
  // underneath can change corner pixels even when its computed rect is unchanged.
  const caseNode=$('reference-cover'),caseVolume=$('book-volume'),caseDesk=$('desk-surface');
  let caseKey='';
  function syncCase(){
    if(!controllerReady)return;
    const b=boardPose();
    if(!b||stage.hasAttribute('data-v25-opening')){
      if(caseNode.parentNode!==caseVolume){caseVolume.prepend(caseNode);caseNode.classList.remove('d-desk-case');caseNode.style.removeProperty('--case-transform');caseNode.style.removeProperty('--case-width');caseKey='';}
      return;
    }
    if(caseNode.parentNode!==caseDesk){caseDesk.insertBefore(caseNode,book);caseNode.classList.add('d-desk-case');}
    // Quantize only rigid case coordinates to device pixels. Paper/ink continues
    // to move at full precision inside the case.
    const d=devicePixelRatio||1,q=v=>Math.round(v*d)/d;
    const key=[q(b.ox),q(b.oy),b.width,b.scale].join(',');
    if(caseKey===key)return;caseKey=key;
    caseNode.style.setProperty('--case-width',b.width+'px');
    caseNode.style.setProperty('--case-transform','translate('+q(b.ox)+'px,'+q(b.oy)+'px) scale('+b.scale+')');
  }
  function restoreBoard(prev){
    const b=prev?.whole&&boardLayout();if(!b)return;
    scale=prev.scale;x=prev.ox+b.left*scale;y=prev.oy-b.top*scale;
  }
  function updateIndex(){
    const e=index.update({spread,scale,currentBook:currentBook(),turning:!!fold||!!jumpState});
    book.style.setProperty('--edge-left-extent',e.normalLeftExtent+'px');
    book.style.setProperty('--edge-right-extent',e.normalRightExtent+'px');
    const b=boardLayout(e);
    stage.toggleAttribute('data-fixed-binding',!!b);
    if(b){book.style.setProperty('--desk-cover-left',-b.left+'px');book.style.setProperty('--desk-cover-width',b.width+'px');}
    return e;
  }
  function applyMaterial(material=Material.compute(spread,D.pages.length,D.books,FIRST_SPREAD)){
    for(const side of ['left','right']){
      const depth=material[side+'Depth'];
      // The initial render can precede measurement. The paper profile is
      // independent of the viewport and shared with a directory turn.
      $(side+'-paper-edges').innerHTML=window.PaperEdges.boundFoot(side,depth);
    }
  }
  function markSearchInk(){
    if(!preciseRef?.search||preciseRef.page!==spread+readingSide)return;
    const {bookCode,keywords,page}=preciseRef,[ch,v]=preciseRef.ref.split(':').map(Number);
    const matches=ref=>{const m=/^(\d+):(\d+)(?:-(\d+))?$/.exec(ref);return m&&+m[1]===ch&&+m[2]<=v&&v<=+(m[3]||m[2]);};
    const db=window.V25OriginalData,visible=new Map();
    papers.forEach((paper,side)=>{
      const n=spread+side;if(D.books[D.pages[n]?.b]?.code!==bookCode)return;
      const svg=paper.querySelector('svg[data-pdf]');if(!svg)return;
      svg.querySelector('.vf-word-layer')?.remove();
      const glyphs=new Map();svg.querySelectorAll('text[data-ref]').forEach(el=>{
        if(!matches(el.dataset.ref)||el.getAttribute('visibility')==='hidden')return;
        el.classList.add('vf-found');if(el.dataset.role==='body')glyphs.set(+el.dataset.physicalIdx,el);
      });visible.set(n,{svg,glyphs});
    });
    if(!keywords?.length)return;
    // A word may straddle columns or even leaves. Search the printed body
    // stream in reading order, then paint only its visible original glyphs.
    function run(n){
      if(D.books[D.pages[n]?.b]?.code!==bookCode||!db.refs(n).some(matches))return [];
      return db.get(n)?.print.words.flatMap((t,i)=>t.role==='body'&&matches(t.ref)?[{n,i,text:t.text}]:[])||[];
    }
    let all=run(page);
    for(let n=page-1;n>=0;n--){const r=run(n);if(!r.length)break;all=r.concat(all);}
    for(let n=page+1;n<=LAST_PAGE;n++){const r=run(n);if(!r.length)break;all=all.concat(r);}
    const ranges=window.V25Words.ranges(all.map(g=>g.text).join(''),keywords);
    let offset=0,k=0;const ns='http://www.w3.org/2000/svg';
    for(const g of all){
      const lo=offset,hi=offset+=g.text.length;while(k<ranges.length&&ranges[k][1]<=lo)k++;
      const face=visible.get(g.n),el=face?.glyphs.get(g.i);if(!el)continue;
      for(let j=k;j<ranges.length&&ranges[j][0]<hi;j++){
        const a=Math.max(lo,ranges[j][0])-lo,b=Math.min(hi,ranges[j][1])-lo;
        if(!face.layer){const layer=face.layer=document.createElementNS(ns,'g');layer.setAttribute('class','vf-word-layer');layer.setAttribute('pointer-events','none');layer.setAttribute('aria-hidden','true');face.svg.insertBefore(layer,face.svg.querySelector('text'));}
        const [l,r,t,bt]=el.dataset.clip.split(' ').map(Number),rect=document.createElementNS(ns,'rect'),w=(r-l)/g.text.length;
        for(const [attr,value] of Object.entries({x:l+a*w,y:t,width:(b-a)*w,height:bt-t,rx:1}))rect.setAttribute(attr,value);
        face.layer.append(rect);
        if(a===0&&b===g.text.length)el.classList.add('vf-word');
      }
    }
  }
  window.addEventListener('v25-print-change',()=>{
    // A late font response cannot replace the landing face mid-turn.
    if(fold)interrupt(true);
    // Rebind the ink only. Neither jump nor resize: the active verse, camera,
    // saved highlights and history still belong to this exact physical spread.
    render({preserveSelection:true,keepFocus:true});
  });
  function render({reusePages=false,keepFocus=false,preserveSelection=false,alreadyMounted=-1,preparedPages=null}={}){
    if(!reusePages){
      if(alreadyMounted<0)discardFaces();
      columnGeometry=null;
      if(!preserveSelection)selection?.reset({keepFocus});
      papers.forEach((paper,i)=>{
        if(i===alreadyMounted)return;
        if(alreadyMounted>=0){
          const old=liftBed(i,spread+i);
          if(old){retire(old,Number(old.firstElementChild?.dataset?.pdf),!document.hidden);return;}
        }
        const prepared=preparedPages?.[i];
        if(prepared&&Number(prepared.dataset.pdf)===spread+i)paper.replaceChildren(prepared);
        else paper.innerHTML=svgPage(spread+i);
      });
      if(alreadyMounted>=0)keepNeighbours();
      if(available){available.add(spread);available.add(spread+1);}
      selection?.refresh?.();markSearchInk();
      if(moving)window.dispatchEvent(new Event('v25-beds-changed'));
    }
    memory?.moved(readingLocation());
    const b=currentBook(),p=readingPage(),ref=readingLocation().ref||'1:1',last=preciseRef?.page===readingLocation().page?ref:p.end||ref;
    $('book-name').textContent=b.name;
    $('chapter-name').textContent=ref.split(':')[0]===last.split(':')[0]?`第 ${ref.split(':')[0]} 章`:`${ref.split(':')[0]}–${last.split(':')[0]} 章`;
    const label=i=>{const q=D.pages[i];return Page.titleForFace?.(q,i,D.books)||(q.blank?'空白':q.frontmatter?'卷首':String(q.displayPage??i));};
    $('page-label').textContent=spread+1>LAST_PAGE?label(spread):`${label(spread)} — ${label(spread+1)}`;
    const progress=(spread+1-FIRST_SPREAD)/Math.max(1,(D.readingLastPage==null?D.pages.length-1:MAX_SPREAD+1)-FIRST_SPREAD);
    $('progress-label').textContent=`${b.short} · 全书 ${Math.round(progress*100)}%`;
    $('read-block').style.width=progress*100+'%';$('position-pin').style.left=progress*100+'%';
    $('prev').disabled=spread===FIRST_SPREAD;$('next').disabled=spread===MAX_SPREAD;
    stage.dataset.spread=String(spread);stage.dataset.book=b.code;
    if(!reusePages){applyMaterial();warmNeighbour();}
    updateIndex();
  }
  function envelope(){
    const e=index.getBounds(),b=boardLayout(e);
    if(b)return {left:-b.left,right:b.width-b.left,bottom:724};
    return {left:-Math.max(16,e.leftExtent),right:960+Math.max(16,e.rightExtent),bottom:724};
  }
  // The cut plate is calibrated against the *actual* grouped thumb index.
  // Compile it once, not part way through a turn. Carrier leaves use the
  // very same tie-break at a book boundary as a tap on the live thumb cut.
  let cutPlate=null,filmGroups=null;
  function foreedgeOptions(fromSpread,toSpread,kind){
    const E=window.PaperEdgeIndex,C=window.V25OpeningCover,F=window.V25ForeedgeIndex;
    // A flat opening exposes the live thumb wings. Keep their carrier
    // positions, but reserve the three atlas canvases for an edge-on shot.
    const flat=kind==='opening';
    if(!flat&&!cutPlate)cutPlate=F?.prepare(document,D.books,D.pages.length,FIRST_SPREAD);
    if(!F||(!flat&&!cutPlate?.canvas))throw Error('Thumb-cut artwork unavailable');
    if(!flat&&!filmGroups){
      filmGroups=E.GROUPS.map(g=>{
        const members=g.members.map(i=>({bookIndex:i,code:D.books[i].code,short:D.books[i].short,
          sheet:Math.max(0,E.carrierSheet(D.books[i])-FIRST_SPREAD/2)}));
        return {label:g.label,nt:g.nt,track:g.track,percent:g.percent,groupIndex:g.index,face:g.face,sheet:members[0].sheet,members};
      });
    }
    const material=n=>{
      const stock=Material.compute(n,D.pages.length,[],FIRST_SPREAD),live=n===spread;
      const pages=live?papers.map(el=>el.querySelector('svg[data-pdf]')):[];
      // Use the original printed SVG, not a thumbnail or the current page
      // passed off as a destination. A prepared destination DOM is subsequently
      // mounted as the selectable reading surface instead of rebuilding it.
      function svg(side){
        if(!pages[side]){
          const t=document.createElement('template');t.innerHTML=svgPage(n+side);
          pages[side]=t.content.querySelector('svg[data-pdf]');
        }
        return pages[side];
      }
      return {...stock,pages,svg,tagGroups:filmGroups,
        index:E.layout(D.books,D.pages.length,n,smoothProfile ? .70 : 1,FIRST_SPREAD),
        paint:(can,side,d)=>{
          const source=live?svg(side):null,layers=source?{
            beforeInk:c=>window.V25Opening.drawMarks(c,source,false),
            afterInk:c=>window.V25Opening.drawMarks(c,source,true)}:undefined;
          Page.paint(can,D.pages[n+side],n+side,D.books,d,layers??markFace(n+side));
        }};
    };
    const from=material(fromSpread),to=toSpread===fromSpread?from:material(toSpread);
    const indexArt=flat?{paperWidth:F.paperWidth,marks:F.positions(E,D.books,to.totalSheets,FIRST_SPREAD)}:cutPlate;
    return {stage,book,from,to,phone:phoneWeb(),indexArt,pose:openingPose(),getPose:openingPose,
      block:Material.transfer(fromSpread,toSpread,D.pages.length,FIRST_SPREAD),cover:C?.face(),
      initialRect:kind==='opening'?C?.initialRect:null,handoff:kind==='opening'?C?.handoff:()=>{}};
  }
  // Camera and pointer positions are layout CSS pixels relative to the stage.
  // A mobile browser's *visible* rectangle can be smaller and offset inside
  // that stage (browser zoom, changing browser controls, resumed tabs).
  function refreshReadingFrame(){
    const rect=stage.getBoundingClientRect(),vv=flatTouch&&window.visualViewport;
    visibleFrame=core.visibleFrame(view,rect,vv);
    return readingFrame();
  }
  function readingFrame(){
    return visibleFrame||{left:0,top:0,right:view.w,bottom:view.h,w:view.w,h:view.h};
  }
  // The overlay toolbar can cover real ink. It affects the readable edge,
  // but must not itself move the camera each time it fades into view.
  function readingArea(){
    const frame=readingFrame();
    if(document.documentElement.dataset.readerChrome!=='visible')return frame;
    const shelf=$('reading-history')?.getBoundingClientRect(),rect=stage.getBoundingClientRect();
    if(!shelf?.height||shelf.bottom<=rect.top+frame.top)return frame;
    const bottom=Math.min(frame.bottom,shelf.top-rect.top);
    return bottom>frame.top?{...frame,bottom,h:bottom-frame.top}:frame;
  }
  function verticalLimits(h=envelope().bottom*scale){
    const v=readingFrame(),center=v.top+(v.h-h)/2;
    return h<=v.h-PAN_PAD*2?[center,center]:[v.bottom-PAN_PAD-h,v.top+PAN_PAD];
  }
  function constrain(){
    if(table?.multiple()){
      const c=deskCamera(),p=table.constrain(c);x+=p.x-c.x;y+=p.y-c.y;return;
    }
    const e=envelope(),w=(e.right-e.left)*scale,pad=PAN_PAD,v=readingFrame();
    if(w<=v.w-pad*2)x=v.left+v.w/2-(e.left+e.right)*scale/2;
    else{
      const minX=v.right-pad-e.right*scale;
      const adapted=adaptRightEdge?.spread===spread&&adaptRightEdge.w===v.w&&adaptRightEdge.scale===scale;
      x=clamp(x,adapted?Math.min(minX,adaptRightEdge.x):minX,v.left+pad-e.left*scale);
    }
    const [minY,maxY]=verticalLimits(e.bottom*scale);y=clamp(y,minY,maxY);
  }
  function transform(panOnly=false){
    if(layoutInk){
      // CSS zoom affects the layout coordinate system, so divide offsets by
      // zoom to retain exactly the same hit-test and pan coordinates.
      book.style.zoom=String(scale);book.style.left=x/scale+'px';book.style.top=y/scale+'px';
      book.style.transform='none';
    }else book.style.transform=`translate(${x}px,${y}px) scale(${scale})`;
    if(!v25)$('zoom-value').textContent=Math.round(scale/fitScale*100)+'%';
    coverZoom?.sync(scale,fitScale,MAX_SCALE,minScale());
    $('zoom-in').disabled=scale>=MAX_SCALE;$('zoom-out').disabled=scale<=minScale();
    stage.dataset.scale=scale.toFixed(4);stage.dataset.x=x.toFixed(2);stage.dataset.y=y.toFixed(2);
    ['fit-book','focus-left','focus-right'].forEach((id,i)=>$(id).classList.toggle('active',focus===['fit','left','right'][i]));
    $('surface-caption').style.opacity=scale>fitScale*1.2?'0':'1';
    // A translation moves the mounted paper, its cuts and its ink together.
    // Only scale, selection of the current book or a new spread needs the index repainted.
    if(!panOnly)updateIndex();
    syncCase();table?.layout();positionReadingShortcuts();chapters?.reposition?.();finder?.layout();window.dispatchEvent(new Event('v25-camera-changed'));
  }
  function measureFit(){return core.fit(view,envelope());}
  function fit(){
    interrupt(true);adaptRightEdge=null;focus='fit';fitScale=measureFit();scale=fitScale;
    if(table?.multiple()){const b=boardLayout();x=(view.w-b.width*scale)/2+b.left*scale;y=(view.h-724*scale)/2;}
    constrain();transform();save();
  }
  function deskCamera(){
    const b=boardLayout()||{left:fullCutWidth/2+7,width:974+fullCutWidth};
    return {...view,x:x-b.left*scale,y:y-6*scale,width:b.width,scale,fit:fitScale};
  }
  function minScale(){return table?.multiple()?table.bounds(deskCamera()).scale:fitScale;}
  function overview(persist=true){
    if(!table?.multiple()){fit();return;}
    interrupt();adaptRightEdge=null;searchAnchor=null;focus='desk';
    fitScale=measureFit();
    const p=table.bounds(deskCamera());
    scale=p.scale;x=p.x+boardLayout().left*scale;y=p.y+6*scale;
    transform();if(persist)save();
  }
  function paintCopy(host,row,slot){
    const n=clamp(row.page&~1,FIRST_SPREAD,MAX_SPREAD);
    const volume=document.createElement('div');volume.className='pd-volume';volume.inert=true;
    const faces=document.createElement('div');faces.className='pd-pages';
    // Every gradient is local even when two copies show the same printed face.
    faces.innerHTML=(svgPage(n)+svgPage(n+1)).replaceAll('paper-'+n+'"','pc'+slot+'-paper-'+n+'"')
      .replaceAll('paper-'+(n+1)+'"','pc'+slot+'-paper-'+(n+1)+'"').replaceAll('url(#paper-','url(#pc'+slot+'-paper-');
    volume.append(faces);host.append(volume);
    const cuts=window.PaperEdgeIndex.create(volume,{books:D.books,pageCount:D.pages.length,firstSpread:FIRST_SPREAD,
      depthScale:.70,splitLeaves:true,onSelect:()=>{}});
    const e=cuts.update({spread:n,scale:1,currentBook:D.books.find(b=>b.code===row.bookCode)});
    volume.style.left=boardLayout(e).left+'px';
    return ()=>cuts.destroy?.();
  }
  function activateCopy(row,origin,center){
    const next=clamp(row.page&~1,FIRST_SPREAD,MAX_SPREAD);
    searchAnchor=null;adaptRightEdge=null;columnReading=null;
    spread=next;readingSide=row.page&1;
    preciseRef={page:row.page,bookCode:row.bookCode,ref:row.ref};
    render();fitScale=measureFit();focus='custom';
    const b=boardLayout();
    x=origin.x+(b?.left||0)*scale;y=origin.y+6*scale;
    const selected=history.jump(row,row.id);deskKey=selected?.id||null;
    transform();stage.focus({preventScroll:true});
    if(!center){save();return;}
    const fromX=x,fromY=y;
    x=(view.w-(b?.width||960)*scale)/2+(b?.left||0)*scale;y=(view.h-724*scale)/2;
    positionReadingAnchor(preciseRef);constrain();
    const dest={x,y};x=fromX;y=fromY;
    slideCamera(dest,'deskPan',()=>{transform();save();});
  }
  // Paper identities identify a spread, not its chapter/verse position.
  // Use the exact destination's printed ink in the existing coordinate system.
  function positionReadingAnchor(requested){
    if(!v25||!D.physical||!requested?.ref||
      (960*scale<=view.w+2&&704*scale<=view.h+2))return null;
    const page=requested.page,side=page-spread,p=D.pages[page];
    if(side<0||side>1||D.books[p?.b]?.code!==requested.bookCode)return null;
    const match=/^(\d+):(\d+)(?:[-–]\d+)?$/.exec(requested.ref);
    if(!match)return null;
    const [,ch,ver]=match,number=+ver;
    const ink=(Page.commands?.(p,page,D.books)||[]).filter(c=>{
      if(!c.physicalInk||c.hideHatch||!['body','verse','chapter','heading'].includes(c.role)||
        ![c.x,c.y,c.w,c.h].every(Number.isFinite))return false;
      const ref=/^(\d+):(\d+)(?:[-–](\d+))?$/.exec(c.ref);
      return ref&&ref[1]===ch&&number>=+ref[2]&&number<=+(ref[3]||ref[2]);
    });
    const first=ink.find(c=>c.role!=='heading');
    if(!first)return null;
    const id=side*2+first.printColumn;
    const lane=readingColumns().find(c=>c.id===id);
    const left=side*480+first.x,right=left+first.w;
    // Prefer a full reading column, but on a very large zoom the exact
    // start can be farther along its line than the window is wide.
    if(960*scale>view.w+2){
      const pad=Math.min(18,view.w*.08);
      x=Math.min(pad-(lane?.left??left)*scale,view.w-pad-right*scale);
      if(left*scale+x<pad&&first.w*scale<view.w-pad*2)x=pad-left*scale;
    }
    if(704*scale>view.h+2){
      const lead=ink.slice(0,ink.indexOf(first)).filter(c=>c.role==='heading'&&
        c.printColumn===first.printColumn&&first.y-c.y<=48&&c.y<=first.y);
      const top=Math.min(first.y,...lead.map(c=>c.y));
      y=Math.min(Math.min(88,view.h*.15)-top*scale,view.h-18-(first.y+first.h)*scale);
    }
    focus='custom';return id;
  }
  function preferReadingColumn(id){
    if(id!==null)columnReading={spread,id,x,scale};
  }
  function focusPage(side,arriving=false){
    if(!arriving)interrupt(true);adaptRightEdge=null;focus=side;readingSide=side==='left'?0:1;render({reusePages:true});const e=envelope(),outer=side==='left'?-e.left:e.right-960;
    scale=clamp((view.w-32)/(480+outer),fitScale,MAX_SCALE);
    // A fixed double-column page must not become 7 px text on a phone. Keep
    // its outer column and compact book index readable; pan to the inner column.
    if(view.w<560)scale=Math.max(1,scale);
    x=view.w<560&&side==='right'?view.w-18-e.right*scale:16+(side==='left'?outer:-480)*scale;
    y=18;const id=positionReadingAnchor(arriving?preciseRef:null);constrain();preferReadingColumn(id);transform();save();
  }
  function zoom(next,at={x:view.w/2,y:view.h/2},textZoom=true){
    searchAnchor=null;interrupt(true);next=clamp(next,minScale(),MAX_SCALE);
    const changed=Math.abs(next-scale)>.00001;
    if(changed)adaptRightEdge=null;
    x=at.x-(at.x-x)/scale*next;y=at.y-(at.y-y)/scale*next;
    scale=next;focus=scale===fitScale?'fit':'custom';constrain();transform();save();
    if(changed){table?.auto();if(textZoom)offerAdapt();}
  }
  // The loose paper overlays live outside the stage; zoom the book, not the web page.
  window.addEventListener('v25-paper-zoom',e=>{
    const {factor,x:ax,y:ay}=e.detail||{},r=stage.getBoundingClientRect();
    if(!fold&&!jumpState&&Number.isFinite(factor)&&factor>0)zoom(scale*factor,{x:ax-r.left,y:ay-r.top},false);
  });
  // The animation follows the visible physical leaf; never change the live
  // reader's saved zoom or its established web opening camera for the film.
  function openingPose(){
    const restored=saved?.zoom>1&&Number.isFinite(saved.centerX)&&Number.isFinite(saved.centerY);
    const visibleSide=restored?Number((view.w/2-x)/scale>=480):readingSide;
    return {x,y,scale,...view,...envelope(),pageSide:visibleSide};
  }
  let anchorZoom=null;
  function guidedTurn(){
    return startPanKind==='turnArrival'||(fold&&edgeGuide&&
      (fold.source==='column-nav'||fold.source==='edge-map'||fold.source==='edge-step'));
  }
  function resize(){
    if(view.w===stage.clientWidth&&view.h===stage.clientHeight)return;
    // Android can hide its status bar after the navigation tap. Height alone
    // must neither cancel the leaf nor clamp the camera to its new lower limit.
    if(view.w===stage.clientWidth&&stage.clientHeight&&guidedTurn()){
      view={w:view.w,h:stage.clientHeight};refreshReadingFrame();fitScale=measureFit();return;
    }
    boundJump.finish(); // A changed viewport invalidates the captured shot; commit its target before reframing.
    if(startPanLayer||startPanKind==='directoryPan')cancelStartPan();
    const reframeOpening=!!opening?.active&&(flatTouch||stage.dataset.v25ForeedgePhase!=null),reframeDirectory=pageJump.activeForeedge;
    if(!reframeOpening)opening?.finish();
    const widthChanged=view.w!==stage.clientWidth;
    if(widthChanged)adaptRightEdge=null;
    if(widthChanged&&view.w&&searchAnchor&&searchAnchor===preciseRef){
      if(anchorZoom?.ref!==searchAnchor)anchorZoom={ref:searchAnchor,zoom:scale/fitScale};
    }else if(!searchAnchor)anchorZoom=null;
    const pose=capturePose(),dock=chapters?.getDock?.();
    if(!dock&&!reframeDirectory)interrupt(true);view={w:stage.clientWidth,h:stage.clientHeight};refreshReadingFrame();
    if(!view.w||!view.h)return;fitScale=measureFit();
    if(dock){
      const r=stage.getBoundingClientRect(),ax=dock.x-r.left,ay=dock.y-r.top;
      const next=clamp(pose.zoom*fitScale,fitScale,MAX_SCALE);
      x=clamp(ax,8,view.w-8)-(ax-x)*next/scale;y=clamp(ay,8,view.h-8)-(ay-y)*next/scale;
      scale=next;transform();return;
    }
    if(table?.multiple()&&focus==='desk'){overview();return;}
    if(focus==='fit'&&!table?.multiple())scale=fitScale;
    else if(widthChanged||!flatTouch){scale=clamp(pose.zoom*fitScale,minScale(),MAX_SCALE);x=view.w/2-pose.cx*scale;y=view.h/2-pose.cy*scale;}
    if(widthChanged&&searchAnchor&&searchAnchor===preciseRef){
      if(anchorZoom?.ref===searchAnchor)scale=clamp(anchorZoom.zoom*fitScale,fitScale,MAX_SCALE);
      if(view.w<640)scale=Math.max(1,scale);
      positionReadingAnchor(searchAnchor);
    }
    constrain();transform();
    if(table)table.auto();
    if(reframeOpening)opening.reframe(openingPose());
    if(reframeDirectory)pageJump.reframe(openingPose());
  }
  function zoomWithChapterMenu(factor){
    if(!Number.isFinite(factor)||factor<=0)return;
    if(startPanKind==='directoryPan')cancelStartPan();
    const dock=chapters?.getDock?.();if(!dock)return;
    const r=stage.getBoundingClientRect(),ax=dock.x-r.left,ay=dock.y-r.top,next=clamp(scale*factor,fitScale,MAX_SCALE);
    x=ax-(ax-x)*next/scale;y=ay-(ay-y)*next/scale;scale=next;focus='custom';transform();save();
  }
  function hideStartShortcut(){
    clearTimeout(startShortcutTimer);startShortcutTimer=0;startShortcutSpread=null;
    if(!startShortcut||startShortcut.hidden)return;
    if(document.activeElement===startShortcut)stage.focus({preventScroll:true});
    startShortcut.hidden=true;
  }
  function cancelStartPan(){
    if(!startPanFrame&&!startPanLayer)return;
    if(startPanLayer){
      const {motion,fromX,fromY,dx,dy,release}=startPanLayer;startPanLayer=null;
      const t=motion.effect.getComputedTiming().progress??0;
      if(release)release();else{motion.onfinish=null;motion.cancel();}
      x=fromX+dx*t;y=fromY+dy*t;transform(true);
    }
    cancelAnimationFrame(startPanFrame);startPanFrame=0;
    const kind=startPanKind;stage.dataset[kind]='cancelled';startPanKind=null;
    if(kind!=='directoryPan')save();
  }
  function cameraTarget(targetX,targetY){
    const fromX=x,fromY=y;
    x=targetX;y=targetY;constrain();const toX=x,toY=y;
    x=fromX;y=fromY;
    return {x:toX,y:toY};
  }
  // Typeset the chapter sheet at its arrival hinge, including during a
  // ResizeObserver callback. Only its fixed panel travels, never the modal
  // backdrop. Book offsets are in zoomed paper units; portal offsets are not.
  let directoryArrival=null;
  function composeDirectoryPan(fromX,fromY,dx,dy,complete){
    const root=chapters.element,panel=root?.querySelector?.('.edge-chapters__panel');
    const tracks=[],media=matchMedia('(prefers-reduced-motion: reduce)');
    const timing={duration:focusTravelMs,easing:'cubic-bezier(.445,.05,.55,.95)',fill:'both'};
    function move(node,x0,y0,x1,y1,base=''){
      const key=(x,y)=>({transform:'translate('+x+'px,'+y+'px) '+base});
      const track=node.animate([key(x0,y0),key(x1,y1)],timing);
      tracks.push(track);return track;
    }
    let motion;
    function release(){
      directoryArrival=null;
      cancelAnimationFrame(startPanFrame);startPanFrame=0;
      media.removeEventListener?.('change',finish);
      window.removeEventListener('pagehide',pause);
      window.removeEventListener('paper-reader-paused',pause);
      for(const track of tracks){track.onfinish=null;track.cancel();}
    }
    function finish(){
      if(startPanLayer?.motion!==motion)return;
      startPanLayer=null;release();complete();
    }
    function pause(){if(startPanLayer?.motion===motion)cancelStartPan();}
    // The compositor owns both surfaces. Publish the interpolated camera
    // for other readers without measuring the paper or resizing the menu.
    function sample(){
      if(startPanLayer?.motion!==motion)return;
      const t=motion.effect.getComputedTiming().progress??0;
      x=fromX+dx*t;y=fromY+dy*t;
      stage.dataset.x=x.toFixed(2);stage.dataset.y=y.toFixed(2);
      const dock=chapters.getDock();
      if(dock)for(const el of [root,panel]){
        el.dataset.anchorX=String(dock.x-dx*(1-t));el.dataset.anchorY=String(dock.y-dy*(1-t));
      }
      window.dispatchEvent(new Event('v25-camera-changed'));
      if(startPanLayer?.motion===motion)startPanFrame=requestAnimationFrame(sample);
    }
    try{
      // A wide desk can mount its leather and active seat beside the book.
      // Retain their own transforms; the desk itself clips the viewport.
      const extras=[caseNode.parentNode===caseDesk?caseNode:null,caseDesk.querySelector('.pd-seat[data-active]')]
        .filter(Boolean).map(el=>[el,getComputedStyle(el).transform]);
      motion=move(book,0,0,dx/scale,dy/scale);
      move(panel,-dx,-dy,0,0);
      for(const [el,base] of extras)move(el,0,0,dx,dy,base==='none'?'':base);
      if(typeof motion.effect?.getComputedTiming!=='function')throw Error('No directory timeline');
      startPanLayer={motion,fromX,fromY,dx,dy,release};
      motion.onfinish=finish;
      media.addEventListener?.('change',finish);
      window.addEventListener('pagehide',pause);
      window.addEventListener('paper-reader-paused',pause);
      startPanFrame=requestAnimationFrame(sample);
      return true;
    }catch{
      startPanLayer=null;release();chapters.reposition();return false;
    }
  }
  function slideCamera({x:toX,y:toY},kind,onCommit,retarget){
    const fromX=x,fromY=y;
    const complete=()=>{
      if(kind==='directoryPan')directoryArrival=null;
      startPanFrame=0;startPanKind=null;stage.dataset[kind]='committed';
      x=toX;y=toY;onCommit();
    };
    const arrival=kind==='turnArrival';
    if(reduceMotion()||(arrival&&noTurnMotion)||Math.hypot(toX-fromX,toY-fromY)<.5){complete();return;}
    startPanKind=kind;stage.dataset[kind]='running';
    if(kind==='directoryPan'&&directoryArrival&&composeDirectoryPan(fromX,fromY,toX-fromX,toY-fromY,complete))return;
    const started=performance.now();
    // Column/start shortcuts translate already-typeset paper at a CONSTANT zoom.
    // Directory fallback must keep following the live paper on older engines.
    if(!arrival&&flatTouch&&kind!=='directoryPan'&&CSS.supports('zoom','1')&&typeof book.animate==='function'){
      const dx=toX-fromX,dy=toY-fromY;
      try{
        const motion=book.animate([{transform:'translate(0px,0px)'},
          {transform:`translate(${dx/scale}px,${dy/scale}px)`}],
          {duration:focusTravelMs,easing:'cubic-bezier(.445,.05,.55,.95)',fill:'both'});
        startPanLayer={motion,fromX,fromY,dx,dy};
        motion.onfinish=()=>{
          if(startPanLayer?.motion!==motion)return;
          startPanLayer=null;motion.cancel();complete();
        };
        return;
      }catch{} // Older WebViews can still follow the ordinary pan.
    }
    // A navigation turn commits BOTH new faces before the camera clock starts.
    // Present the old pose first. Raster/upload stalls must not spend the pan
    // offscreen; use the same bounded frame progression as settleFold.
    let previous,shown=0,bounds=readingFrame(),lastEase=0;
    function frame(now){
      if(arrival){
        if(previous===undefined){
          previous=now;startPanFrame=requestAnimationFrame(frame);return;
        }
        shown+=Math.min(34,Math.max(0,now-previous));previous=Math.max(now,previous);
      }
      if(arrival&&bounds!==readingFrame()){
        bounds=readingFrame();({x:toX,y:toY}=retarget());
      }
      const t=clamp((arrival?shown:now-started)/focusTravelMs,0,1);
      if(t===1){complete();return;}
      const eased=(1-Math.cos(t*Math.PI))/2;
      if(arrival){
        // Apply the remaining fraction from the last *displayed* point, even
        // if the bottom-aligned continuation just acquired a new destination.
        const step=(eased-lastEase)/(1-lastEase);lastEase=eased;
        x+=(toX-x)*step;y+=(toY-y)*step;
      }else{x=fromX+(toX-fromX)*eased;y=fromY+(toY-fromY)*eased;}
      transform(true);if(arrival)edgeGuide.draw();
      startPanFrame=requestAnimationFrame(frame);
    }
    startPanFrame=requestAnimationFrame(frame);
  }
  function panToReadingPoint(targetX,targetY,side,kind,onCommit,allowDesk=false){
    focus='custom';adaptRightEdge=allowDesk?{spread,w:readingFrame().w,scale,x:targetX}:null;hideAdapt();
    slideCamera(cameraTarget(targetX,targetY),kind,()=>{
      readingSide=side;render({reusePages:true});transform();save();advanceHistory();onCommit?.();
    });
  }
  // Touch activates a paper tab on pointerup. The tab then moves or disappears
  // before the browser sends its click, which can land on a newly exposed
  // book-index button. Consume just that contact, never the next real tap.
  let handledTap=null;
  function consumeTabTap(e){
    e.preventDefault();
    handledTap={id:e.pointerId,x:e.clientX,y:e.clientY,until:performance.now()+700};
  }
  function bindPaperAction(button,activate,dismiss){
    // A real touch tap can follow a captured swipe before the browser resumes
    // synthetic clicks. Use the short, in-bounds release and suppress its duplicate.
    let contact=null,fence=0;
    button.addEventListener('click',e=>{
      if(e.pointerType!=='touch'&&(e.detail===0||e.pointerType==='mouse'||performance.now()>fence))activate();
    });
    button.addEventListener('pointerdown',e=>{
      if(e.pointerType!=='touch'||!e.isPrimary)return;
      fence=performance.now()+700;contact={id:e.pointerId,x:e.clientX,y:e.clientY};
      try{button.setPointerCapture(e.pointerId);}catch{}
    });
    const moved=e=>contact?.id===e.pointerId&&Math.hypot(e.clientX-contact.x,e.clientY-contact.y)>8;
    button.addEventListener('pointermove',e=>{if(moved(e))contact=null;});
    button.addEventListener('pointerup',e=>{
      if(e.pointerType==='touch')fence=performance.now()+700;
      if(contact?.id!==e.pointerId)return;
      const short=!moved(e);contact=null;const r=button.getBoundingClientRect();
      if(short&&!button.hidden&&e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom){
        consumeTabTap(e);activate();
      }
    });
    for(const type of ['pointercancel','lostpointercapture'])button.addEventListener(type,e=>{if(contact?.id===e.pointerId)contact=null;});
    button.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dismiss();}});
  }
  function placePaperShortcut(button,order,rightSide,lower,cornerInset){
    if(!button||button.hidden)return;
    const rect=stage.getBoundingClientRect(),vv=window.visualViewport;
    button.style.setProperty('--column-ui-factor',String(1/Math.max(1,Number(vv?.scale)||1)));
    const left=Math.max(rect.left,(vv?.offsetLeft||0)+8),right=Math.min(rect.right,(vv?.offsetLeft||0)+(vv?.width||innerWidth)-8);
    const top=Math.max(rect.top,(vv?.offsetTop||0)+8);
    let bottom=Math.min(rect.bottom,(vv?.offsetTop||0)+(vv?.height||innerHeight)-8);
    if(document.documentElement.dataset.readerChrome==='visible'){
      const shelf=$('reading-history')?.getBoundingClientRect();if(shelf?.height)bottom=Math.min(bottom,shelf.top-6);
    }
    const w=button.offsetWidth,h=button.offsetHeight;
    // Treat each visible paper face separately: never land over the gutter,
    // the book tabs, the reading shelf or a clipped part of a page.
    for(const side of order){
      const paper=papers[side];
      const p=paper.getBoundingClientRect(),l=Math.max(left,p.left+8),r=Math.min(right,p.right-8),t=Math.max(top,p.top+8),b=Math.min(bottom,p.bottom-8);
      if(r-l<w||b-t<h)continue;
      const inset=Math.min(cornerInset,Math.max(0,(b-t-h)*.18));
      button.style.setProperty('--return-x',((rightSide?r-w:l)-rect.left)+'px');
      button.style.setProperty('--return-y',((lower?b-h-inset:t+inset)-rect.top)+'px');
      button.style.visibility='';return;
    }
    button.style.visibility='hidden';
  }
  // Optional printed-book navigation. Only an explicitly opted-in host installs
  // the window. It uses the live constraints, page turn pipeline and history.
  const edgeGuide=v25&&D.physical&&document.documentElement.hasAttribute('data-edge-navigation')?
    window.V25EdgeNavigation?.mount({
      stage,frame:readingFrame,area:readingArea,envelope,
      ready:()=>!pointers.size&&!fold&&!jumpState&&!chapters?.isOpen()&&!stage.inert&&!document.hidden,
      prepare(){stopCoast();cancelStartPan();clearHold();resetShelfTap();},
      consume:consumeTabTap,
      paint:(canvas,side)=>Page.paint(canvas,D.pages[spread+side],spread+side,D.books,.5),
      pose:()=>({x,y,scale,spread,prev:spread>FIRST_SPREAD,next:spread<MAX_SPREAD,label:edgeStep()?.label}),
      turn:direction=>turn(direction,1,'edge-map'),
      pan(px,py,commit){
        searchAnchor=null;preciseRef=null;adaptRightEdge=null;columnReading=null;
        focus='custom';x=px;y=py;constrain();transform(true);
        if(commit){
          const lane=visibleReadingLane(false)?.lane;
          readingSide=lane?.side??((readingFrame().left+readingFrame().w/2-x)/scale<480?0:1);
          if(lane)preferReadingColumn(lane.id);
          render({reusePages:true});transform();save();advanceHistory();
        }
      },
      step(){
        const a=edgeStep();if(!a)return;
        if(!a.lane){turn(a.dir,1,'edge-step');return;}
        const t=columnPose(a.lane,a.dir);
        edgeGuide.hide();
        panToReadingPoint(t.x,verticalLimits()[a.dir>0?1:0],a.lane.side,'columnPan',()=>{
          preferReadingColumn(a.lane.id);edgeGuide.show();
        },true);
      }
    }):null;
  function edgeStep(){
    const [lo,hi]=verticalLimits();
    if(hi-lo<1)return;
    const dir=y<=lo+.5?1:y>=hi-.5?-1:0;
    if(!dir)return;
    const visible=visibleReadingLane(false);
    if(!visible||visible.visible<readingArea().w*.45)return;
    const columns=readingColumns(),lane=columns[columns.indexOf(visible.lane)+dir];
    if(!lane&&(dir>0?spread>=MAX_SPREAD:spread<=FIRST_SPREAD))return;
    return {dir,lane,label:lane?(dir>0?'接下栏 ↗':'↙ 回上栏末'):(dir>0?'接下页':'回上页末')};
  }
  function pushedEdge(g,dx,dy,pointerType){
    if(!edgeGuide||edgeGuide.iconMode()||g.pinched||g.indexTarget||!mobileClippedReading(pointerType))return false;
    const along=Math.abs(dy),across=Math.abs(dx);
    if(along<MOVE_SLOP||across>=1.35*along)return false;
    const [lo,hi]=verticalLimits(),wall=dy<0?lo:hi;
    if(hi-lo<=1)return false;
    // At a hard stop a thumb often sweeps diagonally. Keep the original
    // vertical bias for long approaches, and never take a horizontal swipe.
    const liftSlop=12;
    if(Math.abs(g.baseY-wall)>liftSlop&&along<1.35*across)return false;
    // A projected MOVE can be followed by a slightly shorter UP. Require
    // real contact during this stroke, not proximity, momentum or a snap.
    const closest=dy<0?g.minPaperY:g.maxPaperY;
    return Math.abs(closest-wall)<=.5&&Math.abs(y-wall)<=Math.min(liftSlop,along*.2);
  }
  function pinColumnButton(button,offer){
    button.style.setProperty('--column-ui-factor',String(1/Math.max(1,Number(window.visualViewport?.scale)||1)));
    const v=readingArea(),a=offer.from;
    const w=button.offsetWidth,h=button.offsetHeight;
    if(w>v.w-8||h>v.h-8)return;
    const mid=x+(a.left+a.right)*scale/2;
    const top=offer.direction>0?y+a.bottom*scale+2:y+a.top*scale-h-2;
    button.style.setProperty('--return-x',clamp(mid-w/2,v.left+4,v.right-w-4)+'px');
    button.style.setProperty('--return-y',clamp(top,v.top+3,v.bottom-h-3)+'px');
    button.style.visibility='';
  }
  if(edgeGuide){
    window.addEventListener('v25-column-nav-change',()=>{hideStartShortcut();hideColumnShortcut();});
    window.addEventListener('wheel',()=>edgeGuide.hide(),{passive:true});
  }
  function positionReadingShortcuts(){
    if(adaptButton&&!adaptButton.hidden){
      const v=readingArea();adaptButton.style.setProperty('--adapt-x',(v.left+v.w/2)+'px');
      adaptButton.style.setProperty('--adapt-y',(v.top+v.h/2)+'px');
      adaptButton.style.setProperty('--column-ui-factor',String(1/Math.max(1,Number(window.visualViewport?.scale)||1)));
    }
    const phone=phoneWeb();
    if(startShortcut&&!startShortcut.hidden){
      const toStart=startShortcut.dataset.destination==='start',right=phone?!toStart:toStart;
      startShortcut.dataset.corner=phone?(right?'lower-right':'lower-left'):(right?'lower-right':'upper-left');
      startShortcut.classList.toggle('reading-tab',phone);
      placePaperShortcut(startShortcut,right?[1,0]:[0,1],right,phone||toStart,phone?6:34);
    }
    if(columnOffer){
      const right=columnOffer.direction>0;
      if(edgeGuide)pinColumnButton(columnShortcut,columnOffer);
      else placePaperShortcut(columnShortcut,[columnOffer.from.side,1-columnOffer.from.side],right,phone||right,6);
    }
  }
  function watchShortcutBounds(){
    if(watchingShortcuts)return;
    watchingShortcuts=true;
    new MutationObserver(positionReadingShortcuts).observe(document.documentElement,{attributes:true,attributeFilter:['data-reader-chrome']});
  }
  function offerStartShortcut(direction){
    if(edgeGuide&&!edgeGuide.iconMode())return;
    const forward=direction>0,pad=18;
    const targetX=()=>forward?pad:view.w-pad-960*scale;
    const targetY=()=>forward||edgeGuide?pad:view.h-pad-704*scale;
    const needsPan=()=>(960*scale>view.w+2&&Math.abs(x-targetX())>24)||
      (704*scale>view.h+2&&Math.abs(y-targetY())>24);
    if(!needsPan())return;
    if(!startShortcut){
      startShortcut=document.createElement('button');startShortcut.type='button';
      startShortcut.id='spread-start-shortcut';startShortcut.className='spread-start-shortcut';
      startShortcut.hidden=true;stage.append(startShortcut);
      bindPaperAction(startShortcut,()=>startShortcut.activate?.(),hideStartShortcut);
      watchShortcutBounds();
    }
    hideStartShortcut();startShortcutSpread=spread;startShortcut.hidden=false;
    startShortcut.dataset.destination=forward?'start':'end';
    startShortcut.textContent=forward?'↖ 回左上':'↘ 回右下';
    startShortcut.setAttribute('aria-label',forward?'回到左上角，从新跨页开始阅读':'回到上一跨页的右下角');
    if(edgeGuide){
      startShortcut.textContent=forward?'回左上':'回右上';
      startShortcut.setAttribute('aria-label',forward?'回到新跨页左上角':'回到上一跨页右上角');
      edgeGuide.icon(startShortcut,forward?0:3,false);
    }
    startShortcut.activate=()=>{
      if(startShortcutSpread!==spread||startShortcut.hidden||fold||jumpState||!needsPan()){
        hideStartShortcut();return;
      }
      hideStartShortcut();columnReading=null;
      panToReadingPoint(targetX(),targetY(),forward?0:1,'spreadStartPan');
    };
    positionReadingShortcuts();
    startShortcutTimer=setTimeout(hideStartShortcut,4000);
  }
  // Geometry is bound to the displayed edition and the current spread.
  function readingColumns(){
    if(columnGeometry?.spread===spread)return columnGeometry.columns;
    const columns=[];
    for(let side=0;side<2;side++){
      const page=spread+side;
      const commands=Page.commands?.(D.pages[page],page,D.books);
      columns.push(...core.printedColumns(commands,side,window.V25LineLayout));
    }
    columnGeometry={spread,columns};
    return columns;
  }
  function visibleReadingLane(requireVertical=true){
    const v=readingArea(),centre=v.left+v.w/2;
    let best=null;
    for(const lane of readingColumns()){
      const left=x+lane.left*scale,right=x+lane.right*scale;
      const top=Math.max(v.top,y+lane.top*scale),bottom=Math.min(v.bottom,y+lane.bottom*scale);
      const visible=Math.min(v.right,right)-Math.max(v.left,left),distance=Math.abs((left+right)/2-centre);
      if(visible<=0||requireVertical&&bottom<=top)continue;
      const preferred=!requireVertical&&columnReading?.spread===spread&&columnReading.scale===scale&&
        Math.abs(columnReading.x-x)<1&&columnReading.id===lane.id;
      if(!best||visible>best.visible+.5||Math.abs(visible-best.visible)<=.5&&
        (distance<best.distance-.5||Math.abs(distance-best.distance)<=.5&&preferred))
        best={lane,visible,distance,anchorY:clamp(v.top+v.h*.45,top,bottom)};
    }
    return best;
  }
  function hideAdapt(){
    clearTimeout(adaptTimer);adaptTimer=0;
    if(!adaptButton||adaptButton.hidden)return;
    if(document.activeElement===adaptButton)stage.focus({preventScroll:true});
    adaptButton.hidden=true;
  }
  function adaptColumn(){
    hideAdapt();
    if(fold||jumpState||pointers.size||chapters?.isOpen())return;
    refreshReadingFrame();
    const target=visibleReadingLane();if(!target)return;
    interrupt(true);
    const {lane,anchorY}=target,paperY=(anchorY-y)/scale;
    // Screen proportions, not device names: unfolded phones and horizontal
    // touch viewports benefit from a little context to the right of the lane.
    searchAnchor=null;
    framePrintedLane(lane,paperY,anchorY);
    save();
  }
  function framePrintedLane(lane,paperY,anchorY){
    const v=readingArea(),wide=wideReading(v);
    const frame=core.columnFrame(lane,v,wide,window.V25LineLayout,fitScale,MAX_SCALE);
    scale=frame.scale;
    focus='custom';x=frame.x;y=anchorY-paperY*scale;
    // The last lane may need desk space on the right. Allow only the extra
    // distance this explicit fit requested, at this spread, width and scale.
    adaptRightEdge={spread,w:v.w,scale,x};
    constrain();preferReadingColumn(lane.id);transform();
  }
  const wideReading=v=>v.w>=520&&v.w>=v.h*.68;
  function offerAdapt(){
    if(!v25||!D.physical||!flatTouch||!view.w||fold||jumpState||chapters?.isOpen()||!visibleReadingLane())return;
    if(!adaptButton){
      adaptButton=document.createElement('button');adaptButton.type='button';
      adaptButton.id='fit-reading-column';adaptButton.className='spread-start-shortcut';
      adaptButton.textContent='自适应';adaptButton.hidden=true;stage.append(adaptButton);
      // The button sits on the most common starting point for a new swipe.
      // Only a still touch activates it; the stage handles drags and pinches.
      adaptButton.addEventListener('click',e=>{if(!adaptButton.hidden&&e.pointerType!=='touch')adaptColumn();});
      adaptButton.addEventListener('keydown',e=>{
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();hideAdapt();}
      });
    }
    clearTimeout(adaptTimer);adaptButton.hidden=false;positionReadingShortcuts();adaptTimer=setTimeout(hideAdapt,2000);
  }
  const mobileClippedReading=pointerType=>v25&&D.physical&&flatTouch&&pointerType==='touch'&&
    (focus!=='fit'||(window.visualViewport?.scale||1)>1.01)&&
    (960*scale>readingFrame().w+2||704*scale>readingFrame().h+2);
  function columnSwipe(g,dx,dy,pointerType,released=false){
    if(!g.fromPaper||g.indexTarget||!dy||!mobileClippedReading(pointerType)||Math.abs(dy)<1.35*Math.abs(dx))return null;
    const columns=readingColumns();
    if(!columns.length)return null;
    const v=readingArea(),from=visibleReadingLane(false)?.lane;
    if(!from)return null;
    if(Math.min(y,g.baseY)+from.top*scale>=v.bottom||Math.max(y,g.baseY)+from.bottom*scale<=v.top)return null;
    const direction=dy<0?1:-1,line=direction>0?from.last:from.first;
    const needed=direction>0?g.baseY+line.at*scale-v.bottom:v.top-(g.baseY+line.at*scale);
    // Finger travel can include movement that never reached the ink, e.g. a
    // constrained camera or a smaller visual viewport. Never skip unread ink.
    const actual=y+line.at*scale;
    if(released&&(direction>0?actual>v.bottom+.5:actual<v.top-.5))return null;
    // Use the real finger travel, not momentum or the physical paper clamp.
    // A short column may end well above the footer; an edge can also clamp
    // out the extra half-line before the camera itself has moved that far.
    const excess=Math.abs(dy)-Math.max(0,needed);
    if(excess<=line.half*scale)return null;
    const next=columns[columns.indexOf(from)+direction];
    // No sideways shortcut when all lanes already fit, but the terminal
    // swipe can still turn the paper (also on a page with only one ink lane).
    if(next&&(columns.at(-1).right-columns[0].left)*scale<=v.w-12)return null;
    return {direction,from,next};
  }
  function columnPose(lane,direction){
    const v=readingArea(),wide=wideReading(v);
    const rule=window.V25LineLayout.PRINT_VIEW[wide?'wide':'narrow'];
    const columnX=core.columnX(lane,v,rule.center,scale);
    // Include the real header when present, but do not let a title page's
    // large top margin push the body off a short/zoomed visual viewport.
    const top=Number.isFinite(lane.headerTop)?Math.min(9-lane.headerTop*scale,v.h*.48-lane.top*scale):18-lane.top*scale;
    return {x:columnX,y:direction>0?v.top+top:v.bottom-18-lane.bottom*scale};
  }
  function offerReverseColumn(from){
    const columns=readingColumns(),next=columns[columns.indexOf(from)-1];
    if(next)offerColumnShortcut({direction:-1,from,next});
  }
  function hideColumnShortcut(){
    clearTimeout(columnShortcutTimer);columnShortcutTimer=0;columnOffer=null;
    if(!columnShortcut||columnShortcut.hidden)return;
    if(document.activeElement===columnShortcut)stage.focus({preventScroll:true});
    columnShortcut.hidden=true;
  }
  function offerColumnShortcut({direction,from,next}){
    if(jumpState||fold||(!next&&(direction>0?spread>=MAX_SPREAD:spread<=FIRST_SPREAD)))return;
    if(!columnShortcut){
      columnShortcut=document.createElement('button');columnShortcut.type='button';
      columnShortcut.id='next-column-shortcut';columnShortcut.className='spread-start-shortcut reading-tab';
      columnShortcut.hidden=true;stage.append(columnShortcut);
      const activate=()=>{
        const offer=columnOffer;hideColumnShortcut();
        if(!offer||offer.spread!==spread||fold||jumpState)return;
        const {direction,next}=offer;
        window.PaperImmersion?.hideChrome();
        if(!next){turn(direction,1,'column-nav');return;}
        const target=columnPose(next,direction);
        panToReadingPoint(target.x,target.y,next.side,'columnPan',()=>{
          preferReadingColumn(next.id);
          if(direction>0)offerReverseColumn(next);
        },true);
      };
      columnShortcut.activate=activate;
      // The stage owns touch: tap activates; dragging or pinching starting
      // on the chip continues reading. Mouse and keyboard keep native clicks.
      columnShortcut.addEventListener('click',e=>{if(e.pointerType!=='touch'&&!columnShortcut.hidden)activate();});
      columnShortcut.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();hideColumnShortcut();}});
      watchShortcutBounds();
    }
    hideStartShortcut();hideColumnShortcut();columnOffer={spread,direction,from,next};
    columnShortcut.dataset.v25ReadingDirection=direction>0?'forward':'back';
    columnShortcut.textContent=next?(direction>0?'去下一栏':'回上一栏'):(direction>0?'翻下一页':'翻上一页');
    edgeGuide?.icon(columnShortcut,next?.id??(direction>0?0:3),direction<0&&!!next);
    columnShortcut.hidden=false;positionReadingShortcuts();
    columnShortcutTimer=setTimeout(hideColumnShortcut,3000);
  }
  function clearHold(){clearTimeout(holdTimer);holdTimer=null;}
  function startFold(direction,count=1,source='control',contact=null){
    if(source!=='edge-map'&&source!=='edge-step')edgeGuide?.hide();
    if(fold||jumpState)return false;
    stopCoast();hideStartShortcut();hideColumnShortcut();hideAdapt();cancelStartPan();
    const target=clamp(spread+direction*count*2,FIRST_SPREAD,MAX_SPREAD);
    if(target===spread){feedback(direction>0?'已经到最后一页':'已经到第一页');return false;}
    if(turnSupply){
      const ids=turnSupply.pagesFor(target);
      if(!turnSupply.ready(ids)){
        if(contact&&gesture){
          gesture.inkPages=ids;
          // A lifted or cancelled finger cannot start dragging a late sheet.
          // Only the eventual committed release may become a normal turn.
          turnSupply.ensure(ids).catch(()=>{});
        }else waitInk(ids,()=>turn(direction,count,source),turnSupply);
        return false;
      }
    }
    const side=direction>0?1:0;
    selection?.suspend();
    const grabY=contact?.grabY??628;
    const animate=!noTurnMotion&&(!flatTouch||smoothTurn)&&!reduceMotion();
    const offerStart=v25&&Math.abs(target-spread)===2;
    fold={board:boardPose(),from:spread,target,direction,side,count:Math.abs(target-spread)/2,source,offerStart,
      radius:contact?.radius??450,grabY,corner:grabY<352?'top':'bottom',vertical:0,
      progress:0,settling:false,animate,original:null};
    if(!animate){stage.dataset.foldState='dragging';return true;}
    const under=target+side;
    renderer.prepare(spread+side,direction>0?target:target+1,direction,smoothTurn);
    fold.epoch=printEpoch;
    fold.origin=liftBed(side,under);
    const paper=papers[side];
    if(!fold.origin){
      // The idle queue is opportunistic. A cold or distant turn never waits
      // for it and can still restore the exact source nodes on cancellation.
      fold.original=paper.firstChild&&typeof paper.replaceChildren==='function'?[...paper.childNodes]:paper.innerHTML;
      paper.innerHTML=svgPage(under);
    }
    moving?.expose(paper,under);
    window.dispatchEvent(new Event('v25-beds-changed'));
    paper.classList.add('under-curl');book.classList.add('curl-active');
    fold.under=retained?paper.firstElementChild:null;updateFold(0);
    stage.dataset.foldState=contact?'dragging':'automatic';updateIndex();return true;
  }
  function updateFold(progress,vertical=0){
    if(!fold)return;const f=fold;f.progress=clamp(progress,0,1);f.vertical=clamp(vertical,-210,210);
    if(!f.animate)return;
    const covered=renderer.draw({progress:f.progress,radius:f.radius,grabY:f.grabY,vertical:f.vertical,corner:f.corner,smooth:smoothTurn});
    const mask=typeof covered==='string'?covered:f.direction>0?'inset(0 0 0 '+covered+'px)':'inset(0 '+covered+'px 0 0)';
    // Set the geometry directly on the one SVG. An inherited CSS variable on
    // its paper needlessly invalidates the styles of every individual glyph.
    if(f.under)f.under.style.clipPath=mask;
    else papers[f.side].style.setProperty('--under-sheet-clip',mask);
    stage.dataset.foldProgress=f.progress.toFixed(4);
    // A single leaf transfers a fraction of a pixel of stack thickness.
    // Keep the fixed edge SVGs intact while scrubbing; render() refreshes
    // them on commit, leaving the input frame budget for the moving sheet.
    if(f.count>1)applyMaterial(Material.sampleTurn(f.from,f.direction,f.count,f.progress,D.pages.length,D.books,FIRST_SPREAD));
  }
  function arriveOnSpread(f,lane){
    // A previous-page button means top right. Only the explicit backward
    // continuation in the map resumes at the foot of the preceding spread.
    function destination(){
      const target=columnPose(lane,1);
      if(f.source!=='column-nav')target.y=verticalLimits()[f.source==='edge-step'&&f.direction<0?0:1];
      adaptRightEdge={spread,w:readingFrame().w,scale,x:target.x};
      return cameraTarget(target.x,target.y);
    }
    if(f.source!=='column-nav')edgeGuide.show();
    slideCamera(destination(),'turnArrival',()=>{
      preferReadingColumn(lane.id);transform();save();edgeGuide.update();
    },destination);
  }
  function finishFold(commit){
    if(!fold)return;const f=fold;cancelAnimationFrame(foldFrame);foldFrame=0;
    const keep=retained&&f.epoch===printEpoch&&f.count===1&&!document.hidden;
    cancelAnimationFrame(foldDragFrame);foldDragFrame=0;
    renderer.hide();book.classList.remove('curl-active');papers[f.side].classList.remove('under-curl');papers[f.side].style.removeProperty('--under-sheet-clip');if(f.under)f.under.style.removeProperty('clip-path');fold=null;
    let landed=null,arrival=false;
    if(commit){
      adaptRightEdge=null;preciseRef=null;columnReading=null;spread=f.target;lastTurnDirection=f.direction;
      readingSide=focus==='left'||(focus==='custom'&&(view.w/2-x)/scale<480)?0:1;
      if(f.source==='column-nav'||f.source==='edge-map'||f.source==='edge-step'){
        const lanes=readingColumns();landed=f.direction>0?lanes[0]:lanes.at(-1);
        if(landed)readingSide=landed.side;
      }
      if(f.origin)retire(f.origin,f.from+f.side,keep);
      render({preserveSelection:selection?.isActive(),alreadyMounted:f.animate?f.side:-1});fitScale=measureFit();if(focus==='fit')scale=fitScale;
      if(landed&&edgeGuide){
        arrival=!queuedTurns.length&&mobileClippedReading('touch');
        if(arrival)focus='custom';
        else landed=null;
      }else if(landed){
        const target=columnPose(landed,f.direction);focus='custom';x=target.x;y=target.y;
        adaptRightEdge={spread,w:readingFrame().w,scale,x};
      }
      // Do not clamp the inherited pose against a different fore-edge before
      // the first frame. Only the landing target is constrained on the new paper.
      if(!arrival){
        constrain();if(landed)preferReadingColumn(landed.id);else restoreBoard(f.board);
      }
      transform();save();advanceHistory();
    }
    else{
      if(f.origin)retire(switchBed(f.side,f.origin),f.target+f.side,keep);
      else if(f.animate){
        if(Array.isArray(f.original))papers[f.side].replaceChildren(...f.original);
        else papers[f.side].innerHTML=f.original;
      }
      if(f.animate){applyMaterial();updateIndex();}
      selection?.refresh?.();warmNeighbour();
    }
    if(f.animate&&!commit)window.dispatchEvent(new Event('v25-beds-changed'));
    stage.dataset.foldState=commit?'committed':'returned';delete stage.dataset.foldProgress;
    if(queuedTurns.length)turn(...queuedTurns.shift());
    else if(arrival)arriveOnSpread(f,landed);
    else if(commit&&(f.source==='edge-map'||f.source==='edge-step'))edgeGuide?.show();
    else if(commit&&f.offerStart&&!landed)offerStartShortcut(f.direction);
  }
  function settleFold(commit=true){
    if(!fold||fold.settling)return;const f=fold;f.settling=true;f.commit=commit;
    flushFoldDrag();
    stage.dataset.foldState=commit?'settling-forward':'settling-back';
    const start=f.progress,target=commit?1:0,vertical=f.vertical,remaining=Math.abs(target-start);
    if(!f.animate||remaining<.0001||reduceMotion()){finishFold(commit);return;}
    const started=performance.now(),duration=(smoothTurn?140+125*remaining:120+180*remaining)/leafReleaseSpeed;
    let shown=0,previous=started;
    // A button/arrow lifts a leaf from rest. A finger has already set it in
    // motion, so its release can keep the existing deceleration into the bed.
    const fromRest=calmWeb&&start===0&&f.source!=='swipe';
    function frame(now){
      if(fold!==f)return;
      // A slow first raster/upload must not consume the whole release before
      // the user has seen the leaf lift. Keep normal 30/60/120 Hz pacing, but
      // never skip several curl poses to catch a phone's wall clock up.
      shown+=Math.min(34,Math.max(0,now-previous));previous=Math.max(previous,now);
      const t=clamp((flatTouch&&smoothTurn?shown:now-started)/duration,0,1);
      const eased=smoothTurn&&!fromRest?1-(1-t)**3:(1-Math.cos(t*Math.PI))/2;
      updateFold(start+(target-start)*eased,vertical*(1-eased));
      if(t===1)finishFold(commit);else foldFrame=requestAnimationFrame(frame);
    }
    foldFrame=requestAnimationFrame(frame);
  }
  function turn(direction,count=1,source='control'){
    if(jumpState||chapters?.isOpen())return;
    cancelInk();
    clearHold();
    if(fold){if(fold.settling&&queuedTurns.length<8)queuedTurns.push([direction,count,source]);return;}
    if(startFold(direction,count,source))settleFold();
  }
  // A transient surface belongs to exactly one account and visibility
  // setting. Never leave its pixels on-screen after a switch.
  function retireMarkedTurn(){if(fold||jumpState)interrupt(true);}
  window.addEventListener('paper-note-scope-changed',retireMarkedTurn);
  window.addEventListener('paper-account-data',retireMarkedTurn);
  window.addEventListener('v25-mark-options',retireMarkedTurn);
  if(moving&&window.MutationObserver)new MutationObserver(retireMarkedTurn).observe(document.documentElement,{
    attributeFilter:['data-quiet-marks','data-no-gold','data-study-marks','data-book-marker']
  });
  function interrupt(keepSelection=false){
    // Revealing Android system chrome can resize the same stage immediately
    // after an edge stroke. Its ResizeObserver repositions the live map.
    if(edgeGuide&&(view.w!==stage.clientWidth||view.h===stage.clientHeight))edgeGuide.hide();
    table?.cancel();
    cancelInk();
    stopCoast();hideStartShortcut();hideColumnShortcut();hideAdapt();cancelStartPan();desk?.cancel();columnReading=null;
    clearHold();queuedTurns=[];if(keepSelection!==true){selection?.reset({keepFocus:true});compare?.clearSelection();}
    pointers.clear();gesture=null;stage.classList.remove('dragging','curl-dragging');
    chapters?.close();
    const turning=!!jumpState,physical=!!jumpState?.indexJump;jumpState=null;pageJump.cancel();boundJump.cancel();
    if(turning){if(physical||pageJump.fixedTouch)updateIndex();else render();stage.dataset.jumpState='cancelled';}
    if(fold)finishFold(false);
  }
  function jump(page,pose,entryId,requested,destinationKey=null,indexJump=false,cutPages=null){
    // Programmatic and assistive input need not dispatch a pointer event.
    // Never let a second clock take ownership of the same reading surface.
    if(opening?.active)opening.finish();
    interrupt();discardFaces();adaptRightEdge=null;$('book-picker').close();
    if(flow?.active){
      const pageData=D.pages[page];
      const bookCode=requested?.bookCode||D.books[pageData?.b]?.code;
      if(flow.navigate({code:bookCode,ref:requested?.ref||pageData?.start||'1:1'},entryId)){
        if(requested?.fromMemory||requested?.fromNotes)memory?.offerReturn(readingLocation(),requested.fromNotes,requested.fromMemory==='related');
      }else feedback('没有找到这处经文');
      return;
    }
    if(FIRST_SPREAD>0&&page<FIRST_SPREAD){page=FIRST_SPREAD+1;pose=null;requested={bookCode:'GEN',ref:'1:1'};}
    page=clamp(page,FIRST_SPREAD,LAST_PAGE);
    const target=clamp(page&~1,FIRST_SPREAD,MAX_SPREAD),transaction={from:spread,target,page,pose,indexJump},still=indexJump&&!pose?boardPose():null;
    if(turnSupply){
      const ids=[...turnSupply.pagesFor(target)];
      // A distant physical jump prints only the packet faces which the
      // existing riffle model actually exposes. Keep that animation intact.
      if(target!==spread&&!noTurnMotion&&!reduceMotion()&&!requested?.search&&!destinationKey){
        const block=Material.transfer(spread,target,D.pages.length,FIRST_SPREAD);
        for(const l of window.V25PaperBlock.riffle(block,0).layers)ids.push(l.frontPage,l.backPage);
      }
      if(waitInk([...new Set(ids)],loaded=>jump(page,pose,entryId,requested,destinationKey,indexJump,
        available&&indexJump?loaded:null)))return;
    }
    jumpState=transaction;
    const complete=()=>{
      if(jumpState!==transaction)return; // A cancelled/replaced animation cannot move the saved bookmark.
      jumpState=null;spread=target;readingSide=page&1;preciseRef=requested?.ref?{page,bookCode:requested.bookCode,ref:requested.ref,search:!!requested.search,keywords:requested.keywords}:null;
      render({preparedPages:transaction.from!==target?transaction.prepared:null});fitScale=measureFit();
      if(pose){scale=clamp(pose.zoom*fitScale,fitScale,MAX_SCALE);x=view.w/2-pose.cx*scale;y=view.h/2-pose.cy*scale;focus=pose.focus||'custom';}
      else if(v25&&D.physical&&preciseRef&&view.w<560)scale=Math.max(1,fitScale,scale);
      else if(focus==='fit')scale=fitScale;
      const lane=pose?null:positionReadingAnchor(preciseRef);
      // For explicit front matter or unmatched source metadata, keep the
      // existing small-screen page fallback, rather than guessing a line.
      if(lane===null&&!pose&&view.w<560&&focus!=='fit')focusPage(page%2?'right':'left',true);
      constrain();restoreBoard(still);preferReadingColumn(lane);transform();save();stage.dataset.lastGesture=destinationKey?'book-switch':'directory';stage.dataset.jumpState='committed';
      searchAnchor=requested?.search?preciseRef:null;
      if(requested?.fromMemory||requested?.fromNotes)memory?.offerReturn(readingLocation(),requested.fromNotes,requested.fromMemory==='related');
      const location=readingLocation();
      // Desktop navigation turns the current physical copy; it never
      // steals a matching chapter's seat or allocates a sixth book.
      record(table&&!entryId?history?.pickVerse(location):history?.jump(location,entryId));
      feedback(`${location.bookName} · ${location.ref||'卷首'}`);return openingPose();
    };
    if(noTurnMotion||reduceMotion()||requested?.search){complete();return;}
    if(destinationKey){
      if(flatTouch||(destinationKey===deskKey&&target===spread)){complete();return;}
      stage.dataset.jumpState='switching';
      if(desk){const rank=window.PaperBookDesk.rank;desk.start(rank(destinationKey)>=rank(deskKey)?1:-1,complete);}
      else complete();return;
    }
    if(target===spread){if(indexJump)boundJump.focusInPlace(complete);else complete();return;}
    // Switch the main-book position once, when the bound paper lands.
    // The floating reader, search, history and cold opening keep their own paths.
    stage.dataset.jumpState='running';stage.dataset.jumpTarget=String(target);updateIndex();
    (indexJump?boundJump:pageJump).start({cutPages,block:Material.transfer(spread,target,D.pages.length,FIRST_SPREAD),onFinish:complete,
      onCancel:()=>{
      if(jumpState!==transaction)return;
      jumpState=null;if(indexJump||pageJump.fixedTouch)updateIndex();else render();stage.dataset.jumpState='cancelled';
    }});
  }
  const bookFrame=()=>{const r=stage.getBoundingClientRect();return {x:r.left+x,y:r.top+y,scale};};
  const paper=window.V25OriginalData,scripture=window.V25Scripture.create(window.BIBLE_SOURCE,paper);
  const citationLinks=window.V25CitationLinks.create(window.BIBLE_SOURCE);
  const study=window.V25StudyQA?.mount({stage,paper,scripture,citationLinks,
    openWindow:options=>compare.openStudy(options),
    openCitation:(ref,options)=>compare.openCitation(ref,options),
    closeCitation:container=>compare.closeCitation(container),
    openNoteSearch:options=>finder?.openNote(options),
    closeNoteSearch:container=>finder?.closeNote(container),
    feedback,
  });
  const studyObjects=(locations,chapters)=>[...scripture.from(locations,true),...chapters];
  const openStudy=study&&((locations,chapters,focus,mode)=>study.open(studyObjects(locations,chapters),focus,mode));
  const hasStudy=study&&((locations,chapters)=>study.hasAny(studyObjects(locations,chapters)));
  const onWriteNote=study?.notesEnabled&&((locations,chapters,focus)=>study.open(studyObjects(locations,chapters),focus,'write'));
  const memory=window.V25MemoryWeb?.mount({stage,paper,scripture,
    onWriteEntry:rows=>study?.writeEntry(rows),
    noteLibrary:()=>study?.mountLibrary(true),
    highlights:platform.native||document.documentElement.hasAttribute('data-highlight-cards')?()=>selection?.verseHighlights:null,
    openSettings:()=>study?.openSettings(),
    openPreview:(locs,options)=>compare.openPreview(locs,options),
    closePreview:reason=>compare.preview.close(reason),
    read:({page,code,ref},fromMemory=true)=>jump(page,null,null,{bookCode:code,ref,search:true,fromMemory}),
    current:readingLocation});
  compare=window.V25ScriptureWindows=window.V25Compare.mount({stage,scripture,feedback,memory,
    onStudy:openStudy,hasStudy,onWriteNote,onHide:container=>finder?.closeNote(container),
    selectedBox:()=>selection?.selectionBox(),
    marks:()=>selection?.verseHighlights,onBegin:()=>{flow?.clearSelection();selection?.reset({keepFocus:true});},
    onRead:loc=>history?.visitFloat(loc),onJump:({page,code,ref},fromNotes)=>{
      if(Number.isInteger(page))jump(page,null,null,{bookCode:code,ref,search:true,fromNotes});
    }});
  history=window.PaperReadingHistory?.create({host:$('reading-history'),storage,books:window.BIBLE_SOURCE.books,pageCount:LAST_PAGE+1,byChapter:true,
    onMore:memory&&(()=>{interrupt();memory.more();}),
    onSettings:study&&(()=>{interrupt();study.openSettings();}),
    onDirectory:quickDirectory&&window.V25BookGroups&&openBookDirectory,
    mountFullscreen:window.PaperImmersion?.bindFullscreen,
    onFloat:loc=>{selection?.reset({keepFocus:true});compare.clearSelection();compare.open(loc);},
    onNavigate:(page,id,entry)=>{
      if(table&&!flow?.active)table.navigate({...entry,id});
      else jump(page,null,id,entry,id);
    }});
  selection=window.PaperTextSelection?.create({stage,papers,storage,commands:Page.commands,feedback,storageWarning,crossPage:true,memory,onFloat:compare.openSelection,onStudy:openStudy,hasStudy,onWriteNote,scripture,
    onBegin:compare.clearSelection,onMarksChange:()=>{compare.refreshHighlights();flow?.refreshMarks();},
    getPage:side=>({page:D.pages[spread+side],index:spread+side,books:D.books})});
  if(onWriteNote)window.addEventListener('paper-note-scope-changed',()=>{
    selection?.reset();compare.clearSelection();compare.closeMaterials();
  });
  if(onWriteNote)stage.addEventListener('paper-note-login-required',()=>feedback('在线笔记需要登录；这个预览尚未配置账号服务。',4500));
  const openingChoice=window.V25Preferences?.choice('opening')??window.PaperEdgeChapters.openingPreference(storage);
  window.PaperEdgeChapters.mountOpeningChoice($('book-picker-opening'),openingChoice);
  if($('study-index-opening'))window.PaperEdgeChapters.mountOpeningChoice($('study-index-opening'),openingChoice);
  function selectIndexChapter(page,requested){
    if(startPanKind==='directoryPan')cancelStartPan();
    if(openingChoice.get()==='page'){jump(page,null,null,requested,null,v25&&D.physical===true);return;}
    $('book-picker').close();
    const chunks=scripture.index(requested.bookCode)?.chunks;
    const number=requested.ref?parseInt(requested.ref,10):null;
    const row=(number===null?chunks?.[0]:chunks?.find(chunk=>chunk.chapter===number))?.rows[0];
    if(!row){feedback('未找到这一章的经文');return;}
    compare.open(row);
  }
  chapters=window.PaperEdgeChapters.create(document.querySelector('.stage-wrap'),{books:D.books,onSelect:selectIndexChapter,opening:openingChoice,
    getBookFrame:()=>directoryArrival||bookFrame(),onZoom:zoomWithChapterMenu,
    onDismiss:()=>{if(startPanKind==='directoryPan')cancelStartPan();},
    getPreview:(index,chapter)=>chapterPreview(D.books[index]?.code,chapter),
    getCurrent:()=>({bookIndex:D.books.indexOf(currentBook()),chapter:parseInt(readingLocation().ref,10)||1})});
  window.V25OverlayBack.register(chapters.element,{layer:10000,dismiss:()=>chapters.close()});
  function openEdgeChapters(i,_book,metadata={}){
    interrupt();
    chapters.open({bookIndices:metadata.bookIndices||[i],index:i,anchor:metadata.anchor});
  }
  function markCurrentBook(){
    const book=flow?.active?D.books.find(b=>b.code===readingLocation().bookCode)||currentBook():currentBook(),code=book.code;
    $('v25-directory-current').textContent=book.name;
    for(const button of $('v25-book-directory-groups').querySelectorAll('button[data-book]')){
      if(button.dataset.book===code)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');
    }
  }
  function openBookDirectory(){
    interrupt();markCurrentBook();
    // The mobile finder owns the real book list; the old dialog is empty.
    if(flow?.active&&$('verse-finder').contains($('v25-book-directory-groups'))){
      const trigger=document.querySelector('.rh-rail [aria-controls="verse-finder"]');
      if(trigger){if($('verse-finder').hidden)trigger.click();return;}
    }
    if(!quickDirectory.open)quickDirectory.showModal();
  }
  function showDirectoryCut(i){
    quickDirectory.close();interrupt();
    if(flow?.active){flow.chapters(i);return;}
    const cut=index.cutForBook?.(i);if(!cut)return;
    window.PaperImmersion?.hideChrome();stage.focus({preventScroll:true});
    const to=table?.multiple()&&boardPose()?.whole?{x,y}:cameraTarget(view.w*(cut.side==='left'?.22:.78)-(cut.x+cut.width/2)*scale,
      view.h*.5-(cut.y+cut.height/2)*scale),dx=to.x-x,dy=to.y-y;
    const frame=bookFrame(),a=cut.anchor,arrivalFrame={x:frame.x+dx,y:frame.y+dy,scale};
    // Choose the dock at the real cut's arrival point, even if the cut
    // initially lies offscreen, and let the existing leaf follow the camera.
    // Multiple live desk copies still need the ordinary per-frame layout.
    if(layoutInk&&!(Number(stage.dataset.deskCount)>1)&&typeof book.animate==='function'&&
       !reduceMotion()&&Math.hypot(dx,dy)>=.5)directoryArrival=arrivalFrame;
    if(!chapters.open({index:i,bookIndices:cut.bookIndices,anchor:{left:a.left+dx,right:a.right+dx,top:a.top+dy,bottom:a.bottom+dy},
      arrivalFrame,deferFocus:true})){directoryArrival=null;return;}
    if(Math.hypot(dx,dy)>=.5)focus='custom';
    slideCamera(to,'directoryPan',()=>{transform();chapters.focus();});
  }
  if(quickDirectory&&window.V25BookGroups){
    window.V25BookFilter.directory($('v25-book-directory-groups'),D.books,showDirectoryCut);
  }
  function openPicker(){
    interrupt();$('book-picker-books').hidden=false;$('book-picker-chapters').hidden=true;$('book-picker-back').hidden=true;
    $('book-picker-title').textContent='书卷与章节';$('book-picker').showModal();
  }
  function showChapters(i){
    const b=D.books[i],host=$('book-picker-chapters');host.replaceChildren();
    const add=(text,page,chapter)=>{const button=document.createElement('button');button.type='button';button.textContent=text;button.onclick=()=>selectIndexChapter(page,{bookCode:b.code,ref:chapter?chapter+':1':null});host.appendChild(button);};
    add('卷首',b.first);for(const c of b.chapters)add(`第 ${c.chapter} 章`,c.page,c.chapter);
    $('book-picker-title').textContent=b.name;$('book-picker-books').hidden=true;host.hidden=false;$('book-picker-back').hidden=false;
  }
  D.books.forEach((b,i)=>{const button=document.createElement('button');button.type='button';button.textContent=b.name;button.onclick=()=>showChapters(i);$('book-picker-books').appendChild(button);});
  $('book-picker-back').onclick=()=>{ $('book-picker').close();openPicker(); };
  $('book-picker-close').onclick=()=>$('book-picker').close();
  $('location-button').onclick=openPicker;
  window.addEventListener('paper-directory-request',openPicker);
  window.addEventListener('paper-interrupt',()=>{interrupt();});
  let panLayer=null;
  const relative=e=>{const r=panLayer?.rect||stage.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top,t:e.timeStamp??performance.now()};};
  const centroid=()=>{const a=[...pointers.values()];return {x:a.reduce((s,p)=>s+p.x,0)/a.length,y:a.reduce((s,p)=>s+p.y,0)/a.length,t:Math.max(...a.map(p=>p.t))};};
  const distance=()=>{const a=[...pointers.values()];return a.length<2?0:Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);};
  const onPaper=(bx,by)=>bx>=0&&bx<=960&&by>=0&&by<=704;
  function inwardDirection(bx,by){
    if(!onPaper(bx,by))return 0;
    // These distances are in paper coordinates: keep the same visible strip
    // grabbable when the paper grows. Ink, taps and outward drags stay separate.
    const margin=28;
    return bx<=margin?-1:bx>=960-margin?1:0;
  }
  function horizontalPaperEdge(bx,by){
    if(!v25||!onPaper(bx,by))return 0;
    const margin=24;
    return by<=margin?1:by>=704-margin?-1:0;
  }
  // Move the already typeset SVG at its real zoom. The stage stays fixed;
  // its coordinates and the floating windows still follow each camera frame.
  function paintPan(){
    if(!panLayer){transform(true);return;}
    book.style.transform='translate('+(x-panLayer.x)/scale+'px,'+(y-panLayer.y)/scale+'px)';
    stage.dataset.x=x.toFixed(2);stage.dataset.y=y.toFixed(2);
    syncCase();finder?.layout();window.dispatchEvent(new Event('v25-camera-changed'));
  }
  function flushPanPaint(){
    if(!panPaintFrame)return;
    cancelAnimationFrame(panPaintFrame);panPaintFrame=0;paintPan();
  }
  function finishPanLayer(){
    if(!panLayer)return;
    book.style.willChange=panLayer.will;panLayer=null;
    transform(true);
  }
  function panTo(px,py,batch=false,rect=null){
    const oldX=x,oldY=y;x=px;y=py;constrain();
    if(Math.abs(x-oldX)<.00001&&Math.abs(y-oldY)<.00001)return false;
    searchAnchor=null;hideStartShortcut();hideColumnShortcut();focus='custom';
    if(rect&&!panLayer){
      panLayer={x:oldX,y:oldY,rect,will:book.style.willChange};
      book.style.willChange='transform';
      // Commit the first accepted displacement in this input task.
      paintPan();
    }else if(batch){
      if(!panPaintFrame)panPaintFrame=requestAnimationFrame(()=>{panPaintFrame=0;paintPan();});
    }else if(panPaintFrame)flushPanPaint();else paintPan();
    return true;
  }
  function samplePan(g,c,e){
    if(!g.samples)return;
    const add=({x,y,t})=>{
      const last=g.samples.at(-1);
      if(last&&(t<last.t||Math.hypot(x-last.x,y-last.y)<1))return;
      g.samples.push({x,y,t});
      while(g.samples.length>2&&t-g.samples[0].t>110)g.samples.shift();
    };
    for(const p of e.getCoalescedEvents?.()||[])add({x:c.x+p.clientX-e.clientX,y:c.y+p.clientY-e.clientY,t:p.timeStamp});
    add(c);
  }
  function stopCoast(){
    flushPanPaint();finishPanLayer();if(!coastFrame)return;
    cancelAnimationFrame(coastFrame);coastFrame=0;delete stage.dataset.panCoasting;save();
  }
  function coast(g,end,done){
    if(!g.panned||!g.samples||reduceMotion())return false;
    const last=g.samples.at(-1),first=g.samples.find(p=>last.t-p.t<=100);
    if(!first||end.t-last.t>72||last.t-first.t<12)return false;
    const dt=last.t-first.t;let vx=(last.x-first.x)/dt,vy=(last.y-first.y)/dt;
    if(Math.abs(vx)>2.2*Math.abs(vy))vy=0;else if(Math.abs(vy)>2.2*Math.abs(vx))vx=0;
    const speed=Math.hypot(vx,vy);if(speed<.38)return false;
    const duration=clamp(210+speed*58,230,390),travel=duration/2.8,fromX=x,fromY=y;
    const to=cameraTarget(x+clamp(vx*travel,-view.w*.8,view.w*.8),y+clamp(vy*travel,-view.h*.85,view.h*.85));
    if(Math.hypot(to.x-x,to.y-y)<12)return false;
    const started=performance.now();stage.dataset.panCoasting='true';
    function frame(now){
      const t=clamp((now-started)/duration,0,1),p=1-(1-t)**3;
      panTo(fromX+(to.x-fromX)*p,fromY+(to.y-fromY)*p);
      if(t<1)coastFrame=requestAnimationFrame(frame);
      else{coastFrame=0;delete stage.dataset.panCoasting;done();}
    }
    coastFrame=requestAnimationFrame(frame);return true;
  }
  function revealAtVerticalEnd(dy){
    if(!v25||fold||jumpState||chapters?.isOpen()||!dy)return false;
    const [minY,maxY]=verticalLimits();
    if(maxY-minY<.5||(dy<0?y>minY+.5:y<maxY-.5))return false;
    window.PaperImmersion?.showAtReadingBoundary();return true;
  }
  // Arbitrate inside the reader rather than listening for synthetic dblclick:
  // a completed pinch, long-press, link or turned leaf is never half of a tap pair.
  const shelfPair=core.shelfTaps({later:setTimeout,clear:clearTimeout,hide:page=>{
    if(!gesture&&!fold&&!jumpState&&spread===page&&!chapters?.isOpen()&&
       !document.querySelector('dialog[open]')&&document.documentElement.dataset.readerChrome==='visible')window.PaperImmersion?.hideChrome();
  }});
  const resetShelfTap=shelfPair.reset;
  function doubleShelfTap(e,g,end){
    if(!v25||g.kind!=='pending'||g.indexTarget||g.linkTarget||g.adaptHit||g.columnHit||g.chapterBadge||
       end.t-g.start.t>=TEXT_HOLD_MS||!window.PaperImmersion){resetShelfTap();return false;}
    const action=shelfPair.tap({...end,pointerType:e.pointerType,scale,spread,
      defer:!g.token&&document.documentElement.dataset.readerChrome==='visible'});
    if(action==='show'){window.PaperImmersion.showChrome();stage.dataset.lastGesture='toolbar-double-tap';}
    return action!=='pass';
  }
  function retirePendingPress(){
    // Keep capture for the normal release path. A paused press may neither
    // mature into a long press nor become the first half of a new tap pair.
    clearHold();resetShelfTap();
    if(gesture?.kind==='pending')gesture.cancelled=true;
  }
  window.addEventListener('paper-reader-paused',retirePendingPress);
  window.addEventListener('pagehide',retirePendingPress);
  window.addEventListener('paper-note-scope-changed',retirePendingPress);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)retirePendingPress();else resetShelfTap();});
  // Do not let a pending blank tap hide controls under an unrelated gesture.
  window.addEventListener('pointerdown',e=>{
    const outside=!stage.contains(e.target);
    // Reflow is a sibling, not a descendant, of the paper stage. Its
    // chapter/verse buttons are ink targets, not independent controls.
    if(e.isPrimary&&e.target?.closest?.('#flow-paper .ft-scroll')&&
        !e.target.closest('button:not(.ft-number):not(.ft-heading),a,input,dialog,.paper-selection-tools'))return;
    if(outside||e.target?.closest?.('button,a,input,dialog,.paper-selection-tools'))resetShelfTap();
  },true);
  window.addEventListener('wheel',resetShelfTap,{capture:true,passive:true});
  window.addEventListener('keydown',resetShelfTap,true);
  function pointerDown(e){
    if(edgeGuide?.owns(e))return;
    handledTap=null;
    if(e.target.closest?.('.pd-more'))return;
    if(!pointers.size&&e.button===0)table?.cancel();
    const changing=!!(table&&!fold&&!jumpState&&!pointers.size&&e.button===0&&table.hit(e.target));
    cancelInk();
    if(!pointers.size&&e.button<=0){refreshReadingFrame();stopCoast();}
    let target=e.target;
    const exact=e.pointerType==='touch'?document.elementFromPoint(e.clientX,e.clientY):null;
    // The reader already handles badge taps on pointerup. Do not let the
    // browser also focus the SVG group and paint its native focus highlight.
    if(e.button===0&&target?.closest?.('[data-chapter-total]'))e.preventDefault();
    if(exact&&target?.closest?.('.paper-selection-tools[data-compact],[data-chapter-total]')){
      // A nearby button may win the browser's touch adjustment even when
      // the actual contact is on adjacent ink. Keep that tap in the book.
      if(stage.contains(exact)&&(exact.closest('text[data-role],[data-chapter-total]')||target.closest('[data-chapter-total]')))target=exact;
    }
    // Resolve touch adjustment at the border both ways: the browser can
    // snap a contact on paper or on the blank band to a nearby index button.
    if(target?.closest?.(indexSurface)&&exact?.closest('#left-paper,#right-paper'))target=exact;
    if(exact&&target?.closest?.('#fit-reading-column,#next-column-shortcut,[data-footnote-anchor]')&&stage.contains(exact))target=exact;
    const indexTarget=exact?.closest(indexSurface)||target?.closest?.(indexSurface);
    const linkTarget=e.pointerType==='touch'&&target?.closest?.('[data-footnote-anchor]');
    const adaptHit=e.pointerType==='touch'&&!adaptButton?.hidden&&(exact||target)?.closest?.('#fit-reading-column');
    const columnHit=e.pointerType==='touch'&&!columnShortcut?.hidden&&(exact||target)?.closest?.('#next-column-shortcut');
    if(jumpState||chapters?.isOpen()||e.button>0||indexTarget?.disabled||
       (!indexTarget&&!adaptHit&&!columnHit&&!linkTarget&&target?.closest?.('button,a,input,dialog,.edge-index,.paper-selection-tools')))return;
    if(!pointers.size)suppressIndexClick=null;
    // A new touch should not be lost in the short release animation.
    if(smoothTurn&&e.pointerType==='touch'&&fold?.settling&&pointers.size===0){
      queuedTurns=[];finishFold(fold.commit);
    }
    // A still tap on the margin only toggles the shelf. Keep the return
    // shortcut alive; its CSS moves it above the revealed controls.
    if(!columnHit||pointers.size)hideColumnShortcut();if(!adaptHit||pointers.size)hideAdapt();cancelStartPan();clearHold();
    // Tabs and the blank band are index surfaces, not draggable pages.
    // Their contacts still count when either finger of a pinch starts there.
    const cuts=gesture?.cuts||new Set();if(indexTarget)cuts.add(indexTarget);
    const links=gesture?.links||new Set();if(linkTarget)links.add(linkTarget);
    pointers.set(e.pointerId,relative(e));try{(indexTarget||linkTarget||stage).setPointerCapture(e.pointerId);}catch{}
    if(pointers.size>1){
      if(panLayer)stopCoast(); // hand the settled camera to the pinch
      resetShelfTap();const c=centroid(),initialScale=gesture?.initialScale??scale;
      hideStartShortcut();
      if(fold){queuedTurns=[];finishFold(false);}
      stage.classList.remove('curl-dragging');
      // Tabs move under the fingers as the book zooms. Keep the pinch on the
      // stage instead of whichever native button was initially pressed.
      for(const id of pointers.keys())try{stage.setPointerCapture(id);}catch{}
      const point=relative(e),fromPaper=gesture?.fromPaper||!indexTarget&&onPaper((point.x-x)/scale,(point.y-y)/scale);
      gesture={pinched:true,cuts,links,start:c,baseX:x,baseY:y,baseScale:scale,baseDistance:distance(),initialScale,fromPaper};return;
    }
    const start=pointers.get(e.pointerId),chapterBadge=target?.closest?.('[data-chapter-total]');
    const bx=(start.x-x)/scale,by=(start.y-y)/scale;
    const edge=columnHit||linkTarget?0:inwardDirection(bx,by),rim=columnHit||linkTarget?0:horizontalPaperEdge(bx,by);
    const selectable=!(fold||indexTarget||linkTarget||chapterBadge||adaptHit||columnHit);
    const direct=calmWeb&&flatTouch&&layoutInk&&phoneWeb()&&!table&&e.pointerType==='touch'&&scale>fitScale;
    const panRect=direct?{left:e.clientX-start.x,top:e.clientY-start.y}:null;
    // Only a tap or hold needs the full selection map for a body contact.
    // Edge arbitration still needs to know immediately whether it hit ink.
    const pendingHit=selectable&&direct&&onPaper(bx,by)&&!edge&&!rim?{x:e.clientX,y:e.clientY,target}:null;
    const token=selectable&&!pendingHit?selection?.hit(e.clientX,e.clientY,target):null;
    const g=gesture={start,end:start,indexTarget,linkTarget,cuts,links,token,chapterBadge,adaptHit,columnHit,changing,wasTurning:!!fold,baseX:x,baseY:y,baseScale:scale,kind:'pending',pinched:false,
      edge,rim,leaf:bx<480?-1:1,pendingHit,panRect,
      fromPaper:onPaper(bx,by),
      touchFit:smoothTurn&&flatTouch&&e.pointerType==='touch'&&focus==='fit'&&onPaper(bx,by),
      contact:{radius:clamp(Math.abs(bx-480),12,480),grabY:clamp(by,0,704)},
      direction:0,trend:1,extreme:0,samples:flatTouch&&e.pointerType==='touch'&&(indexTarget?calmWeb:onPaper(bx,by))?[start]:null};
    if((token||pendingHit)&&!selection?.isActive())holdTimer=setTimeout(()=>{
      holdTimer=null;if(gesture!==g||pointers.size!==1||g.kind!=='pending'||g.pinched||g.cancelled)return;
      resolveDownInk(g);if(!g.token)return;
      g.kind='held';selection.hold(g.token);stage.dataset.lastGesture='text-hold';
    },TEXT_HOLD_MS);
  }
  function resolveDownInk(g){
    const hit=g.pendingHit;if(!hit)return;
    g.pendingHit=null;g.token=selection?.hit(hit.x,hit.y,hit.target);
  }
  function rememberStroke(g,out){
    // Remember the latest deliberate stroke, not release-time velocity.
    // Holding still after pulling back still means return. Ignore hand jitter.
    if(g.trend>0){
      if(out>=g.extreme)g.extreme=out;
      else if(g.extreme-out>=6){g.trend=-1;g.extreme=out;}
    }else if(out<=g.extreme)g.extreme=out;
    else if(out-g.extreme>=6){g.trend=1;g.extreme=out;}
  }
  function curlTravel(g,dx,dy){
    return g.verticalTurn?g.rim*dy:-g.edge*dx;
  }
  function flushFoldDrag(){
    cancelAnimationFrame(foldDragFrame);foldDragFrame=0;
    if(!fold?.pendingPose)return;
    const {progress,vertical}=fold.pendingPose;fold.pendingPose=null;updateFold(progress,vertical);
  }
  function trackCurl(g,c,e){
    const dx=c.x-g.start.x,dy=c.y-g.start.y;
    // A contact holds one leaf until release. Going past its origin can only
    // flatten that leaf; it cannot silently pick up the opposite page.
    if(!g.direction||(g.inkPages&&!fold&&turnSupply?.ready(g.inkPages))){
      g.direction=g.edge;
      if(startFold(g.direction,1,'swipe',g.contact)){g.inkPages=null;stage.classList.add('curl-dragging');}
    }
    const out=Math.max(0,curlTravel(g,dx,dy));
    if(!fold){if(g.inkPages)rememberStroke(g,out);return;}
    // A mobile browser may batch a peak and a reversal into the same frame.
    // Read all the samples for intent, but paint just the latest position.
    for(const sample of e.getCoalescedEvents?.()||[]){
      rememberStroke(g,Math.max(0,curlTravel(g,dx+sample.clientX-e.clientX,dy+sample.clientY-e.clientY)));
    }
    rememberStroke(g,out);
    const progress=clamp(out/Math.max(1,2*fold.radius*g.baseScale),0,1),
      vertical=!g.verticalTurn&&!smoothTurn&&out?clamp((c.y-g.start.y)/g.baseScale,-210,210):0;
    if(fold.progress===progress&&fold.vertical===vertical&&!fold.pendingPose)return;
    if(flatTouch&&fold.animate){
      fold.pendingPose={progress,vertical};if(!foldDragFrame)foldDragFrame=requestAnimationFrame(flushFoldDrag);
    }else updateFold(progress,vertical);
  }
  function releaseCurl(g,end){
    const out=curlTravel(g,end.x-g.start.x,end.y-g.start.y);
    // After a deliberate stroke, resting the finger never changes the intent.
    // Speed, hold duration and crossing halfway are not release requirements.
    return g.trend>0&&out>=SWIPE_MIN;
  }
  function pointerMove(e){
    if(!pointers.has(e.pointerId)||!gesture)return;pointers.set(e.pointerId,relative(e));
    const g=gesture,c=centroid();g.end=c;
    if(g.pinched){
      if(pointers.size===1){if(g.tail&&!g.cancelled)panTo(g.baseX+c.x-g.start.x,g.baseY+c.y-g.start.y);return;}
      searchAnchor=null;scale=clamp(g.baseScale*distance()/Math.max(1,g.baseDistance),minScale(),MAX_SCALE);
      if(Math.abs(scale-g.initialScale)>.00001)adaptRightEdge=null;
      x=c.x-(g.start.x-g.baseX)/g.baseScale*scale;y=c.y-(g.start.y-g.baseY)/g.baseScale*scale;
      focus=scale===fitScale?'fit':'custom';constrain();transform();return;
    }
    if(g.cancelled||g.kind==='held'||g.wasTurning)return;
    const dx=c.x-g.start.x,dy=c.y-g.start.y;
    if(g.indexTarget&&g.kind!=='pan'){
      if(Math.hypot(dx,dy)<=MOVE_SLOP)return;
      // A touch on a cut may translate the book but can never grab a page.
      // Keep native button capture so a still tap and a second finger work.
      const v=readingFrame();
      if(!calmWeb||e.pointerType!=='touch'||(scale<=fitScale&&v.w>=view.w&&v.h>=view.h)){
        g.kind='index-drag';return;
      }
      hideStartShortcut();hideColumnShortcut();hideAdapt();clearHold();
      g.kind='pan';stage.classList.add('dragging');
    }
    if(g.kind==='pending'&&(Math.hypot(dx,dy)>MOVE_SLOP||columnSwipe(g,dx,dy,e.pointerType))){
      hideStartShortcut();hideColumnShortcut();hideAdapt();clearHold();
      const fitSwipe=g.touchFit&&!g.rim&&Math.abs(dx)>=Math.abs(dy)*1.35;
      if(fitSwipe)g.edge=Math.sign(-dx);
      // Pick pan before a half-line of overscroll has accumulated. A
      // vertical reading stroke must not curl the top or bottom paper rim.
      const verticalTurn=g.rim&&dy*g.rim>=Math.abs(dx)*1.35&&!mobileClippedReading(e.pointerType);
      const rimSwipe=g.rim&&!g.token&&
        (-dx*g.leaf>=Math.abs(dy)*1.35||verticalTurn);
      if(rimSwipe&&!fitSwipe){
        g.edge=g.leaf;g.verticalTurn=verticalTurn;
      }
      const edgeSwipe=g.edge&&!g.token&&-dx*g.edge>=Math.abs(dy)*1.35;
      g.kind=fitSwipe||rimSwipe||edgeSwipe?'swipe':'pan';
      if(g.kind==='pan')stage.classList.add('dragging');
    }
    if(g.kind==='swipe')trackCurl(g,c,e);
    else if(g.kind==='pan'&&!fold){
      samplePan(g,c,e);if(panTo(g.baseX+dx,g.baseY+dy,flatTouch&&e.pointerType==='touch',g.panRect))g.panned=true;
      if(edgeGuide){
        g.minPaperY=Math.min(g.minPaperY??y,y);
        g.maxPaperY=Math.max(g.maxPaperY??y,y);
      }
    }
  }
  function pointerUp(e,cancelled=false){
    if(!pointers.has(e.pointerId))return;
    // Browsers can coalesce the last move into pointerup. The final contact,
    // especially a last-moment reversal, must decide the release, not stale ink.
    if(!cancelled)pointerMove(e);
    flushPanPaint();
    clearHold();const g=gesture;
    const end=relative(e);pointers.delete(e.pointerId);
    if(cancelled&&g)g.cancelled=true;
    if(g&&(g.cuts.size||g.links?.size)&&(g.kind!=='pending'||g.cancelled||g.pinched))
      suppressIndexClick={cuts:new Set([...g.cuts,...(g.links||[])]),until:performance.now()+700};
    if(pointers.size){
      if(g?.pinched){g.start=centroid();g.baseX=x;g.baseY=y;g.baseScale=scale;g.baseDistance=distance();g.tail=pointers.size===1;}
      return;
    }
    gesture=null;stage.classList.remove('dragging','curl-dragging');try{stage.releasePointerCapture(e.pointerId);}catch{}
    if(!g)return;
    if(g.cancelled||g.pinched||g.wasTurning){
      finishPanLayer();resetShelfTap();
      if(g.cancelled&&g.kind==='swipe'&&fold&&!fold.settling)settleFold(false);
      stage.dataset.lastGesture=g.cancelled?'cancelled':g.pinched?'pinch':'turning';
      if(g.pinched){
        save();table?.auto();
        if(!g.cancelled&&e.pointerType==='touch'&&g.fromPaper&&!g.cuts.size&&Math.abs(scale/g.initialScale-1)>=.01)offerAdapt();
      }
      return;
    }
    // PaperDock already used this tap to dismiss the keyboard. If the
    // sheet is still up, don't also reveal the shelf over its last row
    // or select the verse underneath it.
    if(g.kind==='pending'&&phoneWeb()&&!$('verse-finder').hidden){resetShelfTap();return;}
    if(g.changing&&g.kind==='pending')return;
    if(g.kind==='pending')resolveDownInk(g);
    if(doubleShelfTap(e,g,end))return;
    if(g.kind==='pending'&&g.linkTarget){
      // With native viewport zoom, a touch after a pan can deliver both
      // pointer events but no click. Only activate a short, stationary tap
      // ending on the same printed link, and fence any follow-up native click.
      if(phoneWeb()&&window.visualViewport?.scale>1&&end.t-g.start.t<TEXT_HOLD_MS&&
        document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-footnote-anchor]')===g.linkTarget){
        suppressIndexClick={cuts:new Set([g.linkTarget]),until:performance.now()+700};
        g.linkTarget.click();
      }
      return;
    }
    if(g.kind==='pending'&&g.adaptHit){
      const button=adaptButton?.getBoundingClientRect();
      if(button&&!adaptButton.hidden&&end.t-g.start.t<TEXT_HOLD_MS&&e.clientX>=button.left&&e.clientX<=button.right&&
         e.clientY>=button.top&&e.clientY<=button.bottom){consumeTabTap(e);adaptColumn();}
      return;
    }
    if(g.kind==='pending'&&g.columnHit){
      const r=columnShortcut.getBoundingClientRect();
      if(!columnShortcut.hidden&&end.t-g.start.t<TEXT_HOLD_MS&&
        e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom){
        consumeTabTap(e);columnShortcut.activate();
      }
      return;
    }
    if(g.kind==='pending'&&g.chapterBadge){
      const actual=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-chapter-total]');
      if(actual===g.chapterBadge&&end.t-g.start.t<TEXT_HOLD_MS)study?.openChapterBadge(actual,e.clientY);
      return;
    }
    if(g.kind==='pending'&&g.token){
      hideStartShortcut();
      const t=g.token,single=!selection.isActive();
      if(selection.tap(t)&&single){
        const match=/^verse:(\d+:\d+(?:[-–]\d+)?)$/.exec(t.unit.group);
        const page=t.entry.index,b=D.books[D.pages[page]?.b];
        if(match&&b){
          readingSide=page-spread;preciseRef={page,bookCode:b.code,ref:match[1]};
          record(history?.pickVerse({...preciseRef,bookName:b.name}));
          render({reusePages:true});save();
        }
      }
      stage.dataset.lastGesture='text-tap';return;
    }
    if(v25&&g.kind==='pending'&&!g.indexTarget){
      window.dispatchEvent(new Event('paper-reader-tap'));return;
    }
    if(g.kind==='swipe'&&fold){
      const commit=releaseCurl(g,end);stage.dataset.lastGesture=commit?'swipe-turn':'swipe-return';settleFold(commit);return;
    }
    if(g.kind==='swipe'&&g.inkPages){
      const commit=releaseCurl(g,end);stage.dataset.lastGesture=commit?'swipe-turn':'swipe-return';
      if(commit)turn(g.direction,1,'swipe');return;
    }
    if(g.kind==='pan'){
      stage.dataset.lastGesture='pan';
      const dx=end.x-g.start.x,dy=end.y-g.start.y;
      const hitMap=pushedEdge(g,dx,dy,e.pointerType);
      const continuation=edgeGuide&&!edgeGuide.iconMode()?null:columnSwipe(g,dx,dy,e.pointerType,true);
      const done=()=>{
        finishPanLayer();
        if(g.panned){save();table?.auto();}
        if((g.fromPaper||g.panned)&&Math.abs(dy)>=MOVE_SLOP&&Math.abs(dy)>=1.35*Math.abs(dx))revealAtVerticalEnd(dy);
        if(continuation&&columnSwipe(g,dx,dy,e.pointerType,true)?.from===continuation.from){
          offerColumnShortcut(continuation);stage.dataset.lastGesture='column-end';
        }
      };
      if(hitMap){done();hideAdapt();hideStartShortcut();hideColumnShortcut();edgeGuide.show();}
      else if(!coast(g,end,done))done();
    }
  }
  // See the starting surface before native tab clicks, and ignore a click
  // synthesized after a drag or pinch on an index surface.
  stage.addEventListener('pointerdown',pointerDown,true);stage.addEventListener('pointermove',pointerMove);
  stage.addEventListener('pointerup',e=>pointerUp(e),true);stage.addEventListener('pointercancel',e=>pointerUp(e,true),true);
  stage.addEventListener('click',e=>{
    if(handledTap&&e.detail!==0&&performance.now()<=handledTap.until&&
      (e.pointerId===handledTap.id||(!e.pointerType&&Math.hypot(e.clientX-handledTap.x,e.clientY-handledTap.y)<8))){
      handledTap=null;e.preventDefault();e.stopPropagation();return;
    }
    if(!fold&&!jumpState&&!chapters?.isOpen()&&e.detail===0){
      const badge=e.target?.closest?.('[data-chapter-total]');if(badge){study?.openChapterBadge(badge);return;}
    }
    if(suppressIndexClick&&e.detail!==0&&performance.now()<=suppressIndexClick.until&&suppressIndexClick.cuts.has(e.target?.closest?.(indexSurface+',[data-footnote-anchor]'))){
      e.preventDefault();e.stopPropagation();
    }
  },true);
  stage.addEventListener('lostpointercapture',e=>{
    // A tab or band handing off capture to the stage has not lost the pinch.
    if(e.target!==stage&&stage.hasPointerCapture?.(e.pointerId))return;
    if(pointers.has(e.pointerId))pointerUp(e,true);
  });
  // Switching to the result page cancels gestures, not the question the reader may reuse.
  function leaveReader(){interrupt(!!document.querySelector('.paper-selection-tools[data-search-open]'));}
  window.addEventListener('blur',leaveReader);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)leaveReader();});
  let wheelBurst=null;
  function wheelStroke(e,dx,dy){
    // Wheel has no cross-browser gesture-end event. Keep momentum in the
    // same stroke so it does not re-open a toolbar the reader just dismissed.
    const now=Number.isFinite(e.timeStamp)?e.timeStamp:performance.now();
    if(!wheelBurst||now-wheelBurst.last>220)wheelBurst={dx:0,dy:0,axis:null,used:false};
    const b=wheelBurst;b.last=now;b.dx+=dx;b.dy+=dy;
    if(!b.axis&&Math.max(Math.abs(b.dx),Math.abs(b.dy))>=12){
      if(Math.abs(b.dx)>=1.35*Math.abs(b.dy))b.axis='horizontal';
      else if(Math.abs(b.dy)>=1.35*Math.abs(b.dx))b.axis='vertical';
    }
    if(!b.used&&b.axis==='vertical'&&Math.abs(b.dy)>=12&&Math.sign(dy)===Math.sign(b.dy)&&revealAtVerticalEnd(-dy))b.used=true;
    return b;
  }
  stage.addEventListener('wheel',e=>{
    if(jumpState||chapters?.isOpen()){wheelBurst=null;e.preventDefault();return;}
    const overIndex=!!e.target?.closest?.('.edge-index');
    if(!overIndex&&!e.target?.closest?.('.pd-more')&&e.target?.closest?.('button,dialog,.paper-selection-tools'))return;
    const at=relative(e),unit=e.deltaMode===1?16:e.deltaMode===2?view.h:1,
      dx=(e.deltaX||0)*unit,dy=(e.deltaY||0)*unit;
    // Chromium reports trackpad pinch as a modified wheel. Never infer a
    // pinch from the direction, speed or size of a two-finger scroll.
    if(e.ctrlKey||e.metaKey){
      e.preventDefault();wheelBurst=null;if(fold||pointers.size||!dy)return;
      const next=clamp(scale*Math.exp(-dy*.003),minScale(),MAX_SCALE);
      zoom(next,at,!overIndex);
      return;
    }
    e.preventDefault();
    const canPan=scale>fitScale+.00001||table?.multiple();
    if(pointers.size||(overIndex&&!(table&&canPan))){wheelBurst=null;return;}
    stopCoast();hideColumnShortcut();cancelStartPan();
    if(canPan){
      if(fold){wheelBurst=null;return;}
      table?.closeMenu();
      if(panTo(x-dx,y-dy)){save();table?.auto();}wheelStroke(e,dx,dy);return;
    }
    if(!onPaper((at.x-x)/scale,(at.y-y)/scale))return;
    const b=wheelStroke(e,dx,dy);
    if(!b.used&&b.axis==='horizontal'&&Math.abs(b.dx)>=48){
      b.used=true;if(!fold)turn(b.dx>0?1:-1,1,'trackpad');
    }
  },{passive:false});
  stage.addEventListener('keydown',e=>{
    if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&(e.altKey||e.ctrlKey||e.metaKey))return;
    if(jumpState||chapters?.isOpen()){if(e.key==='Escape'){e.preventDefault();interrupt();}return;}
    if(!fold&&(e.key==='Enter'||e.key===' ')){
      const badge=e.target?.closest?.('[data-chapter-total]');
      if(badge){e.preventDefault();if(!e.repeat)study?.openChapterBadge(badge);return;}
    }
    if(e.target?.closest?.('button,input,dialog'))return;
    if(e.key==='ArrowRight'){e.preventDefault();turn(1);}else if(e.key==='ArrowLeft'){e.preventDefault();turn(-1);}
    else if(e.key==='Escape')interrupt();else if(e.key==='+'||e.key==='=')zoom(scale*1.2);else if(e.key==='-')zoom(scale/1.2);else if(e.key==='0')fit();
  });
  $('fit-book').onclick=fit;$('zoom-value').onclick=fit;
  for(const side of ['left','right'])$('focus-'+side).onclick=()=>{focusPage(side);advanceHistory();};
  $('zoom-in').onclick=()=>{if(chapters?.isOpen())zoomWithChapterMenu(1.3);else zoom(scale*1.3);};
  $('zoom-out').onclick=()=>{if(chapters?.isOpen())zoomWithChapterMenu(1/1.3);else zoom(scale/1.3);};
  $('prev').onclick=()=>turn(-1);$('next').onclick=()=>turn(1);
  $('about-open').onclick=()=>{interrupt();$('about-dialog').showModal();};
  $('help-open').onclick=()=>{interrupt();$('help-dialog').showModal();};
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
  document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
  document.querySelector('.brand')?.addEventListener('click',e=>{e.preventDefault();fit();});
  $('demo-burst').onclick=()=>turn(1);
  $('demo-pan').onclick=()=>{focusPage('right');feedback('拖动正文平移；从书页外缘向书心拖动翻页');};
  stage.dataset.scene='reading';stage.dataset.textHoldMs=String(TEXT_HOLD_MS);
  window.PaperImmersion?.setScene?.('reading');
  // The physical boot has already awaited every book face. A late load of
  // unrelated UI fonts must not replace the prepared leaves mid-opening.
  if(!D.physical)document.fonts?.addEventListener?.('loadingdone',()=>{const n=spread;requestAnimationFrame(()=>{if(n===spread&&!fold&&!jumpState&&!gesture&&!selection?.isActive()){papers.forEach((paper,i)=>paper.innerHTML=svgPage(n+i));selection?.refresh?.();markSearchInk();}})});
  render();resize();
  if(saved?.zoom>1&&Number.isFinite(saved.centerX)&&Number.isFinite(saved.centerY)){
    scale=clamp(fitScale*saved.zoom,fitScale,MAX_SCALE);x=view.w/2-saved.centerX*scale;y=view.h/2-saved.centerY*scale;focus=saved.focus||'custom';constrain();transform();
  }
  // On a phone a single page is the useful initial reading window; whole-book
  // fit remains available, and both index bands stay reachable by pan.
  else if(view.w<560)focusPage(readingSide?'right':'left',true);
  if(!window.V25Account?.usingProfile)deskKey=history?.start(readingLocation())?.id||null;
  coverZoom=window.PaperCoverZoom?.mount({doc:document,win:window,stage,history:$('reading-history'),
    onZoom(percent){
      const next=window.PaperCoverZoom.asScale(percent,fitScale,MAX_SCALE,minScale());
      if(next===null)return;
      if(chapters?.isOpen())zoomWithChapterMenu(next/scale);else zoom(next);
    }});
  // Only this V25 shelf has labeled tools and paired find/directory entries.
  const rail=$('reading-history')?.querySelector('.rh-rail'),ratio=rail?.querySelector('.pcz-button');
  if(ratio){
    const label=document.createElement('span');label.className='rh-tool-label';label.textContent='比例';label.setAttribute('aria-hidden','true');
    ratio.append(label);rail.querySelector('.rh-directory')?.after(ratio.parentElement);
  }
  window.addEventListener('v25-read-citation',e=>{
    const {code,ref}=e.detail||{},page=window.V25OriginalData.lookup(code,ref);
    if(Number.isInteger(page))jump(page,null,null,{bookCode:code,ref,search:true});
  });
  finder=window.mountVerseFinder({scripture,citationLinks,windows:compare,
    noteLibrary:study?.notesEnabled?()=>study.mountLibrary(true):null,
    attachAccessory:quickDirectory&&window.V25PhoneFinder?
      options=>window.V25PhoneFinder({...options,dialog:quickDirectory,markCurrentBook}):undefined,
    navigate:(page,requested)=>jump(page,null,null,requested),
    origin:()=>({...readingLocation(),pose:capturePose()}),
    restore:o=>jump(o.page,o.pose,null,{ref:o.ref,bookCode:o.bookCode}),
    camera:()=>({x,y,scale,w:view.w,h:view.h,side:readingSide,
      inkX:()=>{const box=papers[readingSide].querySelector('.vf-found:not([visibility=hidden])')?.getBoundingClientRect();
        return box?box.left+box.width/2-stage.getBoundingClientRect().left:null;}
    }),
    interrupt
  });
  study?.mountLibrary?.();
  flow=window.V25ReadingMode?.mount({handoff:core.handoff,stage,scripture,paper,selection,compare,memory,study,feedback:storageWarning,citationLinks,
    openBookDirectory,readingLocation,storage,
    textTap(token,{x,y,pointerType,started,ended,hold}){
      if(hold||!ended){resetShelfTap();return false;}
      if(!$('verse-finder').hidden){resetShelfTap();return true;}
      return doubleShelfTap({pointerType},{kind:'pending',token,start:{t:started}},{x,y,t:ended});
    },
    resetTap:resetShelfTap,
    beforeEnter(){
      if(opening?.active)opening.finish();
      warming.stop();discardFaces();
      interrupt();selection?.reset({keepFocus:true});compare.clearSelection();chapters?.close();
      return {precise:preciseRef?.page===readingLocation().page,spread};
    },
    onRecord(loc,kind,entryId){
      if(!controllerReady)return;
      const item=kind==='jump'&&(!table||entryId)?history?.jump(loc,entryId):
        kind==='advance'?history?.advance(loc):history?.pickVerse(loc);
      record(item);
      memory?.moved(loc);
    },
    preparePaper(loc){
      if(!delivery||!loc)return;
      const pages=delivery.pagesFor(loc.page&~1);
      if(!delivery.ready(pages))return delivery.ensure(pages);
    },
    showPaper(loc){
      jump(loc.page,null,null,{bookCode:loc.bookCode,ref:loc.ref,search:true});
    }
  });
  const restored=study?.recoverEditor&&window.V25MemoryFold?.recover(study.recoverEditor);
  coverZoom?.sync(scale,fitScale,MAX_SCALE);
  // At this point the final SVG, saved ink, index and reading pose already
  // exist. Future on-page annotations belong inside these same .paper faces
  // and should be hydrated by render(), never by the opening controller.
  if(!flow?.preferred()&&!noTurnMotion)opening=window.V25Opening?.play({stage,book,pose:openingPose(),
    foreedge:v25&&D.physical===true?()=>foreedgeOptions(spread,spread,'opening'):null,
    block:Material.transfer(FIRST_SPREAD,spread,D.pages.length,FIRST_SPREAD),
    mobile:flatTouch,layoutZoom:flatTouch&&CSS.supports('zoom','1'),
    paintLeaf:paintPassingLeaf,
    paintFace:(canvas,side,ratio,layers)=>Page.paint(canvas,D.pages[spread+side],spread+side,D.books,ratio,layers)});
  new ResizeObserver(resize).observe(stage);window.addEventListener('resize',resize);
  const visibleChanged=()=>{
    if(view.w!==stage.clientWidth||view.h!==stage.clientHeight)resize();
    const old=visibleFrame,v=refreshReadingFrame();
    if(old&&[ 'left','top','right','bottom' ].some(k=>Math.abs(old[k]-v[k])>.5)){
      hideColumnShortcut();stopCoast();if(startPanKind==='columnPan')cancelStartPan();
      // A visual viewport narrowed only by the finder keyboard belongs to
      // that sheet, not to the book behind it. Keep the reading pose fixed.
      const editingSheet=phoneWeb()&&(!$('verse-finder').hidden||$('note-library')?.open);
      if(!editingSheet&&controllerReady&&!pointers.size&&!fold&&!jumpState&&!pageJump.activeForeedge&&!opening?.active&&!chapters?.isOpen()){
        const px=x,py=y;constrain();if(x!==px||y!==py)transform(true);
      }
    }
    positionReadingShortcuts();
  };
  window.visualViewport?.addEventListener('resize',visibleChanged);
  window.visualViewport?.addEventListener('scroll',visibleChanged);
  window.addEventListener('pageshow',visibleChanged);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)visibleChanged();});
  controllerReady=true;
  flow?.start({restored:!!restored});
  new MutationObserver(syncCase).observe(stage,{attributes:true,attributeFilter:['data-v25-opening']});syncCase();
  if(!window.V25Account?.usingProfile)save();
  // Explicit PC web host only. Never load secondary ink during the cover
  // animation, and never infer a desktop from a foldable's viewport width.
  if(history&&D.physical&&window.V25PcDesk&&!platform.native&&document.documentElement.hasAttribute('data-pc-finder')){
    function mountTable(){
      if(table||stage.hasAttribute('data-v25-opening'))return;
      table=window.V25PcDesk({stage,surface:caseDesk,history,storage,initial:readingLocation(),liveId:deskKey,
        camera:deskCamera,activate:activateCopy,overview,fit,paint:paintCopy,feedback,delivery,interrupt,
        first:FIRST_SPREAD,last:LAST_PAGE,float:row=>{selection?.reset({keepFocus:true});compare.clearSelection();compare.open(row);},
        canSwitch:()=>!flow?.active&&!gesture&&!fold&&!jumpState&&!startPanKind&&!chapters?.isOpen()&&!document.querySelector('dialog[open]')});
      deskKey=table.initial().id;
      table.start();
      if(flow?.active||!table.multiple())return;
      fitScale=measureFit();
      if((!table.restored&&!(saved?.zoom>1))||saved?.focus==='desk'){overview(!window.V25Account?.usingProfile);return;}
      if(saved?.zoom>0&&saved.zoom<1&&Number.isFinite(saved.centerX)&&Number.isFinite(saved.centerY)){
        scale=clamp(saved.zoom*fitScale,minScale(),MAX_SCALE);
        x=view.w/2-saved.centerX*scale;y=view.h/2-saved.centerY*scale;focus='custom';
      }
      constrain();transform();
      if(saved?.zoom<1&&!window.V25Account?.usingProfile)save();
    }
    if(!stage.hasAttribute('data-v25-opening'))mountTable();
    else{
      const whenOpen=new MutationObserver(()=>{if(!stage.hasAttribute('data-v25-opening')){whenOpen.disconnect();mountTable();}});
      whenOpen.observe(stage,{attributes:true,attributeFilter:['data-v25-opening']});
    }
  }
  stage.dataset.readerBound='true';
})();
