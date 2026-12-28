/* The floating reader selects canonical verses, never line breaks or SVG ink. */
(() => {
  'use strict';
  function mount({panel,scroll,scripture,marks,current,begin,memory,onFloat,onStudy,hasStudy,onWriteNote,prepareQuestion,onPickChange,active=()=>true,external}){
    const doc=panel.ownerDocument,win=doc.defaultView,tools=win.PaperTextSelection;
    const picked=new Map();
    let detachBar=null,detachQuestion=null,compareMenu=null;
    let bar=null,form=null,contact=null,suppress=false,tapRow=null,focusId=null,serial=0,noticeTimer=0;
    const status=doc.createElement('div');status.className='compare-selection-status';status.setAttribute('role','status');panel.append(status);
    scroll.setAttribute('aria-keyshortcuts','Shift+Space');
    scroll.setAttribute('aria-description','长按经文开始整节选择，或按 Shift 加空格选择当前经节。');
    scroll.dataset.versePicking='';
    const verses=()=>Array.from(scroll.querySelectorAll(external?.verses||'.compare-slip__verse'));
    const label=external?.label||'浮窗经文选区';
    const targetAt=target=>target?.closest?.(onStudy?'.compare-slip__verse,[data-study-chapter]':'.compare-slip__verse');
    const rowOf=el=>el&&scripture.resolve({code:el.dataset.verseId.split('.')[0],ref:el.dataset.ref})[0];
    function itemOf(el){
      if(!el)return null;
      if(el.dataset.studyChapter){
        const [code,ch]=el.dataset.studyChapter.split('.');
        return {id:'chapter:'+el.dataset.studyChapter,code,ch:+ch,chapter:true};
      }
      return rowOf(el);
    }
    const locs=()=>[...picked.values()].filter(row=>!row.chapter).map(({code,ref})=>({code,ref}));
    const chapterObjects=()=>[...picked.values()].filter(row=>row.chapter).map(({code,ch})=>({code,ch}));
    function inkRows(){
      const chapters=chapterObjects();
      if(!chapters.length)return [...picked.values()];
      return marks()?.selection?.(locs(),chapters)||[];
    }
    const focus=()=>{if(!panel.hidden&&!panel.hasAttribute('data-collapsed'))scroll.focus({preventScroll:true});};
    function tell(message,delay=2200){
      win.clearTimeout(noticeTimer);status.textContent=message;
      noticeTimer=win.setTimeout(()=>status.textContent='',delay);
    }
    // The float has canonical text without downloading facsimiles. Its pen
    // shares *printed* highlight IDs with the book, however. Never ask for a
    // mark against unread ink, including the two neighbours the resolver
    // probes to find the end of a split verse.
    const delivery=win.V25PaperDelivery;let fetching=null,penJob=0;
    function paperIds(rows){
      if(!delivery)return [];
      const nums=new Set();
      for(const row of rows)if(Number.isInteger(row?.page)){
        const group=delivery.pagesFor(row.page&~1);group.forEach(n=>nums.add(n));
        nums.add(Math.min(...group)-1);nums.add(Math.max(...group)+1);
      }return [...nums];
    }
    function render(){
      const reader=marks()?.reader(),missing=new Set();
      function checked(row,read=reader){
        if(!row)return false;const ids=paperIds([row]);
        if(delivery&&!delivery.ready(ids)){ids.forEach(n=>missing.add(n));return false;}
        return read(row);
      }
      for(const el of verses()){
        el.toggleAttribute('data-selected-verse',picked.has(el.dataset.verseId));
        el.toggleAttribute('data-focused-verse',!picked.size&&focusId===el.dataset.verseId);
        if(reader){const row=rowOf(el);el.toggleAttribute('data-saved-verse',checked(row));}
      }
      for(const el of scroll.querySelectorAll('[data-study-chapter]')){
        el.toggleAttribute('data-selected-chapter',picked.has('chapter:'+el.dataset.studyChapter));
      }
      const rows=bar?inkRows():[],complete=reader&&marks().reader(true);
      const saved=!!rows.length&&!!complete&&rows.every(row=>checked(row,complete));
      // Never let a request for the same paper in a previous owner or
      // recycled slot repaint this one. The token, not just the IDs, matters.
      if(missing.size&&!panel.hidden&&!panel.hasAttribute('data-collapsed')){
        const ids=[...missing].sort((a,b)=>a-b),key=ids.join(',');
        if(fetching?.key!==key){
          const request=fetching={key};
          delivery.ensure(ids).then(()=>{
            if(fetching!==request)return;
            fetching=null;if(active())render();
          },()=>{if(fetching===request)fetching=null;});
        }
      }
      if(!bar)return;
      const hasChapter=chapterObjects().length>0;
      const pen=bar.querySelector('[data-highlight]');
      pen.disabled=!reader||!rows.length;pen.setAttribute('aria-pressed',String(saved));
      for(const action of ['copy','search','float'])bar.querySelector('[data-'+action+']').disabled=hasChapter;
      if(memory)bar.querySelector('[data-memorize]').disabled=hasChapter||!memory.accepts(locs());
      if(onStudy)tools.setStudyAvailable(bar.querySelector('[data-study]'),hasStudy(locs(),chapterObjects()));
      if(onWriteNote)bar.querySelector('[data-note]').disabled=!picked.size;
      tools.actionLabel(pen,saved?'取消高亮':'高亮');
      bar.setAttribute('aria-label',label+'，已选 '+picked.size+(hasChapter?' 项':' 节'));
    }
    function cancelContact(){
      if(contact)win.clearTimeout(contact.timeout);
      contact=null;
    }
    function reset(restore=false){
      compareMenu?.close();
      if(picked.size)onPickChange?.();
      cancelContact();serial++;picked.clear();
      const hadFocus=focusId!==null;focusId=null;
      if(bar){
        detachQuestion?.();detachQuestion=null;detachBar?.();detachBar=null;form?.dispose?.();form=null;bar.remove();bar=null;delete panel.dataset.selecting;render();
        if(restore)focus();
      }else if(hadFocus)render();
    }
    function prepare(){
      if(bar)return;
      begin();
      bar=tools.makeToolbar(doc,{copy,search,highlight,
        compare:!external&&tools.openVerseCompare&&win.V25VerseLinks&&compare,
        memorize:memory&&(()=>{if(!chapterObjects().length&&memory.add(locs(),tell))reset(true);}),
        float:another,note:onWriteNote&&writeNote,study:onStudy&&study,exit:()=>reset(true)},label,external?'在浮窗阅读':'另开对照');
      bar.dataset.floating='';
      panel.dataset.selecting='';
      panel.insertBefore(bar,scroll);
      detachBar=win.V25OverlayBack?.register(bar,{parent:external?null:panel,layer:external?50:4,dismiss:()=>reset(true)});
    }
    function pick(rows,toggle=false){
      if(!active()||!rows.length||form||panel.hidden||panel.hasAttribute('data-collapsed'))return;
      prepare();focusId=null;serial++;onPickChange?.();
      bar.querySelector('.paper-copy-field')?.remove();
      for(const row of rows){
        if(toggle&&picked.has(row.id))picked.delete(row.id);
        else picked.set(row.id,row);
      }
      if(!picked.size){reset(true);return;}
      render();focus();
    }
    function quote(){
      try{return scripture.quote(locs());}catch{tell('未能读取完整经文，请重试');return '';}
    }
    async function copy(){
      if(!picked.size||chapterObjects().length||form)return;
      const text=quote(),version=serial;
      if(!text)return;
      const ok=await tools.writeText(win,text);
      if(version!==serial||!bar)return;
      if(!ok&&!tools.fallbackCopy(doc,bar,text)){tell('无法自动复制，可手动复制');return;}
      reset(true);tell('已复制经文');
    }
    function search(){
      if(form||!picked.size||chapterObjects().length)return;
      const text=quote();if(!text)return;
      const close=()=>reset(true);
      const v=win.visualViewport;
      function place(){
        if(!bar||!form)return;
        const r=panel.getBoundingClientRect(),x=v?.offsetLeft||0,y=v?.offsetTop||0,w=v?.width||win.innerWidth,h=v?.height||win.innerHeight;
        bar.style.maxWidth=Math.max(1,w-16)+'px';bar.style.maxHeight=Math.max(1,h-16)+'px';
        const width=bar.offsetWidth;
        bar.style.left=Math.max(x+8,Math.min(r.left+(r.width-width)/2,x+w-width-8))+'px';
        bar.style.top=Math.max(y+8,Math.min(r.top+34,y+h-bar.offsetHeight-8))+'px';
      }
      const box=tools.makeSearchForm(doc,win,text,{valid:f=>form===f,cancel:close,resize:place,recordQuestion:prepareQuestion?.(locs())});
      serial++;form=box.form;bar.dataset.searchOpen='true';bar.dataset.questionPopover='';status.textContent='';
      bar.querySelector('[data-search]').setAttribute('aria-expanded','true');
      // A small or zoomed scripture slip cannot fit four lines, the caution and
      // the actions. Anchor a screen-sized paper card without resizing the slip.
      (panel.closest('dialog[open]')||doc.body).appendChild(bar);
      bar.append(form);place();box.field.focus({preventScroll:true});
      win.addEventListener('resize',place);v?.addEventListener('resize',place);v?.addEventListener('scroll',place);
      detachQuestion=()=>{win.removeEventListener('resize',place);v?.removeEventListener('resize',place);v?.removeEventListener('scroll',place);};
    }
    async function highlight(){
      const pen=bar?.querySelector('[data-highlight]');
      if(!pen||pen.disabled||!active())return;
      const rows=inkRows(),ids=paperIds(rows),ticket=++penJob,version=serial;
      const live=()=>ticket===penJob&&version===serial&&!!bar&&active();
      if(delivery&&!delivery.ready(ids)){
        try{await delivery.ensure(ids);}
        catch{if(live())tell('书页未能载入，请再试一次');return;}
        if(!live())return;
      }
      const saved=marks()?.toggle(rows,pen.getAttribute('aria-pressed')==='true');
      if(!saved)return;
      reset(true);tell((saved.remove?'已取消高亮':'已高亮')+(saved.durable?'':'（仅本次阅读）'));
    }
    function compare(){
      if(form||!active()||!picked.size||compareMenu?.open)return;
      // A joined row stores just its first ref for editing and highlighting.
      // Compare the entire printed range, never the window's original citation.
      const rows=[...picked.values()].filter(row=>!row.chapter)
        .map(({code,display})=>({code,ref:display}));
      compareMenu=tools.openVerseCompare(bar,scripture,rows,chapterObjects(),tell,menu=>{
        if(compareMenu!==menu)return false;
        compareMenu=null;return true;
      });
    }
    function another(){if(picked.size&&!chapterObjects().length&&onFloat(locs(),tell))reset();}
    function study(){if(picked.size&&onStudy(locs(),chapterObjects(),scroll))reset();}
    function writeNote(){if(picked.size&&onWriteNote(locs(),chapterObjects(),scroll))reset();}
    panel.addEventListener('copy',event=>{
      if(!active()||!picked.size||chapterObjects().length||form||!event.clipboardData||event.target?.closest?.('input,textarea,[contenteditable]'))return;
      const text=quote();if(!text)return;
      try{event.clipboardData.setData('text/plain',text);}catch{return;}
      event.preventDefault();reset(true);tell('已复制经文');
    },external?{signal:external.signal}:false);
    panel.addEventListener('keydown',event=>{
      if(!active()||event.isComposing||event.keyCode===229)return;
      if(event.key==='Escape'&&bar){
        event.preventDefault();event.stopImmediatePropagation();reset(true);
      }else if(event.target?.matches?.('[data-study-chapter]')&&(event.key==='Enter'||event.key===' ')){
        event.preventDefault();event.stopImmediatePropagation();pick([itemOf(event.target)],true);
      }else if((event.target===scroll||external&&scroll.contains(event.target))&&event.shiftKey&&(event.code==='Space'||event.key===' ')){
        const row=current();
        if(row){event.preventDefault();event.stopImmediatePropagation();pick([row],true);}
      }
    },external?{signal:external.signal,capture:true}:true);
    function invalidate(){
      // Do not accept a compatibility click from a previous press. A new
      // pointerdown clears suppression; keyboard clicks are independent.
      suppress=true;tapRow=null;penJob++;
      reset();fetching=null;win.clearTimeout(noticeTimer);status.textContent='';
    }
    // A continuous reader owns its own gestures, including pinch and swipe.
    // Reuse this selection model, not the competing long-press recognizer.
    if(external){
      external.signal.addEventListener('abort',()=>{
        invalidate();status.remove();
      },{once:true});
      return {render,reset,pick,ownsQuestion};
    }
    panel.addEventListener('pointerdown',()=>{suppress=false;tapRow=null;},true);
    panel.addEventListener('click',event=>{
      if(!active()||event.detail===0)return;
      // A touch's compatibility click may be retargeted to a nearby
      // actionable button after the toolbar has appeared under the finger.
      // Only a fresh pointerdown on the toolbar may activate that button.
      const crossed=bar&&tapRow&&bar.contains(event.target);
      if(!suppress&&!crossed)return;
      event.preventDefault();event.stopImmediatePropagation();
      if(!suppress&&crossed)pick([tapRow],true);
      suppress=false;tapRow=null;
    },true);
    scroll.addEventListener('pointerdown',event=>{
      cancelContact();
      if(!active()||event.button!==0||event.isPrimary===false||form)return;
      const el=targetAt(event.target),row=itemOf(el);if(!row)return;
      if(event.shiftKey&&event.pointerType==='mouse'){
        event.preventDefault();suppress=true;pick([row],true);return;
      }
      const press={id:event.pointerId,x:event.clientX,y:event.clientY,row,held:false,moved:false};
      contact=press;press.timeout=win.setTimeout(()=>{
        if(contact!==press||!el.isConnected||!active())return;
        const text=win.getSelection();
        if(text?.anchorNode&&scroll.contains(text.anchorNode))text.removeAllRanges();
        // Mounting the tools changes the text viewport; release must not
        // accidentally click a freshly appeared toolbar button.
        try{scroll.setPointerCapture(press.id);}catch{}
        press.held=true;suppress=true;
        pick([row]);
      },360);
    });
    scroll.addEventListener('pointermove',event=>{
      const press=contact;
      if(press&&press.id===event.pointerId&&Math.hypot(event.clientX-press.x,event.clientY-press.y)>8){
        press.moved=true;win.clearTimeout(press.timeout);
      }
    });
    scroll.addEventListener('pointerup',event=>{
      const press=contact;
      if(press?.id!==event.pointerId)return;
      cancelContact();
      if(press.held||press.moved)suppress=true;
      else if(event.pointerType==='touch')tapRow=press.row;
      if(press.held||!press.moved||event.pointerType!=='mouse')return;
      const native=win.getSelection();
      if(!native||native.isCollapsed||!native.toString().trim()||
         !scroll.contains(native.anchorNode)||!scroll.contains(native.focusNode))return;
      const range=native.getRangeAt(0);
      const rows=verses().filter(el=>range.intersectsNode(el)).map(rowOf).filter(Boolean);
      if(rows.length){native.removeAllRanges();pick(rows);}
    });
    for(const event of ['pointercancel','pointerleave'])scroll.addEventListener(event,cancelContact);
    scroll.addEventListener('contextmenu',event=>{
      if(active()&&targetAt(event.target)&&(event.pointerType==='touch'||contact?.held||bar))event.preventDefault();
    });
    scroll.addEventListener('click',event=>{
      if(!active())return;
      const row=itemOf(targetAt(event.target));
      const pickedRow=tapRow||row;tapRow=null;
      if(bar&&pickedRow)pick([pickedRow],true);
      else if(pickedRow&&!pickedRow.chapter){focusId=pickedRow.id;render();}
    });
    // The question card and its picker live outside the zoomed paper. A
    // pointerdown on either still belongs to this exact scripture window.
    function ownsQuestion(target){
      // The site menu is a top-layer dialog outside this slip, not an
      // outside tap that should dismiss an unpinned citation preview.
      if(compareMenu?.open&&compareMenu.contains(target))return true;
      if(!form||!bar)return false;
      return bar.contains(target)||!!(target.closest?.('.paper-engine-menu')&&
        bar.querySelector('.paper-engine-trigger[aria-expanded="true"]'));
    }
    // A folded slip is not an active selection (in particular it must
    // not own Back or Copy). Keep its canonical addresses on the slip.
    function suspend(){
      const rows=[...picked.values()],id=focusId;
      invalidate();
      return ()=>{
        if(rows.length)pick(rows);
        else if(id){focusId=id;render();}
      };
    }
    return {render,reset,suspend,ownsQuestion,selection:()=>[...picked.values()],
      close:invalidate};
  }
  window.V25FloatSelection=Object.freeze({mount});
})();
