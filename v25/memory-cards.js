/* The deck stores addresses, never snapshots or another copy of scripture. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.V25MemoryCards=api;
})(globalThis,function(){
  'use strict';

  function selection(scripture,locs){
    if(!locs.length||locs.some(loc=>!loc.ref||!scripture.resolve(loc).length))return null;
    const rows=scripture.from(locs,true),a=rows[0],b=rows.at(-1);
    if(!a||b.hi-a.lo>=5||rows.some((v,i)=>v.code!==a.code||v.ch!==a.ch||
        (i&&v.lo!==rows[i-1].hi+1)))return null;
    const ref=scripture.label(a,b);
    return {id:a.code+'.'+ref,code:a.code,ref,ch:a.ch,lo:a.lo,hi:b.hi,label:a.name+' '+ref,rows};
  }

  // A race of exponential clocks samples without replacement. With no
  // limit every card remains accessible, but familiar ones tend to come later.
  function walk(cards,limit,random=Math.random){
    return cards.map(card=>({card,rank:-Math.log1p(-random())*(1+card.count)}))
      .sort((a,b)=>a.rank-b.rank).slice(0,limit||cards.length).map(item=>item.card);
  }

  function library(scripture,onAdd){
    const key=()=>'paper:v25:memory:1:'+(window.V25Account?.notesScope||'guest');
    function load(){
      const entries=JSON.parse(localStorage.getItem(key())||'[]');
      if(!Array.isArray(entries))throw Error('Invalid deck');
      return entries.map(({code,ref,count})=>{
        if(!/^\d{1,3}:\d{1,3}(?:–\d{1,3})?$/.test(ref)||!Number.isSafeInteger(count)||count<0)throw Error('Invalid card');
        const card=selection(scripture,[{code,ref}]);
        if(!card)throw Error('Unknown verse');
        return {...card,count};
      });
    }
    function save(cards){
      localStorage.setItem(key(),JSON.stringify(cards.map(({code,ref,count})=>({code,ref,count}))));
    }
    function add(locs,tell){
      const card=selection(scripture,locs);
      if(!card)return false;
      try{
        const all=load();
        if(all.some(v=>v.id===card.id)){tell('已在背经卡片中');return true;}
        save([{...card,count:0},...all]);
      }catch{tell('未能保存背经卡片，请检查本机存储');return false;}
      onAdd({...card,count:0});tell('已加入背经卡片 · 从「更多」查看');return true;
    }
    function confirm(card,delta){
      const all=load(),saved=all.find(v=>v.id===card.id);
      if(!saved||saved.count+delta<0)return false;
      saved.count+=delta;save(all);card.count=saved.count;return true;
    }
    return {key,load,add,confirm};
  }

  // Join the *printed* lines, not verse strings. A line may contain several
  // verses; a verse may belong to both columns and even two successive pages.
  function printer(paper){
    const cache=new Map();
    function column(ink,side,chapter){
      const {words,rows,fit,slot}=ink,lines=new Map();
      let left=Infinity,right=0;
      const col=c=>c.box[0]+c.box[2]/2<rows.gutter?0:1;
      for(const c of words){
        if(!c.ref||col(c)!==side)continue;
        left=Math.min(left,c.x);right=Math.max(right,c.x+c.w);
      }
      for(const c of words){
        if(col(c)!==side)continue;
        let anchor=c;
        if(!c.ref){
          // Some small punctuation and heading numerals have no tag. Include
          // only in-line material bounded by the same verse, never a folio.
          const before=words[c.index-1],after=words[c.index+1];
          if(!before?.ref||before.ref!==after?.ref||col(before)!==side||
             Math.abs(c.y-before.y)>12||Math.abs(c.y-after.y)>12)continue;
          anchor=before;
        }
        if(parseInt(anchor.ref,10)!==chapter)continue;
        const row=rows.rowFor[anchor.index];
        let y=row?fit.oy+row.centerY*fit.s:c.y+c.h/2;
        if(!row){
          // Heading lines, oversize chapter numbers and the rare unresolved
          // mark are retained even if the normal Han row detector skipped them.
          const near=rows.rows.find(r=>r.column===side&&Math.abs(fit.oy+r.centerY*fit.s-y)<8);
          y=near?fit.oy+near.centerY*fit.s:[...lines.keys()].find(k=>Math.abs(k-y)<7)??y;
        }
        if(!lines.has(y))lines.set(y,{y,left,right,items:[]});
        const n=Number(anchor.ref.split(':')[1].split('-')[0]);
        lines.get(y).items.push({n:anchor.role==='heading'?0:n,html:slot(c)});
      }
      return [...lines.values()].sort((a,b)=>a.y-b.y);
    }
    async function chapter(card){
      const key=card.code+':'+card.ch;
      if(cache.has(key))return cache.get(key);
      const pages=[];
      paper.pages.forEach((p,i)=>{
        if(paper.books[p.b]?.code===card.code&&parseInt(p.start,10)<=card.ch&&parseInt(p.end,10)>=card.ch)pages.push(i);
      });
      const job=(async()=>{
        if(window.V25PaperDelivery)await window.V25PaperDelivery.ensure(pages);
        else await Promise.all(pages.map(i=>paper.load(i)));
        const lines=[];
        for(const page of pages){
          const ink=window.PaperPage.excerptInk(page);
          if(!ink)throw Error('Missing ink');
          for(const side of [0,1]){
            const block=column(ink,side,card.ch);
            for(const line of block)lines.push({...line,page,side});
          }
        }
        if(!lines.length)throw Error('Missing chapter');
        return lines;
      })();
      cache.set(key,job);
      if(cache.size>5)cache.delete(cache.keys().next().value);
      try{return await job;}catch(error){cache.delete(key);throw error;}
    }
    function excerpt(card,lines){
      const hit=item=>item.n>=card.lo&&item.n<=card.hi;
      const start=lines.findIndex(line=>line.items.some(hit)),end=lines.findLastIndex(line=>line.items.some(hit));
      if(start<0)throw Error('Missing verse');
      const width=Math.max(196,...lines.map(line=>line.right-line.left+6));
      const anchor=length=>Math.max(0,Math.min(lines.length-length,start-Math.max(0,Math.floor((length-(end-start+1))/2))));
      function svg(first,length){
        const visible=lines.slice(first,first+length);
        let y=0;
        const body=visible.map((line,i)=>{
          const prev=visible[i-1];
          y+=!prev?9:line.side===prev.side&&line.page===prev.page?line.y-prev.y:17;
          const content=line.items.map(item=>hit(item)?'<g class="mc-red">'+item.html+'</g>':item.html).join('');
          return '<g data-line="'+(first+i)+'" data-sheet="'+line.page+'" data-side="'+line.side+
            '" transform="translate('+(3-line.left)+' '+(y-line.y)+')">'+content+'</g>';
        });
        return '<svg aria-hidden="true" viewBox="0 0 '+width+' '+(y+9)+'">'+body.join('')+'</svg>';
      }
      return {anchor,svg,total:lines.length};
    }
    return async card=>excerpt(card,await chapter(card));
  }

  function mount({stage,paper,scripture,openPreview,closePreview,read,current}){
    const print=printer(paper);
    const db=library(scripture,card=>{
      // A selection in a card's own preview can add another card. Keep
      // the current place; never reshuffle an active random round.
      if((dialog.open||anchor)&&!byWalk()&&sessionKey===db.key()){deck.unshift(card);at++;}
    });
    const more=document.createElement('dialog'),dialog=document.createElement('dialog'),back=document.createElement('button');
    more.id='memory-more';more.setAttribute('aria-label','更多');
    more.innerHTML='<button type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12M4 6h16M2 9h20v12H2zM9 9v7l3-2 3 2V9"/></svg>背经卡片<span aria-hidden="true">›</span></button>';
    dialog.id='memory-deck';dialog.setAttribute('aria-label','背经卡片');
    dialog.innerHTML=[
      '<div class="mc-shell">',
        '<div class="mc-top"><h2>背经卡片</h2>',
          '<div class="mc-modes"><button data-list>列表</button><button data-cards>卡片</button></div>',
          '<button class="mc-x" data-close-deck aria-label="关闭背经卡片">×</button></div>',
        '<div class="mc-filters">',
          '<select aria-label="背经顺序" data-order><option value="recent">最近添加</option><option value="walk">随机漫步</option></select>',
          '<select aria-label="随机漫步数量" data-limit hidden><option value="0">不限</option><option value="3">3 张</option><option value="5">5 张</option><option value="10">10 张</option></select>',
          '<button data-again hidden>换一组</button><span data-total></span></div>',
        '<div class="mc-list" role="list" aria-label="背经卡片列表"></div>',
        '<div class="mc-study" hidden>',
          '<div class="mc-card">',
            '<div class="mc-title"><strong></strong><button data-float aria-label="在浮窗打开"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 14H3V3h13v3M7 9h14v12H7zM10 13h8m-8 4h5"/></svg>浮窗</button></div>',
            '<div class="mc-paper" tabindex="0" role="region" aria-label="本章经文"></div>',
            '<div class="mc-context"><button data-up>↑ 上文</button><button data-center>回到选段</button><button data-down>下文 ↓</button></div>',
          '</div>',
          '<div class="mc-actions"><button data-prev aria-label="上一张">‹</button><button data-master>✓ 已背会</button><button data-next aria-label="下一张">›</button></div>',
          '<div class="mc-help">左右滑动翻卡 · 上滑标记背会</div>',
        '</div>',
        '<div class="mc-toast" role="status" hidden><span></span><button data-undo>撤销</button></div>',
      '</div>'
    ].join('');
    back.id='memory-return';back.type='button';back.hidden=true;back.textContent='‹ 返回背经';
    document.body.append(more,dialog,back);
    const $=s=>dialog.querySelector(s),shell=$('.mc-shell'),list=$('.mc-list'),study=$('.mc-study'),
      surface=$('.mc-paper'),face=$('.mc-card'),order=$('[data-order]'),limit=$('[data-limit]'),toast=$('.mc-toast');
    let deck=[],at=0,excerpt=null,offset=0,length=0,anchor=null,sessionKey=null,revision=0;
    let timer,undo=null,drag=null;
    const focus=node=>node.focus({preventScroll:true});
    const byWalk=()=>order.value==='walk';
    const progress=card=>card.count?'已背会 '+card.count+' 次':'待背';
    const visible=()=>dialog.open&&!study.hidden;
    const restore=()=>{back.hidden=true;anchor=null;};
    const position=loc=>[loc.bookCode,parseInt(loc.ref,10),loc.page].join('|');
    function offerReturn(loc){
      if(sessionKey!==db.key()||!deck.length)return;
      anchor=position(loc);back.hidden=false;
    }
    function moved(loc){if(anchor&&anchor!==position(loc))restore();}
    function notice(message,card=null){
      clearTimeout(timer);undo=card;toast.hidden=!message;
      $('.mc-toast span').textContent=message;$('[data-undo]').hidden=!card;
      if(message)timer=setTimeout(()=>notice(''),3500);
    }

    const previews=new IntersectionObserver(entries=>{
      for(const {target,isIntersecting} of entries){
        const card=deck[Number(target.dataset.index)],slot=target.querySelector('.mc-mini');
        if(!isIntersecting){slot.replaceChildren();continue;}
        if(!card||!list.contains(target))continue;
        print(card).then(view=>{
          if(list.contains(target))slot.innerHTML=view.svg(view.anchor(4),4);
        }).catch(()=>{slot.textContent=card.rows.map(v=>v.text).join('');});
      }
    },{root:list,rootMargin:'160px'});
    function header(cards){
      list.hidden=cards;study.hidden=!cards;
      $('[data-list]').setAttribute('aria-pressed',String(!cards));
      $('[data-cards]').setAttribute('aria-pressed',String(cards));
      $('[data-cards]').disabled=!deck.length;
      $('[data-total]').textContent=cards?(at+1)+' / '+deck.length:'共 '+deck.length+' 张';
      limit.hidden=$('[data-again]').hidden=!byWalk();
      window.V25OverlayBack.sync();
    }
    function showList(keep=false){
      if(keep)notice('');
      revision++;header(false);previews.disconnect();list.replaceChildren();surface.replaceChildren();excerpt=null;
      if(!deck.length){
        list.innerHTML='<div class="mc-empty"><strong>还没有背经卡片</strong><p>在书页或浮窗长按经文，点「背经」加入。<br>每张可选同一章内连续的 1 至 5 节。</p></div>';
        return;
      }
      for(const [index,card] of deck.entries()){
        const entry=document.createElement('div'),item=document.createElement('button');
        entry.setAttribute('role','listitem');item.className='mc-item';item.dataset.index=index;
        item.innerHTML='<span class="mc-caption"><strong></strong><span></span></span><span class="mc-mini"></span>';
        item.querySelector('strong').textContent=card.label;
        item.querySelector('.mc-caption span').textContent=progress(card);
        item.setAttribute('aria-label',card.label+'，'+progress(card)+'，'+card.rows.map(r=>r.text).join(''));
        item.onclick=()=>showCard(index);entry.append(item);list.append(entry);previews.observe(item);
      }
      if(keep){
        const item=list.children[at].firstChild;item.scrollIntoView({block:'nearest'});focus(item);
      }else list.scrollTop=0;
    }
    function deal(fresh=false){
      const cards=!fresh&&!study.hidden;
      try{deck=db.load();}
      catch{deck=[];notice('无法读取本机背经卡片');}
      if(byWalk())deck=walk(deck,Number(limit.value));
      at=0;
      if(cards&&deck.length)showCard(0);else showList();
    }
    function draw(first){
      if(!excerpt||!visible()||!surface.clientWidth)return;
      const size=Math.max(1,Math.floor(surface.clientHeight/(surface.clientWidth*17/196)));
      const middle=excerpt.anchor(size);
      offset=Math.max(0,Math.min(excerpt.total-size,first??middle));length=size;
      surface.innerHTML=excerpt.svg(offset,length);
      $('[data-up]').disabled=offset===0;
      $('[data-down]').disabled=offset+length>=excerpt.total;
      $('[data-center]').disabled=offset===middle;
    }
    new ResizeObserver(()=>{if(visible()&&excerpt)draw(offset===excerpt.anchor(length)?null:offset);}).observe(surface);
    function context(dir){notice('');if(excerpt)draw(dir?offset+dir*Math.max(1,length-1):null);}
    async function showCard(index,keepOffset=false){
      if(!deck.length)return;
      const ticket=++revision;
      at=(index+deck.length)%deck.length;
      const card=deck[at],initial=keepOffset?offset:null;
      previews.disconnect();list.replaceChildren();header(true);
      $('.mc-title strong').textContent=card.label;
      surface.setAttribute('aria-label',card.label+'，'+card.rows.map(v=>v.text).join(''));
      $('.mc-help').textContent=(card.count?progress(card)+' · ':'')+'左右翻卡 · 上滑背会';
      surface.replaceChildren();excerpt=null;$('[data-master]').disabled=true;
      $('[data-up]').disabled=$('[data-down]').disabled=$('[data-center]').disabled=true;
      focus(surface);
      try{
        const view=await print(card);
        if(ticket!==revision||!visible())return;
        excerpt=view;draw(initial);$('[data-master]').disabled=false;
      }catch{
        if(ticket!==revision)return;
        surface.textContent='原纸载入失败，';
        const retry=document.createElement('button');retry.textContent='点此重试';retry.onclick=()=>showCard(at);surface.append(retry);
      }
    }
    function changeCount(card,delta){
      try{if(sessionKey===db.key()&&db.confirm(card,delta))return true;}catch{}
      notice('未能保存，请重新打开背经卡片');return false;
    }
    function turn(dir,master=false){
      const card=deck[at];if(!card||!visible()||(master&&!excerpt))return;
      if(!master)notice('');
      if(master){
        if(!changeCount(card,1))return;
        notice(card.label+' · '+progress(card),card);
      }
      showCard(at+dir);
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        face.animate([{opacity:.55,transform:master?'translateY(24px)':'translateX('+(dir*42)+'px)'},{opacity:1,transform:'none'}],{duration:190,easing:'ease-out'});
      }
    }
    $('[data-undo]').onclick=()=>{
      const card=undo;
      if(!card||!changeCount(card,-1))return;
      notice('已撤销本次背会');
      if(deck.includes(card)){if(study.hidden)showList(true);else showCard(deck.indexOf(card));}
    };
    order.onchange=limit.onchange=$('[data-again]').onclick=()=>{notice('');deal();};
    $('[data-cards]').onclick=()=>{if(study.hidden)showCard(at);};
    $('[data-list]').onclick=()=>{if(!study.hidden)showList(true);};
    $('[data-up]').onclick=()=>context(-1);
    $('[data-down]').onclick=()=>context(1);
    $('[data-center]').onclick=()=>context(0);
    $('[data-next]').onclick=()=>turn(1);
    $('[data-prev]').onclick=()=>turn(-1);
    $('[data-master]').onclick=()=>turn(1,true);
    $('[data-close-deck]').onclick=()=>dialog.close();

    function resetDrag(){
      drag=null;face.style.removeProperty('transform');face.style.removeProperty('opacity');
    }
    face.addEventListener('pointerdown',e=>{
      if(!e.isPrimary){resetDrag();return;}
      if(e.button!==0||e.target.closest('button'))return;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY};face.setPointerCapture(e.pointerId);
    });
    // Prevent the browser starting a fling after a handled swipe: its
    // first tap would otherwise stop momentum instead of activating Undo.
    face.addEventListener('touchmove',e=>{if(drag&&e.cancelable)e.preventDefault();},{passive:false});
    face.addEventListener('pointermove',e=>{
      if(drag?.id!==e.pointerId)return;
      const x=e.clientX-drag.x,y=e.clientY-drag.y;
      if(Math.hypot(x,y)<8)return;
      const horizontal=Math.abs(x)>Math.abs(y);
      face.style.transform=horizontal?'translateX('+x*.65+'px)':'translateY('+Math.min(0,y*.65)+'px)';
      face.style.opacity=String(Math.max(.35,1-(horizontal?Math.abs(x):Math.max(0,-y))/380));
    });
    face.addEventListener('pointerup',e=>{
      if(drag?.id!==e.pointerId)return;
      const x=e.clientX-drag.x,y=e.clientY-drag.y;resetDrag();
      if(Math.abs(x)>Math.max(46,Math.abs(y)*1.25))turn(x<0?1:-1);
      else if(-y>Math.max(70,Math.abs(x)*1.5))turn(1,true);
    });
    for(const event of ['pointercancel','lostpointercapture'])face.addEventListener(event,resetDrag);
    let lastWheel=0;
    surface.addEventListener('wheel',e=>{
      if(e.ctrlKey||e.metaKey||!e.deltaY)return;
      e.preventDefault();
      if(Date.now()-lastWheel>140){lastWheel=Date.now();context(Math.sign(e.deltaY));}
    },{passive:false});
    shell.addEventListener('keydown',e=>{
      if(!visible()||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.target.closest('select'))return;
      const action={ArrowLeft:()=>turn(-1),ArrowRight:()=>turn(1),ArrowUp:()=>context(-1),ArrowDown:()=>context(1)}[e.key];
      if(action){e.preventDefault();action();}
    });
    window.V25OverlayBack.register(study,{layer:1,active:visible,dismiss:()=>showList(true)});

    function dismissPreview(){
      if(dialog.querySelector('.compare-slip'))closePreview('dismiss');
    }
    shell.addEventListener('pointerdown',dismissPreview,true);
    shell.addEventListener('keydown',e=>{if(e.key!=='Tab')dismissPreview();},true);
    $('[data-float]').onclick=()=>{
      const card=deck[at];
      if(!card)return;
      notice('');
      openPreview(card.rows,{kind:'memory',label:'背经',ariaLabel:'背经经文浮窗',portal:dialog,focus:true,
        onJump:row=>{closePreview('jump');dialog.close();read(row);},
        onClose(reason){
          if(dialog.open)header(true);
          if(reason==='pin'){dialog.close();offerReturn(current());}
          else if(dialog.open)focus(surface);
        }});
    };
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      dismissPreview();
      previews.disconnect();revision++;resetDrag();notice('');
      list.replaceChildren();surface.replaceChildren();excerpt=null;
      if(!document.activeElement?.closest('.compare-slip'))focus(stage);
    });
    function enter(fresh){
      restore();window.PaperImmersion?.hideChrome();
      if(fresh){
        sessionKey=db.key();order.value='recent';limit.value='0';
      }
      dialog.showModal();
      if(fresh)deal(true);else showCard(at,true);
    }
    back.onclick=()=>{if(anchor&&sessionKey===db.key())enter(false);else restore();};
    more.querySelector('button').onclick=()=>{more.close();enter(true);};
    function moreMenu(){
      const rect=document.querySelector('.rh-more').getBoundingClientRect();
      more.style.right=Math.max(8,innerWidth-rect.right)+'px';
      more.style.bottom=Math.max(8,innerHeight-rect.top+6)+'px';more.showModal();
    }
    window.addEventListener('paper-note-scope-changed',()=>{
      more.close();dialog.close();restore();sessionKey=null;deck=[];notice('');
    });
    return {accepts:locs=>!!selection(scripture,locs),add:db.add,more:moreMenu,offerReturn,moved};
  }
  return {selection,walk,mount};
});
