/* One close request, one visible unpinned layer. */
(() => {
  'use strict';
  const win=window,doc=win.document,h=win.history;
  const native=win.PAPER_ANDROID===true;
  const key='paperV25OverlayBack',legacy='paperV25NoteBack',entries=new Set(),dialogOrder=new WeakMap();
  const readDepth=()=>{
    try{
      const state=h.state;
      return Number.isSafeInteger(state?.[key])&&state[key]>0?state[key]:state?.[legacy]===true?1:0;
    }catch{return 0;}
  };
  let sequence=0,watcher=null,queued=false,depth=readDepth(),cleanup=null,gesture=0,needsGesture=false,dormant=false;

  function stack(){
    const dialogs=[...doc.querySelectorAll('dialog[open]')].sort((a,b)=>(dialogOrder.get(a)||0)-(dialogOrder.get(b)||0));
    const layers=dialogs.map((dialog,i)=>({scope:i+1,level:-1,dialog,dismiss(){
      if(dialog.requestClose)dialog.requestClose();else dialog.close();
    }}));
    for(const entry of entries){
      const {el,layer,active,dismiss,order}=entry;
      if(!el.isConnected||!active())continue;
      const parent=entry.parent&&[...entries].find(e=>e.el===entry.parent);
      if(entry.parent&&(!parent||!parent.active()))continue;
      const owner=parent||entry,priority=owner.layer;
      layers.push({scope:dialogs.findLastIndex(d=>d.contains(el))+1,
        level:typeof priority==='function'?priority():priority,order:owner.order?.()||0,
        inside:parent?layer:0,dismiss});
    }
    return layers.sort((a,b)=>a.scope-b.scope||a.level-b.level||(a.order||0)-(b.order||0)||(a.inside||0)-(b.inside||0));
  }
  function dismiss(item){if(!item)return false;item.dismiss();schedule();return true;}
  win.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.keyCode===229)return;
    const item=stack().at(-1);if(!item)return;
    e.preventDefault();e.stopImmediatePropagation();
    if(!e.repeat)dismiss(item);
  },true);

  // A same-document history.go from the dialog observer can cancel a
  // pending profile reload. On cancellation the next real gesture (or a
  // pageshow after navigation) re-arms the history guard, never a timer.
  let leaving=false;
  function navigate(open){
    if(native)return open();
    leaving=true;
    try{return open();}
    catch(error){leaving=false;schedule();throw error;}
  }
  function sync(){
    queued=false;if(native||leaving)return;
    const layers=stack(),top=layers.at(-1);
    // Native dialogs already watch close requests. Never let a watcher for
    // a background slip take their request instead.
    if(!top||top.dialog){watcher?.destroy();watcher=null;}
    // Use the available close mechanism, not a UA guess. History and the
    // watcher can each be denied independently. Explicit close and Escape
    // stay usable even in an embedded browser that denies both.
    else if(!watcher&&typeof win.CloseWatcher==='function')try{
      const active=new win.CloseWatcher();
      active.addEventListener('close',()=>{
        if(watcher!==active)return;
        watcher=null;dismiss(stack().at(-1));
      },{once:true});
      watcher=active;
    }catch{watcher=null;}

    if(cleanup)return;
    depth=readDepth();
    if(!layers.length&&dormant)return;
    if(layers.length)dormant=false;
    if(depth>layers.length){
      // Explicit close, fold or pin must not leave invisible Back steps.
      cleanup={gesture};
      try{h.go(layers.length-depth);}catch{cleanup=null;}
    }else if(depth<layers.length&&!needsGesture&&win.navigator.userActivation?.hasBeenActive!==false){
      // Reserve one step per layer before a browser-history Back. Chromium
      // may skip entries newly pushed after Back without another activation.
      try{
        while(depth<layers.length){
          h.pushState({...h.state,[key]:depth+1},'');depth++;
        }
      }catch{depth=readDepth();}
    }
  }
  function schedule(){
    if(native||queued)return;
    queued=true;win.queueMicrotask(sync);
  }
  // Trusted gestures within same-origin documents don't bubble to this window.
  function watchInput(target){
    if(native)return;
    for(const event of ['pointerup','click','keyup'])target.addEventListener(event,e=>{
      if(e.isTrusted){leaving=false;gesture++;needsGesture=false;schedule();}
    },{capture:true,passive:true});
  }
  if(!native){
    win.addEventListener('popstate',()=>{
      const previous=depth;depth=readDepth();
      if(cleanup){
        needsGesture=gesture===cleanup.gesture;cleanup=null;schedule();return;
      }
      needsGesture=true;
      const layers=stack();
      if(previous>depth){
        if(layers.length)dismiss(layers.at(-1));
        else if(dormant){
          dormant=false;
          try{h.go(-depth-1);return;}catch{depth=readDepth();}
        }
      }else if(depth>previous&&!layers.length){
        // Forward into an old guard does not reopen a dismissed overlay.
        dormant=true;
      }
      schedule();
    });
    watchInput(win);
    win.addEventListener('pageshow',()=>{leaving=false;schedule();});
  }
  new win.MutationObserver(changes=>{
    let changed=false;
    for(const {target} of changes)if(target.localName==='dialog'){
      if(target.open)dialogOrder.set(target,++sequence);
      changed=true;
    }
    if(changed)schedule();
  }).observe(doc.documentElement,{subtree:true,attributes:true,attributeFilter:['open']});

  win.V25OverlayBack={register(el,{dismiss,layer,order,parent,active=()=>!el.hidden}){
    if(!el)return ()=>{};
    const entry={el,dismiss,layer,order,parent,active};entries.add(entry);
    let observer;
    if(!native){
      observer=new win.MutationObserver(changes=>{
        if(changes.some(change=>change.oldValue!==el.getAttribute(change.attributeName)))schedule();
      });
      observer.observe(el,{attributes:true,attributeOldValue:true,attributeFilter:['hidden','data-kind','data-collapsed','data-reveal']});
    }
    schedule();
    return ()=>{entries.delete(entry);observer?.disconnect();schedule();};
  },watchInput,navigate,sync:schedule,back:()=>dismiss(stack().at(-1))};
})();
