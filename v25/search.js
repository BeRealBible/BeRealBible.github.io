/* V25: a local verse finder. No query is sent to a server. */
(function(root){
  'use strict';
  if(typeof module==='object'&&module.exports){module.exports=require('./search-core.js');return;}
  const words=root.V25Words,{catalogue,groups,singleHanPreview,limit}=root.V25SearchCore;
  root.V25BookGroups=groups;
  root.mountVerseFinder=({navigate,interrupt,origin,restore,camera,scripture,citationLinks,windows,noteLibrary,attachAccessory})=>{
    const $=id=>document.getElementById(id),panel=$('verse-finder'),tab=$('vf-tab'),input=$('vf-input'),list=$('vf-list'),scroll=$('vf-scroll'),stage=$('stage'),more=$('vf-more'),passage=$('vf-context');
    const clear=$('vf-clear'),noteClose=$('vf-close'),end=$('vf-end'),status=$('vf-status'),addressBack=$('vf-address-back'),finderName='定位搜索框';
    const assist=$('vf-assist'),assistCopy=$('vf-assist-copy'),widenSearch=$('vf-widen-search'),forceKeyword=$('vf-force-keyword');
    // Upgrade the existing header in place. An older cached index must also
    // boot when Pages serves the newer script for a previous asset URL.
    const field=forceKeyword.parentElement,scopes=$('vf-scopes'),controls=document.createElement('div');
    controls.className='vf-controls';
    controls.innerHTML='<div id="vf-mode" role="group" aria-label="查找方式" hidden><button type="button" id="vf-locate" title="按经文地址定位"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/></svg>定位</button></div>';
    scopes.before(controls);
    controls.append(scopes,status.parentElement);
    const tools=document.createElement('div'),minimize=document.createElement('button');
    tools.className='vf-tools';
    minimize.type='button';minimize.id='vf-minimize';minimize.textContent='−';
    minimize.setAttribute('aria-label','收起搜索结果');minimize.title='收起搜索结果';
    end.textContent='×';end.setAttribute('aria-label','结束检索');
    // Keep the live pair (including its size, keyboard and caret handlers).
    const pair=panel.querySelector('.vf-foot .slip-type');
    if(pair)tools.append(pair);
    tools.append(minimize,end);$('vf-form').after(tools);
    const modes=$('vf-mode'),locateButton=$('vf-locate');
    const label=document.createElement('span');label.textContent='关键词';
    forceKeyword.append(label);
    modes.append(forceKeyword);
    const notesButton=document.createElement('button');
    notesButton.id='vf-notes';notesButton.type='button';
    notesButton.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v14l-4 4H5zM14 21v-5h5M9 8h6M9 12h5"/></svg>笔记';
    notesButton.title='搜索我的笔记正文和关联经文';
    if(noteLibrary)modes.append(notesButton);
    const badges={};
    for(const [kind,button] of Object.entries({locate:locateButton,keyword:forceKeyword,notes:notesButton})){
      const badge=document.createElement('small');
      badge.className='vf-count';badge.id=button.id+'-count';
      button.setAttribute('aria-describedby',badge.id);
      button.append(badge);badges[kind]=badge;
    }
    const ordering=document.createElement('div');
    ordering.id='vf-ordering';ordering.hidden=true;
    ordering.innerHTML='<span></span><button type="button" id="vf-order"></button>';
    list.before(ordering);
    const order=$('vf-order');
    let countTimer,canonical,preview,byBook=false,library,personal,notesFrame;
    const coarse=root.matchMedia('(pointer: coarse)'),isWide=(w,h)=>w>=640&&(!coarse.matches||h>540);
    stage.parentElement.append(panel,tab); // A sibling of the gesture surface; the book remains interactive.
    const key='paper:v25:slip:1',clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
    const trigger=document.createElement('button');trigger.className='rh-toggle';trigger.type='button';trigger.title=finderName+'（Ctrl / ⌘ + K）';trigger.setAttribute('aria-label',finderName);
    const toolLabel=document.createElement('span');toolLabel.className='rh-tool-label';toolLabel.textContent='定位';toolLabel.setAttribute('aria-hidden','true');
    trigger.append(tab.querySelector('svg').cloneNode(true),toolLabel);
    const resultTab=document.createElement('span'),caption=document.createElement('span'),tabClose=document.createElement('button');
    resultTab.className='vf-result-tab';
    tabClose.id='vf-tab-dismiss';tabClose.type='button';tabClose.textContent='×';
    tabClose.setAttribute('aria-label','关闭搜索结果');tabClose.onclick=finish;
    function dockResult(show){
      const dock=show&&q&&$('v25-compare-tabs');
      if(dock){
        // Do not expose a private query on the desk.
        const text=queryKind==='notes'?'笔记检索':queryKind==='locate'?'经文定位':'经文检索';
        if(caption.textContent!==text)caption.textContent=text;
        if(!resultTab.isConnected){
          tab.append(caption);resultTab.append(tab,tabClose);dock.append(resultTab);
        }
      }else if(resultTab.isConnected){
        caption.remove();stage.parentElement.append(tab);resultTab.remove();
      }
      return !!dock;
    }
    document.querySelector('.rh-rail').prepend(trigger);
    for(const el of [trigger,tab])el.setAttribute('aria-controls',panel.id);
    const {create,lookupLabel}=root.V25NoteRefs;
    const addresses=create({...citationLinks,scripture});
    let mode='off',start=null,lookup,results=[],seen=new Set(),current=-1,anchor=null,q='',queryKind='locate',saveTimer,geom='',wide=false;
    let located=null,addressChoice=null;
    let scope='all',trails={},note=null,passagePick=null;
    // Do not turn text typed on the private tab into a public saved query
    // just because the reader checks the other tabs. Clear to start afresh.
    let privateQuery=false;
    const resume=document.createElement('button');
    resume.type='button';resume.id='vf-resume';resume.textContent='返回上次搜索结果';
    resume.hidden=true;panel.querySelector('.vf-head').after(resume);
    let previous=null,passageSpot=null;
    let accountEpoch=0;
    const identity=()=>root.V25Account?.notesScope||'guest';
    const rowKey=r=>r.item?.id||r.code+'.'+r.ref;
    const publicTrails=t=>Object.fromEntries(Object.entries(t||{}).filter(([k])=>!k.startsWith('notes:')));
    const contextStream=root.V25AddressStream.create({viewport:scroll,host:passage,renderVerse:verseRow});
    const {set:setScope,close:closeGroups}=root.V25BookFilter.mount({
      bar:scopes,panel:$('vf-groups'),parent:panel,onChange:switchScope,
      keepEditing:()=>!note&&panel.hasAttribute('data-docked')&&document.activeElement===input,
      onToggle(open){
        if(open){peers.cancel();remember();}
        // Only the separate note picker keeps the full-height second face.
        scroll.hidden=open&&!!note;layout();
        if(!open)restoreRow();
      }
    });
    input.addEventListener('focus',()=>closeGroups());
    input.addEventListener('pointerdown',()=>{if(!note)closeGroups();});
    function scopeUI(){
      const keywords=queryKind==='keyword',myNotes=queryKind==='notes';
      scopes.hidden=!q||!(keywords||myNotes&&!personal?.login);
      modes.hidden=!!note||!q;
      if(!note){
        locateButton.setAttribute('aria-pressed',String(queryKind==='locate'));
        notesButton.setAttribute('aria-pressed',String(myNotes));
        forceKeyword.setAttribute('aria-pressed',String(keywords));
      }
      setScope(scope);
    }
    const slot=(kind=queryKind)=>kind==='locate'?'address':kind==='notes'?'notes:'+scope:scope;
    const trail=()=>({byBook,current,seen:[...seen],anchor,count:list.children.length,passage:contextStream.snapshot(),passagePick,addressChoice});
    function applyTrail(t){
      if(!t)return;
      if(queryKind==='keyword'&&canonical!==preview&&byBook!==(t.byBook??true)){
        byBook=!byBook;results=byBook?canonical:preview;renderAddresses();
      }
      if(isAddressList()&&Number.isInteger(t.addressChoice)&&results[t.addressChoice]){
        addressChoice=t.addressChoice;renderAddresses();layout();
      }
      if(contextStream.active){
        contextStream.restore(t.passage);
        passageSpot=contextStream.snapshot();
        if(Number.isInteger(t.passagePick))passagePick=t.passagePick;
        else if(t.current===0)passagePick=located.order; // Previously an exact address was the first list row.
        return;
      }
      current=results[t.current]?t.current:-1;seen=new Set((t.seen||[]).filter(i=>results[i]));append(Math.max(0,t.count-list.children.length));Array.from(list.children).forEach(decorate);
      anchor=t.anchor||null;restoreRow();
    }
    function switchScope(next){
      if(scope===next||scopes.hidden)return;
      remember();trails[slot()]=trail();scope=next;mode='browse';refresh(true);applyTrail(trails[slot()]);scopeUI();layout();persist();
    }
    widenSearch.onclick=()=>{
      closeGroups();switchScope('all');
      (list.firstElementChild||input).focus({preventScroll:true});
    };
    // Anchor a row, not raw scrollTop: wrapping and line counts vary by width.
    function remember(){
      if(contextStream.active){passageSpot=contextStream.snapshot();return;}
      if(panel.hidden||scroll.hidden||!list.children.length)return;
      const top=scroll.scrollTop,rows=list.children;
      let lo=0,hi=rows.length-1;
      while(lo<hi){const m=(lo+hi)>>1;if(rows[m].offsetTop+rows[m].offsetHeight<=top)lo=m+1;else hi=m;}
      const r=rows[lo];
      anchor={id:rowKey(results[lo]),i:lo,dy:r.offsetTop-top};
    }
    let restoredTop=-1,restoredBox="";
    const boxKey=()=>[scroll.clientWidth,scroll.clientHeight,list.offsetHeight].join("/");
    function restoreRow(){
      if(contextStream.active||!anchor||panel.hidden||scroll.hidden)return;
      if(anchor.id&&(!results[anchor.i]||rowKey(results[anchor.i])!==anchor.id)){
        const i=results.findIndex(r=>rowKey(r)===anchor.id);
        if(i<0){anchor=null;return;}
        anchor={...anchor,i};
        if(i>=list.children.length)append(i+1-list.children.length);
      }
      const r=list.children[anchor.i];if(!r)return;
      scroll.scrollTop=r.offsetTop-Math.max(1-r.offsetHeight,anchor.dy);
      restoredTop=scroll.scrollTop;restoredBox=boxKey();
    }
    new ResizeObserver(()=>{if(!panel.hidden)restoreRow();}).observe(list);
    function persist(){
      clearTimeout(saveTimer);
      if(note)return;
      try{if(mode==='off'||queryKind==='notes'||privateQuery)sessionStorage.removeItem(key);else sessionStorage.setItem(key,JSON.stringify({
        mode,start,q,queryKind,scope,trails:publicTrails(trails),...trail()}));}catch{}
    }
    let mount=null,accessory;
    const joined=()=>!note&&!!accessory?.active();
    const onShelf=()=>joined()&&!!accessory.shelf;
    const wideLayout=(w,h)=>joined()?onShelf():isWide(w,h);
    function layout(){
      // Nothing is anchored to the reading surface when the finder is off.
      // Reading stage geometry here would force synchronous style/layout of
      // an entire newly mounted printed spread, even with both controls hidden.
      if(mode==='off'&&!note&&panel.hidden&&tab.hidden){mount=null;return;}
      const c=camera();if(!c.w||!c.h)return;
      const vv=root.visualViewport,desktop=c.w>=640,next=wideLayout(c.w,Math.min(c.h,vv?.height||c.h)),margin=4,
        side=c.side===0?'right':'left',right=side==='right',
        rawX=c.x+(right?960:0)*c.scale,rawY=c.y+72*c.scale;
      // On mobile the IME may resize just the visual viewport, resize the
      // stage itself, or pan the visual viewport to the focused field.
      const stageTop=next?0:stage.getBoundingClientRect().top,
        visibleTop=next?0:clamp((vv?.offsetTop||0)-stageTop,0,c.h),
        visibleBottom=next?Math.min(c.h,vv?.height||c.h):
          clamp(vv?vv.offsetTop+vv.height-stageTop:c.h,visibleTop,c.h),
        avail=visibleBottom-visibleTop;
      if(avail<=2*margin)return;
      if(note){
        dockResult(false);
        const top=clamp((vv?.offsetTop||0)-stage.getBoundingClientRect().top,0,c.h)+8;
        const h=Math.max(70,Math.min(480,(vv?.height||c.h)-20));
        panel.hidden=false;tab.hidden=true;panel.dataset.layout=desktop?'wide':'narrow';
        panel.removeAttribute('data-compact');panel.removeAttribute('data-docked');panel.style.setProperty('--vf-density','1');
        Object.assign(panel.style,{transform:'none',left:'8px',top:top+'px',
          width:Math.min(c.w-16,desktop?348:290)+'px',height:'',maxHeight:h+'px'});
        contextStream.layout();wide=desktop;return;
      }
      if(mode==='off')mount=null;
      else if(!mount||mount.side!==side||mount.wide!==next){
        // Pick a point on visible paper once. Store it in book units, never
        // re-pin an open desktop slip to the viewport while the camera moves.
        const onSheet=(raw,base,size,limit)=>clamp((clamp(raw,margin,limit-margin)-base)/c.scale,0,size);
        mount={side,wide:next,bx:onSheet(rawX,c.x,960,c.w),by:onSheet(rawY-visibleTop,c.y-visibleTop,704,avail)};
      }
      const hx=c.x+(mount?.bx??(right?960:0))*c.scale,hy=c.y+(mount?.by??72)*c.scale;
      const px=next?hx:clamp(hx,margin,c.w-margin),py=next?hy:clamp(hy,visibleTop+margin,visibleBottom-margin);
      const roomRight=c.w-margin-px,roomLeft=px-margin;
      const toRight=roomRight>=roomLeft,below=visibleBottom-margin-py,above=py-visibleTop-margin;
      const down=below>=above,roomW=Math.max(1,toRight?roomRight:roomLeft),roomH=Math.max(1,down?below:above);
      // On a narrow or short touch viewport the editing surface is docked
      // above the viewport edge/keyboard, not shrunk to fit a paper corner.
      const show=mode==='browse'||(mode==='read'&&next),
        shelf=show&&onShelf()?accessory.shelf(c):null,
        region=next?null:stage.getBoundingClientRect(),
        visibleLeft=next?0:clamp((vv?.offsetLeft||0)-region.left,0,c.w),
        visibleRight=next?c.w:clamp(vv?vv.offsetLeft+vv.width-region.left:c.w,visibleLeft,c.w);
      let w,height;
      if(shelf){w=shelf.width;height=shelf.height;}
      else if(next){w=Math.min(306,roomW,c.w/2-10);height=Math.min(432,roomH);}
      else{
        w=Math.max(1,Math.min(joined()?accessory.width():460,visibleRight-visibleLeft-2*margin));
        height=Math.min(joined()?accessory.height():246,avail-2*margin);
      }
      const paired=show&&joined()&&windows.hasSearch(),beside=paired&&visibleRight-visibleLeft>=w+286;
      if(paired&&!beside)height=Math.min(height,Math.max(146,avail*.57));
      const g=[next,w,height].join(':');
      if(!contextStream.active&&!anchor&&!panel.hidden)remember();
      const wasHidden=panel.hidden;
      panel.hidden=!show;tab.hidden=mode==='off'||show;panel.dataset.layout=next?'wide':'narrow';
      const docked=dockResult(!tab.hidden);
      panel.toggleAttribute('data-docked',!next);
      trigger.setAttribute('aria-expanded',String(show));tab.setAttribute('aria-expanded',String(show));
      function place(node,scale,bounded=false){
        const left=toRight?px:px-node.offsetWidth,top=down?py:py-node.offsetHeight;
        node.dataset.dockX=px;node.dataset.dockY=py;node.dataset.paperX=mount.bx;node.dataset.paperY=mount.by;
        node.style.transformOrigin=(toRight?'left':'right')+' '+(down?'top':'bottom');
        node.style.transform=scale===1?'none':'scale('+scale+')';
        node.style.left=(bounded?clamp(left,margin,c.w-margin-node.offsetWidth):left)+'px';
        node.style.top=(bounded?clamp(top,visibleTop+margin,visibleBottom-margin-node.offsetHeight):top)+'px';
      }
      if(show){
        panel.style.setProperty('--vf-density','1');
        panel.style.width=w+'px';panel.style.height=next&&!shelf?'':height+'px';
        panel.style.maxHeight=height+'px';panel.toggleAttribute('data-compact',height<242||w<155);
        if(joined())accessory.update(height);
        if(shelf)Object.assign(panel.style,{left:shelf.left+'px',top:shelf.top+'px',transform:'none'});
        else if(next)place(panel,1);
        else Object.assign(panel.style,{left:(beside?visibleRight-w-margin:visibleLeft+(visibleRight-visibleLeft-w)/2)+'px',top:(visibleBottom-margin-height)+'px',transform:'none'});
        if(paired)windows.arrangeSearches();
        if(contextStream.active&&passageSpot&&(g!==geom||wasHidden))contextStream.restore(passageSpot);
        contextStream.layout();
        if(contextStream.active)passageSpot=contextStream.snapshot();
        if(g!==geom||wasHidden)restoreRow();
      }else if(!tab.hidden&&!docked){
        // A collapsed search control is a paper tab, not a miniaturized
        // result list. Keep its touch/mouse target readable at every zoom.
        place(tab,1,true);
      }
      geom=g;wide=next;
    }
    function setMode(next,animate=true){
      if(next!=='browse')peers.cancel();
      if(next!=='browse')closeGroups();
      if(!panel.hidden)remember();
      const folding=next==='tucked'&&!panel.hidden&&q;
      const unfolding=next==='browse'&&resultTab.isConnected;
      const play=animate&&(folding||unfolding)?root.V25DeskMotion?.capture(folding?panel:resultTab):null;
      mode=next;
      layout();
      if(folding&&resultTab.isConnected)play?.(resultTab);
      if(unfolding&&!panel.hidden)play?.(panel);
      persist();
    }
    function open(edit=false){
      if(document.querySelector('dialog[open]'))return;
      if(note){input.focus({preventScroll:true});return;}
      if(mode==='off'){start=origin();edit=true;}
      else if(mount){
        // The old paper point can be off-screen after a zoom or pan. Every
        // explicit reopen (including Ctrl/⌘+K and the tucked tab) must offer
        // a visible field; dragging alone still moves the slip with the book.
        const c=camera(),hx=c.x+mount.bx*c.scale,hy=c.y+mount.by*c.scale;
        if(hx<0||hx>c.w||hy<0||hy>c.h)mount=null;
      }
      prepareIndex();
      scopeUI();interrupt();if(!onShelf())root.PaperImmersion?.hideChrome();setMode('browse');
      if(edit)input.focus({preventScroll:true});else if(contextStream.active||current>=0&&anchor?.i===current)landOnResult();else end.focus({preventScroll:true});
    }
    function tuck(){
      if(panel.hidden)return;
      // A directory visit borrowed this panel from a minimized result. Put
      // the same rows back without animating a directory into a result tab.
      const borrowed=!q&&previous?.onDesk;
      if(borrowed)resumeSaved();
      if(onShelf()&&!q){finish();return;}
      input.blur();setMode('tucked',!borrowed);stage.focus({preventScroll:true});
    }
    function chooseBook(){
      if(!q&&previous?.onDesk)tuck();else finish();
    }
    trigger.onclick=()=>{
      if(onShelf()&&!panel.hidden&&!input.value.trim()){finish();return;}
      const fresh=joined();
      if(fresh&&start){
        const parked=resultTab.isConnected;
        finish();
        if(parked&&previous)previous.onDesk=true;
      }
      open(fresh);
    };
    minimize.onclick=tuck;
    tab.onclick=()=>open();noteClose.onclick=()=>{if(note)closeNote(note.owner,true);};
    root.V25OverlayBack.register(panel,{
      layer:()=>note?.portal||document.querySelector('.compare-slip:not([hidden])')?48:31,
      active:()=>!panel.hidden,
      dismiss:()=>note?closeNote(note.owner,true,true):tuck()});
    $('vf-origin').onclick=()=>{if(start){tuck();restore(start);}};
    function discardPrevious(){
      previous?.personal?.stop?.();previous=null;resume.hidden=true;
    }
    function finish(){
      root.V25DeskMotion?.stop(panel);
      setMode('off');
      if(previous)previous.onDesk=false;
      // A queued store notification already invalidates a private list, even
      // if the reader closes it before the next animation frame.
      const stale=notesFrame&&(queryKind==='notes'||privateQuery);
      if(!note&&q&&!composing&&!stale&&input.value.trim()===q){
        // Keep just one in-memory result set. No text is written to storage.
        // Pending inactive counts belong to the original request, not resume.
        if(countTimer)completeCounts();
        else if(notesFrame)countNotes();
        discardPrevious();
        previous={owner:identity(),start,q,value:input.value,scope,queryKind,trails,trail:trail(),
          privateQuery,results,canonical,preview,byBook,personal,totals};
        personal=null;resume.hidden=false;
      }
      start=null;scope='all';trails={};input.value='';refresh(true,'locate');stage.focus({preventScroll:true});
    }
    function resumeSaved(focus=false){
      if(!previous||previous.owner!==identity()){discardPrevious();return;}
      if(note||composing||q)return;
      const saved=previous;previous=null;resume.hidden=true;
      // The empty entry has no active lookup. Don't cancel an already queued
      // note-store change; it belongs to this result set.
      input.blur();closeGroups();peers.cancel();
      ({start,q,scope,queryKind,trails,privateQuery,results,canonical,preview,byBook,personal}=saved);
      input.value=saved.value;addressChoice=saved.trail.addressChoice;anchor=null;
      for(const [kind,args] of Object.entries(saved.totals))count(kind,...args);
      syncActions();scopeUI();renderAddresses();syncAssist();layout();applyTrail(saved.trail);
      if(focus){
        const row=contextStream.active?contextStream.element(passageSpot?.index):list.children[anchor?.i??0];
        (row||end).focus({preventScroll:true});
      }
      persist();
    }
    resume.onclick=event=>resumeSaved(!event.detail);
    end.onclick=finish;
    root.V25PaperDock.onTap(stage,()=>{if(note)return;if(!panel.hidden){
      if(joined()&&accessory.dismissKeyboard?.())return;
      tuck();
    }});
    document.addEventListener('keydown',e=>{
      if((e.ctrlKey||e.metaKey)&&!keys.ime(e)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){e.preventDefault();open(true);}
    });
    scroll.addEventListener('scroll',()=>{
      if(panel.hidden)return;
      if(contextStream.active){passageSpot=contextStream.snapshot();clearTimeout(saveTimer);saveTimer=setTimeout(persist,100);return;}
      if(restoredBox&&boxKey()!==restoredBox){restoreRow();return;}
      const wideNow=note?stage.clientWidth>=640:wideLayout(stage.clientWidth,Math.min(stage.clientHeight,root.visualViewport?.height||stage.clientHeight));
      if(wide===wideNow&&Math.abs(scroll.scrollTop-restoredTop)>.5){remember();restoredTop=-1;clearTimeout(saveTimer);saveTimer=setTimeout(persist,100);}
    });
    function decorate(b,i){b.toggleAttribute('data-seen',seen.has(i));if(i===current)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');}
    function landOnResult(focus=true){
      if(contextStream.active){
        if(!panel.hidden&&focus)(contextStream.element(passagePick??located.order)||(addressBack.hidden?end:addressBack)).focus({preventScroll:true});
        return;
      }
      const b=list.children[current];if(!b||panel.hidden)return;
      restoreRow();
      if(b.offsetTop+b.offsetHeight<=scroll.scrollTop||b.offsetTop>=scroll.scrollTop+scroll.clientHeight){
        scroll.scrollTop=b.offsetTop;remember();
      }
      if(focus)b.focus({preventScroll:true});
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        b.animate([{backgroundColor:'#e7c894',boxShadow:'inset 3px 0 #906634'},{backgroundColor:'#dfcda84a',boxShadow:'inset 2px 0 #9b7447'}],{duration:650,easing:'ease-out'});
      }
    }
    function noteUI(){
      panel.toggleAttribute('data-note-search',!!note);
      if(noteLibrary&&accessory)input.placeholder=note?'输入经文坐标或搜索关键词':'坐标、关键词或笔记';
      if(note)field.append(forceKeyword);else locateButton.after(forceKeyword);
      if(note)forceKeyword.removeAttribute('aria-describedby');
      else forceKeyword.setAttribute('aria-describedby',badges.keyword.id);
      if(note)forceKeyword.removeAttribute('aria-pressed');
      panel.setAttribute('aria-label',note?'笔记经文检索笺':finderName);
      input.setAttribute('aria-label',note?'经文坐标或搜索关键词':finderName);
      noteClose.hidden=!note;
      panel.querySelector('.vf-foot').hidden=!!note;
    }
    function openNote(options){
      if(!options.owner?.isConnected||!options.anchor?.isConnected)return false;
      if(note)closeNote(note.owner);
      closeGroups();remember();
      const saved={mode,start,scope,mount,trails,trail:trail(),query:input.value,queryKind};
      const portal=options.owner.closest('#note-library');
      dockResult(false);
      if(portal)portal.append(panel);
      note={...options,saved,portal};mode='browse';scope='all';mount=null;trails={};
      noteUI();scopeUI();input.value=options.query;refresh(true,'keyword');
      if(input.value.trim())(list.firstElementChild||noteClose).focus({preventScroll:true});
      else input.focus({preventScroll:true});
      return true;
    }
    function closeNote(owner,focus=false,fromBack=false){
      if(!note||owner&&owner!==note.owner&&!owner.contains(note.owner))return false;
      const {anchor:entry,saved}=note;
      if(windows.preview.is('note-pick'))windows.preview.close('screen');
      // A minimized query may move the tab into the floating desk. Its
      // location must never decide where the borrowed picker is returned.
      if(note.portal)stage.parentElement.append(panel);
      closeGroups();note=null;noteUI();
      mode=fromBack&&saved.mode!=='off'?'tucked':saved.mode;
      start=saved.start;scope=saved.scope;mount=saved.mount;trails=saved.trails;input.value=saved.query;
      refresh(true,saved.queryKind);trails=saved.trails;applyTrail(saved.trail);scopeUI();layout();persist();
      if(focus&&entry.isConnected)entry.focus({preventScroll:true});
      return true;
    }
    function resumePreview(){
      if(contextStream.active&&passagePick!=null){
        if(!contextStream.element(passagePick))contextStream.restore({index:passagePick});
        if(previewResult(passagePick,false,true))return;
      }else if(current>=0&&previewResult(current,false))return;
      setMode('browse');
    }
    function previewResult(i,focus=true,inline=false){
      const neighbor=inline&&located&&scripture.index(located.code)?.rows[i];
      const r=inline?(note&&located?.order===i?located:neighbor):results[i],b=inline?contextStream.element(i):list.children[i];
      if(!r||!b)return;
      function markSeen(){
        if(inline)passagePick=i;
        else{const prev=current;current=i;seen.add(i);if(list.children[prev])decorate(list.children[prev],prev);decorate(b,i);}
      }
      if(focus){closeGroups();remember();input.blur();}
      const keywords=r.matched||results.terms;
      if(note){
        const session=note;
        markSeen();
        windows.openNotePick(r.locations||{code:r.code,ref:r.ref},{owner:session.owner,picker:session.picker,keywords,
          onClose(reason,refocus){
            if(note===session&&refocus&&reason!=='screen'&&b.isConnected)landOnResult();
          }});
        return;
      }
      const source=results,epoch=accountEpoch;
      const opened=windows.openSearch(r.locations||[{code:r.code,ref:r.ref}],{
        query:q,
        label:'搜索命中经文',ariaLabel:'搜索结果经文浮窗',keywords,focus,onBack:true,
        highlightRows:r.locations&&scripture.from(r.locations.filter(loc=>!loc.whole)),
        onClose:(reason,refocus)=>{
          if(epoch!==accountEpoch)return;
          if(reason==='pin'&&!windows.hasSearch()&&!note&&source===results&&!panel.hidden){
            setMode('tucked');return;
          }
          layout();
          if(refocus&&!panel.hidden&&b.isConnected)b.focus({preventScroll:true});
        },
        onJump:loc=>{
          if(epoch!==accountEpoch||!Number.isInteger(loc.page))return;
          const currentList=!note&&source===results&&!panel.hidden;
          if(currentList)setMode('read');
          navigate(loc.page,{bookCode:loc.code,ref:loc.ref,search:true,keywords});
          layout();
          if(currentList&&onShelf())landOnResult(false);
          stage.focus({preventScroll:true});persist();
        }
      });
      if(!opened)return;
      markSeen();
      mode='browse';layout();persist();return true;
    }
    function verseRow(row,current,address=located?.address){
      const el=document.createElement('span'),number=document.createElement('sup');
      el.className='vf-context__verse';el.dataset.ref=row.ref;el.tabIndex=0;el.setAttribute('role','button');
      el.setAttribute('aria-label','打开经文：'+row.name+' '+row.display);el.setAttribute('aria-description',row.text);
      const a=address;
      const intersects=a?.lo!=null&&(row.ch>a.ch||row.ch===a.ch&&row.hi>=a.lo)&&
        (row.ch<(a.endCh??a.ch)||row.ch===(a.endCh??a.ch)&&row.lo<=a.hi);
      el.toggleAttribute('data-current',current||!note&&intersects);
      number.className='compare-slip__ref';number.textContent=row.lo===row.hi?row.lo:row.lo+'–'+row.hi;
      number.setAttribute('aria-hidden','true');el.append(number,document.createTextNode(row.text));
      el.onclick=()=>previewResult(row.order,true,true);
      el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)el.click();}};
      return el;
    }
    function refreshNotes(focus=false){
      if(queryKind!=='notes'||note)return;
      remember();
      const old=results,t=trail();
      refresh(true);
      const remap=i=>old[i]?results.findIndex(r=>r.item.id===old[i].item.id):-1;
      t.current=remap(t.current);t.seen=t.seen.map(remap);
      if(t.anchor)t.anchor={...t.anchor,i:remap(t.anchor.i)};
      t.count=Math.max(t.count,t.current+1,(t.anchor?.i??-1)+1);
      applyTrail(t);
      if(focus&&t.current>=0&&!document.querySelector('dialog[open]'))landOnResult();
    }
    function watchNotes(query,within,countOnly=false){
      // A queued callback may outlive stop(), or the reader may return to
      // the same account. Only this subscription owns the active result set.
      let live=true;
      const epoch=accountEpoch,view=library?.findNotes(query,within,()=>{
        if(live&&epoch===accountEpoch)notesChanged();
      },countOnly);
      if(!view)return;
      return {...view,stop(){if(live){live=false;view.stop?.();}}};
    }
    function notesChanged(){
      if(previous?.queryKind==='notes'||previous?.privateQuery){discardPrevious();return;}
      if(!notesFrame)notesFrame=requestAnimationFrame(()=>{
        notesFrame=null;
        // A background sync can complete while the finder is closed. It
        // changes only the notes badge, not a cached public passage or list.
        if(previous&&previous.owner===identity()){
          previous.personal?.stop?.();
            previous.personal=watchNotes(previous.q,previous.scope,true);
          previous.totals.notes=[noteTotal(previous.personal)];
          return;
        }
        if(composing||!q||note)return;
        if(queryKind==='notes')refreshNotes();
        else countNotes();
      });
    }
    function openFound(i){
      const found=results[i];if(!found)return;
      closeGroups();input.blur();current=i;seen.add(i);remember();
      const epoch=accountEpoch,query=q,within=scope;
      if(!library.openFound(found,()=>{
        if(epoch===accountEpoch&&query===q&&within===scope&&!panel.hidden)refreshNotes(true);
      }))refreshNotes();
    }
    function resultButton(kind,rows,i){
      const r=rows[i],b=document.createElement('button'),hit=document.createElement('span'),
        ref=document.createElement('strong'),excerpt=document.createElement('span');
      b.type='button';b.dataset.i=i;ref.textContent=r.heading||(r.book+' '+(r.display||r.ref));
      if(kind==='locate'){
        b.className='vf-address-candidate';b.setAttribute('aria-label','定位到 '+ref.textContent);b.setAttribute('aria-description',r.text);
      }
      if(kind==='notes')library.paintSnippet(excerpt,r.item,r.terms);
      else words.paint(excerpt,r.text,r.matched||rows.terms);
      hit.className='vf-hit';hit.append(ref);if(kind!=='locate')hit.append('　');hit.append(excerpt);
      b.append(hit);return b;
    }
    function append(count=24){
      const from=list.children.length;
      for(let i=from;i<Math.min(results.length,from+count);i++){
        const b=resultButton(queryKind,results,i);
        decorate(b,i);b.onclick=()=>queryKind==='notes'?openFound(i):isAddressList()?chooseAddress(i):previewResult(i);list.append(b);
      }
      more.hidden=list.children.length>=results.length;
    }
    let warmTimer;
    const index=()=>lookup??=catalogue(root.BIBLE_SOURCE,(c,r)=>root.V25OriginalData.lookup(c,r),scripture);
    function prepareIndex(){
      clearTimeout(warmTimer);
      function slice(){
        if(panel.hidden||index().ready())return;
        lookup.warm();
        if(!lookup.ready())warmTimer=setTimeout(slice,4);
      }
      warmTimer=setTimeout(slice,0);
    }
    function find(raw,within='all',options){return index()(raw,within,options);}
    function locate(raw){
      return addresses.finder(raw,{pasted:true}).flatMap(candidate=>{
        const {anchors:[ref],partial,addressInput,span}=candidate,
          locations=addresses.locations(note&&span?span:ref),first=scripture.resolve(locations[0])[0];
        return first?[{...first,locations,heading:lookupLabel(first.name,candidate),partial,addressInput,address:ref}]:[];
      });
    }
    // Counts describe the queried collection, never the rendered page. The
    // keyword index can stop at 500: this is already beyond the 99+ ceiling.
    let totals={};
    function count(kind,total,truncated=false){
      totals[kind]=[total,truncated];
      const badge=badges[kind];
      badge.textContent=total===null?'—':total===undefined?'…':total>99?'99+':String(total);
      if(Number.isInteger(total)&&!truncated)badge.dataset.total=total;
      else delete badge.dataset.total;
    }
    function resetCounts(){
      clearTimeout(countTimer);countTimer=null;totals={};
      if(notesFrame)cancelAnimationFrame(notesFrame);
      notesFrame=null;personal?.stop?.();personal=null;
      for(const kind in badges)count(kind);
    }
    const noteTotal=p=>!p||p.login||p.unavailable?null:p.pending?undefined:p.count??p.rows.length;
    function showNoteCount(){count('notes',noteTotal(personal));}
    function countNotes(){
      personal?.stop?.();
      library??=noteLibrary?.();
      personal=watchNotes(q,scope,true);
      showNoteCount();
    }
    function updateCounts(candidates){
      if(!q||note)return;
      count('locate',(queryKind==='locate'?results:candidates||locate(q)).length);
      if(canonical)count('keyword',canonical.length,canonical.truncated);
      if(queryKind==='notes')showNoteCount();
      // Delay only the inactive scans; invalidate immediately on every edit,
      // IME composition, scope switch or account change.
      countTimer=setTimeout(completeCounts,150);
    }
    function completeCounts(){
      clearTimeout(countTimer);countTimer=null;
      if(composing||input.value.trim()!==q)return;
      if(!canonical){
        const hits=find(q,scope,{keywordsOnly:true});
        count('keyword',hits.length,hits.truncated);
      }
      if(queryKind!=='notes'&&noteLibrary)countNotes();
    }
    const isAddressList=()=>queryKind==='locate'&&results.length>0&&!located;
    order.onclick=()=>{
      if(!canonical||preview===canonical)return;
      const old=results;
      byBook=!byBook;results=byBook?canonical:preview;
      const index=i=>results.indexOf(old[i]);
      seen=new Set([...seen].map(index));current=index(current);anchor=null;
      renderAddresses();layout();scroll.scrollTop=0;persist();
    };
    function renderAddresses(){
      keys.reset();contextStream.clear();list.replaceChildren();scroll.scrollTop=0;
      passageSpot=null;restoredTop=-1;restoredBox='';
      located=queryKind==='locate'?(results[addressChoice]??(results.length===1&&!results[0].partial?results[0]:null)):null;
      passage.hidden=!located;list.hidden=!!located;
      addressBack.hidden=addressChoice==null;
      panel.toggleAttribute('data-address-list',isAddressList());
      ordering.hidden=canonical===preview;
      if(!ordering.hidden){
        ordering.firstChild.textContent=byBook?'按书卷顺序排列':'单字、叠字交错预览';
        order.textContent=byBook?'交错显示':'按卷序';
      }
      if(located){contextStream.start(scripture.index(located.code).rows,located.order);more.hidden=true;}
      else append();
      if(queryKind==='notes'){
        status.textContent='';
      }else if(queryKind==='keyword'&&q){
        const sound=results.bySound?(note?'原词未命中 · 同音匹配 ':'同音匹配 '):'';
        const count=results.truncated?(note?'仅显示前 ':'前 ')+limit+' 节':results.length+' 节';
        status.textContent=results.length?(note?sound+count:sound.trim()):'未找到经文';
      }else status.textContent=located?located.heading:note&&isAddressList()?results.length+' 个候选地址':'';
    }
    function chooseAddress(i){
      if(!isAddressList()||!results[i])return;
      addressChoice=i;passagePick=null;anchor=null;
      input.blur();renderAddresses();layout();landOnResult();persist();
    }
    addressBack.onclick=()=>{
      const i=addressChoice;if(i==null)return;
      addressChoice=null;passagePick=null;anchor=null;renderAddresses();layout();
      list.children[i]?.focus();persist();
    };
    function syncActions(){
      tools.toggleAttribute('data-query',!!input.value.trim());
      resume.hidden=!!note||!previous||!!input.value.trim();
      clear.hidden=!!note||!input.value;
      forceKeyword.hidden=!input.value.trim();
    }
    function syncAssist(){
      const idle=!q,empty=!!q&&!results.length,keywords=queryKind==='keyword';
      assist.hidden=!!note||!(idle||empty);
      const mine=queryKind==='notes';
      widenSearch.hidden=!empty||(!keywords&&(!mine||personal?.login))||scope==='all';
      if(assist.hidden){input.removeAttribute('aria-describedby');return;}
      paintAssist(assistCopy,queryKind,personal);
      input.setAttribute('aria-describedby',assistCopy.id);
    }
    function paintAssist(assistCopy,kind,personal){
      const idle=!q,mine=kind==='notes',keywords=kind==='keyword';
      assistCopy.textContent=idle?'如「约3 16」或「约3:16」，空格可代替冒号。也可输入词句搜经文。':
        mine?(personal?.login?'登录后可搜索自己的笔记。':personal?.pending?'正在读取笔记…':personal?.unavailable?'暂时无法读取笔记。':scope==='all'?'没找到笔记。试试笔记正文里的词，或关联的经文地址。':'当前范围没有笔记，可以扩到全书。'):
        keywords?(scope==='all'?'试试换个短词，或删掉几个字再搜。':'当前范围没有命中，可以扩到全书。'):
          '请输入书卷和章节，如「约3:16」。查找经文中的字词，请选「关键词」。';
    }
    function refresh(force=false,nextKind=queryKind){
      peers.cancel();
      const cached=peekHits;peekHits=null;
      syncActions();
      const next=input.value.trim();
      if(next&&!note&&previous)discardPrevious();
      let candidates;
      if(nextKind==='auto'&&next&&queryKind==='notes')nextKind='notes';
      if(nextKind==='auto'){
        candidates=next?locate(next):[];
        // A partial or invalid coordinate is not a failed full-text search.
        // Never choose a book on behalf of the reader.
        const addressLike=/\d\s*[:：]|\d\s*[章节篇]/u.test(next.normalize('NFKC'));
        nextKind=!next||candidates.length||addressLike?'locate':'keyword';
      }
      if(next===q&&queryKind===nextKind&&!force)return;
      if(q!==next||(note&&queryKind!==nextKind))trails={};
      if(!note)privateQuery=!!next&&(privateQuery||nextKind==='notes'&&q!==next);
      if(!next&&!note){scope='all';byBook=false;}
      q=next;queryKind=nextKind;current=-1;seen.clear();anchor=null;passagePick=null;addressChoice=null;
      resetCounts();canonical=preview=null;
      if(!q)results=[];
      else if(queryKind==='notes'){
        library??=noteLibrary?.();
        personal=watchNotes(q,scope);
        results=personal?.rows||[];
      }else if(queryKind==='keyword'){
        canonical=cached?.query===q&&cached.scope===scope?cached.rows:find(q,scope,{keywordsOnly:true});
        preview=note?canonical:singleHanPreview(canonical);
        results=byBook?canonical:preview;
      }else results=candidates||locate(q);
      scopeUI();renderAddresses();
      updateCounts(candidates);syncAssist();
      layout();persist();
    }
    let composing=false;
    const locateInput=()=>{closeGroups();refresh(false,note?'locate':'auto');};
    // Scope trails and the address trail belong to this exact input only.
    // Switching faces is not navigation, and should not close the keyboard.
    let peekHits;
    const kinds=noteLibrary?['locate','keyword','notes']:['locate','keyword'];
    // A neighbour is never selected speculatively: no IME change, cursor,
    // live subscription, seen marker, history entry or session write.
    function peek(i){
      const kind=kinds[i],saved=trails[slot(kind)],node=scroll.cloneNode(false);
      let rows,owner;
      if(kind==='notes'){
        library??=noteLibrary();
        owner=library.findNotes(q,scope,()=>{});
        owner.stop?.();rows=owner.rows;
      }else if(kind==='keyword'){
        // Don't synchronously index all 66 books in a pointer event. On a
        // very early drag show the destination, never a false zero count.
        if(!index().ready()){
          const cue=assist.cloneNode(false);cue.hidden=false;
          cue.textContent='关键词 · '+q;node.append(cue);return {node};
        }
        const hits=find(q,scope,{keywordsOnly:true}),sample=singleHanPreview(hits);
        peekHits={query:q,scope,rows:hits};
        rows=(saved?.byBook??byBook)?hits:sample;
        if(sample!==hits){
          const line=ordering.cloneNode(true);line.hidden=false;
          line.firstChild.textContent=rows===hits?'按书卷顺序排列':'单字、叠字交错预览';
          line.lastChild.textContent=rows===hits?'交错显示':'按卷序';node.append(line);
        }
      }else rows=locate(q);
      const address=kind==='locate'&&(rows[saved?.addressChoice]||(rows.length===1&&!rows[0].partial&&rows[0]));
      if(address){
        const host=passage.cloneNode(false);host.hidden=false;node.append(host);
        const stream=root.V25AddressStream.create({viewport:node,host,renderVerse:(r,on)=>verseRow(r,on,address.address)});
        stream.start(scripture.index(address.code).rows,address.order);
        return {node,layout(){stream.restore(saved?.passage);stream.layout();}};
      }
      if(!rows.length){
        const hint=assist.cloneNode(false);hint.hidden=false;paintAssist(hint,kind,owner);node.append(hint);
      }else{
        const body=list.cloneNode(false);body.hidden=false;node.append(body);
        // An anchored current result can be at the bottom of the viewport.
        // Leave a full screen above it and don't reveal an unloaded batch.
        const first=Math.max(0,(saved?.anchor?.i||0)-16);
        const end=Math.min(first+40,Math.max(24,saved?.count||0),rows.length);
        for(let j=first;j<end;j++){
          const b=resultButton(kind,rows,j);
          b.toggleAttribute('data-seen',!!saved?.seen?.includes(j));
          if(saved?.current===j)b.setAttribute('aria-current','true');
          body.append(b);
        }
        if(end<rows.length){const button=more.cloneNode(true);button.hidden=false;node.append(button);}
        return {node,layout(){
          const row=body.children[saved?.anchor?.i-first];
          if(row)node.scrollTop=row.offsetTop-saved.anchor.dy;
        }};
      }
      return {node};
    }
    const peers=root.V25PeerMotion.bind({
      host:panel,surface:()=>scroll,index:()=>kinds.indexOf(queryKind),count:()=>kinds.length,
      accept:target=>!note&&!composing&&!modes.hidden&&$('vf-groups').hidden&&
        (scroll.contains(target)||modes.contains(target)||target===controls||target===status||
          target===panel&&scroll.hasAttribute('data-peer-motion')),
      preview:peek,choose(i){
        remember();trails[slot()]=trail();
        refresh(false,kinds[i]);applyTrail(trails[slot()]);persist();
      }
    });
    input.addEventListener('compositionstart',peers.cancel);
    function chooseKind(next){
      if(note||composing||!input.value.trim())return;
      closeGroups();peers.go(kinds.indexOf(next));
    }
    modes.onmousedown=e=>{if(document.activeElement===input)e.preventDefault();};
    locateButton.onclick=()=>chooseKind('locate');
    notesButton.onclick=()=>chooseKind('notes');
    root.addEventListener('paper-note-scope-changed',()=>{
      accountEpoch++;
      discardPrevious();windows.closeSearches();
      peers.cancel(); // Dismiss a neighbouring preview owned by the previous account.
      // Never carry snippets, a suspended private query or its cursor from
      // one account into another, including the Android guest profile.
      if(note){
        if(note.saved.queryKind==='notes'||privateQuery)Object.assign(note.saved,{query:'',queryKind:'locate',trails:{},trail:null,scope:'all'});
        else note.saved.trails=publicTrails(note.saved.trails);
        privateQuery=false;
      }else if(queryKind==='notes'||privateQuery){
        input.value='';refresh(true,'locate');
      }else if(q){
        trails=publicTrails(trails);
        resetCounts();
        if(!composing)updateCounts();
      }
    });
    // Keep the editing focus when a pointer uses the in-field clear button.
    clear.onmousedown=e=>{if(document.activeElement===input)e.preventDefault();};
    clear.onclick=()=>{
      if(note)return;
      discardPrevious();
      input.value='';locateInput();input.focus({preventScroll:true});
    };
    input.addEventListener('compositionstart',()=>{composing=true;resetCounts();});
    input.addEventListener('input',e=>{if(!composing&&!e.isComposing)locateInput();else syncActions();});
    input.addEventListener('compositionend',()=>{composing=false;closeGroups();refresh(true,note?'locate':'auto');});
    function searchKeywords(){
      if(composing||!input.value.trim())return;
      if(note){closeGroups();refresh(false,'keyword');}
      else chooseKind('keyword');
      (list.firstElementChild||(note?noteClose:widenSearch.hidden?input:widenSearch)).focus({preventScroll:true});
    }
    // An explicit keyword search bypasses both a resolved address and a highlighted candidate.
    forceKeyword.onclick=()=>note?searchKeywords():chooseKind('keyword');
    const keys=root.V25AddressStream.bindInput({
      input,form:$('vf-form'),list,viewport:scroll,status,composing:()=>composing,
      candidates:()=>isAddressList()?results:[],heading:r=>r.heading,more:append,choose:chooseAddress,
      enter(){
        if(queryKind==='notes'){list.firstElementChild?.focus({preventScroll:true});return;}
        if(queryKind==='locate'&&(note?results.some(r=>r.addressInput):results.length)){
          if(located){input.blur();landOnResult();}
          return;
        }
        searchKeywords();
      }
    });
    more.onclick=()=>{
      // Commit the new list geometry in this tap. Otherwise an immediate
      // scroll before ResizeObserver can restore the old bottom row instead.
      remember();append();restoreRow();persist();
    };
    // Browsing is intentional even if a previous result is still marked.
    panel.addEventListener('pointerdown',()=>{if(mode==='read')setMode('browse');});
    panel.addEventListener('wheel',()=>{if(mode==='read')setMode('browse');},{passive:true});
    panel.addEventListener('touchmove',()=>{if(mode==='read')setMode('browse');},{passive:true});
    input.addEventListener('focus',()=>{if(mode==='read')setMode('browse');});
    root.visualViewport?.addEventListener('resize',layout);
    root.visualViewport?.addEventListener('scroll',layout,{passive:true});
    coarse.addEventListener?.('change',layout);
    root.addEventListener('pagehide',()=>{remember();persist();});
    accessory=attachAccessory?.({panel,input,trigger,toolLabel,stage,layout,finish,chooseBook});
    if(noteLibrary&&accessory)input.placeholder='坐标、关键词或笔记';
    let stored;try{stored=JSON.parse(sessionStorage.getItem(key));}catch{}
    refresh(true);
    if(stored?.start&&['browse','preview','read','tucked'].includes(stored.mode)){
      start=stored.start;scope=root.V25BookFilter.valid(stored.scope)?stored.scope:'all';input.value=stored.q;
      refresh(true,stored.queryKind==='locate'?'locate':'keyword');trails=publicTrails(stored.trails);applyTrail(stored);
      // Older sessions hid the finder and stored one active preview.
      mode=stored.mode==='preview'?'browse':stored.mode;scopeUI();layout();persist();
      if(stored.mode==='preview')resumePreview();
    }
    return {layout,openNote,closeNote};
  };
})(typeof window!=='undefined'?window:globalThis);
