/* One window stack for scripture readers and study slips. */
(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./slip-core.js'):root.V25SlipCore);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.V25Compare=api;
})(typeof window==='undefined'?globalThis:window,function(core){
  'use strict';
  const {LIMIT,MAX_PINNED,MAX_EXPANDED,clamp,slipScale,slipSize,windowRange,landing}=core;
  // A textarea has no DOM range in its text. Mirror the wrapped text (including
  // the suffix, for word wrapping), then scroll the real editor, not the page.
  function caretLine(field,win){
    const doc=field.ownerDocument,style=win.getComputedStyle(field),mirror=doc.createElement('div'),tail=doc.createElement('span');
    Object.assign(mirror.style,{position:'fixed',left:'-10000px',top:'0',visibility:'hidden',pointerEvents:'none',
      boxSizing:'border-box',width:field.clientWidth+'px',whiteSpace:'pre-wrap',overflowWrap:'break-word',margin:'0',border:'0',
      webkitTextSizeAdjust:'none',textSizeAdjust:'none'});
    for(const name of ['fontFamily','fontSize','fontStyle','fontWeight','lineHeight','letterSpacing','wordSpacing','tabSize',
      'textIndent','textTransform','textAlign','direction','wordBreak','paddingTop','paddingLeft','paddingRight'])mirror.style[name]=style[name];
    const at=field.selectionDirection==='backward'?field.selectionStart:field.selectionEnd;
    tail.textContent=field.value.slice(at)||'\u200b';mirror.append(doc.createTextNode(field.value.slice(0,at)),tail);doc.body.append(mirror);
    try{
      const range=doc.createRange();range.setStart(tail.firstChild,0);range.collapse(true);
      const line=range.getBoundingClientRect(),top=line.top-mirror.getBoundingClientRect().top;
      return {top,bottom:top+Math.max(line.height,parseFloat(style.lineHeight)||0)};
    }finally{mirror.remove();}
  }
  // Shared by the study slip and the full-screen notebook. Keep the actual
  // textarea size; make only the part covered by the keyboard scrollable.
  function revealNoteCaret(editor,scroll,top,bottom,z,settle){
    let rect=editor.getBoundingClientRect();
    // A blank draft needs only the first line. Reserving a second line
    // can scroll the + under the sticky toolbar above a tall keyboard.
    const body=editor.matches('.study-notes__field');
    const needed=body?(editor.value?78:48):rect.height+5;
    const room=Math.min(needed,Math.max(0,bottom-top-5)),lift=rect.top+room-bottom;
    if(lift>0&&rect.top>top){scroll.scrollTop+=Math.min(lift,rect.top-top)/z;rect=editor.getBoundingClientRect();}
    if(!body)return; // Single-row association/search controls only need to be visible.
    const cover=clamp(Math.ceil((rect.bottom-bottom+6)/z),0,editor.clientHeight-33);
    const padding=cover+'px';
    if(editor.style.getPropertyValue('--note-keyboard-inset')!==padding){
      editor.style.setProperty('--note-keyboard-inset',padding);
      // Chromium may update the textarea's internal scroll height after
      // the visual viewport resize has painted, not in this layout pass.
      settle();
    }
    const line=caretLine(editor,editor.ownerDocument.defaultView),y=rect.top+editor.clientTop*z;
    const upper=Math.max(0,(top+3-y)/z),lower=Math.min(editor.clientHeight,(bottom-3-y)/z);
    if(lower<=upper)return;
    if(line.bottom-editor.scrollTop>lower)editor.scrollTop=Math.ceil(line.bottom-lower);
    else if(line.top-editor.scrollTop<upper)editor.scrollTop=Math.max(0,Math.floor(line.top-upper));
  }
  // A folded slip and its expanded reader can live in different layers,
  // even across a modal dialog. Fly only the paper and its short label:
  // never duplicate an editor, an ID, a large search result or a live toolbar.
  function deskMotion(win){
    const running=new WeakMap();
    const stop=node=>running.get(node)?.();
    function excerpt(node){
      const list=node.querySelector('.compare-slip__scroll,#vf-scroll');
      if(!list?.clientHeight||node.id==='verse-finder')return;
      // Use the visible line rather than a cached first verse. Never put a
      // draft, hidden pane or input value in a temporary element.
      const b=list.getBoundingClientRect();
      const hit=list.ownerDocument.elementFromPoint(b.left+b.width*.45,b.top+Math.min(b.height/2,24));
      const row=hit?.closest('.compare-slip__paragraph,summary,.vf-hit,.study-notes__text,.study-notes__view-text');
      if(!row||!list.contains(row))return;
      const verses=[...row.querySelectorAll('.compare-slip__verse')];
      const i=verses.findIndex(v=>v.getBoundingClientRect().bottom>b.top+4);
      return (i<0?row.textContent:verses.slice(i,i+5).map(v=>v.textContent).join(' ')).trim().slice(0,240);
    }
    function capture(from){
      if(!from)return;
      stop(from);
      if(!from.animate||win.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
      const start=from.getBoundingClientRect();
      if(!start.width||!start.height)return;
      const label=node=>node.querySelector('.compare-slip__title strong,#vf-tab span')?.textContent.trim();
      const text=label(from),snippet=excerpt(from);
      return to=>{
        if(!to?.isConnected)return;
        stop(to);
        if(to.matches('.vf-result-tab'))to.parentElement.scrollTop=to.parentElement.scrollHeight;
        const end=to.getBoundingClientRect();
        if(!end.width||!end.height)return;
        const doc=to.ownerDocument,style=win.getComputedStyle(to.matches('.vf-result-tab')?to.querySelector('#vf-tab'):to);
        const opening=end.height>start.height;
        const time=opening?280:245;
        const paper=doc.createElement('div');
        paper.className='desk-flight';paper.setAttribute('aria-hidden','true');
        paper.textContent=label(to)||text||'搜索结果';
        const body=opening?excerpt(to):snippet;
        if(body){
          const line=doc.createElement('span');
          line.style.width=(Math.max(start.width,end.width)-22)+'px';
          line.style.fontSize='15px';line.style.lineHeight='1.85';line.textContent=body;
          paper.append(line);
          line.animate([{opacity:opening?0:.9},{opacity:opening ? .9 : 0}],{duration:time,fill:'both'});
        }
        paper.style.background=style.getPropertyValue('--slip-paper')||style.getPropertyValue('--read-paper')||'#f7efdf';
        paper.style.color=style.getPropertyValue('--slip-ink')||style.color;
        (to.closest('dialog[open]')||doc.body).append(paper);
        const frame=r=>({transform:'translate3d('+r.left+'px,'+r.top+'px,0)',width:r.width+'px',height:r.height+'px'});
        const fly=paper.animate([frame(start),frame(end)],{duration:time,easing:'cubic-bezier(.32,.08,.15,1)',fill:'both'});
        const reveal=to.animate([{opacity:0},{opacity:0,offset:.58},{opacity:1}],{duration:time});
        const fade=paper.animate([{opacity:1},{opacity:1,offset:.61},{opacity:0}],{duration:time});
        function finish(){
          running.delete(from);running.delete(to);
          fly.onfinish=fly.oncancel=null;
          paper.remove();fly.cancel();fade.cancel();reveal.cancel();
        }
        running.set(from,finish);running.set(to,finish);
        fly.onfinish=fly.oncancel=finish;
      };
    }
    return {capture,stop};
  }
  // These controls can disappear synchronously (e.g. the chapter grid).
  // Only the click currently being dispatched can supply an origin. No
  // pointer tracking, timeout, saved coordinates or stale last-click fallback.
  function openingSource(doc,selectedBox){
    let launch=null;
    doc.addEventListener('click',e=>{
      launch=null;
      const el=e.target.closest?.(
        '[data-float],[data-write-note],.paper-selection-tools :is([data-study],[data-note]),.rh-float,.rh-chip,'+
        '.edge-chapters__chapter,.pd-action[data-action=float],#vf-list [data-i],.vf-context__verse,'+
        '#v25-citation-choice button,.scripture-cite,[data-footnote-anchor]');
      if(!el)return;
      const box=el.getBoundingClientRect();
      if(!box.width||!box.height)return;
      const pointed=e.detail&&e.clientX>=box.left&&e.clientX<=box.right&&e.clientY>=box.top&&e.clientY<=box.bottom;
      const x=pointed?e.clientX:(box.left+box.right)/2,y=pointed?e.clientY:(box.top+box.bottom)/2;
      const ink=el.closest('.paper-selection-tools:not([data-floating])')&&selectedBox?.();
      // A multi-line result can be taller than the entire viewport.
      launch={event:e,from:{x,y},cue:ink||(box.height>60?{left:x-8,right:x+8,top:y-10,bottom:y+10}:box)};
    },true);
    return ()=>{
      const current=launch;launch=null;
      return current?.event.eventPhase?{from:current.from,cue:current.cue}:null;
    };
  }
  // The empty paper travels; the live, typeset reader only fades in. Its
  // controls have their final hit boxes from the very first frame.
  function arrive(panel,from,box,done){
    const doc=panel.ownerDocument,win=doc.defaultView;
    if(!panel.animate||win.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const time=from?220:130;
    const reveal=panel.animate([{opacity:0},{opacity:1}],{duration:time,easing:from?'cubic-bezier(.63,0,.46,1)':'ease-out'});
    let paper,flight;
    if(from){
      const {left,top,width,height}=box,style=win.getComputedStyle(panel);
      paper=doc.createElement('div');paper.className='slip-arrival';paper.setAttribute('aria-hidden','true');
      Object.assign(paper.style,{width:width+'px',height:height+'px',zIndex:style.zIndex,
        borderColor:style.getPropertyValue('--slip-edge')});
      panel.before(paper);
      const start='translate('+(from.x-22)+'px,'+(from.y-11)+'px) scale('+44/width+','+22/height+')';
      flight=paper.animate([{transform:start,opacity:.96},{opacity:.95,offset:.72},
        {transform:'translate('+left+'px,'+top+'px) scale(1)',opacity:0}],
        {duration:time,easing:'cubic-bezier(.18,.65,.28,1)'});
    }
    function finish(){
      reveal.onfinish=reveal.oncancel=null;
      flight?.cancel();paper?.remove();reveal.cancel();done();
    }
    reveal.onfinish=reveal.oncancel=finish;
    return finish;
  }
  function createWindow({stage,scripture,id,role,home=stage.parentElement,dock,onExpand,onUse,onHide,onShelf,select,getZoom,nextSource,obstacles}){
    const doc=stage.ownerDocument,win=doc.defaultView;
    let config=null,stream=null,lo=0,hi=0,activeRow=null,rows=[],manual=null,adjust=null,placed=null,foldedMark=null,searchMark=null;
    let lastTop=0,lastChapter=null,collapsed=false,loadedAt=0,resumePick=null;
    let source=null,automatic=null,stopArrival;
    const interrupt=()=>stopArrival?.();
    const bounds=()=>placed&&{left:placed.left,top:placed.top,right:placed.left+placed.width,
      bottom:placed.top+placed.height,head:placed.top+Math.min(placed.height,42*placed.z)};
    let editor=null,resting=null,keyboardFrame=0,keyboardSettle=0;
    function node(tag,cls,text){
      const el=doc.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;
    }
    const panel=node('aside','compare-slip'),head=node('header','compare-slip__head'),name=node('button','compare-slip__title');
    const title=node('strong'),bookTitle=node('span','compare-slip__book'),refTitle=node('span','compare-slip__address'),tools=node('div','compare-slip__tools');
    title.append(bookTitle,doc.createTextNode(' '),refTitle);
    const scroll=node('div','compare-slip__scroll');
    const btn=(cls,text,label,click)=>{
      const b=node('button',cls,text);b.type='button';b.title=label;b.setAttribute('aria-label',label);
      if(click)b.onclick=click;return b;
    };
    const action=(key,label,path,click)=>{
      const b=btn('compare-slip__action'+(key==='jump'?' citation-jump':''),'',label,click);
      b.dataset.action=key;
      const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg'),line=doc.createElementNS(svg.namespaceURI,'path');
      svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
      line.setAttribute('d',path);svg.append(line);b.append(svg);return b;
    };
    const toggle=()=>{
      if(collapsed)return onExpand?.();
      if(onShelf&&panel.dataset.role==='preview')return onShelf();
      collapse(true);
    };
    const minimize=btn('compare-slip__icon compare-slip__minimize','−','收起经文浮窗',toggle);
    const exit=btn('compare-slip__icon','×','关闭经文浮窗',()=>close('dismiss',true));
    const resize=btn('compare-slip__resize','','拖动调整浮窗大小；也可使用方向键');
    const back=action('back','返回搜索结果','M20 12H4m7-7-7 7 7 7',()=>close('back',true));
    const copy=action('copy','复制经文正文','M8 6V4.5A1.5 1.5 0 0 1 9.5 3h9A1.5 1.5 0 0 1 20 4.5v12M5.5 7h9a1.5 1.5 0 0 1 1.5 1.5v11a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 19.5v-11A1.5 1.5 0 0 1 5.5 7Z',copyBody);
    copy.dataset.quoteCopy='';
    const copyArea=node('div','compare-slip__manual'),notice=node('div','compare-slip__copy-status');
    notice.setAttribute('role','status');
    copyArea.addEventListener('focusout',({target})=>win.queueMicrotask(()=>target.remove()));
    let copying=false,copyVersion=0,noticeTimer;
    function clearCopy(){
      copyVersion++;copying=false;copyArea.replaceChildren();
      win.clearTimeout(noticeTimer);notice.textContent='';
    }
    function copySource(settings){
      clearCopy();
      if(settings.rows?.length&&settings.source!=='directory'&&!settings.picker)tools.insertBefore(copy,jump);
      else copy.remove();
    }
    function tellCopy(message){
      notice.textContent=message;
      noticeTimer=win.setTimeout(()=>notice.textContent='',2400);
    }
    async function copyBody(){
      if(!config||collapsed||copying||!copy.isConnected)return;
      clearCopy();
      const version=copyVersion,clipboard=win.PaperTextSelection;
      copying=true;
      try{
        // Scroll and the moving title are not selections. Only a deliberate
        // new selection overrides the original citation, even across chunks.
        const selected=picking?.selection();
        const target=selected?.length?selected.flatMap(row=>row.chapter?
          scripture.index(row.code).chunks.find(c=>c.chapter===row.ch).rows:row):config.rows;
        const text=scripture.quote(target,{bodyOnly:true});
        if(!text.trim())return tellCopy('未能读取完整经文');
        const ok=await clipboard.writeText(win,text);
        if(version!==copyVersion)return;
        if(!ok&&!clipboard.fallbackCopy(doc,copyArea,text)){
          tellCopy('无法自动复制，请手动复制已选文字');return;
        }
        if(!ok)copy.focus({preventScroll:true});
        tellCopy('已复制经文正文');
      }catch{if(version===copyVersion)tellCopy('未能复制经文，请重试');}
      finally{if(version===copyVersion)copying=false;}
    }
    const jump=action('jump','在主书查看','M13 5h6v6m0-6-8 8m7 0v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',()=>{if(activeRow)config?.onJump?.(activeRow);});
    const pin=action('pin','固定经文浮窗','m15 4 5 5-3 1-3 4 .5 2.5L13 18l-7-7 1.5-1.5 2.5.5 4-3 1-3ZM9.5 14.5 4 20',()=>config?.onPin?.(config.rows,activeRow));
    let notePicked=[];
    const noteOptions=new WeakMap();
    const noteFooter=node('footer','compare-slip__note-footer'),noteStatus=node('span');
    const noteConfirm=btn('compare-slip__note-confirm','确定插入','确定插入',()=>{
      if(notePicked.length&&config?.picker?.confirm(notePicked))close('confirmed',true);
      else updateNotePicks();
    });
    noteStatus.setAttribute('role','status');noteFooter.append(noteStatus,noteConfirm);
    panel.id=id;panel.dataset.role=role;panel.hidden=true;panel.setAttribute('aria-label','经文浮窗');
    name.type='button';name.append(title);
    name.onclick=()=>{
      if(collapsed)onExpand?.();
      else if(config?.onRetarget){
        const active=config;
        active.onRetarget(name,next=>{
          if(config!==active||!next?.length||collapsed)return false;
          const selected=scripture.from(next);
          if(!selected.length||selected.some(r=>r.code!==selected[0].code))return false;
          // Reuse the live, possibly moved, zoomed or pinned panel. No
          // close/open transition, stale selection, quote or prior underline.
          interrupt();forgetSelection();
          config.rows=config.highlightRows=selected;
          activeRow=null;lastChapter=null;lastTop=0;
          show();return true;
        });
      }
    };
    scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label','浮窗经文');
    tools.setAttribute('role','group');tools.setAttribute('aria-label','浮窗操作');
    tools.append(back,jump,pin,minimize,exit);head.append(name,tools);
    panel.append(head,scroll,resize,copyArea,notice);home.append(panel);
    const type=win.V25SlipType?.attach({panel,head,scroll,before:tools,
      capture:()=>readingMark(true),restore:mark=>reflow(mark)});
    const picking=select&&win.V25FloatSelection?.mount({panel,scroll,scripture,current:()=>activeRow,
      onPickChange:clearCopy,active:()=>!!config&&!collapsed&&!panel.hidden&&!config.picker&&!config.readOnly,...select});
    const pickingHints=['data-verse-picking','aria-keyshortcuts','aria-description'].map(attr=>[attr,scroll.getAttribute(attr)]);
    const clock=()=>win.performance.now();
    function limits(){
      const vv=win.visualViewport,width=vv?.width??win.innerWidth,height=vv?.height??win.innerHeight;
      const rail=doc.getElementById('reading-history'),foot=rail?.getBoundingClientRect().height||40;
      const x=vv?.offsetLeft||0,y=vv?.offsetTop||0;
      const safeTop=dock?.getBoundingClientRect().top||0;
      return {left:x+8,top:Math.max(y+8,safeTop),right:x+width-8,bottom:y+height-Math.min(height*.35,Math.max(10,foot)+10),
        width,height,scale:vv?.scale||1,visibleBottom:y+height-8};
    }
    function readingMark(readingPreview=false){
      if(config?.kind==='study'){
        const top=scroll.scrollTop,el=[...scroll.querySelectorAll('[data-qap],.study-notes__item')].find(n=>n.getClientRects().length&&n.offsetTop+n.offsetHeight>top);
        return {el,offset:el?el.offsetTop-top:0,top};
      }
      // Two verses can share a line. Reflow around the verse in the title,
      // not the trailing character of the one before it.
      if(!readingPreview&&searchMark?.el.isConnected)return searchMark;
      const active=readingPreview&&rows.find(p=>p.row.id===activeRow?.id);
      const el=active?.el||firstVisible()?.el;
      return el?{el,offset:el.offsetTop-scroll.scrollTop}:null;
    }
    function reflow(restore=null){
      if(!config||panel.hidden||collapsed)return;
      const readingPreview=panel.hasAttribute('data-reading-preview');
      const searchResult=!!config.searchResult;
      const desktop=searchResult&&doc.documentElement.hasAttribute('data-pc-finder');
      const pairedSearch=searchResult&&doc.documentElement.hasAttribute('data-phone-finder');
      const view=limits(),z=config.picker||readingPreview||pairedSearch?1:getZoom(),compact=win.innerWidth<640;
      const editing=editor&&doc.activeElement===editor;
      if(!editing||!resting||Math.abs(view.width-resting.width)>24||Math.abs(view.scale-resting.scale)>.02||view.height>resting.height)resting=view;
      const keyboard=editing&&(compact||win.matchMedia('(pointer:coarse)').matches)&&resting.height-view.height>=90;
      // Keep the user's full window size. The keyboard can cover its bottom;
      // only the editor and caret need to be reachable in the visual viewport.
      let lim=keyboard?resting:view;
      // Leave an interactive strip of results, not just the finder title.
      // Dragged windows remain under the reader's control.
      const finder=searchResult&&!manual&&doc.getElementById('verse-finder');
      if(finder&&!finder.hidden&&!finder.hasAttribute('data-note-search')){
        const r=finder.getBoundingClientRect();
        if(desktop&&lim.right-r.right>=270&&lim.right-r.right>r.left-lim.left)lim={...lim,left:r.right+6};
        else if(r.left-lim.left>=270)lim={...lim,right:r.left-6};
        else if(r.top-lim.top>116)lim={...lim,bottom:r.top-6};
      }
      if(searchResult&&!manual){
        const tabs=dock.getBoundingClientRect();
        // The finder folds to a tab when pinned. Reserve its row before
        // placement so the tab cannot cover the unchanged window header.
        const tabBottom=Math.max(tabs.bottom,tabs.top+32);
        lim={...lim,top:Math.max(lim.top,Math.min(tabBottom+4,lim.bottom-110))};
      }
      const base=slipSize(config.kind,win.innerWidth,lim.height,compact,config.material,readingPreview);
      const roomW=Math.max(1,lim.right-lim.left),roomH=Math.max(1,lim.bottom-lim.top);
      const rank=Number(panel.dataset.searchRank)||0;
      const column=desktop&&!manual&&core.searchColumn(roomW,z,Number(panel.dataset.searchCount)||1,rank);
      const width=column?column.width:clamp((manual?.width??base.width)*z,Math.min(214*z,roomW),roomW);
      const step=searchResult&&!manual&&!column?Math.min(44*z,Math.max(0,(roomH-100)/2)):0;
      const available=roomH-step*rank;
      let height=clamp((manual?.height??base.height)*z,Math.min(152*z,available),available);
      let left,top;
      if(manual)({left,top}=manual);
      else if(column){
        left=lim.left+column.offset;
        top=lim.top+(roomH-height)/2;
      }else if(searchResult){
        // Keep the paired result stack clear of the finder and its other headers.
        // Reserve two more header rows so opening another hit never hides the first.
        const cue=source?.cue;
        const baseY=lim.top+Math.max(0,roomH-height-2*step);
        top=baseY+rank*step;
        left=cue?clamp((cue.left+cue.right-width)/2,lim.left,lim.right-width):lim.right-width;
      }

      else{
        // Freeze the launch geometry, not the paper camera. Only a live
        // citation follows its ink. Never rescore on ordinary pan or drag.
        const cue=config.anchor?.isConnected?config.anchor.getBoundingClientRect():source?.cue;
        const prev=automatic;
        if(!prev||width!==prev.width||height!==prev.height||
          lim.left!==prev.lim.left||lim.top!==prev.lim.top||lim.right!==prev.lim.right||lim.bottom!==prev.lim.bottom||
          cue?.left!==prev.cue?.left||cue?.top!==prev.cue?.top||cue?.right!==prev.cue?.right||cue?.bottom!==prev.cue?.bottom){
          const others=obstacles(panel);
          automatic={lim,width,height,cue,...landing(lim,width,height,cue,others)};
          // In a two-link article the normal cue penalty may bury the
          // first header on a short screen. Keep that header operable;
          // never move its window, shrink its type, or displace a drag.
          const peer=config.portal&&(config.companion||config.onReader)&&others[0];
          if(peer&&automatic.left<peer.right&&automatic.left+width>peer.left&&
             automatic.top<peer.head&&automatic.top+height>peer.top){
            const above=peer.top-lim.top-4,below=lim.bottom-peer.head-4;
            const room=Math.max(above,below);
            if(room>=152*z){
              automatic.fitHeight=Math.min(height,room);
              automatic.top=above>below?lim.top:lim.bottom-automatic.fitHeight;
            }
          }
        }
        ({left,top}=automatic);
        height=automatic.fitHeight??height;
      }
      left=clamp(left,lim.left,lim.right-width);top=clamp(top,lim.top,lim.bottom-height);
      if(keyboard){
        const lead=editor.getBoundingClientRect().top-panel.getBoundingClientRect().top+scroll.scrollTop*z;
        top=Math.max(view.top,Math.min(top,view.visibleBottom-Math.max(112,lead+88)));
      }
      const next={left,top,width,height,z,compact:Number(compact)};
      if(restore||!placed||Object.keys(next).some(k=>Math.abs(placed[k]-next[k])>=.02)){
        interrupt();
        const resized=placed&&(placed.width!==width||placed.height!==height||placed.z!==z||placed.compact!==next.compact);
        const mark=restore||(resized?readingMark(readingPreview):null);
        placed=next;
        // CSS zoom re-typesets the live text, unlike stretching a compositor
        // layer. Coordinates remain in screen pixels and are converted once.
        Object.assign(panel.style,{zoom:String(z),left:left/z+'px',top:top/z+'px',right:'auto',bottom:'auto',
          width:width/z+'px',height:height/z+'px'});
        if(config.material)panel.style.setProperty('--note-ui-scale',String(Math.min(1,1.2/z)));
        // Allow a fingertip to miss the visible fold by 22 screen pixels
        // regardless of paper zoom. The handle starts inside a 1px border.
        panel.style.setProperty('--slip-grip-outset',(1+22/z)+'px');
        panel.dataset.slipScale=String(z);
        if(mark?.el?.isConnected){
          const offset=readingPreview||searchResult?Math.max(mark.offset,8-mark.el.offsetHeight):mark.offset;
          scroll.scrollTop=mark.el.offsetTop-offset;
        }
        else if(mark?.top!=null)scroll.scrollTop=mark.top;
        lastTop=scroll.scrollTop;
      }
      if(keyboard)keepCaret(view,z);
      else if(panel.hasAttribute('data-note-keyboard'))clearKeyboard();
    }
    function clearKeyboard(){
      panel.removeAttribute('data-note-keyboard');editor?.style.removeProperty('--note-keyboard-inset');
      win.clearTimeout(keyboardSettle);keyboardSettle=0;
    }
    function releaseEditor(){
      clearKeyboard();editor=null;
      if(keyboardFrame){win.cancelAnimationFrame(keyboardFrame);keyboardFrame=0;}
    }
    function keepCaret(view,z){
      panel.setAttribute('data-note-keyboard','');
      const area=scroll.getBoundingClientRect(),bottom=Math.min(view.visibleBottom,area.bottom),
        header=scroll.querySelector('.study-material__header'),top=Math.max(view.top,area.top,header?.getBoundingClientRect().bottom||0);
      revealNoteCaret(editor,scroll,top,bottom,z,()=>{
        scheduleKeyboard();
        win.clearTimeout(keyboardSettle);keyboardSettle=win.setTimeout(scheduleKeyboard,65);
      });
    }
    function scheduleKeyboard(){
      if(keyboardFrame)return;
      keyboardFrame=win.requestAnimationFrame(()=>{keyboardFrame=0;reflow();});
    }
    panel.addEventListener('focusin',e=>{
      if(e.target.matches?.('.study-notes__field,.study-notes__ref-input')){editor=e.target;scheduleKeyboard();}
    });
    panel.addEventListener('mousedown',e=>{
      // Keep the IME open until the + click can focus the address field.
      if(e.button===0&&editor&&panel.hasAttribute('data-note-keyboard')&&
        e.target.closest('.study-notes__search-toggle'))e.preventDefault();
    });
    panel.addEventListener('focusout',e=>{
      if(!editor||e.target!==editor)return;
      const lifted=panel.hasAttribute('data-note-keyboard');
      releaseEditor();
      // Do not move a lifted slip between press and click. The next frame
      // uses the new editor, if any, with the original pre-keyboard bounds.
      if(lifted)scheduleKeyboard();else reflow();
    });
    for(const type of ['input','click','keyup','select','selectionchange','compositionupdate','compositionend'])
      panel.addEventListener(type,e=>{if(editor&&e.target===editor)scheduleKeyboard();},true);
    function fitRect(box,kind){
      const z=placed?.z||getZoom(),resize=kind==='size';
      manual={left:box.left,top:box.top,width:resize?box.width/z:manual?.width,
        height:resize||automatic?.fitHeight?box.height/z:manual?.height};
      reflow();
      manual.left=placed.left;manual.top=placed.top;
      if(resize){manual.width=placed.width/z;manual.height=placed.height/z;}
    }
    function shape(){
      const b=panel.getBoundingClientRect();
      return {left:b.left,top:b.top,width:b.width,height:b.height};
    }
    let blockTap=false,tapButton=null;
    const headerHold=320;
    function endAdjust(){
      if(!adjust)return;
      const {timer,handle,id}=adjust;
      win.clearTimeout(timer);adjust=null;delete panel.dataset.adjust;
      if(handle.hasPointerCapture(id))handle.releasePointerCapture(id);
    }
    // One owner for the entire header. Transfer capture only once a hold
    // wins, so a short tap is still a native button click (including IME).
    head.addEventListener('click',e=>{
      if(blockTap&&e.detail){e.stopImmediatePropagation();e.preventDefault();}
    },true);
    head.oncontextmenu=e=>{if(!collapsed)e.preventDefault();};
    head.addEventListener('touchstart',e=>{
      if(e.touches.length>1){blockTap=true;tapButton=null;endAdjust();}
    },{passive:true});
    // Chromium can swallow the first compatibility click after a fast drag.
    // Consume a validated tap once while touch activation is still live.
    // A native mouse/keyboard click, or a collapsed tab, needs no proxy.
    head.addEventListener('touchend',e=>{
      const tapped=tapButton;tapButton=null;
      if(collapsed||!e.cancelable||e.defaultPrevented)return;
      if(blockTap){e.preventDefault();return;}
      if(tapped&&!e.touches.length&&head.contains(tapped)&&tapped.contains(e.target)){
        e.preventDefault();blockTap=true;tapped.click();
      }
    },{passive:false});
    function sizeFrom(handle,kind,keyTarget=handle){
      handle.addEventListener('pointerdown',e=>{
        if(e.button!==0||e.isPrimary===false||adjust||collapsed)return;
        const tool=kind==='move'&&!name.contains(e.target);
        if(kind==='move'){blockTap=false;tapButton=null;}
        const press=adjust={id:e.pointerId,handle,x:e.clientX,y:e.clientY,box:shape(),start:clock(),tool};
        const start=()=>{
          if(adjust!==press||collapsed||panel.hidden)return;
          if(tool)blockTap=true;
          panel.dataset.adjust=kind;handle.setPointerCapture(press.id);
        };
        if(tool){
          // Mouse has no implicit touch capture; retain the release even
          // when a quick movement has already left the toolbar.
          if(e.pointerType==='mouse')e.target.setPointerCapture(e.pointerId);
          press.timer=win.setTimeout(start,headerHold);
        }else{
          e.preventDefault();start();keyTarget.focus({preventScroll:true});
        }
      },true);
      handle.onpointermove=e=>{
        if(adjust?.id!==e.pointerId||adjust.handle!==handle)return;
        const {box,x,y}=adjust,dx=e.clientX-x,dy=e.clientY-y;
        if(!panel.dataset.adjust){
          if(Math.hypot(dx,dy)>8)blockTap=true;
          return;
        }
        if(kind==='move'){
          fitRect({...box,left:box.left+dx,top:box.top+dy},kind);
        }
        else{
          const lim=limits();
          fitRect({...box,width:Math.min(box.width+dx,lim.right-box.left),height:Math.min(box.height+dy,lim.bottom-box.top)},kind);
        }
      };
      const stop=e=>{
        if(adjust?.id!==e.pointerId||adjust.handle!==handle)return;
        // Transferring implicit touch capture from an icon to the header
        // dispatches a bubbling lostpointercapture on the old child.
        if(e.type==='lostpointercapture'&&e.target!==handle)return;
        if(adjust.tool){
          if(e.type!=='pointerup'||clock()-adjust.start>=headerHold||
             Math.hypot(e.clientX-adjust.x,e.clientY-adjust.y)>8)blockTap=true;
          if(!blockTap&&e.pointerType==='touch')tapButton=e.target.closest('button:enabled');
        }
        if(kind==='move'&&!adjust.tool&&config?.onRetarget){
          const tap=e.type==='pointerup'&&clock()-adjust.start<headerHold&&
            Math.hypot(e.clientX-adjust.x,e.clientY-adjust.y)<=7;
          endAdjust();
          blockTap=true;
          if(tap)name.click();
          return;
        }
        endAdjust();
      };
      for(const event of ['pointerup','pointercancel','lostpointercapture'])handle.addEventListener(event,stop);
      keyTarget.onkeydown=e=>{
        const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!d||collapsed)return;
        e.preventDefault();const b=shape(),step=e.shiftKey?32:12,x=d[0]*step,y=d[1]*step;
        fitRect({left:b.left+(kind==='move'?x:0),top:b.top+(kind==='move'?y:0),
          width:b.width+(kind==='size'?x:0),height:b.height+(kind==='size'?y:0)},kind);
      };
    }
    sizeFrom(head,'move',name);sizeFrom(resize,'size');
    function labelTitle(){
      if(!config)return;
      const study=config.kind==='study';
      if(!study&&!activeRow)return;
      const label=study?(config.material?'经文资料 ':'思考问答 ')+config.fullTitle:activeRow.name+' '+activeRow.display+(config.label?'（'+config.label+'）':'');
      name.toggleAttribute('data-switch-location',!collapsed&&!!config.onRetarget);
      if(!collapsed&&config.onRetarget){
        name.setAttribute('aria-haspopup','dialog');
        name.title='点按切换经文出处，拖动移动浮窗';
        name.setAttribute('aria-label',label+'，切换经文出处');
        return;
      }
      name.removeAttribute('aria-haspopup');
      name.setAttribute('aria-label',label+(collapsed?'，展开'+(study?(config.material?'资料':'问答'):'经文')+'浮窗':'，用方向键移动浮窗'));
      name.title=label+(collapsed?'；点击展开':'；拖动标题栏移动，也可使用方向键');
    }
    function collapse(value,afterFold){
      if(value)automatic=null;
      interrupt();
      endAdjust();blockTap=false;tapButton=null;
      const play=collapsed!==value?win.V25DeskMotion?.capture(panel):null;
      type?.hide();
      const focused=panel.contains(doc.activeElement);
      if(value&&!collapsed){
        foldedMark=readingMark();releaseEditor();resumePick=picking?.suspend();
        clearCopy();onHide?.();
      }
      collapsed=value;panel.toggleAttribute('data-collapsed',value);
      const target=value&&dock?dock:config?.portal||home;
      if(panel.parentNode!==target)target.append(panel);
      minimize.textContent=value?'':'−';minimize.title=(value?'展开':'收起')+(config.kind==='study'?(config.material?'资料':'问答'):'经文')+'浮窗';
      minimize.setAttribute('aria-label',minimize.title);minimize.setAttribute('aria-expanded',String(!value));
      labelTitle();placed=null;
      if(!value){
        resumePick?.();resumePick=null;
        reflow(foldedMark);foldedMark=null;
      }
      else{
        // The folded tab is a control on the desk, not miniature body text.
        panel.style.zoom='1';panel.dataset.slipScale='1';
        afterFold?.();
        if(dock)dock.scrollTop=dock.scrollHeight;
        if(focused)name.focus({preventScroll:true});
      }
      play?.(panel);
    }
    function shelve(portal,onJump,onPin){
      const source=config;
      // Detach from a transient citation or a fullscreen caller without
      // rebuilding the verse stream or retaining callbacks into that screen.
      config={kind:source.kind,label:source.label,rows:source.rows,cited:source.cited,
        keywords:source.keywords,portal,onJump,onPin};
      collapse(true,()=>source.onClose?.('pin',false));
    }
    function close(reason='dismiss',restore=false){
      if(!config)return;
      endAdjust();blockTap=false;tapButton=null;
      type?.hide();
      if(reason==='dismiss'&&config.guard?.(()=>close('confirmed-exit',restore)))return;
      win.V25DeskMotion?.stop(panel);
      resumePick=null;foldedMark=null;searchMark=null;collapsed=false;
      panel.removeAttribute('data-collapsed');
      interrupt();automatic=null;source=null;placed=null;
      releaseEditor();picking?.close();clearCopy();onHide?.();
      const closed=config;closed.onDispose?.();config=null;panel.hidden=true;notePicked=[];noteFooter.remove();
      rows=[];stream=null;activeRow=null;scroll.replaceChildren();
      if(panel.parentNode!==home)home.append(panel);
      closed.onClose?.(reason,restore);
      if(restore&&(doc.activeElement===doc.body||panel.contains(doc.activeElement)))stage.focus({preventScroll:true});
    }
    function updateNotePicks(){
      const picker=config?.picker;if(!picker)return;
      for(const el of scroll.querySelectorAll('[data-note-pick-option]')){
        const ref=noteOptions.get(el),pressed=picker.selected(notePicked,ref),used=!!picker.has?.(ref);
        el.setAttribute('aria-pressed',String(pressed));el.setAttribute('aria-disabled',String(used));
        if(ref.lo!=null)el.toggleAttribute('data-selected-verse',pressed);
      }
      const count=notePicked.length,error=count&&picker.error(notePicked),label=notePicked.map(picker.label).join('；');
      noteStatus.textContent=error||(count===1?'已选：'+label:count?'已选 '+count+' 处':'轻点经节或章标题');
      noteStatus.title=label;
      noteStatus.toggleAttribute('data-error',!!error);
      noteConfirm.disabled=!count||!!error;
    }
    function bindNoteOption(el,ref){
      noteOptions.set(el,ref);el.dataset.notePickOption='';
      el.setAttribute('aria-label','选择：'+ref.name+' '+ref.display);
      el.addEventListener('click',()=>{
        const picker=config?.picker;
        if(!picker||!picker.selected(notePicked,ref)&&picker.has?.(ref))return;
        notePicked=picker.toggle(notePicked,ref);updateNotePicks();
      });
      if(el.tagName!=='BUTTON'){
        el.tabIndex=0;el.setAttribute('role','button');
        el.addEventListener('keydown',e=>{
          if(e.key!=='Enter'&&e.key!==' ')return;
          e.preventDefault();if(!e.repeat)el.click();
        });
      }
    }
    function renderChunk(n){
      const {chapter,rows}=stream.chunks[n],section=node('section','compare-slip__chunk');
      section.dataset.chunk=String(n);section.dataset.chapter=String(chapter);
      const heading=node('h2','compare-slip__chapter-title'),title='第 '+chapter+' 章',{code,name,short}=stream.book;
      if(config.picker){
        const control=btn('study-chapter-pick',title,title);
        bindNoteOption(control,{id:code+'.'+chapter,code,name,short,ch:chapter,display:chapter+'章'});
        heading.append(control);
      }else{
        heading.textContent=title;heading.dataset.studyChapter=code+'.'+chapter;
        if(!config.readOnly&&select?.onStudy){heading.tabIndex=0;heading.setAttribute('aria-description',select.onWriteNote?'长按或按回车选择整章，写笔记或查看资料。':'长按或按回车选择整章，查看经文问答。');}
      }
      section.append(heading);
      let paragraph;
      for(const row of rows){
        for(const text of row.titles)section.append(node('h3','compare-slip__section-title',text));
        if(!paragraph||row.paragraph||row.titles.length){
          paragraph=node('p','compare-slip__paragraph');section.append(paragraph);
        }else paragraph.append(doc.createTextNode(' '));
        const verses=row.lo===row.hi?String(row.lo):row.lo+'–'+row.hi;
        const text=node('span','compare-slip__verse'),num=node('sup','compare-slip__ref',verses);
        text.dataset.ref=row.ref;text.dataset.verseId=row.id;
        if(config.picker){
          text.setAttribute('aria-description',row.text);bindNoteOption(text,row);
        }
        const cited=config.cited.has(row.id);
        if(cited)text.dataset.cited='';
        text.append(num);
        if(cited&&config.keywords?.length)win.V25Words.paint(text,row.text,config.keywords);
        else text.append(doc.createTextNode(row.text));
        paragraph.append(text);
      }
      return section;
    }
    function gather(){
      rows=Array.from(scroll.querySelectorAll('[data-verse-id]'),el=>({el,row:stream.byRef.get(el.dataset.ref)}));
      panel.dataset.chunkCount=String(scroll.childElementCount);
      if(config.picker)updateNotePicks();else picking?.render();
    }
    function aim(row,node){
      if(!row||!config)return;
      // A media query can change line breaks before the first resize event.
      // Remember the named verse while reading, never re-sample it from an
      // intermediate layout. Each search window owns just its live element.
      if(config.searchResult){
        const el=node||rows.find(p=>p.row.id===row.id)?.el;
        searchMark=el?{el,offset:el.offsetTop-scroll.scrollTop}:null;
      }
      activeRow=row;bookTitle.textContent=row.short||row.name;refTitle.textContent=row.display;labelTitle();
      panel.dataset.chapter=String(row.ch);
      if(row.page!==null)panel.dataset.page=String(row.page);else delete panel.dataset.page;
      jump.disabled=row.page===null;
      jump.title='在主书查看 '+row.short+' '+row.display;
      jump.setAttribute('aria-label',jump.title);
      const key=row.code+':'+row.ch;
      if(lastChapter!==key){lastChapter=key;config.onRead?.({bookCode:row.code,bookName:row.name,page:row.page,ref:row.ref});}
    }
    function firstVisible(y=scroll.scrollTop+1){
      return rows.find(p=>p.el.offsetTop+p.el.offsetHeight>y)||rows.at(-1);
    }
    function readScroll(){
      const y=scroll.scrollTop+Math.min(23,scroll.clientHeight*.12);
      // Multiple verses can share a line. Follow its first visible verse
      // rather than skipping to the last verse starting on the same line.
      const first=firstVisible(y);aim(first?.row,first?.el);
    }
    function atEdge(direction,gap=2){
      return direction>0?scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop<=gap:scroll.scrollTop<=gap;
    }
    function extend(direction){
      if(!config||collapsed||!stream)return;
      const range=windowRange(lo,hi,direction,stream.chunks.length-1);
      if(lo===range.lo&&hi===range.hi)return;
      // Hold a visible verse at the same screen coordinate across inserts
      // and evictions. There are never more than three mounted chapters.
      const start=firstVisible(),delta=start?start.el.offsetTop-scroll.scrollTop:0;
      const oldFirst=scroll.firstElementChild,oldLast=scroll.lastElementChild;
      if(range.lo<lo){if(range.hi<hi)oldLast.remove();scroll.prepend(renderChunk(range.lo));}
      if(range.hi>hi){if(range.lo>lo)oldFirst.remove();scroll.append(renderChunk(range.hi));}
      lo=range.lo;hi=range.hi;gather();
      if(start?.el.isConnected)scroll.scrollTop=start.el.offsetTop-delta;
      lastTop=scroll.scrollTop;loadedAt=clock();
    }
    scroll.addEventListener('scroll',()=>{
      if(!config||collapsed||!stream)return;
      const top=scroll.scrollTop,delta=top-lastTop;
      if(Math.abs(delta)<.5)return;
      lastTop=top;readScroll();
      const direction=Math.sign(delta);
      if(atEdge(direction,Math.min(120,scroll.clientHeight*.45)))extend(direction);
    },{passive:true});
    scroll.addEventListener('wheel',e=>{
      if(!e.deltaY||e.ctrlKey||e.metaKey||clock()-loadedAt<55)return;
      onUse?.();
      const direction=Math.sign(e.deltaY);if(atEdge(direction))extend(direction);
    },{passive:true});
    let touch=null;
    scroll.addEventListener('touchstart',e=>{const t=e.touches[0];touch=e.touches.length===1?{y:t.clientY,x:t.clientX,top:atEdge(-1),bottom:atEdge(1)}:null;},{passive:true});
    scroll.addEventListener('touchend',e=>{
      const t=e.changedTouches[0],start=touch;touch=null;if(!t||!start||clock()-loadedAt<55)return;
      const dy=t.clientY-start.y;
      if(Math.abs(dy)<34||Math.abs(dy)<Math.abs(t.clientX-start.x)*1.35)return;
      if(dy<0&&start.bottom&&atEdge(1))extend(1);
      if(dy>0&&start.top&&atEdge(-1))extend(-1);
    },{passive:true});
    scroll.addEventListener('touchcancel',()=>{touch=null;},{passive:true});
    panel.addEventListener('pointerdown',()=>{interrupt();if(!collapsed)onUse?.();},true);
    panel.addEventListener('keydown',interrupt,true);
    panel.addEventListener('wheel',interrupt,{capture:true,passive:true});
    panel.addEventListener('focusin',()=>{if(!collapsed)onUse?.();});
    panel.addEventListener('keydown',e=>{
      if(e.isComposing||e.keyCode===229)return;
      if(e.target!==scroll)return;
      const dir=['PageDown','ArrowDown','End',' '].includes(e.key)?(e.shiftKey&&e.key===' '?-1:1):
        ['PageUp','ArrowUp','Home'].includes(e.key)?-1:0;
      if(dir&&atEdge(dir))extend(dir);
    });
    // Pin is not navigation. The preview's DOM belongs to its caller and is
    // about to disappear. Transfer only its layout and live reading anchor.
    function pinState(){
      if(!placed||!activeRow||!stream)return null;
      const mark=readingMark(true);
      return {box:{...placed},lo,hi,top:scroll.scrollTop,offset:mark?.offset};
    }
    function show(seed){
      const selected=config.rows,row=seed||selected[0];
      if(!row)return;
      config.cited=new Set((config.highlightRows??selected).map(v=>v.id));
      stream=scripture.index(row.code);lo=hi=row.chunk;
      const pinned=config.pinned;
      if(pinned){
        // Keep the neighbouring chunks: a verse can straddle the viewport
        // when the reader has already scrolled into the next chapter.
        lo=pinned.lo;hi=pinned.hi;
        scroll.replaceChildren(...Array.from({length:hi-lo+1},(_,i)=>renderChunk(lo+i)));gather();
        const anchor=rows.find(r=>r.row.id===row.id)?.el;
        scroll.scrollTop=anchor&&pinned.offset!=null?anchor.offsetTop-pinned.offset:pinned.top;
        lastTop=scroll.scrollTop;loadedAt=0;aim(row);return;
      }
      scroll.replaceChildren(renderChunk(row.chunk));gather();
      let target=rows.find(r=>r.row.id===row.id)?.el;
      // If the requested verse is near the bottom, include some following
      // context so it can still be aligned without showing blank filler.
      if(target&&target.offsetTop-8>scroll.scrollHeight-scroll.clientHeight&&hi<stream.chunks.length-1){
        scroll.append(renderChunk(++hi));gather();
      }
      scroll.scrollTop=target?Math.max(0,target.offsetTop-8):0;
      lastTop=scroll.scrollTop;loadedAt=0;aim(row);
    }
    function open(settings){
      const study=settings.kind==='study';
      if(study?typeof settings.render!=='function':!settings.rows?.length)return false;
      close('replace');
      config=settings;lastChapter=null;lastTop=0;activeRow=null;
      source=settings.origin||nextSource();
      // The full-screen library, deck and SeeVerse hide the paper camera.
      // Keep these previews legible regardless of its zoom or fold state.
      panel.toggleAttribute('data-reading-preview',config.kind==='note-citation'||config.kind==='seeverse'||
        (config.kind==='memory'&&doc.documentElement.hasAttribute('data-phone-finder')));
      panel.dataset.kind=config.kind;panel.hidden=false;
      panel.toggleAttribute('data-material',!!config.material);
      panel.setAttribute('aria-label',config.ariaLabel||'经文对照浮窗');
      scroll.setAttribute('aria-label',study?(config.material?'经文资料列表':'思考问答列表'):'浮窗经文');
      for(const [attr,value] of pickingHints){
        if(study||config.picker||config.readOnly||value===null)scroll.removeAttribute(attr);
        else scroll.setAttribute(attr,value);
      }
      exit.title=study?(config.material?'关闭资料浮窗':'关闭问答浮窗'):'关闭经文浮窗';exit.setAttribute('aria-label',exit.title);
      if(study){bookTitle.textContent=config.material?'经文资料':'思考问答';refTitle.textContent=config.title;}
      back.hidden=!config.onBack;jump.hidden=!config.onJump;pin.hidden=!config.onPin;minimize.hidden=!!config.picker||!!config.readOnly;
      copySource(config);
      if(config.picker)panel.insertBefore(noteFooter,resize);
      // Same screen pixels, including a manually resized preview. Subsequent
      // dragging, zooming and viewport clamping follow the normal manual path.
      const box=config.pinned?.box,z=getZoom();
      manual=box?{left:box.left,top:box.top,width:box.width/z,height:box.height/z}:null;
      foldedMark=null;panel.removeAttribute('style');
      type?.paint();
      collapse(false);
      if(study){scroll.scrollTop=0;config.render(scroll);}
      else show(config.seed);
      if(config.focus)scroll.focus({preventScroll:true});
      if(!config.pinned&&placed){
        const cue=automatic?.cue;
        const from=source?.from||(cue&&{x:(cue.left+cue.right)/2,y:(cue.top+cue.bottom)/2});
        stopArrival=arrive(panel,from,placed,()=>{stopArrival=null;});
      }
      return true;
    }
    function forgetSelection(){
      resumePick=null;endAdjust();blockTap=!!tapButton;tapButton=null;
      releaseEditor();picking?.close();clearCopy();type?.hide();
    }
    // A lightweight host has no main book to transfer to. Release the
    // citation's ownership once, without reparenting or rebuilding the stream.
    function detachLocal(){
      const release=config.onClose;
      config.onClose=null;
      release?.('local-pin',false);
    }
    function markLocal(fixed){
      panel.toggleAttribute('data-local-pin',fixed);
      pin.setAttribute('aria-pressed',String(fixed));
      pin.title=fixed?'取消固定':'固定经文浮窗';
      pin.setAttribute('aria-label',pin.title);
    }
    return {panel,scroll,bounds,pinState,forgetSelection,detachLocal,markLocal,open,close,collapse,shelve,reflow,picking,copySource,is:(kind)=>config?.kind===kind,
      limit:()=>config?.onLimit,ownsTarget:target=>panel.contains(target)||!!picking?.ownsQuestion(target),
      reopen:mode=>config?.onReopen?.(mode),focus:()=>scroll.focus({preventScroll:true})};
  }
  function mount({stage,scripture,onRead,feedback=()=>{},onJump,marks,selectedBox,onBegin,memory,onStudy,hasStudy,onWriteNote,prepareQuestion,onHide,localPins=false,onLocalReader}){
    const doc=stage.ownerDocument,win=doc.defaultView,home=doc.createElement('div'),dock=doc.createElement('div');
    const limitNote=doc.createElement('div');
    win.V25DeskMotion=deskMotion(win);
    home.id='v25-compare-layer';dock.id='v25-compare-tabs';
    dock.setAttribute('role','group');dock.setAttribute('aria-label','已收起的浮窗');
    limitNote.id='v25-compare-limit';limitNote.setAttribute('role','status');
    stage.parentElement.append(home,dock,limitNote);
    // The ordinary reader can give a wrapped row of tabs real space.
    // Do not change the paper camera or the user's saved reading address.
    new win.ResizeObserver(([entry])=>{
      const h=Math.ceil(entry.contentRect.height);
      if(h)doc.documentElement.style.setProperty('--desk-tab-height',h+'px');
      else doc.documentElement.style.removeProperty('--desk-tab-height');
    }).observe(dock);
    let limitTimer;
    function clearLimit(){
      clearTimeout(limitTimer);limitNote.textContent='';
    }
    function showLimit(notify){
      clearLimit();
      const message=`已有 ${MAX_PINNED} 个浮窗，请先关闭一个。`;
      if(notify){notify(message);return;}
      limitNote.textContent=message;
      limitTimer=setTimeout(()=>{limitNote.textContent='';},3500);
    }
    const wide=win.matchMedia('(min-width:800px)'),canZoom=win.CSS?.supports?.('zoom','1');
    const getZoom=()=>slipScale(Number(stage.dataset.scale),canZoom&&wide.matches);
    let clock=0,citationAnchor=null;
    const searches=[],searchLayer=doc.createElement('div');
    // A selection inside a search hit can open a fixed comparison or an
    // editor. Bring that desk forward without closing the hit or its list.
    // At equal depth the regular citation preview still comes last.
    searchLayer.id='v25-search-windows';home.before(searchLayer);
    let raised=null;
    function raise(pin){
      raised=pin;
      home.style.zIndex=pin?'49':'';
    }
    const opts={stage,scripture,dock,getZoom,nextSource:openingSource(doc,selectedBox),obstacles(panel){
      // A modal hides the desk, but not another reference in the same article.
      const dialog=panel.closest('dialog[open]');
      if(dialog)return previews.filter(r=>r.panel!==panel&&!r.panel.hidden&&dialog.contains(r.panel))
        .map(r=>r.bounds()).filter(Boolean);
      const boxes=[...expanded(),preview].filter(r=>r.panel!==panel&&!r.panel.hidden).map(r=>r.bounds()).filter(Boolean);
      if(dock.childElementCount){
        const r=dock.getBoundingClientRect();
        if(r.width&&r.height)boxes.push({left:r.left,right:r.right,top:r.top,bottom:r.bottom,head:r.bottom});
      }
      return boxes;
    }};
    const pickingFor=(reader,onFloat)=>marks&&{marks,memory,onStudy,hasStudy,onWriteNote,onFloat,prepareQuestion,
      begin(){onBegin?.();clearSelection(reader());}};
    // An article can borrow one sibling from this same bounded pool. Neither
    // the sibling nor a shelved preview consumes a fixed or search slot.
    const previews=[],detached=new Set();
    const visibleLocal=()=>previews.filter(r=>!r.panel.hidden).sort((a,b)=>b.used-a.used);
    let preview,companion=null;
    const attached=reader=>reader===preview||reader===companion;
    preview=makePreview();
    function usePreview(reader){
      if(localPins){
        reader.used=++clock;
        visibleLocal().forEach((r,i)=>r.panel.style.zIndex=String(50-i));
        return;
      }
      if(!attached(reader)){used(reader);return;}
      if(!companion)return;
      reader.used=++clock;
      // Keep pointer stacking in sync with Back, without moving a live
      // reader in the DOM (which would blur controls or reset selection).
      for(const p of [preview,companion])p.panel.style.zIndex=p===reader?'50':'49';
    }
    function releasePreview(reader){
      if(detached.delete(reader))reader.markLocal(false);
      reader.panel.style.removeProperty('z-index');
      if(reader===companion){
        companion=null;
        reader.panel.dataset.role='kept';
        reader.panel.id='v25-kept-'+(previews.indexOf(reader)+1);
      }
      if(raised===reader)raise(null);
    }
    function makePreview(){
      const id=previews.length?'v25-kept-'+(previews.length+1):'v25-scripture-preview';
      const reader=createWindow({...opts,id,role:'preview',dock,
        onShelf:()=>shelvePreview(reader),onExpand:()=>activate(reader),
        onUse:()=>usePreview(reader),onHide:()=>releasePreview(reader),
        select:pickingFor(()=>reader,(locs,notice)=>openSelection(locs,notice,attached(reader)&&reader))});
      previews.push(reader);
      if(localPins){reader.markLocal(false);onLocalReader?.(reader);}
      win.V25OverlayBack.register(reader.panel,{layer:()=>localPins||attached(reader)||reader===raised?49:46,
        order:()=>!localPins&&reader===preview&&!companion?clock+1:reader.used,
        active:()=>!reader.panel.hidden&&!reader.panel.hasAttribute('data-collapsed'),
        dismiss:()=>reader.close('dismiss',true)});
      return reader;
    }
    function sparePreview(onLimit){
      const free=previews.find(p=>!attached(p)&&p.panel.hidden);
      if(free)return free;
      if(previews.length>MAX_PINNED){showLimit(onLimit);return null;}
      return makePreview();
    }
    // Reserve both citation slots even when several local windows stay open.
    // Unpin in place: the next outside gesture dismisses that window.
    function toggleLocal(reader){
      if(detached.has(reader)){
        reader.markLocal(!reader.panel.hasAttribute('data-local-pin'));
        return;
      }
      if(detached.size>=MAX_EXPANDED){
        (reader.limit()||feedback)(`已固定 ${MAX_EXPANDED} 个浮窗，请先关闭一个。`);
        return;
      }
      const next=reader===preview?sparePreview(reader.limit()):preview;
      if(!next)return;
      reader.panel.id='v25-kept-'+(previews.indexOf(reader)+1);
      reader.panel.dataset.role='kept';
      if(reader===companion)companion=null;
      else{
        preview=next;
        preview.panel.id='v25-scripture-preview';
        preview.panel.dataset.role='preview';
      }
      detached.add(reader);
      reader.markLocal(true);
      reader.detachLocal();
    }
    function dismissLoose(event){
      if(event?.target?.closest?.('#sv-context-picker'))return;
      for(const r of detached)if(!r.panel.hasAttribute('data-local-pin')&&
          !(event&&r.ownsTarget(event.target)))r.close('outside');
    }
    if(localPins)doc.addEventListener('pointerdown',dismissLoose,true);
    function closeLocalPins(reason){for(const r of [...detached])r.close(reason);}
    function localBack(){
      const reader=localPins&&visibleLocal()[0];
      if(!reader)return false;
      if(reader.picking?.selection()?.length)reader.forgetSelection();
      else reader.close('dismiss',true);
      return true;
    }
    function shelvePreview(reader){
      if(!attached(reader)||reader.panel.hidden)return;
      const next=reader===preview?sparePreview(reader.limit()):preview;
      if(!next)return;
      const key=previews.indexOf(reader)+1;
      reader.panel.id='v25-kept-'+key;
      reader.panel.dataset.role='kept';
      if(reader===preview){
        preview=next;
        next.panel.id='v25-scripture-preview';next.panel.dataset.role='preview';
        next.panel.removeAttribute('data-collapsed');
      }
      reader.shelve(home,row=>{reader.close('jump');onJump?.(row);},
        (selected,seed)=>display(selected,{seed},{promote:reader}));
    }
    const pins=Array.from({length:MAX_PINNED},(_,i)=>{
      const pin=createWindow({...opts,id:i===0?'v25-compare':i===1?'v25-compare-alt':'v25-compare-'+(i+1),
        role:'fixed',home,dock,onExpand:()=>activate(pin),onUse:()=>used(pin),onHide:()=>{if(raised===pin)raise(null);closeCitation(pin.panel);onHide?.(pin.panel);},
        select:pickingFor(()=>pin,openSelection)});
      // Expanded fixed windows are still visible layers. Folded paper tabs are not.
      win.V25OverlayBack.register(pin.panel,{layer:()=>raised===pin?49:46,order:()=>pin.used,
        active:()=>!pin.panel.hidden&&!pin.panel.hasAttribute('data-collapsed'),
        dismiss:()=>pin.close('dismiss',true)});
      return pin;
    });
    const expanded=()=>[...pins,...searches,...previews].filter(pin=>pin!==preview&&!pin.panel.hidden&&!pin.panel.hasAttribute('data-collapsed'));
    function reposition(){for(const reader of [...expanded(),preview])reader.reflow();}
    win.addEventListener('v25-camera-changed',reposition);
    win.addEventListener('resize',reposition);
    win.visualViewport?.addEventListener('resize',reposition);
    win.visualViewport?.addEventListener('scroll',reposition);
    function used(pin){
      raise(!pin.is('search')&&searches.some(r=>!r.panel.hidden&&!r.panel.hasAttribute('data-collapsed'))?pin:null);
      pin.used=++clock;
      pin.panel.style.setProperty('--slip-priority',pin.used);
    }
    function makeRoom(keepOpen){
      const opened=expanded(),ordered=opened.filter(pin=>pin!==keepOpen&&pin!==companion).sort((a,b)=>a.used-b.used);
      // A preview borrows screen space, never a fixed-window slot.
      if(opened.length+Number(!preview.panel.hidden)>=MAX_EXPANDED)ordered[0]?.collapse(true);
    }
    function place(pin){
      // Reusing rank 0 for the newest result would cover both earlier
      // headers. Compact the surviving automatic windows in stacking order
      // only when adding/restoring a window, never during a title drag.
      if(searches.includes(pin)){
        const live=expanded().filter(item=>searches.includes(item)).sort((a,b)=>a.used-b.used);
        for(const [rank,item] of live.entries()){
          item.panel.dataset.searchCount=live.length+1;
          item.panel.dataset.searchRank=rank;
          item.reflow();
        }
        pin.panel.dataset.searchCount=live.length+1;
        pin.panel.dataset.searchRank=live.length;
      }
    }
    function activate(pin,keepOpen){
      if(pin.panel.hasAttribute('data-collapsed')){makeRoom(keepOpen);place(pin);pin.collapse(false);}
      used(pin);pin.focus();
    }
    function displaySlot(key,settings,{promote=false,keepOpen,onLimit}={}){
      const existing=pins.find(pin=>!pin.panel.hidden&&pin.key===key);
      if(existing)existing.copySource(settings);
      const target=existing||pins.find(pin=>pin.panel.hidden);
      if(!target){showLimit(onLimit);return false;}
      clearLimit();
      if(promote){
        const former=promote===true?preview:promote;
        if(settings.seed)settings.pinned=former.pinState();
        former.close('pin');
      }
      if(existing&&!settings.pinned){activate(existing,keepOpen);existing.reopen(settings.mode);return true;}
      if(!existing||target.panel.hasAttribute('data-collapsed'))makeRoom(keepOpen);
      target.key=key;
      if(settings.kind==='study'){target.panel.dataset.studyKey=key;delete target.panel.dataset.citation;}
      else{target.panel.dataset.citation=key;delete target.panel.dataset.studyKey;}
      const ok=target.open({focus:true,...settings});
      if(ok)used(target);
      return ok;
    }
    function display(rows,settings={},options){
      return displaySlot(rows.map(row=>row.id).sort().join('|'),{kind:'compare',label:'经文对照',rows,onRead,onJump,...settings},options);
    }
    function openStudy({key,title,fullTitle,render,restore,material=false,mode,focus=true,onReopen,onDispose,guard}){
      const fromPreview=restore&&previews.find(r=>attached(r)&&r.panel.contains(restore));
      const keepOpen=sourcePin(fromPreview?citationAnchor:restore);
      return displaySlot('study:'+key,{kind:'study',title,fullTitle,render,material,mode,focus,onReopen,onDispose,guard,ariaLabel:(material?'经文资料 ':'思考问答 ')+fullTitle,
        onClose(_,focus){if(focus&&restore?.isConnected&&restore.getClientRects().length)restore.focus({preventScroll:true});}},{keepOpen,promote:fromPreview});
    }
    function sourcePin(anchor){return pins.find(pin=>!pin.panel.hidden&&anchor&&pin.panel.contains(anchor));}
    function openSelection(locs,notice=feedback,fromPreview=false){
      const run=scripture.pinSelection(locs);
      if(!run.length){notice('未找到可固定的经文');return false;}
      const [a]=run,b=run.at(-1);
      return display(run,{label:'对照 · '+scripture.label(a,b)},fromPreview?{promote:fromPreview,keepOpen:sourcePin(citationAnchor)}:undefined);
    }
    function clearSelection(except){
      for(const reader of [...pins,...searches,...previews])if(reader!==except)reader.picking?.reset();
    }
    function refreshHighlights(){for(const reader of [...pins,...searches,...previews])if(!reader.panel.hidden&&!reader.is('note-pick'))reader.picking?.render();}
    function open(loc,{source}={}){
      const resolved=scripture.resolve(loc);
      if(!resolved.length){feedback('找不到此处经文');return false;}
      return display(resolved,{source:loc.ref||loc.verse?source:'directory'});
    }
    // Never copy only the resolvable subset of a compound reference.
    // A chapter citation can be represented by its first verse plus whole.
    function previewRows(locs){
      const targets=[];
      for(const loc of locs){
        const rows=scripture.resolve(loc);
        if(!rows.length||!(loc.ref||loc.verse)){feedback('未能读取完整经文');return [];}
        if(loc.whole){
          const first=rows[0];
          targets.push(...scripture.index(first.code).chunks[first.chunk].rows);
        }else targets.push(...rows);
      }
      return scripture.from(targets);
    }
    function choices(parts){
      return parts.map(locs=>{
        const rows=scripture.from(locs),a=rows[0],b=rows.at(-1);
        if(!a||rows.some(row=>row.code!==a.code))return null;
        const ref=scripture.label(a,b);
        return {locs,short:a.short+' '+ref,label:a.name+' '+ref};
      }).filter(Boolean);
    }
    // A search result uses the normal scripture reader and its own selection,
    // scroll and Back entry. It never commandeers the single citation picker
    // or writes to reading history before an explicit pin or jump.
    function searchReader(){
      const reader=createWindow({...opts,id:'v25-search-'+(searches.length+1),role:'preview',home:searchLayer,dock,
        onExpand:()=>activate(reader),onUse:()=>used(reader),onHide:()=>onHide?.(reader.panel),
        select:pickingFor(()=>reader,openSelection)});
      searches.push(reader);
      win.V25OverlayBack.register(reader.panel,{layer:49,order:()=>reader.used,
        active:()=>!reader.panel.hidden&&!reader.panel.hasAttribute('data-collapsed'),
        dismiss:()=>reader.close('dismiss',true)});
      return reader;
    }
    function openSearch(locs,settings){
      const rows=scripture.from(locs);
      if(!rows.length)return false;
      const key=rows.map(r=>r.id).join('|');
      clearLimit();
      const existing=searches.find(r=>!r.panel.hidden&&r.key===key&&r.query===settings.query);
      if(existing){activate(existing);return true;}
      const target=searches.find(r=>r.panel.hidden)||(searches.length<MAX_PINNED&&searchReader());
      if(!target){showLimit();return false;}
      makeRoom();place(target);
      target.key=key;target.query=settings.query;
      target.panel.dataset.citation=key;
      const ok=target.open({...settings,kind:'search',searchResult:true,rows,
        onPin:(chosen,seed)=>display(chosen,{seed,keywords:settings.keywords,highlightRows:settings.highlightRows},{promote:target}),
        onJump:row=>{if(Number.isInteger(row.page)){target.close('jump');settings.onJump(row);}},
        onClose(reason,focus){target.query=null;settings.onClose(reason,focus);}
      });
      if(ok)used(target);
      return ok;
    }
    function closeSearches(){for(const r of searches)r.close('account-changed');}
    function arrangeSearches(){for(const r of searches)r.reflow();}
    function openPreview(locs,settings){
      const rows=previewRows(locs);
      if(!rows.length||rows.some(row=>row.code!==rows[0].code))return false;
      if(settings.companion&&companion)return false;
      const target=settings.companion?sparePreview(settings.onLimit):preview;
      if(!target)return false;
      if(!localPins&&target.panel.hidden&&!settings.readOnly)makeRoom(settings.keepOpen);
      if(settings.companion){
        companion=target;
        target.panel.id='v25-scripture-companion';target.panel.dataset.role='preview';
      }
      const pin=(selected,seed)=>display(selected,settings.keywords?.length?
        {seed,keywords:settings.keywords,label:'对照 · 搜索命中'}:{seed,highlightRows:settings.highlightRows},
        {promote:target,keepOpen:settings.keepOpen,onLimit:settings.onLimit});
      const ok=target.open({...settings,rows,
        onPin:settings.readOnly?null:localPins?()=>toggleLocal(target):pin,
        onJump:settings.readOnly||localPins?null:settings.onJump||((row)=>{target.close('jump');onJump?.(row);})});
      if(ok){
        if(localPins||companion)usePreview(target);
        settings.onReader?.(target);
      }else if(target===companion)releasePreview(target);
      return ok;
    }
    function openNotePick(loc,{owner,picker,keywords,onClose}){
      const rows=Array.isArray(loc)?scripture.from(loc):scripture.resolve(loc);if(!rows.length||!owner?.isConnected)return false;
      const portal=owner.closest('#note-library');
      if(preview.panel.hidden&&!portal)makeRoom(sourcePin(owner));
      return preview.open({portal,kind:'note-pick',label:'选取关联经文',ariaLabel:'选取关联经文浮窗',rows,keywords,picker,
        focus:true,onBack:true,onClose});
    }
    // Portaling into the active dialog keeps the same preview interactive
    // above its caller, without a second scripture renderer or a new slot.
    function openCitation(reference,{anchor,portal,leaveLibrary,readOnly=false}={}){
      if(!reference?.locations?.length||!anchor?.isConnected||portal&&!portal.contains(anchor))return false;
      if(citationAnchor===anchor&&!preview.panel.hidden){preview.close('dismiss',true);return true;}
      const highlightRows=scripture.from(reference.locations.filter(loc=>!loc.whole));
      const keepOpen=sourcePin(anchor);
      const ok=openPreview(reference.locations,{kind:leaveLibrary?'note-citation':'footnote',label:'引用经文',ariaLabel:'引用经文浮窗',
        focus:true,anchor,portal,keepOpen,highlightRows,readOnly,
        onJump:leaveLibrary&&(row=>{
          preview.close('jump');
          onJump(row,leaveLibrary());
        }),
        onClose(reason,restore){
          // Promote the same live selection, not an inert window behind the library.
          if(reason==='pin'&&leaveLibrary)memory?.offerReturn(undefined,leaveLibrary());
          if(citationAnchor===anchor)citationAnchor=null;
          anchor.setAttribute('aria-expanded','false');
          if(restore&&anchor.isConnected)anchor.focus({preventScroll:true});
        }});
      if(ok){
        citationAnchor=anchor;
        anchor.setAttribute('aria-controls',preview.panel.id);anchor.setAttribute('aria-expanded','true');
      }
      return ok;
    }
    function closeCitation(container,restore=false){
      if(!citationAnchor||container&&!container.contains(citationAnchor))return false;
      preview.close('outside',restore);return true;
    }
    doc.addEventListener('pointerdown',e=>{
      if(citationAnchor&&!preview.ownsTarget(e.target)&&!e.target.closest?.('.scripture-cite,.pcz-control,.zoom-tools'))closeCitation();
    },true);
    // Persistent slots share one scope listener for the life of this desk.
    // Unlike starting another selection, a change of owner invalidates
    // folded selections and work still waiting on paper or the clipboard.
    win.addEventListener('paper-note-scope-changed',()=>{
      for(const reader of [...pins,...searches,...previews])reader.forgetSelection();
      clearLimit();closeSearches();
    });
    function closeMaterials(){
      for(const reader of previews)if(reader!==preview)reader.close('account-changed');
      for(const pin of pins)if(!pin.panel.hidden&&pin.panel.hasAttribute('data-material'))pin.close('account-changed');}
    return {open,openStudy,openSelection,openPreview,openSearch,closeSearches,arrangeSearches,
      hasSearch:()=>searches.some(r=>!r.panel.hidden&&!r.panel.hasAttribute('data-collapsed')),
      hasLocalPins:()=>detached.size>0,closeLocalPins,localBack,dismissLoose,
      openNotePick,openCitation,closeCitation,choices,get preview(){return preview;},clearSelection,refreshHighlights,closeMaterials};
  }
  return {mount,windowRange,slipScale,LIMIT,MAX_PINNED,MAX_EXPANDED,revealNoteCaret};
});
