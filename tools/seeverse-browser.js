// Website-specific presentation. The browser has no Android paper-ink layer.
// Use normal text underlines for this dialog alone. The same slip can be
// retargeted, so a fresh data-kind write, not scrolling, renews the cue.
;(()=>{
  // compare.js takes this hook when it creates a reusable preview, before
  // the first article loads. Keep the main reader's preferences unchanged.
  window.V25SlipType??={
    customized:()=>false,reset(){},
    attach(options){
      const {panel,head,before}=options;
      if(panel.dataset.role!=='preview')return;
      let type,pair;
      return {
        paint(){
          if(panel.dataset.kind!=='seeverse'){
            if(pair){pair.remove();panel.removeAttribute('data-slip-font');}
            return;
          }
          if(!type){
            type=window.V25SeeVerse.attachSlipType(options);
            pair=head.querySelector('.slip-type');
          }else{
            if(!pair.parentNode)head.insertBefore(pair,before);
            type.paint();
          }
        },
        hide(){type?.hide();}
      };
    }
  };
  const {mount}=window.V25SeeVerse;
  window.V25SeeVerse.mount=options=>{
    const result=mount(options),owner=document.getElementById('seeverse-reader');
    if(!owner?.hasAttribute('data-browser'))return result;
    if(!options.more.showFor)owner.querySelector('#sv-more').hidden=true;
    const timers=new WeakMap();
    const clear=el=>{
      clearTimeout(timers.get(el));
      timers.delete(el);
      delete el.dataset.webCited;
    };
    const land=el=>{
      clear(el);
      if(el.hidden||el.dataset.kind!=='seeverse'||!owner.contains(el))return;
      el.dataset.webCited='';
      timers.set(el,setTimeout(()=>clear(el),60000));
    };
    new MutationObserver(entries=>{
      for(const item of entries){
        const el=item.target,key=item.attributeName;
        if(key==='data-kind'&&el.matches('.compare-slip'))land(el);
        if((key==='hidden'&&el.hidden||key==='data-selecting'&&el.hasAttribute(key))&&timers.has(el))clear(el);
        // The first landing sets data-kind before attaching to the dialog.
        for(const node of item.addedNodes)if(node.matches?.('.compare-slip'))land(node);
        for(const node of item.removedNodes)if(timers.has(node))clear(node);
      }
    }).observe(owner,{subtree:true,childList:true,attributeFilter:['hidden','data-kind','data-selecting']});
    return result;
  };
})();
