/* Web presentation of the shared memory deck. Keep the original physical
   columns as one scrollable page, without making them into HTML paragraphs. */
(()=>{
  'use strict';
  const {selection,walk}=window.V25MemoryCards;
  const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
  const focus=node=>node?.focus({preventScroll:true});
  const icon=path=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
  const floatIcon=icon(window.PaperTextSelection.FLOAT_ICON);
  const scope=()=>window.V25Account?.notesScope||'guest';
  // This device's view, separate from the card journal and synced settings.
  const viewKey=()=>'paper:v25:memory-view:1:'+scope();
  const limits=[3,5,10,0];

  const {records,save}=window.V25MemorySync;

  // Keep each printed baseline, including stanza spacing. Only the gap
  // between the last baseline of one column and the next one is synthetic.
  function strip(paper){
    const cache=new Map();
    function appendPage(lines,page,ch){
      const {words,slot,fit,rows}=window.PaperPage.excerptInk(page);
      const side=c=>Number(c.box[0]+c.box[2]/2>=rows.gutter);
      for(const column of [0,1]){
        const bands=new Map(),baseline=r=>fit.oy+r.centerY*fit.s;
        const centers=rows.rows.filter(r=>r.column===column).map(baseline);
        let left=Infinity,right=0;
        for(const word of words){
          if(side(word)!==column)continue;
          let tag=word;
          if(!word.ref){
            // Small untagged marks can be inside a verse or section heading.
            const a=words[word.index-1],b=words[word.index+1];
            if(!a?.ref||a.ref!==b?.ref||side(a)!==column||
               Math.abs(a.y-word.y)>12||Math.abs(b.y-word.y)>12)continue;
            tag=a;
          }
          left=Math.min(left,word.x);right=Math.max(right,word.x+word.w);
          if(parseInt(tag.ref,10)!==ch)continue;
          const row=rows.rowFor[tag.index],mid=word.y+word.h/2;
          const y=row?baseline(row):centers.find(v=>Math.abs(mid-v)<8)??mid;
          if(!row&&y===mid)centers.push(mid);
          if(!bands.has(y))bands.set(y,[]);
          const items=bands.get(y),n=tag.role==='heading'?0:parseInt(tag.ref.split(':')[1],10);
          if(items.at(-1)?.n!==n)items.push({n,ink:''});
          items.at(-1).ink+=slot(word);
        }
        let last;
        for(const y of [...bands.keys()].sort((a,b)=>a-b)){
          const center=(lines.at(-1)?.center??-7)+(last===undefined?17:y-last);
          lines.push({page,column,y,center,left,width:right-left,items:bands.get(y)});
          last=y;
        }
      }
    }
    async function load({code,ch}){
      const pages=[];
      paper.pages.forEach((p,i)=>{
        if(paper.books[p.b]?.code===code&&parseInt(p.start,10)<=ch&&parseInt(p.end,10)>=ch)pages.push(i);
      });
      if(window.V25PaperDelivery)await window.V25PaperDelivery.ensure(pages);
      else await Promise.all(pages.map(n=>paper.load(n)));
      const lines=[];
      for(const page of pages)appendPage(lines,page,ch);
      return lines;
    }
    return async card=>{
      const key=card.code+':'+card.ch;
      if(!cache.has(key)){
        const job=load(card);cache.set(key,job);
        job.catch(()=>{if(cache.get(key)===job)cache.delete(key);});
        if(cache.size>5)cache.delete(cache.keys().next().value);
      }
      const rows=await cache.get(key);
      const hit=o=>o.n>=card.lo&&o.n<=card.hi;
      const start=rows.findIndex(r=>r.items.some(hit)),end=rows.findLastIndex(r=>r.items.some(hit));
      if(start<0)throw Error('Missing verse');
      const origin=rows[0].center-10,height=rows.at(-1).center+11-origin;
      const width=Math.max(196,...rows.map(r=>r.width+6));
      const body=rows.map((r,i)=>{
        const text=r.items.map(o=>hit(o)?'<g class="mc-red">'+o.ink+'</g>':o.ink).join('');
        return '<g data-sheet="'+r.page+'" data-side="'+r.column+'" data-line="'+i+
          '" transform="translate('+(3-r.left)+' '+(r.center-r.y-origin)+')">'+text+'</g>';
      });
      return {top:(rows[start].center-10)/height,bottom:(rows[end].center+10)/height,
        svg:'<svg aria-hidden="true" viewBox="0 0 '+width+' '+height+'">'+body.join('')+'</svg>'};
    };
  }

  // All three anchors share one draft. The active deck and persisted view
  // only change on completion, so choosing order and size costs one deal.
  function menu(shell,deal,again,wake,notes=null){
    const popup=document.createElement('div'),trigger=notes?.trigger||shell.querySelector('[data-order]');
    const anchors=notes?[trigger,notes.count]:[trigger,shell.querySelector('[data-total]'),shell.querySelector('[data-mw-counter]')];
    popup.className=notes?'nl-menu':'mw-menu';popup.id=notes?'nl-options':'mw-options';popup.hidden=true;
    popup.setAttribute('role','menu');popup.setAttribute('aria-label',notes?'笔记顺序与数量':'背经顺序与数量');
    shell.append(popup);
    let limit=0,draft,anchor;
    const orders=notes?.orders||[['recent','最新'],['walk','随机']];
    const label=value=>orders.find(([id])=>id===value)[1];
    function set(value,n){
      limit=n;trigger.value=value;
      trigger.querySelector('span').textContent=label(value)+(n?'·'+n:'');
      trigger.setAttribute('aria-label',label(value)+'，'+(n?n+(notes?' 篇':' 张'):'不限'));
    }
    function mark(){
      if(notes)refresh.disabled=!notes.canDeal(draft);
      for(const item of choices){
        const selected=item.hasAttribute('data-limit')?+item.dataset.limit===draft.limit:item.dataset.value===draft.order;
        item.setAttribute('aria-checked',String(selected));
      }
    }
    function close(restore=false){
      if(popup.hidden)return;
      popup.hidden=true;anchor.setAttribute('aria-expanded','false');
      if(restore)focus(anchor);
    }
    function finish(redraw=false){
      const {order,limit:n}=draft,changed=order!==trigger.value||n!==limit;
      close(true);
      if(changed){
        set(order,n);
        if(!notes)try{localStorage.setItem(viewKey(),JSON.stringify(draft));}catch{}
        deal();
      }else if(redraw)again();
      wake();
    }
    const sizes=document.createElement('div');sizes.className='mw-sizes';
    sizes.setAttribute('role','group');sizes.setAttribute('aria-label','显示数量');
    for(const [value] of orders){
      const item=document.createElement('button');item.dataset.value=value;
      item.textContent=label(value);popup.append(item);
    }
    popup.append(sizes);
    for(const n of limits){
      const item=document.createElement('button');item.dataset.limit=n;
      item.textContent=n||'不限';sizes.append(item);
    }
    const choices=[...popup.querySelectorAll('button')];
    for(const item of choices){
      item.setAttribute('role','menuitemradio');
      item.onclick=()=>{
        if(item.dataset.value)draft.order=item.dataset.value;
        else draft.limit=Number(item.dataset.limit);
        mark();
      };
    }
    const refresh=document.createElement('button'),done=document.createElement('button');
    refresh.dataset.again='';done.dataset.done='';
    refresh.setAttribute('role','menuitem');done.setAttribute('role','menuitem');
    refresh.innerHTML='换一组'+icon('M3 10a9 9 0 0 1 15-4l2 3M20 3v6h-6M21 14a9 9 0 0 1-15 4l-2-3M4 21v-6h6');
    done.textContent='完成';popup.append(refresh,done);
    refresh.onclick=()=>finish(true);done.onclick=()=>finish();
    const items=[...choices,refresh,done];
    for(const button of anchors){
      button.setAttribute('aria-expanded','false');button.setAttribute('aria-haspopup','menu');
      button.setAttribute('aria-controls',popup.id);
      button.onclick=()=>{
        if(!popup.hidden)return finish();
        wake();anchor=button;draft={order:trigger.value,limit};mark();
        anchor.setAttribute('aria-expanded','true');popup.hidden=false;
        const r=anchor.getBoundingClientRect(),b=shell.getBoundingClientRect();
        const y=anchor===trigger?r.top-b.top-popup.offsetHeight-5:r.bottom-b.top+5;
        popup.style.top=clamp(y,6,b.height-popup.offsetHeight-6)+'px';
        popup.style.left=clamp(r.left+r.width/2-b.left-popup.offsetWidth/2,6,b.width-popup.offsetWidth-6)+'px';
        focus(popup.querySelector('[data-value][aria-checked=true]'));
      };
    }
    popup.onkeydown=e=>{
      const n=items.indexOf(e.target);
      if(e.key==='Tab')return finish();
      if(!['ArrowDown','ArrowUp','ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      const delta=e.key==='ArrowDown'||e.key==='ArrowRight'?1:-1;
      focus(e.key==='Home'?items[0]:e.key==='End'?items.at(-1):items[(n+delta+items.length)%items.length]);
    };
    // Consume the outside tap: it may replace the card under the pointer.
    const outside=e=>!popup.hidden&&!popup.contains(e.target)&&!anchors.some(b=>b.contains(e.target));
    shell.addEventListener('pointerdown',e=>{if(outside(e))e.stopImmediatePropagation();},true);
    shell.addEventListener('click',e=>{
      if(!outside(e))return;
      e.preventDefault();e.stopImmediatePropagation();finish();
    },true);
    window.addEventListener('resize',()=>close());
    window.V25OverlayBack.register(popup,{layer:3,dismiss:()=>close(true)});
    function restore(){
      close();
      let view;
      try{view=JSON.parse(localStorage.getItem(viewKey()));}catch{}
      set(view?.order==='walk'?'walk':'recent',limits.includes(view?.limit)?view.limit:0);
      draft={order:trigger.value,limit};mark();
    }
    return {close,restore,set,get limit(){return limit;},get open(){return !popup.hidden;}};
  }

  function mount({stage,paper,scripture,openPreview,closePreview,read,current,openSettings}){
    const print=strip(paper),verified=new Set();
    window.V25MemorySync.connect(row=>{
      const id=row.code+'.'+row.ref;
      if(verified.has(id))return true;
      if(selection(scripture,[row])?.id!==id)return false;
      verified.add(id);return true;
    });
    const more=document.createElement('dialog'),dialog=document.createElement('dialog'),back=document.createElement('button');
    more.id='memory-more';more.setAttribute('aria-label','更多');
    const cardsIcon=icon('M6 3h12M4 6h16M2 9h20v12H2zM9 9v7l3-2 3 2V9');
    more.innerHTML='<button aria-controls="memory-deck">'+cardsIcon+'背经卡片<span aria-hidden="true">›</span></button>';
    dialog.id='memory-deck';dialog.className='mw';dialog.setAttribute('aria-label','背经卡片');
    dialog.innerHTML=[
      '<div class="mc-shell">',
        '<div class="mc-top"><h2>背经卡片</h2><div class="mw-scope"></div><button data-total title="选择顺序和数量"></button></div>',
        '<div class="mw-browse">',
          '<div class="mc-list" role="list" aria-label="背经卡片列表"></div>',
          '<div class="mw-choices" hidden></div>',
        '</div>',
        '<div class="mc-study" aria-label="背经卡片" role="group" hidden></div>',
        '<button data-mw-counter aria-live="polite" title="选择顺序和数量" hidden></button>',
        '<nav class="mw-nav" aria-label="背经工具栏">',
          '<button data-cards>'+cardsIcon+'卡片</button>',
          '<button data-list hidden>'+icon('M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11')+'列表</button>',
          '<button data-order aria-expanded="false" aria-haspopup="menu" aria-controls="mw-options">'+icon('M5 6h15M5 12h10M5 18h5M17 16l3 3 3-3M20 11v8')+'<span>最新</span></button>',
          '<button data-edit disabled>'+icon('M15 5l4 4M4 20l4.5-1L21 6.5a1.4 1.4 0 0 0 0-2L19.5 3a1.4 1.4 0 0 0-2 0L5 15.5 4 20Z')+'编辑</button>',
          '<button data-float title="在小窗打开" disabled>'+floatIcon+'小窗</button>',
          '<button data-more aria-haspopup="menu" aria-controls="mw-more" aria-expanded="false">'+icon('M5 12h.2m6.7 0h.2m6.7 0h.2')+'更多</button></nav>',
        '<div class="mw-more" id="mw-more" hidden role="menu" aria-label="背经更多选项">',
          '<button role="menuitem" data-settings>设置</button>',
          '<button role="menuitem" data-close-deck>返回读经</button></div>',
        '<div class="mw-manage" hidden role="group" aria-label="管理背经卡片">',
          '<button data-cancel-manage>取消</button><span data-picked aria-live="polite"></span>',
          '<button data-pin>置顶</button><button data-delete>删除</button><button data-save-range hidden disabled>保存</button></div>',
        '<dialog id="mw-confirm" aria-labelledby="mw-question" aria-describedby="mw-details">',
          '<h3 id="mw-question"></h3><p id="mw-details"></p>',
          '<div><button data-cancel-delete>取消</button><button data-confirm-delete>确认删除</button></div></dialog>',
        '<dialog id="mw-discard" aria-labelledby="mw-discard-title" aria-describedby="mw-discard-info">',
          '<h3 id="mw-discard-title">放弃修改？</h3><p id="mw-discard-info">经文范围已更改，放弃后将保留原卡片。</p>',
          '<div><button data-keep-editing>继续编辑</button><button data-discard>放弃修改</button></div></dialog>',
        '<div class="mc-toast" role="status" hidden><span></span><button data-undo>撤销</button></div>',
      '</div>'
    ].join('');
    back.id='memory-return';back.hidden=true;back.textContent='‹ 返回背经';
    document.body.append(more,dialog,back);
    const $=s=>dialog.querySelector(s),shell=$('.mc-shell'),list=$('.mc-list'),stageCards=$('.mc-study');
    const order=$('[data-order]'),toast=$('.mc-toast'),filters=menu(shell,()=>deal(studying()),nextGroup,showTools);
    const nav=$('.mw-nav'),extra=$('.mw-more'),moreButton=$('[data-more]'),small=$('[data-float]');
    const manage=$('.mw-manage'),confirmBox=$('#mw-confirm'),picked=new Set();
    const edit=$('[data-edit]'),discard=$('#mw-discard'),saveRange=$('[data-save-range]');
    const editor=window.V25MemoryRange.mount(dialog,scripture,message=>notice(message,null,2300),savedRange);
    let deck=[],total=0,at=0,session=null,anchor=null,resume=null,listReturn=null,undo=null,timer,selected=null;
    // Session only: switching layouts and returning from the book keep the
    // current batch, whereas opening from More starts at the newest card.
    let batchStart=0,bookScope='all';
    const bar=$('.mw-scope'),panel=$('.mw-choices');
    const books=window.V25BookFilter.mount({
      bar,panel,parent:dialog,
      onToggle(open){
        shell.toggleAttribute('data-choosing',open);
        list.inert=open;
        if(open){hideExtra();notice();cancelHold();}
        showTools();
      },
      onChange(next){
        bookScope=next;
        deal(false,false,selected?.id);
      }
    });
    shell.addEventListener('click',e=>{
      if(books.open&&!bar.contains(e.target)&&!e.target.closest('.v25-book-grid'))books.close();
    },true);
    const studying=()=>dialog.open&&!stageCards.hidden;
    const managing=()=>!manage.hidden;
    const position=loc=>[loc.bookCode,parseInt(loc.ref,10),loc.page].join('|');
    // A single, page-bound shortcut for both reading surfaces. Never persist
    // a note query or reopen a stale session after moving to another chapter.
    let resumeNotes=null;
    const forget=()=>{back.hidden=true;anchor=null;resumeNotes=null;};
    function offerReturn(loc=current(),resume=null){
      forget();
      if(!resume&&(session!==scope()||!deck.length))return;
      resumeNotes=resume;
      back.textContent=resume?'‹ 返回笔记':'‹ 返回背经';
      anchor=position(loc);back.hidden=false;
    }
    more.addEventListener('click',e=>{if(e.target.closest('[aria-controls=note-library]'))forget();});
    function notice(message='',card=null,delay=3500){
      clearTimeout(timer);undo=card;toast.hidden=!message;
      toast.firstChild.textContent=message;$('[data-undo]').hidden=!card;
      if(message)timer=setTimeout(()=>notice(),delay);
    }
    function add(locs,tell){
      const card=selection(scripture,locs);if(!card)return false;
      try{
        const rows=records(),{code,ref}=card;
        if(rows.some(r=>r.code===code&&r.ref===ref)){tell('已在背经卡片中');return true;}
        save([{code,ref,count:0},...rows]);
        // A preview may add a card while the round is limited. Reuse the
        // same projection as a sync; a closed deck rechecks on quick return.
        if(dialog.open)reconcileDeck();
      }catch{tell('未能保存背经卡片，请检查本机存储');return false;}
      tell('已加入背经卡片 · 从「更多」查看');return true;
    }
    function hideExtra(restore=false){
      extra.hidden=true;moreButton.setAttribute('aria-expanded','false');
      if(restore)focus(moreButton);
    }
    // As in the reader, input prolongs an already visible toolbar. Only
    // explicit taps, keyboard access and desktop bottom hover can reveal it.
    let hideTimer,pressed=null,keyboard=false;
    function scheduleHide(delay=5000){
      clearTimeout(hideTimer);
      if(!dialog.open||!dialog.hasAttribute('data-tools')||studying()&&managing())return;
      hideTimer=setTimeout(()=>{
        if(!dialog.open)return;
        const focused=keyboard&&(nav.contains(document.activeElement)||manage.contains(document.activeElement));
        if(pressed!==null||focused||filters.open||books.open||!extra.hidden||confirmBox.open||
           dialog.querySelector('.compare-slip')||document.querySelector('dialog[open]:not(#memory-deck)')){
          scheduleHide(1000);return;
        }
        dialog.removeAttribute('data-tools');
        nav.inert=manage.inert=true;
      },delay);
    }
    function showTools(){
      if(!dialog.open)return;
      dialog.setAttribute('data-tools','');
      nav.inert=manage.inert=false;
      scheduleHide();
    }
    dialog.addEventListener('pointerdown',e=>{
      keyboard=false;
      if(e.isPrimary)pressed=e.pointerId;
      scheduleHide();
    },true);
    function release(e){
      if(pressed===null||e.type!=='blur'&&pressed!==e.pointerId)return;
      pressed=null;scheduleHide();
    }
    window.addEventListener('blur',release);
    for(const type of ['pointerup','pointercancel'])window.addEventListener(type,release,true);
    dialog.addEventListener('keydown',e=>{
      keyboard=true;
      if(e.key==='Tab'&&!confirmBox.open&&shell.contains(e.target))showTools();
      else scheduleHide();
    },true);
    dialog.addEventListener('scroll',()=>scheduleHide(),{capture:true,passive:true});
    dialog.addEventListener('wheel',()=>scheduleHide(),{passive:true});
    const edgeMouse=matchMedia('(min-width:800px) and (any-hover:hover) and (any-pointer:fine)');
    shell.addEventListener('pointermove',e=>{
      if(e.pointerType!=='mouse'||e.buttons||!edgeMouse.matches)return;
      if(e.clientY>=innerHeight-8&&!motion&&!drag&&!confirmBox.open)showTools();
      else if(nav.contains(e.target)||manage.contains(e.target))scheduleHide();
    },{passive:true});
    window.addEventListener('resize',()=>hideExtra());
    moreButton.onclick=()=>{
      filters.close();
      if(!extra.hidden)return hideExtra(true);
      extra.hidden=false;moreButton.setAttribute('aria-expanded','true');
      const b=moreButton.getBoundingClientRect(),box=shell.getBoundingClientRect();
      extra.style.right=Math.max(10,box.right-b.right)+'px';
      focus(extra.querySelector('button:not([hidden])'));
    };
    shell.addEventListener('pointerdown',e=>{
      if(!extra.hidden&&!extra.contains(e.target)&&!moreButton.contains(e.target))hideExtra();
    },true);
    window.V25OverlayBack.register(extra,{layer:4,dismiss:()=>hideExtra(true)});
    $('[data-settings]').onclick=()=>{hideExtra();openSettings();};
    function counter(){
      handoff?.changed();
      const library='共 '+total+' 张',progress=(at+1)+' / '+deck.length;
      const random=order.value==='walk',mode=random?'随机':'最新';
      const limited=total>0&&(filters.limit>0||deck.length!==total);
      if(batchStart){
        const range=deck.length===1?String(batchStart+1):(batchStart+1)+'–'+(batchStart+deck.length);
        const group=library+' · 第 '+range+' 张';
        $('[data-total]').textContent=group;
        $('[data-mw-counter]').textContent=group+' · '+progress;
        return;
      }
      const prefix=library+' · '+mode+' ';
      $('[data-total]').textContent=limited?prefix+deck.length+' 张':library+(random?' · 随机':'');
      $('[data-mw-counter]').textContent=limited?prefix+progress:progress;
    }
    function mode(cards){
      books.close();filters.close();notice();cancelHold();leaveManage();list.replaceChildren();clearSlides();
      dialog.toggleAttribute('data-study-mode',cards);
      hideExtra();showTools();
      bar.hidden=$('.mw-browse').hidden=list.hidden=$('.mc-top').hidden=$('[data-cards]').hidden=cards;
      stageCards.hidden=$('[data-list]').hidden=$('[data-mw-counter]').hidden=!cards;
      $('[data-cards]').disabled=true;
      edit.disabled=small.disabled=!cards;
      counter();window.V25OverlayBack.sync();
    }
    const pinIcon=icon('M8 3h8l-1 6 4 5H5l4-5zM12 14v7');
    const rowAt=i=>list.children[i]?.firstChild;
    function markRows(){
      handoff?.changed();
      for(const entry of list.children){
        const item=entry.firstChild;
        if(!item?.matches('.mc-item'))continue;
        const card=deck[+item.dataset.index];
        item.setAttribute('aria-pressed',String(managing()?picked.has(card.id):selected===card));
      }
      $('[data-cards]').disabled=managing()||!deck.length;
      edit.disabled=small.disabled=managing()||(!studying()&&!selected);
    }
    // Select on the first click without waiting. A second tap on the same
    // row opens that specific card, even on touch browsers without dblclick.
    let lastTap=null;
    function choose(index,e){
      const previous=lastTap;
      lastTap=null;
      if(!managing()&&e.detail>0){
        const type=e.pointerType||'mouse';
        if(previous?.item===e.currentTarget&&previous.type===type&&
           (e.detail===2||e.timeStamp-previous.time<=350)&&
           Math.hypot(e.clientX-previous.x,e.clientY-previous.y)<=(type==='mouse'?12:30)){
          expand(index);return;
        }
        lastTap={item:e.currentTarget,type,time:e.timeStamp,x:e.clientX,y:e.clientY};
      }
      const card=deck[index],wasVisible=dialog.hasAttribute('data-tools');
      showTools();
      if(managing()){
        if(picked.has(card.id))picked.delete(card.id);else picked.add(card.id);
        if(!picked.size)leaveManage();else manageInfo();
      }else{
        selected=selected===card&&wasVisible?null:card;
        at=selected?index:0;
      }
      markRows();
      if(!wasVisible)rowAt(index)?.scrollIntoView({block:'nearest'});
    }
    function renderList(keep=false){
      list.replaceChildren();
      if(!deck.length){
        list.innerHTML=total?
          '<div class="mc-empty"><strong>本轮已没有卡片</strong><p>点「换一组」重新抽取，或选「不限」查看全部。</p></div>':
          bookScope!=='all'?
          '<div class="mc-empty"><strong>这个范围还没有卡片</strong><p>清除书卷筛选即可查看所有背经卡片。</p></div>':
          '<div class="mc-empty"><strong>还没有背经卡片</strong><p>在书页或浮窗长按经文，点「背经」加入。<br>每张可选同一章内连续的 1 至 5 节。</p></div>';
        return;
      }
      const fragment=document.createDocumentFragment();
      for(const [index,card] of deck.entries()){
        const entry=document.createElement('div'),item=document.createElement('button');
        entry.setAttribute('role','listitem');item.className='mc-item';item.dataset.index=index;
        item.innerHTML='<span class="mc-caption"><strong></strong></span><span class="mc-mini"></span>';
        const label=item.querySelector('strong');
        label.textContent=card.label;
        if(card.pinned){
          item.setAttribute('data-pinned','');label.insertAdjacentHTML('beforeend',pinIcon);
        }
        const verse=card.rows.map(r=>r.text).join('');
        item.querySelector('.mc-mini').textContent=verse;
        item.setAttribute('aria-label',card.label+'，'+(card.pinned?'已置顶，':'')+verse);
        item.onclick=e=>choose(index,e);
        const corner=document.createElement('button');
        corner.type='button';corner.dataset.expand='';corner.className='mw-corner';
        corner.setAttribute('aria-label','展开'+card.label);corner.title='展开卡片';
        corner.innerHTML=icon('M14 4h6v6m0-6-6.5 6.5M10 20H4v-6m0 6 6.5-6.5');
        corner.onclick=()=>expand(index);
        entry.append(item,corner);fragment.append(entry);
      }
      list.append(fragment);markRows();
      if(keep){
        list.scrollTop=listTop;
        const item=rowAt(at);item.scrollIntoView({block:'nearest'});focus(item);
      }else list.scrollTop=0;
    }
    function showList(keep=false){
      mode(false);selected=keep?deck[at]:null;
      renderList(keep);
    }
    function readDeck(rows){
      // Scope the projection, never the journal passed to save(). This also
      // keeps random draws, batch counts and post-sync refreshes in scope.
      const visible=bookScope==='all'?rows:rows.filter(r=>window.V25BookFilter.matches(bookScope,r.code));
      return visible.map(r=>{
        const c=selection(scripture,[r]);if(!c)throw Error('Unknown citation');
        // Legacy counts stay in storage. Until statistics resume, give every
        // card the same weight in the shared walk sampler.
        return {...c,count:0,pinned:r.pinned===true};
      });
    }
    // Page the newest-first records before sorting pins within a batch.
    // Pinning must not pull a card out of a later batch or repeat it.
    function project(all,fresh=false){
      if(order.value!=='walk'){
        // A deletion or sync may have removed the entire last batch.
        if(batchStart>=all.length)batchStart=0;
        const shown=filters.limit?all.slice(batchStart,batchStart+filters.limit):all;
        return shown.sort((a,b)=>Number(b.pinned)-Number(a.pinned));
      }
      if(fresh||!total)return walk(all,filters.limit);
      // Sync, pin and deletion update this draw, never reshuffle it.
      const byId=new Map(all.map(c=>[c.id,c]));
      return deck.map(c=>byId.get(c.id)).filter(Boolean);
    }
    function deal(cards=false,advance=false,keepId){
      at=0;selected=null;
      try{
        const all=readDeck(records());
        batchStart=advance&&order.value==='recent'?batchStart+filters.limit:0;
        deck=project(all,true);total=all.length;
      }catch{deck=[];total=0;batchStart=0;showList();notice('无法读取本机背经卡片');return;}
      if(cards&&deck.length)return openCard(0);
      const kept=keepId?deck.findIndex(c=>c.id===keepId):-1;
      if(kept>=0){at=kept;listTop=0;}
      showList(kept>=0);
    }

    function manageInfo(){
      $('[data-picked]').textContent='已选 '+picked.size+' 张';
      $('[data-pin]').textContent=deck.every(c=>!picked.has(c.id)||c.pinned)?'取消置顶':'置顶';
      markRows();
    }
    function savedRange(next){
      leaveManage();
      if(order.value==='walk'){
        // Replace just the edited card in this draw; don't reshuffle the others.
        deck[at]={...next,count:0,pinned:false};
      }else{
        batchStart=0;
        const all=readDeck(records());
        deck=project(all);total=all.length;
        at=Math.max(0,deck.findIndex(c=>c.id===next.id));
      }
      openCard(at);notice('已保存 · '+next.label);
    }
    function leaveManage(){
      if(confirmBox.open)confirmBox.close();
      if(!managing())return;
      if(discard.open)discard.close();
      editor.stop();
      saveRange.hidden=true;
      $('[data-total]').disabled=$('[data-mw-counter]').disabled=false;
      bar.inert=false;picked.clear();manage.hidden=true;nav.hidden=false;
      dialog.removeAttribute('data-managing');
      showTools();markRows();
    }
    function startManage(card){
      if(!card||managing()||motion||!dialog.open)return;
      books.close();bar.inert=true;filters.close();hideExtra();notice();selected=null;
      picked.add(card.id);dialog.setAttribute('data-managing','');
      manage.hidden=false;nav.hidden=true;showTools();manageInfo();
      $('[data-total]').disabled=$('[data-mw-counter]').disabled=true;
      if(studying()){
        saveRange.hidden=false;
        editor.start(active());
      }
    }
    function cancelManage(){
      if(!editor.dirty)return leaveManage();
      discard.showModal();focus($('[data-keep-editing]'));
    }
    window.V25OverlayBack.register(manage,{layer:2,active:()=>dialog.open&&managing(),dismiss:cancelManage});
    $('[data-cancel-manage]').onclick=cancelManage;
    $('[data-keep-editing]').onclick=()=>discard.close();
    $('[data-discard]').onclick=leaveManage;
    // One paper transition for the row corner, the toolbar, double tap and
    // Edit. On the way back reuse the live sheet rather than cloning a long
    // chapter. The list owns focus as soon as it becomes visible.
    const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
    let listTop=0;
    function morph(sheet,row,bounds,closing=false){
      const x=row.left+row.width/2-bounds.left-bounds.width/2;
      const y=row.top+row.height/2-bounds.top-bounds.height/2;
      const clip=Math.max(0,(bounds.height-row.height)/2);
      const frames=[
        {transform:'translate('+x+'px,'+y+'px) scaleX('+(row.width/bounds.width)+')',clipPath:'inset('+clip+'px 0 round 10px)',opacity:.55},
        {transform:'translate(0,0) scaleX(1)',clipPath:'inset(0 0 round 10px)',opacity:1}
      ];
      const timing={duration:250,easing:'cubic-bezier(.2,.75,.28,1)'};
      const ink=[{opacity:.08,color:'#403226'},{opacity:1,color:'#a02e21'}];
      sheet.scroll.animate(closing?ink.reverse():ink,timing);
      const movement=sheet.node.animate(closing?frames.reverse():frames,timing);
      if(closing)movement.onfinish=movement.oncancel=()=>sheet.node.remove();
    }
    function expand(index){
      if(studying()||managing()||!deck[index])return;
      lastTap=null;
      // The mode button may open a row far outside the viewport. Give the
      // transition a visible origin instead of flying across the entire list.
      const item=rowAt(index),bounds=list.getBoundingClientRect();
      let from=item.getBoundingClientRect();
      if(from.bottom<=bounds.top||from.top>=bounds.bottom){
        item.scrollIntoView({block:'nearest',behavior:'instant'});
        from=item.getBoundingClientRect();
      }
      listTop=list.scrollTop;
      openCard(index);
      const sheet=active();
      if(!reduced())morph(sheet,from,sheet.node.getBoundingClientRect());
    }
    function collapse(){
      if(!studying()||managing())return;
      const sheet=active(),animate=sheet&&!motion&&!drag&&!reduced();
      const box=animate&&sheet.node.getBoundingClientRect(),top=sheet?.scroll.scrollTop;
      showList(true);
      if(!animate)return;
      const to=rowAt(at).getBoundingClientRect(),base=shell.getBoundingClientRect();
      const node=sheet.node;
      node.inert=true;node.dataset.place='folding';node.setAttribute('aria-hidden','true');
      Object.assign(node.style,{top:box.top-base.top+'px',left:box.left-base.left+'px',
        right:'auto',bottom:'auto',width:box.width+'px',height:box.height+'px',margin:'0',pointerEvents:'none',zIndex:4});
      shell.append(node);sheet.scroll.scrollTop=top;
      morph(sheet,to,box,true);
    }
    edit.onclick=()=>{
      if(managing()||motion||drag)return;
      if(!studying()){
        if(!selected||deck[at]!==selected)return;
        expand(at);
      }
      startManage(active().card);
    };
    // Mutate only picked IDs in a fresh copy of all records, never save a
    // filtered round as the user's library. Commit before changing the UI.
    function updatePicked(remove){
      if(!managing()||!picked.size||session!==scope())return;
      const oldStart=batchStart;
      const cards=studying(),current=deck[at],pin=deck.some(c=>picked.has(c.id)&&!c.pinned);
      let updated,remaining;
      try{
        const all=records(),chosen=r=>picked.has(r.code+'.'+r.ref);
        const targets=all.filter(chosen);
        if(targets.length!==picked.size)throw Error('Deck changed');
        if(!remove)for(const r of targets){
          if(pin)r.pinned=true;else delete r.pinned;
        }
        const rows=remove?all.filter(r=>!chosen(r)):all;
        const full=readDeck(rows);remaining=full.length;
        updated=project(full);
        save(rows);
      }catch{
        batchStart=oldStart;
        if(confirmBox.open)confirmBox.close();
        notice('未能保存，请刷新列表后重试');return;
      }
      const count=picked.size,oldTop=list.scrollTop;
      leaveManage();deck=updated;total=remaining;
      const i=deck.findIndex(c=>c.id===current.id);
      at=i<0?Math.min(at,deck.length-1):i;
      if(!deck.length){
        at=0;
        if(cards&&remaining)deal(true);else showList();
      }else if(cards){
        if(!remove&&i>=0){
          active().card=deck[at];refreshSides();counter();focus(active().scroll);
        }else openCard(at);
      }else{
        showList();list.scrollTop=!remove&&pin&&order.value==='recent'?0:oldTop;
      }
      notice((remove?'已删除 ':pin?'已置顶 ':'已取消置顶 ')+count+' 张');
    }
    $('[data-pin]').onclick=()=>updatePicked(false);
    $('[data-delete]').onclick=()=>{
      if(!picked.size||!managing())return;
      const one=picked.size===1?deck.find(c=>picked.has(c.id)):null;
      $('#mw-question').textContent=one?'删除这张背经卡片？':'删除选中的 '+picked.size+' 张卡片？';
      $('#mw-details').textContent=(one?one.label+' · ':'')+'删除后无法恢复。';
      confirmBox.showModal();focus($('[data-cancel-delete]'));
    };
    $('[data-cancel-delete]').onclick=()=>confirmBox.close();
    $('[data-confirm-delete]').onclick=()=>updatePicked(true);

    // Long-press is cancelled as soon as a reading/turning gesture starts.
    // The click synthesized on release must not deselect the first item.
    let hold=null,held=false;
    function cancelHold(){if(hold)clearTimeout(hold.timer);hold=null;}
    shell.addEventListener('pointerdown',e=>{
      cancelHold();
      if(!e.isPrimary||e.button!==0||!lastTap?.item.contains(e.target))lastTap=null;
      if(!e.isPrimary||e.button!==0)return;
      held=false;
      if(motion||managing()||e.target.closest('.mw-scroll button,.mw-corner'))return;
      const item=e.target.closest('.mc-item'),paper=e.target.closest('.mw-leaf[data-place="0"]');
      if(!item&&!paper)return;
      const card=item?deck[+item.dataset.index]:active()?.card;
      hold={id:e.pointerId,x:e.clientX,y:e.clientY,timer:setTimeout(()=>{
        hold=null;held=true;drag=null;
        startManage(card);
      },510)};
    },true);
    window.addEventListener('pointermove',e=>{
      if(hold?.id===e.pointerId&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>=7)cancelHold();
    },{capture:true,passive:true});
    window.addEventListener('blur',cancelHold);
    for(const type of ['pointerup','pointercancel','lostpointercapture'])
      window.addEventListener(type,cancelHold,true);
    shell.addEventListener('scroll',cancelHold,true);
    list.addEventListener('scroll',()=>{lastTap=null;},{passive:true});
    list.addEventListener('pointercancel',()=>{lastTap=null;});
    shell.addEventListener('click',e=>{
      if(held&&e.detail&&e.target.closest('.mc-item,.mw-leaf')){
        held=false;e.preventDefault();e.stopImmediatePropagation();
      }
    },true);
    shell.addEventListener('contextmenu',e=>{
      if(e.target.closest('.mc-item,.mw-leaf'))e.preventDefault();
    });
    shell.addEventListener('keydown',e=>{
      if(e.key!=='ContextMenu'&&!(e.shiftKey&&e.key==='F10'))return;
      const item=e.target.closest('.mc-item');
      if(!item&&!stageCards.contains(e.target))return;
      e.preventDefault();startManage(item?deck[+item.dataset.index]:active()?.card);
      focus($('[data-cancel-manage]'));
    });

    // Keep the actual sheets alive through the entire gesture. Only the
    // offscreen neighbour is recycled when the next sheet takes centre.
    let slides=[],drag=null,motion=0,step=0;
    const active=()=>slides.find(s=>s.place===0);
    const cycle=n=>(n%deck.length+deck.length)%deck.length;
    // Only the two translucent edge strips blur. Cache red ink geometry on
    // layout / edits so scrolling never has to measure the chapter's glyphs.
    function shade(s){
      if(!s.height||!s.node.isConnected)return;
      const {scroll,pad}=s,y=scroll.scrollTop,end=y+scroll.clientHeight;
      let top=Math.min(pad-6,y),bottom=Math.min(pad-6,scroll.scrollHeight-end);
      for(const band of s.red){
        if(band.end<=y||band.start>=end)continue;
        top=Math.min(top,band.start-y-4);
        bottom=Math.min(bottom,end-band.end-4);
      }
      s.node.style.setProperty('--veil-top',Math.max(0,Math.floor(top))+'px');
      s.node.style.setProperty('--veil-bottom',Math.max(0,Math.floor(bottom))+'px');
    }
    function inkBands(s){
      if(!s.height||!s.node.isConnected)return;
      const svg=s.scroll.firstElementChild,paper=svg.getBoundingClientRect();
      if(!paper.height)return;
      const relative=y=>s.pad+(y-paper.top)*s.height/paper.height;
      s.red=Array.from(svg.querySelectorAll('g.mc-red'),g=>{
        const box=g.getBoundingClientRect();
        return {start:relative(box.top),end:relative(box.bottom)};
      });
      shade(s);
    }
    function align(s){
      if(!s.view||!s.node.isConnected)return;
      const {scroll,view}=s,height=scroll.firstElementChild.clientHeight;
      if(!height||!scroll.clientHeight)return;
      s.pad=parseFloat(getComputedStyle(scroll).paddingTop);
      const center=(view.top+view.bottom)*height/2;
      const target=(view.bottom-view.top)*height>scroll.clientHeight-2*s.pad?
        view.top*height:s.pad+center-scroll.clientHeight/2;
      scroll.scrollTop=s.saved==null?Math.max(0,target):s.saved*height;
      s.height=height;s.initial=scroll.scrollTop;
      inkBands(s);
    }
    function place(s,n){
      s.place=n;s.node.dataset.place=n;s.node.inert=n!==0;
      s.node.setAttribute('aria-hidden',String(n!==0));
    }
    function sheet(n){
      const card=deck[cycle(at+n)],node=document.createElement('article');
      node.className='mw-leaf';
      node.innerHTML='<div class="mw-scroll" tabindex="0" role="region"></div>'+
        '<div class="mw-foot" tabindex="0" role="group" aria-keyshortcuts="Shift+ArrowUp" title="从这里上滑标记背会">'+
          '<strong></strong></div>'+
        '<button type="button" class="mw-corner" data-collapse title="收起卡片" aria-label="收起到列表">'+
          icon('M20 10h-6V4m0 6 6.5-6.5M4 14h6v6m0-6-6.5 6.5')+'</button>';
      const scroll=node.firstChild,foot=node.querySelector('.mw-foot');
      node.querySelector('[data-collapse]').onclick=collapse;
      scroll.setAttribute('aria-label',card.label+'，'+card.rows.map(v=>v.text).join(''));
      foot.firstChild.textContent=card.label;
      foot.setAttribute('aria-label',card.label+'，在这里上滑标记背会，或按 Shift 加向上键');
      const s={card,node,scroll,place:n,saved:n===0?resume:null};
      s.inkChanged=()=>{inkBands(s);handoff?.changed();};
      scroll.addEventListener('scroll',()=>shade(s),{passive:true});
      place(s,n);stageCards.append(node);slides.push(s);
      async function fill(){
        try{
          const view=await print(card);if(!node.isConnected)return;
          s.view=view;scroll.innerHTML=view.svg;align(s);
          if(managing()&&s===active())editor.start(s);
        }catch{
          if(!node.isConnected)return;
          const retry=document.createElement('button');retry.textContent='原纸载入失败，点此重试';retry.onclick=fill;
          scroll.replaceChildren(retry);
        }
      }
      fill();return s;
    }
    function clearSlides(){
      cancelAnimationFrame(motion);motion=0;drag=null;slides=[];stageCards.replaceChildren();
      delete stageCards.dataset.moving;delete stageCards.dataset.lift;
    }
    function refreshSides(){
      slides=slides.filter(s=>{
        if(s.place===0)return true;
        s.node.remove();return false;
      });
      if(deck.length>1){sheet(-1);sheet(1);}
      paint();
    }
    function openCard(index,restore=false){
      if(!deck.length)return;
      at=index;mode(true);if(!restore)resume=null;
      const s=sheet(0);step=spacing(s);
      refreshSides();focus(s.scroll);
    }
    // The neighbour is slightly smaller. Keep a constant paper-to-paper gap.
    const shrink=.052;
    const spacing=s=>Math.round(s.node.offsetWidth*(1-shrink/2))+10;
    new ResizeObserver(()=>{
      if(!studying()||!active())return;
      step=spacing(active());
      for(const s of slides){
        if(s.height&&Math.abs(s.scroll.scrollTop-s.initial)>2)s.saved=s.scroll.scrollTop/s.height;
        align(s);
      }
      if(!motion&&!drag)paint();
    }).observe(stageCards);
    function paint(x=0,y=0,thrown=null){
      for(const s of slides){
        const fly=s===thrown,dx=fly?0:s.place*step+x,dy=fly?y:0;
        const depth=Math.min(1,Math.abs(dx)/step);
        s.node.style.transform='translate3d('+dx+'px,'+dy+'px,0) rotate('+(dy*.004)+'deg) scale('+(1-shrink*depth)+')';
        s.node.style.opacity=1-.27*depth;
        s.node.style.zIndex=fly?'4':depth<.5?'2':'1';
      }
    }
    function preload(dir){
      if(deck.length>1&&!slides.some(s=>s.place===dir*2))sheet(dir*2);
    }
    function settle(dir,x=0,y=0,toss=false){
      if(!studying()||motion||!active())return;
      const old=active(),card=old.card;
      if(toss&&!old.view){toss=false;dir=0;}
      if(!toss&&deck.length===1)dir=0;
      if(dir)preload(dir);
      // As the old page flies past the upper edge, leave a second copy in
      // the circular rail. The original never jumps back to its start pose.
      const thrown=y||toss?old:null;
      if(toss){
        old.node.dataset.place='leaving';old.place=null;old.node.inert=true;
        const copy=sheet(0);copy.node.style.visibility='hidden';
        copy.saved=null;
      }
      const end=dir*(deck.length>1?-step:0),exit=toss?-stageCards.clientHeight-110:0;
      stageCards.dataset.moving='';
      const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:toss?380:dir?315:200;
      const start=performance.now();
      function frame(time){
        const t=duration?clamp((time-start)/duration,0,1):1;
        const ease=1-(1-t)**3;
        const dy=y+(exit-y)*(toss?t*(2-t):ease);
        paint(x+(end-x)*ease,dy,thrown);
        if(toss){
          const copy=active();
          copy.node.style.visibility='visible';copy.node.style.opacity*=Math.min(1,t*3);
        }
        if(t<1){motion=requestAnimationFrame(frame);return;}
        motion=0;delete stageCards.dataset.moving;delete stageCards.dataset.lift;
        if(dir){
          at=cycle(at+dir);
          slides=slides.filter(s=>{
            const next=s.place-(deck.length>1?dir:0);
            if(s.place===null||Math.abs(next)>1){s.node.remove();return false;}
            place(s,next);return true;
          });
          counter();focus(active().scroll);
          if(toss)notice(card.label+' · 已背会',card);
        }else{
          slides=slides.filter(s=>{if(Math.abs(s.place)<2)return true;s.node.remove();return false;});
        }
        paint();
      }
      frame(start);
    }

    function finish(e,cancel=false){
      const p=drag;if(!p||e.pointerId!==p.id)return;
      drag=null;
      if(p.axis==='read')return;
      if(p.axis==='lift'){
        const confirmed=!cancel&&p.dy<=-72;
        settle(confirmed?1:0,0,p.dy,confirmed);
      }else if(p.axis==='turn'){
        const dir=!cancel&&Math.abs(p.dx)>=Math.min(72,step*.16)?-Math.sign(p.dx):0;
        settle(dir,p.dx);
      }else if(!cancel&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<8){
        showTools();
        if(p.side)settle(p.side);
      }
    }
    stageCards.addEventListener('pointerdown',e=>{
      if(!e.isPrimary){if(drag)finish({pointerId:drag.id},true);return;}
      if(managing()||motion||e.button!==0||e.target.closest('button'))return;
      const leaf=active(),r=leaf.node.getBoundingClientRect();
      const side=deck.length>1&&e.clientY>r.top&&e.clientY<r.bottom?
        (e.clientX<r.left-6?-1:e.clientX>r.right+6?1:0):0;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0,side,axis:'',
        top:leaf.scroll.scrollTop,footer:!!e.target.closest('.mw-foot')};
      stageCards.setPointerCapture(e.pointerId);
    });
    stageCards.addEventListener('pointermove',e=>{
      const p=drag;if(p?.id!==e.pointerId)return;
      const x=e.clientX-p.x,y=e.clientY-p.y;
      if(!p.axis){
        if(Math.hypot(x,y)<7)return;
        // Lock the starting region for the whole gesture. Reaching the bottom
        // of a chapter never hands the drag to the mastery gesture.
        p.axis=Math.abs(x)>Math.abs(y)*1.15?'turn':
          p.footer&&Math.abs(y)>Math.abs(x)*1.35?'lift':'read';
        notice();
      }
      if(p.axis==='read'){
        if(!p.footer&&!p.side&&e.pointerType!=='touch')active().scroll.scrollTop=p.top-y;
      }else if(p.axis==='turn'){
        p.dx=clamp(x,-step,step)*(deck.length===1?.16:1);
        if(Math.abs(x)>step*.36)preload(-Math.sign(x));
        paint(p.dx);
      }else{
        p.dy=Math.min(0,y);
        stageCards.dataset.lift=p.dy<=-72?'ready':'pull';
        paint(0,p.dy,active());
      }
    });
    // Native momentum is only for the text. Do not let the browser consume
    // the next tap (e.g. Undo) as a fling cancellation after a footer swipe.
    stageCards.addEventListener('touchmove',e=>{
      if(e.cancelable&&(drag?.footer||drag?.axis==='turn'))e.preventDefault();
    },{passive:false});
    stageCards.addEventListener('pointerup',e=>finish(e));
    for(const type of ['pointercancel','lostpointercapture'])stageCards.addEventListener(type,e=>finish(e,true));
    let wheelTime=0,wheelX=0,wheelUsed=false;
    stageCards.addEventListener('wheel',e=>{
      if(managing()||e.ctrlKey||e.metaKey||Math.abs(e.deltaX)<=Math.abs(e.deltaY)*1.4)return;
      e.preventDefault();
      if(e.timeStamp-wheelTime>190){wheelX=0;wheelUsed=false;}
      wheelTime=e.timeStamp;wheelX+=e.deltaX;
      if(!wheelUsed&&!motion&&!drag&&Math.abs(wheelX)>42){
        wheelUsed=true;notice();settle(Math.sign(wheelX));
      }
    },{passive:false});
    shell.addEventListener('keydown',e=>{
      if(!studying()||managing()||filters.open||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||motion||drag)return;
      if(!extra.hidden)return;
      if(e.key==='Enter'&&stageCards.contains(e.target)&&!e.target.closest('button')){e.preventDefault();showTools();return;}
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();notice();settle(e.key==='ArrowLeft'?-1:1);
      }else if(e.shiftKey&&e.key==='ArrowUp'&&e.target.matches('.mw-foot')){
        e.preventDefault();if(!e.repeat)settle(1,0,0,true);
      }
    });
    $('[data-undo]').onclick=()=>{
      const card=undo;if(!card||motion)return;
      notice();
      const index=deck.findIndex(c=>c.id===card.id);
      if(index<0||index===at)return;
      if(index===cycle(at-1))settle(-1);
      else openCard(index);
    };
    $('[data-close-deck]').onclick=()=>dialog.close();
    $('[data-float]').onclick=preview;
    function nextGroup(){
      if(motion||drag)return;
      if(order.value==='recent'&&deck.length===total){
        if(total)notice('已显示全部卡片');
        return;
      }
      deal(studying(),true);
      if(deck.length&&order.value==='walk')notice('已重新抽取');
      else if(deck.length&&!batchStart)notice('已回到第一组');
    }
    $('[data-list]').onclick=collapse;
    $('[data-cards]').onclick=()=>expand(selected?at:0);
    // Use the same tap threshold on the blank paper outside the rail.
    let marginTap=null;
    shell.addEventListener('pointerdown',e=>{
      const paper=e.target===shell||e.target.closest('.mc-top,.mc-list')&&!e.target.closest('button')||
        managing()&&stageCards.contains(e.target);
      marginTap=paper&&e.button===0&&e.isPrimary&&!motion?e:null;
    });
    shell.addEventListener('pointermove',e=>{
      if(marginTap&&Math.hypot(e.clientX-marginTap.clientX,e.clientY-marginTap.clientY)>=7)marginTap=null;
    });
    shell.addEventListener('pointerup',e=>{
      if(marginTap?.pointerId===e.pointerId&&!motion)showTools();
      marginTap=null;
    });
    window.V25OverlayBack.register(stageCards,{layer:1,active:studying,dismiss:collapse});

    function dismissPreview(){
      if(dialog.querySelector('.compare-slip'))closePreview('dismiss');
    }
    shell.addEventListener('pointerdown',dismissPreview,true);
    shell.addEventListener('keydown',e=>{if(e.key!=='Tab')dismissPreview();},true);
    function preview(){
      if(motion||drag||managing())return;
      const s=active(),card=s?.card||selected;
      if(!card)return;
      notice();
      listReturn=s?null:{id:card.id,top:list.scrollTop};
      resume=s?.height?s.scroll.scrollTop/s.height:null;
      openPreview(card.rows,{kind:'memory',label:'背经',ariaLabel:'背经经文浮窗',portal:dialog,focus:true,
        onJump:row=>{closePreview('jump');dialog.close();read(row);},
        onClose(reason){
          if(reason==='pin'){dialog.close();offerReturn(current());}
          else if(dialog.open){showTools();focus(s?s.scroll:rowAt(at));}
        }});
    }
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      clearTimeout(hideTimer);pressed=null;keyboard=false;lastTap=null;
      cancelHold();leaveManage();hideExtra();dismissPreview();clearSlides();list.replaceChildren();filters.close();notice();
      if(!document.activeElement?.closest('.compare-slip'))focus(stage);
    });
    function enter(fresh){
      window.V25MemorySync.sync().catch(()=>{});
      forget();window.PaperImmersion?.hideChrome();
      if(fresh){session=scope();filters.restore();bookScope=books.set('all');listReturn=null;}
      dialog.showModal();
      if(fresh){deal();return;}
      // The shortcut resumes the round, not the saved initial list view.
      try{if(!refreshDeck())resume=null;}catch{deal();return;}
      if(listReturn){
        const index=deck.findIndex(c=>c.id===listReturn.id);
        at=Math.max(0,index);showList(index>=0);list.scrollTop=listReturn.top;
      }else if(deck.length)openCard(at,true);
      else showList();
    }
    back.onclick=()=>{
      if(!anchor||anchor!==position(current()))return forget();
      if(resumeNotes){const resume=resumeNotes;forget();resume();return;}
      if(session===scope())enter(false);else forget();
    };
    more.querySelector('button').onclick=()=>{more.close();enter(true);};
    function moreMenu(){
      const rect=document.querySelector('.rh-more').getBoundingClientRect();
      more.style.right=Math.max(8,innerWidth-rect.right)+'px';
      more.style.bottom=Math.max(8,innerHeight-rect.top+6)+'px';more.showModal();
    }
    // Keep a live list current, but never interrupt a swipe, a selection
    // or a preview. An active random round must not be dealt again.
    let refreshTimer;
    function reconcileDeck(){
      clearTimeout(refreshTimer);
      if(!dialog.open||session!==scope())return;
      if(managing()||pressed!==null||motion||drag||hold||dialog.querySelector('.compare-slip')){
        refreshTimer=setTimeout(reconcileDeck,350);return;
      }
      const top=list.scrollTop,cards=studying();
      let retained;
      try{retained=refreshDeck();}catch{notice('未能读取背经卡片');return;}
      if(cards&&!deck.length){showList();return;}
      if(cards&&!retained){openCard(at);return;}
      counter();
      if(cards){active().card=deck[at];refreshSides();}
      else{renderList();list.scrollTop=top;markRows();}
    }
    function refreshDeck(){
      const current=deck[at]?.id,all=readDeck(records());
      deck=project(all);total=all.length;
      const index=deck.findIndex(c=>c.id===current);
      at=index>=0?index:Math.max(0,Math.min(at,deck.length-1));
      selected=deck.find(c=>c.id===selected?.id)||null;lastTap=null;
      return index>=0;
    }
    window.addEventListener('paper-memory-changed',reconcileDeck);
    window.addEventListener('paper-note-scope-changed',()=>{
      cancelHold();leaveManage();more.close();dialog.close();forget();clearSlides();session=null;deck=[];total=0;notice();
    });
    // The Android-only adapter requests a short-lived view of addresses,
    // never scripture text or a second copy of the user's card library.
    const handoff=window.V25MemoryFold?.attach(dialog,scope,()=>{
      if(!dialog.open||session!==scope())return null;
      const page=active(),state={order:order.value,limit:filters.limit,batchStart,bookScope,
        draw:order.value==='walk'?deck.map(c=>c.id):null,
        card:page?.card.id,selected:selected?.id};
      if(page){
        state.scroll=page.height?page.scroll.scrollTop/page.height:page.saved;
        if(managing())state.draft=editor.refs??page.draft??page.card.rows.map(r=>r.ref);
      }else{
        if(managing())state.picked=[...picked];
        const y=list.getBoundingClientRect().top;
        for(let i=0;i<deck.length;i++){
          const box=rowAt(i).getBoundingClientRect();
          if(box.bottom<=y)continue;
          state.first=deck[i].id;state.offset=(y-box.top)/box.height;break;
        }
      }
      return state;
    },state=>{
      filters.restore();
      if(!state||state.order!==order.value||state.limit!==filters.limit)return false;
      bookScope=books.set(state.bookScope);
      const all=readDeck(records()),byId=new Map(all.map(c=>[c.id,c]));
      batchStart=Number.isInteger(state.batchStart)&&state.batchStart>=0&&filters.limit&&
        state.batchStart%filters.limit===0?state.batchStart:0;
      if(order.value==='walk'){
        batchStart=0;
        if(!Array.isArray(state.draw))return false;
        deck=[...new Set(state.draw)].map(id=>byId.get(id)).filter(Boolean);
      }else deck=project(all);
      total=all.length;session=scope();forget();listReturn=null;
      window.PaperImmersion?.hideChrome();dialog.showModal();
      const index=deck.findIndex(c=>c.id===(state.card||state.selected));
      at=Math.max(0,index);
      if(state.card&&index>=0){
        resume=Number.isFinite(state.scroll)?clamp(state.scroll,0,1):null;
        openCard(index,true);
        if(Array.isArray(state.draft)){
          active().draft=state.draft;
          startManage(deck[index]);
        }
      }else{
        showList(!!state.selected&&index>=0);
        const first=deck.findIndex(c=>c.id===state.first);
        if(first>=0&&Number.isFinite(state.offset)){
          const box=rowAt(first).getBoundingClientRect();
          list.scrollTop+=box.top-list.getBoundingClientRect().top+box.height*clamp(state.offset,-1,1);
        }
        if(Array.isArray(state.picked)){
          const ids=new Set(state.picked),items=deck.filter(c=>ids.has(c.id));
          if(items.length){startManage(items[0]);for(const c of items)picked.add(c.id);manageInfo();}
        }
      }
      window.V25MemorySync.sync().catch(()=>{});
      return true;
    });
    return {restore:handoff?.restore,accepts:locs=>!!selection(scripture,locs),add,more:moreMenu,offerReturn,
      moved(loc){if(anchor&&position(loc)!==anchor)forget();}};
  }
  window.V25MemoryWeb={mount,menu};
})();
