/* A draft on the live chapter. The deck owns entry, exit, and
   layout; only a confirmed change replaces an address in the journal. */
(()=>{
  'use strict';
  const {selection}=window.V25MemoryCards;
  const {records,save}=window.V25MemorySync;
  const scope=()=>window.V25Account?.notesScope||'guest';
  const id=r=>r.code+'.'+r.ref;
  const size=rows=>rows.reduce((n,row)=>n+row.hi-row.lo+1,0);

  function mount(deck,scripture,tell,onSaved){
    const find=s=>deck.querySelector(s),bar=find('.mw-manage'),pin=find('[data-pin]');
    const apply=find('[data-save-range]'),picked=find('[data-picked]');
    let draft=null,gesture=null;

    // A verse may occupy several lines, columns or pages. Keep the original
    // SVG transforms and ink intact. Group adjacent unselected glyphs once,
    // just like the shared renderer groups the already red fragments.
    function fragments(svg,card){
      const index=scripture.index(card.code).byRef,parts=new Map();
      for(const line of svg.querySelectorAll('g[data-line]')){
        let group=null,previous=null;
        for(const node of [...line.children]){
          const t=node.matches('text')?node:node.querySelector('text[data-ref]');
          const row=t&&t.dataset.role!=='heading'?index.get(t.dataset.ref?.split(/[-–]/,1)[0]):null;
          if(!row||row.ch!==card.ch){previous=null;continue;}
          if(node.matches('g'))group=node;
          else{
            if(row!==previous){
              group=document.createElementNS(svg.namespaceURI,'g');
              line.insertBefore(group,node);
            }
            group.append(node);
          }
          group.dataset.mwVerse=row.ref;
          parts.set(group,row);previous=row;
        }
      }
      return parts;
    }
    function render(rows,label){
      for(const [part,row] of draft.parts){
        const selected=rows.includes(row);
        part.classList.toggle('mc-red',selected);
        if(part.hasAttribute('role'))part.setAttribute('aria-pressed',String(selected));
      }
      draft.inkChanged();
      draft.title.textContent=label;
      draft.title.parentElement.setAttribute('aria-label',label);
    }
    function refresh(){
      const {card,rows,others}=draft,next=selection(scripture,rows),count=size(rows);
      let error='';
      if(!count)error='未选择经文，不能保存空卡片';
      else if(!next)error='请选择连续的经文';
      else if(others.has(next.id))error='这个范围已有背经卡片';
      apply.disabled=!!error||next?.id===card.id;
      draft.dirty=next?.id!==card.id;
      pin.disabled=draft.dirty;
      picked.textContent='已选 '+count+' 节';
      render(rows,next?.label||card.rows[0].name+' '+card.ch+' 章 · '+count+' 节');
      tell(error);
    }
    function toggle(ref){
      const {card,rows}=draft,row=scripture.resolve({code:card.code,ref})[0];
      if(!row||row.ch!==card.ch){tell('不能跨章选择经文');return;}
      const i=rows.indexOf(row);
      if(i>=0)rows.splice(i,1);
      else{
        if(size(rows)+row.hi-row.lo+1>5){tell('最多只能 5 节');return;}
        rows.push(row);
      }
      refresh();
    }

    function start(sheet){
      const {node,card,scroll,inkChanged}=sheet;
      const title=node.querySelector('.mw-foot strong'),svg=scroll.querySelector('svg');
      // The sheet can still be loading on entry. fill() calls back when ready.
      if(!svg||draft)return;
      let all;
      try{all=records();}catch{tell('无法读取背经卡片');return;}
      const others=new Set(all.map(id));
      if(!others.delete(card.id)){tell('原卡片已变更，请重新打开');return;}
      let rows=[...card.rows];
      const refs=sheet.draft;
      delete sheet.draft;
      if(Array.isArray(refs)&&refs.length<=5){
        const index=scripture.index(card.code).byRef;
        const restored=refs.map(ref=>index.get(ref));
        if(restored.every(r=>r?.ch===card.ch)&&new Set(restored).size===restored.length&&size(restored)<=5)
          rows=restored;
      }
      const parts=fragments(svg,card),seen=new Set();
      // One keyboard target per logical verse, regardless of wrapping or
      // embedded headings. Expose the whole verse, not each painted glyph.
      svg.removeAttribute('aria-hidden');
      for(const [part,row] of parts){
        if(seen.has(row.id))continue;
        seen.add(row.id);
        part.setAttribute('role','button');part.setAttribute('tabindex','0');
        part.setAttribute('aria-label',row.ref+' '+scripture.quote([row],{bodyOnly:true}));
      }
      draft={card,owner:scope(),scroll,title,others,inkChanged,aria:title.parentElement.getAttribute('aria-label'),
        rows,parts,svg};
      refresh();
      if(!refs)tell('轻点经文，可选中或取消，调整背经范围。');
    }
    function stop(){
      if(!draft)return;
      render(draft.card.rows,draft.card.label);
      for(const part of draft.parts.keys()){
        for(const name of ['role','tabindex','aria-label','aria-pressed'])part.removeAttribute(name);
      }
      draft.svg.setAttribute('aria-hidden','true');
      draft.title.parentElement.setAttribute('aria-label',draft.aria);
      pin.disabled=false;apply.disabled=true;
      draft=gesture=null;
      tell();
    }

    deck.addEventListener('keydown',e=>{
      if(!draft||e.isComposing||e.altKey||e.metaKey||e.ctrlKey||e.defaultPrevented||
         !['Enter',' '].includes(e.key)||draft.owner!==scope())return;
      const row=draft.parts.get(e.target);
      if(!row)return;
      e.preventDefault();
      if(!e.repeat)toggle(row.ref);
    });
    // Let native pan-y and wheel scrolling through. A mouse drag uses the
    // same ink surface, but is never interpreted as a selection or a toss.
    deck.addEventListener('pointerdown',e=>{
      gesture=null;
      if(!draft||!e.isPrimary||e.button!==0||!draft.scroll.contains(e.target))return;
      gesture={id:e.pointerId,time:e.timeStamp,x:e.clientX,y:e.clientY,top:draft.scroll.scrollTop,
        ref:e.target.closest('[data-mw-verse]')?.dataset.mwVerse};
      draft.scroll.setPointerCapture(e.pointerId);
    });
    deck.addEventListener('pointermove',e=>{
      const p=gesture;if(p?.id!==e.pointerId)return;
      if(!p.moved&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<7)return;
      p.moved=true;
      if(e.pointerType!=='touch')draft.scroll.scrollTop=p.top+p.y-e.clientY;
    });
    deck.addEventListener('pointerup',e=>{
      const p=gesture;gesture=null;
      if(p?.id===e.pointerId&&p.ref&&!p.moved&&e.timeStamp-p.time<510&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<7&&
          Math.abs(draft.scroll.scrollTop-p.top)<3)toggle(p.ref);
    });
    for(const type of ['pointercancel','lostpointercapture'])deck.addEventListener(type,()=>{gesture=null;});
    window.addEventListener('blur',()=>{gesture=null;});

    apply.onclick=()=>{
      if(!draft||apply.disabled||draft.owner!==scope()||!deck.open||bar.hidden)return;
      const {card,rows}=draft,next=selection(scripture,rows);
      if(!next||next.id===card.id||next.ch!==card.ch||next.code!==card.code)return;
      try{
        const all=records();
        if(!all.some(r=>id(r)===card.id)){tell('原卡片已删除，请取消编辑');return;}
        if(all.some(r=>id(r)===next.id)){tell('这个范围已有背经卡片');apply.disabled=true;return;}
        // One durable write queues the old deletion and new insertion together.
        save([{code:next.code,ref:next.ref,count:0},...all.filter(r=>id(r)!==card.id)],all);
      }catch{tell('未能保存，请重试');return;}
      onSaved(next);
    };
    return {start,stop,get refs(){return draft?.rows.map(r=>r.ref);},get dirty(){return !!draft?.dirty;}};
  }
  window.V25MemoryRange={mount};
})();
