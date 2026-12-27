/* Accessible, non-printing hit areas for printed references and their markers.
   The ink SVG (and the curled/canvas rendering of that ink) stays untouched. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else {root.V25FootnoteTargets=api;api.install(root);}
})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  function targets(page,notes){
    if(!page?.print||!notes?.length)return [];
    const result=[];
    for(const note of notes){
      const ink=page.print.words.filter(w=>w.role==='footnote'&&w.noteId===note.id);
      if(note.page!==page[0]||!ink.length||note.id!==note.page+':'+note.ordinal||
          ink.map(w=>w.text).join('')!==note.marker+note.citation)return [];
      const row=ink[0].lineNo;
      // A wrapped reference requires a second hit area; never link across
      // intervening text. No wrapped citations in the audited edition.
      if(!Number.isInteger(row)||ink.some(w=>w.lineNo!==row))return [];
      const cells=ink.map(w=>w.box);
      const l=Math.min(...cells.map(w=>w[0])),t=Math.min(...cells.map(w=>w[1]));
      const right=Math.max(...cells.map(w=>w[0]+w[2])),bottom=Math.max(...cells.map(w=>w[1]+w[3]));
      result.push({note,l,t,right,bottom,row});
    }
    // The line layout can leave less than one source unit between two
    // citations. Share the gap instead of letting the later button win.
    return result.map(({note,l,t,right,bottom,row})=>{
      let x=l-4,y=t-3,end=right+4,base=bottom+3;
      for(const other of result){
        if(other.row===row){
          if(other.right<=l)x=Math.max(x,(l+other.right)/2);
          if(other.l>=right)end=Math.min(end,(right+other.l)/2);
        }else{
          if(other.bottom<=t)y=Math.max(y,(t+other.bottom)/2);
          if(other.t>=bottom)base=Math.min(base,(bottom+other.t)/2);
        }
      }
      return {note,x,y,width:end-x,height:base-y};
    });
  }
  function bodyTargets(page,footers){
    const hits=[];
    for(const {note,y:footerTop} of footers){
      // Only the audited pair can link. A second circled number on the
      // same verse is a separate source, not an alias of the first one.
      const callers=page?.print?.words.filter(w=>w.role==='caller'&&w.noteId===note.id);
      if(callers?.length!==1||note.id!==note.page+':'+note.ordinal)continue;
      const box=callers[0].box;
      if(box[4]!==note.marker||note.page!==page[0]||box[1]+box[3]>=footerTop)continue;
      // Just under a quarter of a body em on each side. This scales with
      // the sheet and leaves adjacent glyph centres and other markers free.
      const [x,y,w,h]=box,pad=9;
      hits.push({note,body:true,x:x-pad,y:y-pad,width:w+2*pad,height:h+2*pad});
    }
    return hits;
  }
  function install(win){
    const doc=win.document,stage=doc.getElementById('stage'),book=doc.getElementById('book');
    const papers=['left-paper','right-paper'].map(id=>doc.getElementById(id));
    if(!stage||!book||papers.some(p=>!p))return;
    const hot=new WeakMap();
    const available=new WeakMap();
    const hasText=note=>{
      if(!available.has(note))available.set(note,win.PaperFootnotePassages.passages(note,win.BIBLE_SOURCE).length>0);
      return available.get(note);
    };
    function sync(){
      const db=win.V25OriginalData,passages=win.PaperFootnotePassages;
      if(!db||!passages||!win.BIBLE_SOURCE||!win.BIBLE_DATA?.physical||db.sha!==passages.seal)return;
      const locked=book.classList.contains('curl-active')||['running','switching'].includes(stage.dataset.jumpState);
      // A retained turn promotes the article, not its children. Follow
      // both live slots on commit, reversal and the first drag frame.
      for(let side=0;side<2;side++){
        const paper=doc.getElementById(side?'right-paper':'left-paper');
        if(paper!==papers[side]){papers[side]=paper;hot.delete(paper);}
        const svg=paper.querySelector(':scope > svg[data-pdf]'),page=Number(svg?.dataset.pdf);
        const active=!locked&&!!svg&&stage.dataset.spread!==undefined&&page===Number(stage.dataset.spread)+side;
        const old=hot.get(paper);
        if(old?.svg===svg&&old?.active===active)continue;
        hot.set(paper,{svg,active});
        // A cancelled turn can restore a serialized old page, including its
        // buttons. Always discard those copies before decorating the new node.
        for(const hit of paper.querySelectorAll(':scope > [data-footnote-anchor]'))hit.remove();
        if(!active)continue;
        const notes=passages.notesForPage(page);
        const s=Number(svg.dataset.scale),ox=Number(svg.dataset.offsetX),oy=Number(svg.dataset.offsetY);
        if(!(s>0)||!Number.isFinite(ox)||!Number.isFinite(oy))continue;
        const fragment=doc.createDocumentFragment();
        const source=win.BIBLE_SOURCE,bookData=source.books[db.pages[page]?.b];
        const sheet=db.get(page),footers=targets(sheet,notes);
        const parallels=win.V25Parallels.targets(sheet,sheet?.print?.words,bookData,source);
        for(const {note,citation,body,x,y,width,height} of [...footers,...parallels,...bodyTargets(sheet,footers)]){
          if(note?!hasText(note):!passages.resolve(citation,source).length)continue;
          const el=doc.createElement('button');el.type='button';el.className='v25-footnote-target';
          el.dataset.footnoteAnchor='';el.dataset.notePage=String(page);
          if(note)el.dataset.noteOrdinal=String(note.ordinal);else el.dataset.parallel=citation;
          if(body)el.dataset.noteBody='';
          el.setAttribute('aria-label',note?(body?'查看正文角标':'查看脚注')+note.marker+'引用的经文：'+note.citation:'查看对观经文：'+citation);
          Object.assign(el.style,{left:(ox+x*s)+'px',top:(oy+y*s)+'px',width:width*s+'px',height:height*s+'px'});
          fragment.appendChild(el);
        }
        paper.appendChild(fragment);
      }
    }
    const observer=new win.MutationObserver(sync);
    const bind=()=>{
      observer.disconnect();
      papers.forEach(p=>observer.observe(p,{childList:true}));
      observer.observe(stage,{attributes:true,attributeFilter:['data-spread','data-jump-state']});
      observer.observe(book,{attributes:true,attributeFilter:['class']});
    };
    const refresh=()=>{sync();bind();};
    win.addEventListener('v25-beds-changed',refresh);
    bind();sync();
    return ()=>{win.removeEventListener('v25-beds-changed',refresh);observer.disconnect();for(const paper of papers)for(const hit of paper.querySelectorAll(':scope > [data-footnote-anchor]'))hit.remove();};
  }
  return {targets,bodyTargets,install};
});
