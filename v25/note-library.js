/* A personal index over the existing note model. Reading and walking never
   write a note. Only the standard material viewer can edit or remove one. */
(()=>{
  'use strict';
  const icon=d=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+d+'"/></svg>';
  const bookIcon=icon('M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14');
  const starIcon=icon('m12 3 2.9 5.8 6.4.9-4.7 4.6 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.7-4.6 6.4-.9Z');
  const walkIcon=icon('M4 17a2 2 0 1 0 .1 0M6 19h10a3.5 3.5 0 1 0 0-7H8a3.5 3.5 0 1 1 0-7h12m-3-3 3 3-3 3');
  const compact=value=>value.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
  const updated=item=>item.times?.updated||item.times?.created||0;
  function stamp(item){
    const t=updated(item);
    if(!t)return '';
    const d=new Date(t);
    return d.getFullYear()+'年'+(d.getMonth()+1)+'月'+d.getDate()+'日';
  }
  function shuffle(ids,last){
    const result=ids.slice();
    for(let i=result.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [result[i],result[j]]=[result[j],result[i]];
    }
    if(result.length>1&&result[0]===last)result.push(result.shift());
    return result;
  }
  function mount({stage,notes,scope,books,parser,openCitation,closeCitation,render}){
    const more=document.getElementById('memory-more');
    if(!more)return;
    const entry=document.createElement('button'),dialog=document.createElement('dialog');
    entry.innerHTML=icon('M5 3h13a1 1 0 0 1 1 1v16H6a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1M4 18c0-1 .8-2 2-2h13M8 7h7m-7 4h4')+'我的笔记<span aria-hidden="true">›</span>';
    entry.setAttribute('aria-controls','note-library');more.append(entry);
    dialog.id='note-library';dialog.setAttribute('aria-label','我的笔记');
    dialog.innerHTML=[
      '<div class="nl-frame"><section class="nl-index">',
      '<header><button class="nl-exit" autofocus aria-label="返回读经">'+icon('M15 5l-7 7 7 7')+'</button>',
      '<h1>我的笔记</h1><button class="nl-walk">'+walkIcon+'随机漫步</button></header>',
      '<div class="nl-tools"><label class="nl-find">'+icon('M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6'),
      '<input class="nl-query" type="search" aria-label="搜索笔记或经文出处" placeholder="搜索笔记或经文出处" enterkeyhint="search" autocomplete="off" maxlength="256">',
      '<button type="button" class="nl-clear" aria-label="清空搜索" hidden>'+icon('M7 7l10 10M17 7 7 17')+'</button></label>',
      '<div class="nl-filters"><label><select class="nl-book" aria-label="筛选书卷"></select></label>',
      '<label><select class="nl-sort" aria-label="笔记排序"><option value="recent">最近编辑</option>',
      '<option value="old">最早写下</option><option value="bible">经文顺序</option></select></label>',
      '<button class="nl-stars" aria-pressed="false" aria-label="仅看本机收藏">'+starIcon+'收藏</button>',
      '<span class="nl-count" role="status"></span></div></div>',
      '<div class="nl-list" aria-label="笔记列表"></div>',
      '<div class="nl-empty" hidden>'+bookIcon+'<h2></h2><p></p><button class="nl-login">登录</button>',
      '<button class="nl-reset">清除筛选</button><button class="nl-retry">重新读取</button></div></section>',
      '<section class="nl-read" hidden><nav aria-label="随机漫步" hidden>',
      '<button class="nl-prev">'+icon('M15 5l-7 7 7 7')+'上一篇</button><output></output>',
      '<button class="nl-next"></button></nav></section><div class="nl-toast" role="status"></div></div>'
    ].join('');
    document.body.append(dialog);
    window.PaperImmersion?.bindNotes?.(dialog);
    const $=sel=>dialog.querySelector(sel);
    const starred=$('.nl-stars'),index=$('.nl-index'),list=$('.nl-list'),query=$('.nl-query'),book=$('.nl-book'),sort=$('.nl-sort'),
      walk=$('.nl-walk'),empty=$('.nl-empty'),clear=$('.nl-clear'),toast=$('.nl-toast'),read=$('.nl-read'),
      nav=$('nav'),prev=$('.nl-prev'),next=$('.nl-next'),counter=$('output');
    const rank=new Map(books.map((b,i)=>[b.code,i]));
    let model,profile,unlisten,items=[],matches=[],round=null,at=0,detail,page,current,editing=false;
    let refreshFrame,toastTimer,failed=false,listTop=0,returnId=null,swipe,login=false;
    // This marker is a device preference, never a synthetic edit or a cloud field.
    const keyFor=id=>'paper:v25:favorite-note:1:'+encodeURIComponent(profile||'guest')+':'+encodeURIComponent(id);
    const onlyStars=()=>starred.getAttribute('aria-pressed')==='true';
    function favorite(id){
      try{return localStorage.getItem(keyFor(id))==='1';}catch{return false;}
    }
    function favoriteButton(id){
      const star=document.createElement('button');
      star.className='study-notes__icon nl-star';star.innerHTML=starIcon;
      function update(){
        const saved=favorite(id);
        star.setAttribute('aria-pressed',String(saved));
        star.title=saved?'取消本机收藏':'收藏到本机';star.setAttribute('aria-label',star.title);
      }
      update();
      star.onclick=()=>{
        if(profile!==scope()||!model.get(id))return;
        try{
          if(favorite(id))localStorage.removeItem(keyFor(id));else localStorage.setItem(keyFor(id),'1');
          update();notice(favorite(id)?'已收藏到本机':'已取消收藏');
        }catch{notice('无法保存收藏，请检查本机存储。');}
      };
      return star;
    }
    starred.onclick=()=>{starred.setAttribute('aria-pressed',String(!onlyStars()));filter();};
    function notice(message){
      clearTimeout(toastTimer);toast.textContent=message;
      toastTimer=setTimeout(()=>{toast.textContent='';},2500);
    }
    // Preserve progress in long text when a fold changes the line width.
    let readingWidth=0,fraction=0;
    const extent=()=>Math.max(0,page.scrollHeight-page.clientHeight);
    function resume(position){
      fraction=Math.min(1,Math.max(0,Number(position)||0));
      page.scrollTop=fraction*extent();
    }
    // Width, dvh and the text measure can settle in separate frames.
    const reflow=new ResizeObserver(()=>{
      if(!page||editing)return;
      readingWidth=innerWidth;
      resume(fraction);
    });
    function viewport(){
      if(!dialog.open)return;
      const v=window.visualViewport;
      const ime=v&&v.scale===1&&v.height<innerHeight-60;
      dialog.style.setProperty('--nl-height',ime?v.height+'px':'100dvh');
      dialog.style.setProperty('--nl-top',ime?v.offsetTop+'px':'0px');
      const field=document.activeElement;
      if(editing&&page?.contains(field)&&field.matches('textarea,input')){
        const box=field.getBoundingClientRect(),area=page.getBoundingClientRect();
        const top=area.top+$('.nl-page .study-material__header').offsetHeight+5;
        if(box.bottom>area.bottom||box.top<top)page.scrollTop+=Math.min(box.top-top,box.bottom-area.bottom+6);
      }
    }
    window.visualViewport?.addEventListener('resize',viewport);
    window.visualViewport?.addEventListener('scroll',viewport);
    window.addEventListener('resize',viewport);
    dialog.addEventListener('focusin',()=>requestAnimationFrame(viewport));
    function message(title,description,button){
      empty.hidden=false;empty.querySelector('h2').textContent=title;empty.querySelector('p').textContent=description;
      for(const b of empty.querySelectorAll('button'))b.hidden=!b.classList.contains(button);
    }
    function reload(){
      items=model?model.ids().map(id=>model.get(id)).filter(Boolean):[];
      const selected=book.value,codes=new Set(items.flatMap(n=>n.refs.map(r=>r[0])));
      book.replaceChildren(new Option('全部书卷',''),...books.filter(b=>codes.has(b.code)).map(b=>new Option(b.name,b.code)));
      if(codes.has(selected))book.value=selected;
      if(!read.hidden){
        if(!editing&&!model.get(current))back();
        return;
      }
      filter(false);
    }
    function schedule(id,source){
      if(source==='removed'||source==='cloud'&&id&&!model?.get(id)){
        try{localStorage.removeItem(keyFor(id));}catch{}
      }
      if(!dialog.open||refreshFrame)return;
      refreshFrame=requestAnimationFrame(()=>{
        refreshFrame=null;
        if(dialog.open&&scope()===profile&&!editing)reload();
      });
    }
    function load(){
      failed=false;reload();
      if(!model||model.local||model.ready())return;
      const session=model;
      session.refresh().then(ok=>{
        if(session!==model||!dialog.open)return;
        failed=!ok;schedule();
      });
    }
    function row(item,term){
      const el=document.createElement('button');
      el.className='nl-row';el.dataset.noteId=item.id;
      const saved=favorite(item.id);
      if(saved)el.dataset.saved='';
      el.innerHTML='<span class="nl-meta">'+(saved?starIcon:bookIcon)+'<strong></strong><span></span></span><span class="nl-text"></span>';
      const refs=(item.anchorObjects||item.refs);
      const first=window.V25NoteRefs.decode(refs[0]);
      el.querySelector('strong').textContent=refs.length===1?item.label:
        window.V25NoteRefs.label(books[rank.get(first.code)].name,first)+'  +'+(refs.length-1);
      el.title=item.label;
      el.querySelector('.nl-meta span').textContent=stamp(item);
      const preview=el.querySelector('.nl-text'),text=item.text.trim().replace(/\s+/g,' ');
      const hit=term?text.toLowerCase().indexOf(term):-1;
      if(hit<0)preview.textContent=text.slice(0,320);
      else{
        const start=Math.max(0,hit-12),mark=document.createElement('mark');
        mark.textContent=text.slice(hit,hit+term.length);
        preview.append((start?'…':'')+text.slice(start,hit),mark,text.slice(hit+term.length,hit+256));
      }
      return el;
    }
    function filter(reset=true){
      const top=reset?0:list.scrollTop,needle=compact(query.value),code=book.value;
      const ref=needle&&parser.exact(needle),savedOnly=onlyStars();
      const hits=ref&&new Set(model.query(parser.segments(ref)).map(n=>n.id));
      const target=n=>code?n.refs.find(r=>r[0]===code):n.refs[0];
      function bible(a,b){
        const x=target(a),y=target(b);
        return rank.get(x[0])-rank.get(y[0])||x[1]-y[1]||(x[2]||0)-(y[2]||0);
      }
      matches=items.filter(n=>target(n)&&(!savedOnly||favorite(n.id))&&(!needle||hits?.has(n.id)||compact(n.text).includes(needle)||
        !ref&&compact(n.label).includes(needle)));
      const earlier=n=>n.times?.created||Infinity;
      matches.sort((a,b)=>(sort.value==='bible'?bible(a,b):sort.value==='old'?earlier(a)-earlier(b):updated(b)-updated(a))||
        bible(a,b)||a.id.localeCompare(b.id));
      clear.hidden=!query.value;
      const total=matches.length;
      $('.nl-tools').hidden=!model||(!items.length&&!needle&&!code);
      $('.nl-count').textContent=total+' 篇';
      walk.disabled=!total;list.hidden=!total;empty.hidden=!!total;
      const term=query.value.trim().replace(/\s+/g,' ').toLowerCase();
      const fragment=document.createDocumentFragment();
      for(const item of matches)fragment.append(row(item,term));
      list.replaceChildren(fragment);list.scrollTop=top;
      if(total)return;
      if(!model){
        if(window.V25Account?.openDialog)message('登录后查看笔记','在这里查找和回顾你写过的读经笔记。','nl-login');
        else message('当前预览不支持账号笔记','请在正式站登录后查看。');
      }else if(!model.ready()){
        if(model.local)message('无法读取本机笔记','请检查本机存储，稍后重新打开。');
        else if(failed||!navigator.onLine)message('暂时无法读取笔记','请检查网络和登录状态后重试。','nl-retry');
        else message('正在读取笔记…','');
      }else if(needle||code)message('没有匹配的笔记','试试其他关键词或书卷。','nl-reset');
      else if(onlyStars())message('还没有收藏','打开一篇笔记，点星标即可收藏到本机。','nl-reset');
      else message('还没有笔记','读经时长按经文，点「写笔记」。'+(model.local?'当前笔记只保存在本机。':''));
    }
    function reset(){
      starred.setAttribute('aria-pressed','false');book.value='';query.value='';filter();
    }
    $('.nl-reset').onclick=reset;$('.nl-retry').onclick=load;
    query.oninput=e=>{if(!e.isComposing)filter();};
    query.oncompositionend=()=>filter();
    query.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)query.blur();};
    clear.onclick=e=>{e.preventDefault();query.value='';filter();query.focus();};
    book.onchange=sort.onchange=()=>filter();
    $('.nl-exit').onclick=()=>dialog.close();
    $('.nl-login').onclick=()=>{login=true;dialog.close();window.V25Account.openDialog();};
    document.getElementById('paper-account-dialog')?.addEventListener('close',()=>{
      if(!login)return;
      login=false;if(scope())enter();
    });
    function disposePage(){
      swipe=null;
      if(!page)return;
      reflow.disconnect();closeCitation(page);detail?.dispose();page.remove();page=detail=null;
    }
    function back(){
      disposePage();editing=false;current=round=null;read.hidden=true;index.hidden=false;
      reload();list.scrollTop=listTop;
      const trigger=returnId?[...list.children].find(n=>n.dataset.noteId===returnId):walk;
      (trigger||$('.nl-exit')).focus({preventScroll:true});
      handoff?.changed();
    }
    function progress(){
      nav.hidden=!round||editing;
      if(nav.hidden)return;
      counter.textContent=(at+1)+' / '+round.length;
      prev.disabled=at===0;
      next.innerHTML=at<round.length-1?'下一篇'+icon('M9 5l7 7-7 7'):round.length>1?'再走一轮'+walkIcon:'返回列表';
    }
    function open(id){
      if(!model?.get(id)||profile!==scope())return back();
      disposePage();
      current=id;fraction=0;index.hidden=true;read.hidden=false;
      page=document.createElement('div');page.className='nl-page';read.prepend(page);
      const heading=document.createElement('h2');heading.tabIndex=-1;
      detail=render(page,model,{id,dialog,heading,back,notice,star:favoriteButton(id),
        screen(screen){
          editing=screen==='edit';heading.textContent=editing?'编辑笔记':round?'随机漫步':'笔记详情';
          progress();handoff?.changed();
        },
        preview:(reference,options)=>openCitation(reference,{...options,portal:dialog,readOnly:true})});
      readingWidth=innerWidth;reflow.observe(page);
      page.addEventListener('scroll',e=>{
        if(page===e.target&&!editing&&innerWidth===readingWidth)fraction=page.scrollTop/(extent()||1);
      },{passive:true});
      viewport();window.V25OverlayBack.sync();
    }
    function begin(id){
      query.blur();listTop=list.scrollTop;returnId=id;
      round=id?null:shuffle(matches.map(n=>n.id));at=0;
      open(id||round[0]);
    }
    list.onclick=e=>{
      const button=e.target.closest('.nl-row');if(button)begin(button.dataset.noteId);
    };
    walk.onclick=()=>begin(null);
    function step(direction,explicit=false){
      if(!round||editing||dialog.querySelector('.compare-slip,dialog[open]'))return;
      const remaining=round.filter(id=>model.get(id));
      at=remaining.indexOf(current);round=remaining;
      if(at<0)return back();
      if(at+direction<0)return progress();
      if(at+direction===round.length){
        if(!explicit)return progress();
        if(round.length===1)return back();
        round=shuffle(round,current);at=0;
      }else at+=direction;
      open(round[at]);
    }
    prev.onclick=()=>step(-1);next.onclick=()=>step(1,true);
    read.addEventListener('pointerdown',e=>{
      swipe=null;
      if(!round||editing||!e.isPrimary||e.pointerType!=='touch'||e.target.closest('.study-material__header,summary,nav')||
          e.clientX<24||e.clientX>innerWidth-24)return;
      swipe={id:e.pointerId,x:e.clientX,y:e.clientY};
    });
    // Avoid a horizontal fling swallowing the next tap. Keep native vertical
    // scrolling and text selection, including on a long chapter.
    read.addEventListener('touchmove',e=>{
      if(!swipe||!e.cancelable||e.touches.length!==1)return;
      const touch=e.touches[0],dx=Math.abs(touch.clientX-swipe.x);
      if(dx>12&&dx>1.65*Math.abs(touch.clientY-swipe.y))e.preventDefault();
    },{passive:false});
    read.addEventListener('pointercancel',()=>{swipe=null;});
    read.addEventListener('pointerup',e=>{
      const start=swipe;swipe=null;
      if(!start||start.id!==e.pointerId||!window.getSelection()?.isCollapsed)return;
      const dx=e.clientX-start.x,dy=e.clientY-start.y;
      if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.65)step(dx<0?1:-1);
    });
    read.addEventListener('keydown',e=>{
      if(!round||editing||e.isComposing||!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();step(e.key==='ArrowLeft'?-1:1);
    });
    function enter(){
      profile=scope();model=notes();unlisten=model?.listen(schedule);
      starred.setAttribute('aria-pressed','false');sort.value='recent';query.value='';book.value='';listTop=0;returnId=null;
      read.hidden=true;index.hidden=false;
      window.PaperImmersion?.hideChrome();dialog.showModal();
      viewport();load();list.scrollTop=0;
    }
    entry.onclick=()=>{more.close();enter();};
    dialog.addEventListener('change',()=>handoff?.changed());
    function clearSession(){
      unlisten?.();unlisten=null;disposePage();editing=false;model=current=returnId=round=null;
      items=matches=[];list.replaceChildren();book.replaceChildren();query.value='';
      clearTimeout(toastTimer);toast.textContent='';
    }
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      clearSession();
      if(!document.querySelector('dialog[open]'))stage.focus({preventScroll:true});
    });
    window.addEventListener('paper-note-scope-changed',()=>{
      if(dialog.open){dialog.close();clearSession();}
    });
    // Reuse Android's short, one-shot fold handoff. No note text, query,
    // unsaved composition or deletion prompt is serialized.
    const handoff=window.V25MemoryFold?.attach(dialog,scope,()=>model&&({
      current,round,onlyStars:onlyStars(),book:book.value,sort:sort.value,listTop:page?listTop:list.scrollTop,
      fraction:page&&!editing?fraction:0
    }),state=>{
      if(!notes()||!state)return false;
      enter();
      starred.setAttribute('aria-pressed',String(!!state.onlyStars));
      if([...book.options].some(o=>o.value===state.book))book.value=state.book;
      if([...sort.options].some(o=>o.value===state.sort))sort.value=state.sort;
      filter();list.scrollTop=listTop=Number(state.listTop)||0;
      if(state.current&&model.get(state.current)){
        round=Array.isArray(state.round)?[...new Set(state.round.filter(id=>model.get(id)))]:null;
        at=round?.indexOf(state.current)??0;
        if(at<0)round=null;
        returnId=round?null:state.current;
        open(state.current);resume(state.fraction);
      }
      return true;
    },'notes');
    return handoff;
  }
  window.V25NoteLibrary={mount};
})();
