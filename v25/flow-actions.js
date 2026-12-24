/* Reflow adapter for the main book. There is only one main-book selection,
   its highlights, nine commands, history ownership and Back behaviour. */
(()=>{
  'use strict';
  function create({host,safe,scripture,selection,getCurrent,onPick}){
    const panel=host.parentElement,life=new AbortController(),{signal}=life;
    const scroller=host.querySelector('.ft-scroll');
    const verses=()=>host.querySelectorAll('[data-flow-verse]');
    const chapterKey=el=>'chapter:'+el.dataset.studyChapter;
    const painted=new Map();
    function paint(active,focus){
      panel.toggleAttribute('data-selecting',!!active&&host.hasAttribute('data-text-selection'));
      painted.clear();
      for(const el of host.querySelectorAll('[data-flow-verse],[data-study-chapter]')){
        const chapter=el.hasAttribute('data-study-chapter');
        const key=chapter?chapterKey(el):el.dataset.flowVerse;
        const picked=!!(chapter?active?.chapters:active?.refs)?.has(key);
        el.toggleAttribute(chapter?'data-selected-chapter':'data-selected-verse',picked);
        el.toggleAttribute('data-focused-verse',!active&&focus?.unitId===key);
        if(picked)painted.set(el,el.dataset.selectionKey);
      }
    }
    function rects(source){
      // Opening the question form clears ink, not its visual context.
      if(source){
        const el=Array.from(verses()).find(n=>n.dataset.selectionKey===source);
        return el?[{key:source,box:el.getBoundingClientRect()}]:[];
      }
      // Inline verses may cover several lines. Keep one bounding box per
      // chosen passage so the toolbar is outside all its visible lines.
      return Array.from(painted,([el,key])=>{
        const block=el.closest('.ft-paragraph')?.previousElementSibling;
        // The first verse after a parallel passage can put the verse bar
        // directly on its links. Offer a second anchor above the heading.
        const parallel=block?.matches('.ft-parallels')?block:null;
        return {key,box:el.getBoundingClientRect(),parallel};
      });
    }
    const detach=selection.attachFlow({host,safe,paint,rects});
    function verse(row,node,{hold=false,x,y}={}){
      if(!row||!host.contains(node))return;
      const view=host.getBoundingClientRect(),box=node.getBoundingClientRect();
      const point={x:(x??(box.left+box.right)/2)-view.left,y:(y??box.top)-view.top};
      const index=row.page??row.code,id=row.id;
      const token={node,entry:{index,key:id},unit:{id,row},point,
        chapter:row.chapter?{code:row.code,ch:row.ch}:null};
      const single=!hold&&!selection.isActive();
      if(hold)selection.hold(token);
      else if(selection.tap(token)&&single&&!row.chapter)onPick(row);
    }
    // Mark identity survives recycling an entire off-screen chapter.
    function refresh(){
      const reader=selection.verseHighlights.reader();
      for(const el of verses()){
        const id=el.dataset.flowVerse;
        const row=scripture.resolve({code:id.split('.')[0],ref:el.dataset.ref})[0];
        if(!row)continue;
        el.dataset.selectionKey=(row.page??row.code)+'|'+id;
        el.toggleAttribute('data-saved-verse',reader(row));
      }
      for(const el of host.querySelectorAll('[data-study-chapter]')){
        const [code,ch]=el.dataset.studyChapter.split('.');
        const row=scripture.index(code).chunks.find(c=>c.chapter===+ch)?.rows[0];
        el.dataset.selectionKey=(row?.page??code)+'|'+chapterKey(el);
      }
      selection.repaintFlow();
    }
    const changes=new MutationObserver(refresh);
    changes.observe(scroller,{childList:true,subtree:true});
    const size=new ResizeObserver(selection.reanchor);
    size.observe(host);size.observe(scroller.firstElementChild);
    if(safe)size.observe(safe);
    scroller.addEventListener('scroll',selection.reanchor,{signal,passive:true});
    host.addEventListener('keydown',e=>{
      if(!e.shiftKey||e.code!=='Space'||e.isComposing||e.repeat||e.target.closest('.paper-selection-tools'))return;
      const row=getCurrent(),el=row&&host.querySelector('[data-flow-verse="'+row.id+'"]');
      if(!el)return;
      e.preventDefault();e.stopPropagation();verse(row,el,{hold:!selection.isActive()});
    },{signal});
    window.addEventListener('paper-note-scope-changed',refresh,{signal});
    window.addEventListener('paper-android-qap',refresh,{signal});
    refresh();
    return {verse,close:()=>selection.reset(),refresh,isActive:selection.isActive,
      destroy(){changes.disconnect();size.disconnect();life.abort();detach();}};
  }
  window.V25FlowActions=Object.freeze({create});
})();
