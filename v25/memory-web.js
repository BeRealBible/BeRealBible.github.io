/* Web presentation of the shared memory deck. Keep the original physical
   columns as one scrollable page, without making them into HTML paragraphs. */
(()=>{
  'use strict';
  const {selection,walk}=window.V25MemoryCards;
  const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
  const focus=node=>node?.focus({preventScroll:true});
  const icon=path=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
  const floatIcon=icon(window.PaperTextSelection.FLOAT_ICON);
  const scope=()=>'paper:v25:memory:1:'+(window.V25Account?.notesScope||'guest');

  // Read the same v1 records on every edit, not the subset in a random round.
  function records(){
    const rows=JSON.parse(localStorage.getItem(scope())||'[]');
    if(!Array.isArray(rows)||rows.some(r=>!r||typeof r.code!=='string'||
      !/^\d{1,3}:\d{1,3}(?:–\d{1,3})?$/.test(r.ref)||!Number.isSafeInteger(r.count)||r.count<0))
      throw Error('Invalid deck');
    return rows;
  }
  function save(rows){localStorage.setItem(scope(),JSON.stringify(rows));}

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
    return async(card,mini=false)=>{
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
      const index=mini?clamp(start-(end-start<2?1:0),0,rows.length-4):0;
      const visible=mini?rows.slice(index,index+4):rows;
      const origin=visible[0].center-10,height=visible.at(-1).center+11-origin;
      const width=Math.max(196,...rows.map(r=>r.width+6));
      const body=visible.map((r,i)=>{
        const text=r.items.map(o=>hit(o)?'<g class="mc-red">'+o.ink+'</g>':o.ink).join('');
        return '<g data-sheet="'+r.page+'" data-side="'+r.column+'" data-line="'+(index+i)+
          '" transform="translate('+(3-r.left)+' '+(r.center-r.y-origin)+')">'+text+'</g>';
      });
      return {top:(rows[start].center-10)/height,bottom:(rows[end].center+10)/height,
        svg:'<svg aria-hidden="true" viewBox="0 0 '+width+' '+height+'">'+body.join('')+'</svg>'};
    };
  }

  function menu(shell,deal){
    const popup=document.createElement('div');
    popup.className='mw-menu';popup.id='mw-options';popup.hidden=true;
    popup.setAttribute('role','menu');shell.append(popup);
    let owner=null;
    function close(restore=false){
      popup.hidden=true;
      if(!owner)return;
      owner.setAttribute('aria-expanded','false');
      if(restore)focus(owner);
      owner=null;
    }
    function bind(trigger,label,options){
      trigger.setAttribute('aria-controls',popup.id);
      trigger.setAttribute('aria-expanded','false');
      trigger.setAttribute('aria-haspopup','menu');
      function set(value){
        trigger.value=value;trigger.textContent=options.find(item=>item[0]===value)[1];
        trigger.setAttribute('aria-label',label+'：'+trigger.textContent);
      }
      trigger.onclick=()=>{
        if(owner===trigger){close(true);return;}
        close();owner=trigger;trigger.setAttribute('aria-expanded','true');
        popup.setAttribute('aria-label',label);popup.replaceChildren();
        for(const [value,name] of options){
          const item=document.createElement('button');item.dataset.value=value;item.textContent=name;
          item.setAttribute('role','menuitemradio');item.setAttribute('aria-checked',String(trigger.value===value));
          item.onclick=()=>{
            const changed=value!==trigger.value;
            set(value);close(true);if(changed)deal();
          };
          popup.append(item);
        }
        popup.hidden=false;
        const r=trigger.getBoundingClientRect(),b=shell.getBoundingClientRect();
        popup.style.left=clamp(r.left-b.left,6,b.width-popup.offsetWidth-6)+'px';
        popup.style.top=clamp(r.bottom-b.top+1,5,b.height-popup.offsetHeight-6)+'px';
        focus(popup.querySelector('[aria-checked=true]'));
      };
      return ()=>set(options[0][0]);
    }
    popup.onkeydown=e=>{
      const items=[...popup.children],n=items.indexOf(e.target);
      if(e.key==='Tab')return close(true);
      if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
      e.preventDefault();
      focus(e.key==='Home'?items[0]:e.key==='End'?items.at(-1):items[(n+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]);
    };
    shell.addEventListener('pointerdown',e=>{
      if(owner&&!owner.contains(e.target)&&!popup.contains(e.target))close();
    },true);
    window.addEventListener('resize',()=>close());
    window.V25OverlayBack.register(popup,{layer:3,dismiss:()=>close(true)});
    const order=bind(shell.querySelector('[data-order]'),'背经顺序',[['recent','最近添加'],['walk','自由漫步']]);
    const limit=bind(shell.querySelector('[data-limit]'),'漫步数量',[['0','不限'],['3','3 张'],['5','5 张'],['10','10 张']]);
    return {close,reset(){close();order();limit();}};
  }

  function mount({stage,paper,scripture,openPreview,closePreview,read,current,openSettings}){
    const print=strip(paper);
    const more=document.createElement('dialog'),dialog=document.createElement('dialog'),back=document.createElement('button');
    more.id='memory-more';more.setAttribute('aria-label','更多');
    const cardsIcon=icon('M6 3h12M4 6h16M2 9h20v12H2zM9 9v7l3-2 3 2V9');
    more.innerHTML='<button>'+cardsIcon+'背经卡片<span aria-hidden="true">›</span></button>';
    dialog.id='memory-deck';dialog.className='mw';dialog.setAttribute('aria-label','背经卡片');
    dialog.innerHTML=[
      '<div class="mc-shell">',
        '<div class="mc-top"><h2>背经卡片</h2><span data-total></span>',
          '<div class="mc-filters"><button data-order></button><button data-limit hidden></button>',
          '<button data-again hidden aria-label="换一组" title="换一组">'+icon('M3 10a9 9 0 0 1 15-4l2 3M20 3v6h-6M21 14a9 9 0 0 1-15 4l-2-3M4 21v-6h6')+'</button></div></div>',
        '<div class="mc-list" role="list" aria-label="背经卡片列表"></div>',
        '<div class="mc-study" aria-label="背经卡片" role="group" hidden></div>',
        '<span data-mw-counter aria-live="polite" hidden></span>',
        '<nav class="mw-nav" aria-label="背经工具栏">',
          '<button data-close-deck title="返回读经">'+icon('M12 6Q6 3 2 5v14q5-2 10 1 5-3 10-1V5q-4-2-10 1v14')+'读经</button>',
          '<button data-cards>'+cardsIcon+'卡片</button>',
          '<button data-list hidden>'+icon('M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11')+'列表</button>',
          '<button data-float title="在浮窗打开" aria-label="在浮窗打开" hidden>'+floatIcon+'浮窗</button>',
          '<button data-more aria-haspopup="menu" aria-controls="mw-more" aria-expanded="false">'+icon('M5 12h.2m6.7 0h.2m6.7 0h.2')+'更多</button></nav>',
        '<div class="mw-more" id="mw-more" hidden role="menu" aria-label="背经更多选项">',
          '<button role="menuitem" data-recenter>回到选段</button>',
          '<button role="menuitem" data-settings>阅读设置</button></div>',
        '<div class="mc-toast" role="status" hidden><span></span><button data-undo>撤销</button></div>',
      '</div>'
    ].join('');
    back.id='memory-return';back.hidden=true;back.textContent='‹ 返回背经';
    document.body.append(more,dialog,back);
    const $=s=>dialog.querySelector(s),shell=$('.mc-shell'),list=$('.mc-list'),stageCards=$('.mc-study');
    const order=$('[data-order]'),limit=$('[data-limit]'),toast=$('.mc-toast'),filters=menu(shell,deal);
    let deck=[],at=0,session=null,anchor=null,resume=null,undo=null,timer;
    const studying=()=>dialog.open&&!stageCards.hidden;
    const progress=c=>c.count?'已背会 '+c.count+' 次':'待背';
    const position=loc=>[loc.bookCode,parseInt(loc.ref,10),loc.page].join('|');
    const forget=()=>{back.hidden=true;anchor=null;};
    function offerReturn(loc){
      if(session===scope()&&deck.length){anchor=position(loc);back.hidden=false;}
    }
    function notice(message='',card=null){
      clearTimeout(timer);undo=card;toast.hidden=!message;
      toast.firstChild.textContent=message;$('[data-undo]').hidden=!card;
      if(message)timer=setTimeout(()=>notice(),3500);
    }
    function add(locs,tell){
      const card=selection(scripture,locs);if(!card)return false;
      try{
        const rows=records(),{code,ref}=card;
        if(rows.some(r=>r.code===code&&r.ref===ref)){tell('已在背经卡片中');return true;}
        save([{code,ref,count:0},...rows]);
        if((studying()||anchor)&&session===scope()&&order.value!=='walk'){
          deck.unshift({...card,count:0});at++;counter();
          if(studying())refreshSides();
        }
      }catch{tell('未能保存背经卡片，请检查本机存储');return false;}
      tell('已加入背经卡片 · 从「更多」查看');return true;
    }
    function confirm(card,delta){
      try{
        const all=records(),saved=all.find(r=>r.code===card.code&&r.ref===card.ref);
        if(session===scope()&&saved&&saved.count+delta>=0){
          saved.count+=delta;save(all);card.count=saved.count;return true;
        }
      }catch{}
      notice('未能保存，请重新打开背经卡片');return false;
    }
    const nav=$('.mw-nav'),extra=$('.mw-more'),moreButton=$('[data-more]');
    function hideExtra(restore=false){
      extra.hidden=true;moreButton.setAttribute('aria-expanded','false');
      if(restore)focus(moreButton);
    }
    function tools(show){
      if(!show)hideExtra();
      dialog.toggleAttribute('data-tools',show);
      nav.inert=!show;
    }
    moreButton.onclick=()=>{
      if(!extra.hidden)return hideExtra(true);
      extra.hidden=false;moreButton.setAttribute('aria-expanded','true');
      const b=moreButton.getBoundingClientRect(),box=shell.getBoundingClientRect();
      extra.style.right=Math.max(10,box.right-b.right)+'px';
      extra.style.bottom=(box.bottom-nav.getBoundingClientRect().top+4)+'px';
      focus(extra.querySelector('button:not([hidden])'));
    };
    shell.addEventListener('pointerdown',e=>{
      if(!extra.hidden&&!extra.contains(e.target)&&!moreButton.contains(e.target))hideExtra();
    },true);
    window.V25OverlayBack.register(extra,{layer:4,dismiss:()=>hideExtra(true)});
    $('[data-settings]').onclick=()=>{hideExtra();openSettings();};
    $('[data-recenter]').onclick=()=>{
      hideExtra();tools(false);const s=active();s.saved=null;align(s);focus(s.scroll);
    };
    function counter(){
      $('[data-mw-counter]').textContent=(at+1)+' / '+deck.length;
      $('[data-total]').textContent='共 '+deck.length+' 张';
    }
    function mode(cards){
      filters.close();notice();previews.disconnect();list.replaceChildren();clearSlides();
      dialog.toggleAttribute('data-study-mode',cards);
      hideExtra();tools(!cards);
      list.hidden=$('.mc-top').hidden=$('[data-cards]').hidden=cards;
      stageCards.hidden=$('[data-list]').hidden=$('[data-float]').hidden=$('[data-recenter]').hidden=$('[data-mw-counter]').hidden=!cards;
      $('[data-cards]').disabled=!deck.length;
      limit.hidden=$('[data-again]').hidden=order.value!=='walk';
      counter();window.V25OverlayBack.sync();
    }
    const previews=new IntersectionObserver(entries=>{
      for(const {target,isIntersecting} of entries){
        const slot=target.querySelector('.mc-mini'),card=deck[+target.dataset.index];
        if(!isIntersecting){slot.replaceChildren();continue;}
        if(!card||!list.contains(target))continue;
        print(card,true).then(view=>{
          if(list.contains(target))slot.innerHTML=view.svg;
        }).catch(()=>{slot.textContent=card.rows.map(r=>r.text).join('');});
      }
    },{root:list,rootMargin:'120px'});
    function showList(keep=false){
      mode(false);
      if(!deck.length){
        list.innerHTML='<div class="mc-empty"><strong>还没有背经卡片</strong><p>在书页或浮窗长按经文，点「背经」加入。<br>每张可选同一章内连续的 1 至 5 节。</p></div>';
        return;
      }
      for(const [index,card] of deck.entries()){
        const entry=document.createElement('div'),item=document.createElement('button');
        entry.setAttribute('role','listitem');item.className='mc-item';item.dataset.index=index;
        item.innerHTML='<span class="mc-caption"><strong></strong><span></span></span><span class="mc-mini"></span>';
        item.querySelector('strong').textContent=card.label;
        item.querySelector('.mc-caption span').textContent=card.count?progress(card):'';
        item.setAttribute('aria-label',card.label+'，'+progress(card)+'，'+card.rows.map(r=>r.text).join(''));
        item.onclick=()=>openCard(index);entry.append(item);list.append(entry);previews.observe(item);
      }
      if(keep){
        const item=list.children[at].firstChild;item.scrollIntoView({block:'nearest'});focus(item);
      }else list.scrollTop=0;
    }
    function deal(){
      at=0;
      try{
        deck=records().map(r=>{
          const c=selection(scripture,[r]);if(!c)throw Error('Unknown citation');
          return {...c,count:r.count};
        });
        if(order.value==='walk')deck=walk(deck,+limit.value);
      }catch{deck=[];showList();notice('无法读取本机背经卡片');return;}
      showList();
    }

    // Keep the actual sheets alive through the entire gesture. Only the
    // offscreen neighbour is recycled when the next sheet takes centre.
    let slides=[],drag=null,motion=0,step=0;
    const active=()=>slides.find(s=>s.place===0);
    const cycle=n=>(n%deck.length+deck.length)%deck.length;
    function align(s){
      if(!s.view||!s.node.isConnected)return;
      const {scroll,view}=s,h=scroll.firstElementChild.getBoundingClientRect().height;
      // Layout heights exclude the neighbour's temporary visual scale.
      const height=scroll.firstElementChild.clientHeight||h;
      if(!height||!scroll.clientHeight)return;
      const center=(view.top+view.bottom)*height/2;
      const target=(view.bottom-view.top)*height>scroll.clientHeight-22?
        view.top*height-12:center-scroll.clientHeight/2+12;
      scroll.scrollTop=s.saved==null?Math.max(0,target):s.saved*height;
      s.height=height;s.initial=scroll.scrollTop;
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
          '<strong></strong></div>';
      const scroll=node.firstChild,foot=node.lastChild;
      scroll.setAttribute('aria-label',card.label+'，'+card.rows.map(v=>v.text).join(''));
      foot.firstChild.textContent=card.label;
      foot.setAttribute('aria-label',card.label+'，在这里上滑标记背会，或按 Shift 加向上键');
      const s={card,node,scroll,place:n,saved:n===0?resume:null};
      place(s,n);stageCards.append(node);slides.push(s);
      async function fill(){
        try{
          const view=await print(card);if(!node.isConnected)return;
          s.view=view;scroll.innerHTML=view.svg;align(s);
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
      if(toss&&(!old.view||!confirm(card,1))){toss=false;dir=0;}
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
          if(toss)notice(card.label+' · '+progress(card),card);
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
        if(p.side)settle(p.side);else tools(!dialog.hasAttribute('data-tools'));
      }
    }
    stageCards.addEventListener('pointerdown',e=>{
      if(!e.isPrimary){if(drag)finish({pointerId:drag.id},true);return;}
      if(motion||e.button!==0||e.target.closest('button'))return;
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
      if(e.ctrlKey||e.metaKey||Math.abs(e.deltaX)<=Math.abs(e.deltaY)*1.4)return;
      e.preventDefault();
      if(e.timeStamp-wheelTime>190){wheelX=0;wheelUsed=false;}
      wheelTime=e.timeStamp;wheelX+=e.deltaX;
      if(!wheelUsed&&!motion&&!drag&&Math.abs(wheelX)>42){
        wheelUsed=true;notice();settle(Math.sign(wheelX));
      }
    },{passive:false});
    shell.addEventListener('keydown',e=>{
      if(!studying()||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||motion||drag)return;
      if(e.key==='Tab'&&!dialog.hasAttribute('data-tools'))tools(true);
      if(!extra.hidden)return;
      if(e.key==='Enter'&&stageCards.contains(e.target)){e.preventDefault();tools(!dialog.hasAttribute('data-tools'));return;}
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();notice();settle(e.key==='ArrowLeft'?-1:1);
      }else if(e.shiftKey&&e.key==='ArrowUp'&&e.target.matches('.mw-foot')){
        e.preventDefault();if(!e.repeat)settle(1,0,0,true);
      }
    });
    $('[data-undo]').onclick=()=>{
      const card=undo;if(!card||motion||!confirm(card,-1))return;
      notice();
      if(deck.length>1&&deck[cycle(at-1)]===card)settle(-1);
      else if(deck[at]!==card)openCard(deck.indexOf(card));
    };
    $('[data-close-deck]').onclick=()=>dialog.close();
    $('[data-float]').onclick=preview;
    $('[data-again]').onclick=deal;
    $('[data-list]').onclick=()=>showList(true);
    $('[data-cards]').onclick=()=>openCard(at);
    // Use the same tap threshold on the blank paper outside the rail.
    let marginTap=null;
    shell.addEventListener('pointerdown',e=>{
      marginTap=e.target===shell&&e.button===0&&e.isPrimary&&studying()&&!motion?e:null;
    });
    shell.addEventListener('pointermove',e=>{
      if(marginTap&&Math.hypot(e.clientX-marginTap.clientX,e.clientY-marginTap.clientY)>=7)marginTap=null;
    });
    shell.addEventListener('pointerup',e=>{
      if(e.target===shell&&marginTap?.pointerId===e.pointerId&&studying()&&!motion)tools(!dialog.hasAttribute('data-tools'));
      marginTap=null;
    });
    window.V25OverlayBack.register(stageCards,{layer:1,active:studying,dismiss:()=>showList(true)});

    function dismissPreview(){
      if(dialog.querySelector('.compare-slip'))closePreview('dismiss');
    }
    shell.addEventListener('pointerdown',dismissPreview,true);
    shell.addEventListener('keydown',e=>{if(e.key!=='Tab')dismissPreview();},true);
    function preview(){
      if(motion||drag||!active())return;
      notice();tools(false);const s=active();
      resume=s.height?s.scroll.scrollTop/s.height:null;
      openPreview(s.card.rows,{kind:'memory',label:'背经',ariaLabel:'背经经文浮窗',portal:dialog,focus:true,
        onJump:row=>{closePreview('jump');dialog.close();read(row);},
        onClose(reason){
          if(reason==='pin'){dialog.close();offerReturn(current());}
          else if(dialog.open)focus(s.scroll);
        }});
    }
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      hideExtra();dismissPreview();clearSlides();previews.disconnect();list.replaceChildren();filters.close();notice();
      if(!document.activeElement?.closest('.compare-slip'))focus(stage);
    });
    function enter(fresh){
      forget();window.PaperImmersion?.hideChrome();
      if(fresh){session=scope();filters.reset();}
      dialog.showModal();
      if(fresh)deal();else openCard(at,true);
    }
    back.onclick=()=>{if(anchor&&session===scope())enter(false);else forget();};
    more.querySelector('button').onclick=()=>{more.close();enter(true);};
    function moreMenu(){
      const rect=document.querySelector('.rh-more').getBoundingClientRect();
      more.style.right=Math.max(8,innerWidth-rect.right)+'px';
      more.style.bottom=Math.max(8,innerHeight-rect.top+6)+'px';more.showModal();
    }
    window.addEventListener('paper-note-scope-changed',()=>{
      more.close();dialog.close();forget();clearSlides();session=null;deck=[];notice();
    });
    return {accepts:locs=>!!selection(scripture,locs),add,more:moreMenu,offerReturn,
      moved(loc){if(anchor&&position(loc)!==anchor)forget();}};
  }
  window.V25MemoryWeb={mount};
})();
