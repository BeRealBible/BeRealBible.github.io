/* Decorate the existing textarea. Only prefix tokens are mirrored; the
   native control keeps ownership of the text, selection, IME and draft. */
(() => {
  'use strict';
  let serial=0;
  function mount({container,field,active,catalog,signal}){
    const doc=field.ownerDocument,win=doc.defaultView,notes=win.V25Notes,vv=win.visualViewport;
    const element=(tag,cls)=>{
      const el=doc.createElement(tag);
      if(cls)el.className=cls;
      return el;
    };
    const stack=element('div','study-notes__tag-stack'),clip=element('div','study-notes__tag-clip'),
      paint=element('div','study-notes__tag-paint'),options=element('div','study-notes__tag-options');
    clip.setAttribute('aria-hidden','true');clip.append(paint);
    field.before(stack);stack.append(field,clip);
    options.id='note-tag-options-'+(++serial);options.hidden=true;
    options.setAttribute('role','listbox');options.setAttribute('aria-label','已有标签');
    if(options.showPopover)options.setAttribute('popover','manual');
    container.append(options);
    field.setAttribute('aria-autocomplete','list');field.setAttribute('aria-controls',options.id);
    let composing=false,muted=false,selected=-1,marker=null,frame=0,previous=null;
    const room=({start,end})=>field.maxLength<0?Infinity:field.maxLength-field.value.length+end-start-1;
    const on=(el,type,fn,capture=false)=>el?.addEventListener(type,fn,{signal,capture});
    function hide(){
      if(options.hidden)return false;
      if(options.hidePopover&&options.matches(':popover-open'))options.hidePopover();
      options.hidden=true;options.replaceChildren();selected=-1;previous=null;
      field.removeAttribute('aria-activedescendant');
      return true;
    }
    function close(){muted=true;return hide();}
    function syncScroll(){
      paint.style.transform='translate('+(-field.scrollLeft)+'px,'+(-field.scrollTop)+'px)';
    }
    function measure(){
      if(!paint.childElementCount||!field.clientWidth)return;
      const style=win.getComputedStyle(field);
      for(const key of ['fontFamily','fontWeight','fontSize','fontStyle','lineHeight','letterSpacing','wordSpacing',
        'wordBreak','direction','textIndent','textAlign','textTransform','paddingTop','paddingRight','paddingLeft'])
        paint.style[key]=style[key];
      clip.style.inset=style.borderWidth;
      // Keep fractional widths under CSS zoom unless a scrollbar takes space.
      const gutter=field.offsetWidth-field.clientWidth-2*field.clientLeft;
      paint.style.width=gutter>1?field.clientWidth+'px':'100%';
      syncScroll();
    }
    // Do not duplicate the note body, or leave any paint over native IME and selection feedback.
    function draw(pending){
      marker=null;
      const text=!active()?'':composing?field.value.slice(0,field.selectionStart):field.value;
      const tokens=notes.tagTokens(text);
      if(pending&&!tokens.some(t=>t.start===pending.start))
        tokens.push({name:'#'+pending.query,start:pending.start,end:field.selectionStart,draft:true});
      // Body edits and ordinary scrolls shouldn't re-layout the prefix.
      const prefix=text.slice(0,tokens.at(-1)?.end||0);
      if(paint.textContent!==prefix||!!tokens.at(-1)?.draft!==!!paint.querySelector('.study-notes__tag-query')){
        paint.replaceChildren();
        let offset=0;
        for(const {name,start,end,draft} of tokens){
          const span=element('span',draft?'study-notes__tag-query':'study-notes__tag');
          span.textContent=name;paint.append(text.slice(offset,start),span);offset=end;
        }
        measure();
      }
      if(pending){
        const at=tokens.findIndex(t=>t.start===pending.start);
        marker=doc.createRange();
        marker.setStart(paint.children[at].firstChild,field.selectionStart-pending.start);marker.collapse(true);
      }
    }
    // Fixed-position list, above the keyboard even inside a zoomed study slip.
    // A manual popover escapes overflow clips without taking focus; older
    // WebViews keep a fixed list inside the same reader/dialog.
    function place(){
      if(options.hidden)return;
      if(!marker||!active()||!field.getClientRects().length){hide();return;}
      const caret=marker.getBoundingClientRect(),box=field.getBoundingClientRect(),
        x=vv?.offsetLeft||0,y=vv?.offsetTop||0,w=vv?.width||win.innerWidth,h=vv?.height||win.innerHeight,
        width=Math.min(w-16,340,Math.max(212,box.width-16)),top=y+6,bottom=y+h-6;
      const gap=11,below=bottom-caret.bottom-gap,above=caret.top-top-gap;
      if(caret.bottom<=Math.max(y,box.top)||caret.top>=Math.min(bottom,box.bottom)){hide();return;}
      const up=below<Math.min(184,options.childElementCount*44+10)&&above>below;
      const scale=field.currentCSSZoom||Number(field.closest('[data-slip-scale]')?.dataset.slipScale)||1;
      Object.assign(options.style,{zoom:String(1/scale),width:width+'px',
        left:Math.min(x+w-width-8,Math.max(x+8,box.left+8))+'px',
        maxHeight:Math.min(232,up?above:below)+'px',
        top:(up?caret.top-gap:caret.bottom+gap)+'px',transform:up?'translateY(-100%)':'none'});
    }
    function schedule(){
      if(!frame&&!options.hidden)frame=win.requestAnimationFrame(()=>{frame=0;place();});
    }
    function current(){
      return !muted&&!composing&&active()&&doc.activeElement===field&&
        notes.pendingTag(field.value,field.selectionStart,field.selectionEnd);
    }
    function update(){
      if(signal.aborted)return;
      const pending=current();
      draw(pending);
      if(!pending){hide();return;}
      const q=pending.query.toLowerCase(),source=catalog(),limit=room(pending);
      if(previous?.source===source&&previous.q===q&&previous.limit===limit){place();return;}
      const rows=source.filter(row=>row.name.toLowerCase().includes(q)&&row.name.length<=limit);
      if(!rows.length){hide();return;}
      previous={source,q,limit};
      field.removeAttribute('aria-activedescendant');selected=-1;
      options.replaceChildren(...rows.map(({name,count},i)=>{
        const item=element('button'),label=element('span'),size=element('small');
        item.type='button';item.tabIndex=-1;item.dataset.noteTag=name;item.id=options.id+'-'+i;
        item.setAttribute('role','option');item.setAttribute('aria-selected','false');
        label.textContent=name;size.textContent=count+' 篇';item.append(label,size);
        return item;
      }));
      options.hidden=false;options.scrollTop=0;
      if(options.showPopover&&!options.matches(':popover-open'))options.showPopover();
      place();
    }
    function choose(button){
      const tag=button?.dataset.noteTag,pending=current();
      if(!tag||!pending||!options.contains(button)||tag.length>room(pending)||
         !tag.toLowerCase().includes(pending.query.toLowerCase())||!catalog().some(row=>row.name===tag))return hide();
      const value=tag+' ';
      close();field.setRangeText(value,pending.start,pending.end,'end');
      field.dispatchEvent(new win.InputEvent('input',{bubbles:true,inputType:'insertReplacementText',data:value}));
    }
    function key(e){
      if(options.hidden||e.isComposing||e.keyCode===229||e.shiftKey||e.ctrlKey||e.altKey||e.metaKey)return;
      const buttons=options.children;
      if(e.key==='Enter'&&selected>=0){
        e.preventDefault();e.stopPropagation();choose(buttons[selected]);return;
      }
      if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
      e.preventDefault();e.stopPropagation();
      buttons[selected]?.setAttribute('aria-selected','false');
      selected=e.key==='ArrowDown'?(selected+1)%buttons.length:(selected<=0?buttons.length:selected)-1;
      const button=buttons[selected];
      field.setAttribute('aria-activedescendant',button.id);button.setAttribute('aria-selected','true');
      const top=button.offsetTop,bottom=top+button.offsetHeight;
      if(top<options.scrollTop)options.scrollTop=top;
      else if(bottom>options.scrollTop+options.clientHeight)options.scrollTop=bottom-options.clientHeight;
    }
    function input(e){
      if(!composing&&!e.isComposing){muted=false;update();}
    }
    on(options,'mousedown',e=>e.preventDefault()); // preserve the software keyboard through click
    on(options,'click',e=>choose(e.target.closest('button[data-note-tag]')));
    on(field,'keydown',key);
    on(field,'compositionstart',()=>{composing=true;hide();draw(null);});
    on(field,'compositionend',()=>{composing=false;muted=false;update();});
    on(field,'input',input);
    on(field,'click',input);
    on(field,'keyup',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key))input(e);});
    on(field,'blur',()=>{close();draw(null);});
    on(field,'select',()=>{if(field.selectionStart!==field.selectionEnd)hide();});
    on(field,'scroll',syncScroll);
    on(doc,'scroll',e=>{if(e.target!==options)schedule();},true);
    on(vv,'resize',schedule);on(vv,'scroll',schedule);on(win,'resize',schedule);
    const observer=new win.ResizeObserver(()=>{measure();schedule();});
    observer.observe(field);
    signal.addEventListener('abort',()=>{
      observer.disconnect();win.cancelAnimationFrame(frame);hide();paint.replaceChildren();marker=null;
    },{once:true});
    return {update,close,options};
  }
  window.V25NoteTagEditor={mount};
})();
