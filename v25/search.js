/* V25: a local verse finder. No query is sent to a server. */
(function(root){
  'use strict';
  const words=typeof module==='object'&&module.exports?require('./words.js'):root.V25Words,norm=words.key,limit=500;
  const {groups,matches}=typeof module==='object'&&module.exports?require('./book-filter.js'):root.V25BookFilter;
  // Match a single character outside any run of that character. A verse
  // with both forms is a single result, eligible for the non-run sample.
  function hasNonRepeated(key,term){
    const width=term.length;
    for(let i=key.indexOf(term);i>=0;i=key.indexOf(term,i+width)){
      if((i<width||!key.startsWith(term,i-width))&&!key.startsWith(term,i+width))return true;
    }
    return false;
  }
  function singleHanPreview(rows){
    if(rows.bySound||rows.terms?.length!==1||!/^\p{Script=Han}$/u.test(rows.terms[0]))return rows;
    const single=r=>hasNonRepeated(r.key,rows.terms[0]);
    // Only intervene if at least 90% of the first rendered batch is
    // repeated-only. Keep the exact scope, cap, hits and highlight terms.
    const batch=rows.slice(0,24);
    if(batch.filter(single).length*10>batch.length||!rows.some(single))return rows;
    const preview=Object.assign([],rows);
    // Three pairs at most. Each pick is the next canonical match of that
    // kind. Unpicked verses retain their original relative order.
    for(let slot=0;slot<6;slot++){
      const next=preview.findIndex((row,i)=>i>=slot&&single(row)===(slot%2===0));
      if(next<0)break;
      if(next!==slot)preview.splice(slot,0,preview.splice(next,1)[0]);
    }
    return preview;
  }
  function catalogue(source,lookup,scripture){
    const rows=[],byBook=new Map();
    for(const b of source.books){
      for(const alias of [b.code,b.short,b.name])byBook.set(norm(alias),b.code);
      if(scripture){
        for(const r of scripture.index(b.code).rows)rows.push({book:b.name,code:b.code,ref:r.ref,page:r.page,text:r.text,key:norm(r.text),display:r.display});
        continue;
      }
      for(const ch of b.chapters)for(const [n,text] of ch.verses){
        const ref=ch.chapter+':'+n,page=lookup(b.code,ref);
        if(!Number.isInteger(page)||typeof text!=='string')continue;
        rows.push({book:b.name,code:b.code,ref,page,text,key:norm(text)});
      }
    }
    return (raw,scope="all",{keywordsOnly=false}={})=>{
      const q=norm(raw);
      if(!q)return [];
      const addr=!keywordsOnly&&/^(.+?)(\d+)(?:章|:)(\d+)节?$/.exec(q);
      const book=addr&&byBook.get(addr[1]),ref=book&&(+addr[2]+':'+(+addr[3]));
      const target=book&&(scripture?.resolve({code:book,ref})[0]?.ref||ref);
      const result=[],need=book?[]:words.terms(raw),allowed=Array.isArray(scope)?new Set(scope):null;
      function collect(bySound){
        for(const r of rows){
          if(allowed?!allowed.has(r.code):!matches(scope,r.code))continue;
          let matched;
          if(bySound){
            matched=bySound(r.key);if(!matched)continue;
          }else if(book?r.code!==book||r.ref!==target:!words.ordered(r.key,need))continue;
          if(result.length===limit){result.truncated=true;break;}
          result.push(matched?{...r,matched}:r);
        }
      }
      collect();
      // Preserve the exact corpus result set whenever possible. A fallback
      // has per-verse spellings for the list, preview and printed highlights.
      if(!book&&!result.length){
        const match=words.soundMatcher(need);
        if(match)collect(match);
        if(result.length)result.bySound=true;
      }
      result.terms=need;return result;
    };
  }
  if(typeof module==='object'&&module.exports){module.exports={catalogue,groups,hasNonRepeated,singleHanPreview};return;}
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
    const modes=$('vf-mode'),locateButton=$('vf-locate'),also=document.createElement('small');
    const label=document.createElement('span');label.textContent='关键词';
    also.id='vf-also';also.hidden=true;
    forceKeyword.append(label,also);
    modes.append(forceKeyword);
    const notesButton=document.createElement('button');
    notesButton.id='vf-notes';notesButton.type='button';
    notesButton.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v14l-4 4H5zM14 21v-5h5M9 8h6M9 12h5"/></svg>笔记';
    notesButton.title='搜索我的笔记正文和关联经文';
    if(noteLibrary)modes.append(notesButton);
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
    document.querySelector('.rh-rail').prepend(trigger);
    for(const el of [trigger,tab])el.setAttribute('aria-controls',panel.id);
    const {create,lookupLabel}=root.V25NoteRefs;
    const addresses=create({...citationLinks,scripture});
    let mode='off',start=null,lookup,results=[],seen=new Set(),current=-1,anchor=null,q='',queryKind='locate',saveTimer,geom='',wide=false;
    let located=null,addressChoice=null;
    let scope='all',trails={},note=null,passagePick=null;
    const contextStream=root.V25AddressStream.create({viewport:scroll,host:passage,renderVerse:verseRow});
    const {set:setScope,close:closeGroups}=root.V25BookFilter.mount({
      bar:scopes,panel:$('vf-groups'),parent:panel,onChange:switchScope,
      keepEditing:()=>!note&&panel.hasAttribute('data-docked')&&document.activeElement===input,
      onToggle(open){
        if(open)remember();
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
    const slot=()=>queryKind==='locate'?'address':queryKind==='notes'?'notes:'+scope:scope;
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
        if(Number.isInteger(t.passagePick))passagePick=t.passagePick;
        else if(t.current===0)passagePick=located.order; // Previously an exact address was the first list row.
        return;
      }
      current=results[t.current]?t.current:-1;seen=new Set((t.seen||[]).filter(i=>results[i]));append(Math.max(0,t.count-list.children.length));Array.from(list.children).forEach(decorate);
      anchor=results[t.anchor?.i]?t.anchor:null;restoreRow();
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
    function remember(i){
      if(contextStream.active){contextStream.snapshot();return;}
      if(mode==='preview'||panel.hidden||scroll.hidden||!list.children.length)return;
      const top=scroll.scrollTop,bottom=top+scroll.clientHeight,rows=list.children;
      let r=rows[i??current];
      if(!r||r.offsetTop<top||r.offsetTop>=bottom){
        let lo=0,hi=rows.length-1;while(lo<hi){const m=(lo+hi)>>1;if(rows[m].offsetTop+rows[m].offsetHeight<=top)lo=m+1;else hi=m;}r=rows[lo];
      }
      anchor={i:+r.dataset.i,dy:r.offsetTop-top};
    }
    let restoredTop=-1,restoredBox="";
    const boxKey=()=>[scroll.clientWidth,scroll.clientHeight,list.offsetHeight].join("/");
    function restoreRow(){const r=list.children[anchor?.i];if(!contextStream.active&&r&&mode!=='preview'&&!panel.hidden&&!scroll.hidden){scroll.scrollTop=r.offsetTop-anchor.dy;restoredTop=scroll.scrollTop;restoredBox=boxKey();}}
    new ResizeObserver(()=>{if(!panel.hidden)restoreRow();}).observe(list);
    function persist(){
      clearTimeout(saveTimer);
      if(note)return;
      try{if(mode==='off'||queryKind==='notes')sessionStorage.removeItem(key);else sessionStorage.setItem(key,JSON.stringify({
        mode,start,q,queryKind,scope,trails,...trail()}));}catch{}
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
      const g=[next,w,height].join(':');
      if(!contextStream.active&&!anchor&&!panel.hidden)remember();
      const wasHidden=panel.hidden;
      panel.hidden=!show;tab.hidden=mode==='off'||mode==='preview'||show;panel.dataset.layout=next?'wide':'narrow';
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
        else Object.assign(panel.style,{left:(visibleLeft+(visibleRight-visibleLeft-w)/2)+'px',top:(visibleBottom-margin-height)+'px',transform:'none'});
        contextStream.layout();
        if(g!==geom||wasHidden)restoreRow();
      }else if(!tab.hidden){
        // A collapsed search control is a paper tab, not a miniaturized
        // result list. Keep its touch/mouse target readable at every zoom.
        place(tab,1,true);
      }
      geom=g;wide=next;
    }
    function setMode(next){
      if(next!=='browse')closeGroups();
      if(!panel.hidden)remember();
      mode=next;
      if(next!=='preview'&&windows.preview.is('search'))windows.preview.close('screen');
      layout();persist();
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
      scopeUI();interrupt();if(!onShelf())root.PaperImmersion?.hideChrome();setMode('browse');
      if(edit)input.focus({preventScroll:true});else if(contextStream.active||current>=0&&anchor?.i===current)landOnResult();else end.focus({preventScroll:true});
    }
    function tuck(){
      if(panel.hidden)return;
      if(onShelf()&&!q){finish();return;}
      input.blur();setMode('tucked');stage.focus({preventScroll:true});
    }
    trigger.onclick=()=>{
      if(onShelf()&&!panel.hidden&&!input.value.trim()){finish();return;}
      const fresh=joined();if(fresh&&start)finish();open(fresh);
    };
    tab.onclick=()=>open();noteClose.onclick=()=>{if(note)closeNote(note.owner,true);};
    root.V25OverlayBack.register(panel,{
      layer:()=>note?.portal||document.querySelector('.compare-slip:not([hidden])')?48:31,
      // A verse preview hides the ordinary finder, but closing the verse
      // reveals that same finder as the next layer.
      active:()=>!panel.hidden||mode==='preview'&&windows.preview.is('search'),
      dismiss:()=>note?closeNote(note.owner,true,true):tuck()});
    $('vf-origin').onclick=()=>{if(start){tuck();restore(start);}};
    function finish(){setMode('off');start=null;scope='all';trails={};scopeUI();input.value='';refresh(true,'locate');stage.focus({preventScroll:true});}
    end.onclick=finish;
    root.V25PaperDock.onTap(stage,()=>{if(note)return;if(mode==='preview')backToResults();else if(!panel.hidden){
      if(joined()&&accessory.dismissKeyboard?.())return;
      tuck();
    }});
    document.addEventListener('keydown',e=>{
      if((e.ctrlKey||e.metaKey)&&!keys.ime(e)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){e.preventDefault();open(true);}
    });
    scroll.addEventListener('scroll',()=>{
      if(panel.hidden)return;
      if(contextStream.active){clearTimeout(saveTimer);saveTimer=setTimeout(persist,100);return;}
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
        scroll.scrollTop=b.offsetTop;remember(current);
      }
      if(focus)b.focus({preventScroll:true});
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        b.animate([{backgroundColor:'#e7c894',boxShadow:'inset 3px 0 #906634'},{backgroundColor:'#dfcda84a',boxShadow:'inset 2px 0 #9b7447'}],{duration:650,easing:'ease-out'});
      }
    }
    function backToResults(){setMode('browse');landOnResult();persist();}
    function noteUI(){
      panel.toggleAttribute('data-note-search',!!note);
      if(noteLibrary&&accessory)input.placeholder=note?'输入经文坐标或搜索关键词':'经文坐标、关键词或笔记';
      if(note)field.append(forceKeyword);else locateButton.after(forceKeyword);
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
      if(windows.preview.is('search'))windows.preview.close('screen');
      const portal=options.owner.closest('#note-library');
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
      if(note.portal)tab.before(panel);
      closeGroups();note=null;noteUI();
      mode=fromBack&&saved.mode!=='off'?'tucked':saved.mode==='preview'?'browse':saved.mode;
      start=saved.start;scope=saved.scope;mount=saved.mount;trails=saved.trails;input.value=saved.query;
      refresh(true,saved.queryKind);trails=saved.trails;applyTrail(saved.trail);scopeUI();layout();persist();
      if(!fromBack&&saved.mode==='preview'&&(current>=0||passagePick!=null)&&focus)resumePreview();
      else if(focus&&entry.isConnected)entry.focus({preventScroll:true});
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
      if(inline)passagePick=i;
      else{const prev=current;current=i;seen.add(i);if(list.children[prev])decorate(list.children[prev],prev);decorate(b,i);}
      if(focus){closeGroups();input.blur();remember(i);}
      const keywords=r.matched||results.terms;
      if(note){
        const session=note;
        windows.openNotePick(r.locations||{code:r.code,ref:r.ref},{owner:session.owner,picker:session.picker,keywords,
          onClose(reason,refocus){
            if(note===session&&refocus&&reason!=='screen'&&b.isConnected)landOnResult();
          }});
        return;
      }
      const opened=windows.openPreview(r.locations||[{code:r.code,ref:r.ref}],{
        kind:'search',label:'搜索命中经文',ariaLabel:'搜索结果经文浮窗',keywords,focus,onBack:true,
        highlightRows:r.locations&&scripture.from(r.locations.filter(loc=>!loc.whole)),
        onClose:reason=>{
          if(mode!=='preview'||reason==='screen')return;
          if(reason==='back'||reason==='dismiss')backToResults();
          else setMode(reason==='pin'?'tucked':'browse');
        },
        onJump:loc=>{
          if(!Number.isInteger(loc.page))return;
          setMode('read');navigate(loc.page,{bookCode:loc.code,ref:loc.ref,search:true,keywords});
          layout();if(wide)landOnResult(false);stage.focus({preventScroll:true});persist();
        }
      });
      if(!opened)return;
      mode='preview';layout();persist();return true;
    }
    function verseRow(row,current){
      const el=document.createElement('span'),number=document.createElement('sup');
      el.className='vf-context__verse';el.dataset.ref=row.ref;el.tabIndex=0;el.setAttribute('role','button');
      el.setAttribute('aria-label','打开经文：'+row.name+' '+row.display);el.setAttribute('aria-description',row.text);
      const a=located?.address;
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
    function notesChanged(){
      if(!notesFrame)notesFrame=requestAnimationFrame(()=>{notesFrame=null;refreshNotes();});
    }
    function openFound(i){
      const found=results[i];if(!found)return;
      closeGroups();input.blur();current=i;seen.add(i);remember(i);
      if(!library.openFound(found,()=>refreshNotes(true)))refreshNotes();
    }
    function append(count=24){
      const from=list.children.length;
      for(let i=from;i<Math.min(results.length,from+count);i++){
        const r=results[i],b=document.createElement('button'),hit=document.createElement('span'),
          ref=document.createElement('strong'),excerpt=document.createElement('span');
        b.type='button';b.dataset.i=i;ref.textContent=r.heading||(r.book+' '+(r.display||r.ref));
        if(queryKind==='locate'){
          b.className='vf-address-candidate';b.setAttribute('aria-label','定位到 '+ref.textContent);b.setAttribute('aria-description',r.text);
        }
        if(queryKind==='notes')library.paintSnippet(excerpt,r.item,r.terms);
        else words.paint(excerpt,r.text,r.matched||results.terms);
        hit.className='vf-hit';hit.append(ref);if(!b.classList.contains('vf-address-candidate'))hit.append('　');hit.append(excerpt);
        b.append(hit);decorate(b,i);b.onclick=()=>queryKind==='notes'?openFound(i):isAddressList()?chooseAddress(i):previewResult(i);list.append(b);
      }
      more.hidden=list.children.length>=results.length;
    }
    function find(raw,within='all',options){
      if(!lookup)lookup=catalogue(root.BIBLE_SOURCE,(c,r)=>root.V25OriginalData.lookup(c,r),scripture);
      return lookup(raw,within,options);
    }
    function locate(raw){
      return addresses.finder(raw,{pasted:true}).flatMap(candidate=>{
        const {anchors:[ref],partial,addressInput,span}=candidate,
          locations=addresses.locations(note&&span?span:ref),first=scripture.resolve(locations[0])[0];
        return first?[{...first,locations,heading:lookupLabel(first.name,candidate),partial,addressInput,address:ref}]:[];
      });
    }
    // A name like 约翰 is a valid location AND a person in the text.
    // Wait for a pause, never count a phonetic substitute as a literal name.
    function hintKeywords(){
      clearTimeout(countTimer);also.hidden=true;forceKeyword.removeAttribute('aria-describedby');
      if(note||queryKind!=='locate'||!results.length||!/^[\u3400-\u9fff]{1,8}$/u.test(q))return;
      countTimer=setTimeout(()=>{
        if(composing||input.value.trim()!==q)return;
        const hits=find(q,scope,{keywordsOnly:true});
        if(!hits.length||hits.bySound)return;
        also.textContent=hits.truncated?limit+'+ 节':hits.length+' 节';
        also.title=scopes.querySelector('[data-scope=books] span').textContent;
        also.hidden=false;forceKeyword.setAttribute('aria-describedby',also.id);
      },220);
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
        status.textContent=personal?.login?'':results.length+' 篇';
      }else if(queryKind==='keyword'&&q){
        const sound=results.bySound?(note?'原词未命中 · 同音匹配 ':'同音匹配 '):'';
        const count=results.truncated?(note?'仅显示前 ':'前 ')+limit+' 节':results.length+' 节';
        status.textContent=results.length?sound+count:'未找到经文';
      }else status.textContent=located?located.heading:isAddressList()?results.length+' 个候选地址':'';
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
      clear.hidden=!!note||!input.value;
      forceKeyword.hidden=!input.value.trim();
    }
    function syncAssist(){
      const idle=!q,empty=!!q&&!results.length,keywords=queryKind==='keyword';
      assist.hidden=!!note||!(idle||empty);
      const mine=queryKind==='notes';
      widenSearch.hidden=!empty||(!keywords&&(!mine||personal?.login))||scope==='all';
      if(assist.hidden){input.removeAttribute('aria-describedby');return;}
      assistCopy.textContent=idle?'如「约3 16」或「约3:16」，空格可代替冒号。也可输入词句搜经文。':
        mine?(personal?.login?'登录后可搜索自己的笔记。':scope==='all'?'没找到笔记。试试笔记正文里的词，或关联的经文地址。':'当前范围没有笔记，可以扩到全书。'):
        keywords?(scope==='all'?'试试换个短词，或删掉几个字再搜。':'当前范围没有命中，可以扩到全书。'):
          '请输入书卷和章节，如「约3:16」。查找经文中的字词，请选「关键词」。';
      input.setAttribute('aria-describedby',assistCopy.id);
    }
    function refresh(force=false,nextKind=queryKind){
      syncActions();
      const next=input.value.trim();
      let candidates;
      if(nextKind==='auto'&&next&&queryKind==='notes')nextKind='notes';
      if(nextKind==='auto'){
        candidates=next?locate(next):[];
        // A partial or invalid coordinate is not a failed full-text search.
        // Never choose a book on behalf of the reader.
        const addressLike=/\d\s*[:：]|\d\s*[章节篇]/u.test(next.normalize('NFKC'));
        nextKind=!next||candidates.length||addressLike?'locate':'keyword';
      }
      if(next===q&&queryKind===nextKind&&!force){
        if(also.hidden)hintKeywords();
        return;
      }
      if(q!==next||(note&&queryKind!==nextKind))trails={};
      if(!next&&!note){scope='all';byBook=false;}
      q=next;queryKind=nextKind;current=-1;seen.clear();anchor=null;passagePick=null;addressChoice=null;
      personal?.stop?.();personal=null;canonical=preview=null;
      if(!q)results=[];
      else if(queryKind==='notes'){
        library??=noteLibrary?.();
        personal=library?.findNotes(q,scope,notesChanged);
        results=personal?.rows||[];
      }else if(queryKind==='keyword'){
        canonical=find(q,scope,{keywordsOnly:true});
        preview=note?canonical:singleHanPreview(canonical);
        results=byBook?canonical:preview;
      }else results=candidates||locate(q);
      scopeUI();renderAddresses();
      hintKeywords();syncAssist();
      layout();persist();
    }
    let composing=false;
    const locateInput=()=>{closeGroups();refresh(false,note?'locate':'auto');};
    // Scope trails and the address trail belong to this exact input only.
    // Switching faces is not navigation, and should not close the keyboard.
    function chooseKind(next){
      if(note||composing||!input.value.trim())return;
      closeGroups();
      if(queryKind===next)return;
      remember();trails[slot()]=trail();
      refresh(false,next);applyTrail(trails[slot()]);persist();
    }
    modes.onmousedown=e=>{if(document.activeElement===input)e.preventDefault();};
    locateButton.onclick=()=>chooseKind('locate');
    notesButton.onclick=()=>chooseKind('notes');
    root.addEventListener('paper-note-scope-changed',()=>{
      // Never carry snippets, a suspended private query or its cursor from
      // one account into another, including the Android guest profile.
      if(note?.saved.queryKind==='notes')Object.assign(note.saved,{query:'',queryKind:'locate',trails:{},trail:null,scope:'all'});
      if(queryKind==='notes'){
        input.value='';refresh(true,'locate');
      }
    });
    // Keep the editing focus when a pointer uses the in-field clear button.
    clear.onmousedown=e=>{if(document.activeElement===input)e.preventDefault();};
    clear.onclick=()=>{
      if(note)return;
      input.value='';locateInput();input.focus({preventScroll:true});
    };
    input.addEventListener('compositionstart',()=>{composing=true;clearTimeout(countTimer);});
    input.addEventListener('input',e=>{if(!composing&&!e.isComposing)locateInput();else syncActions();});
    input.addEventListener('compositionend',()=>{composing=false;locateInput();});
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
    accessory=attachAccessory?.({panel,input,trigger,toolLabel,stage,layout,finish});
    if(noteLibrary&&accessory)input.placeholder='经文坐标、关键词或笔记';
    let stored;try{stored=JSON.parse(sessionStorage.getItem(key));}catch{}
    refresh(true);
    if(stored?.start&&['browse','preview','read','tucked'].includes(stored.mode)){
      start=stored.start;scope=root.V25BookFilter.valid(stored.scope)?stored.scope:'all';input.value=stored.q;
      refresh(true,stored.queryKind==='locate'?'locate':'keyword');trails=stored.trails||{};applyTrail(stored);mode=stored.mode;scopeUI();layout();persist();
      if(mode==='preview')resumePreview();
    }
    return {layout,openNote,closeNote};
  };
})(typeof window!=='undefined'?window:globalThis);
