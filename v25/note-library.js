/* A personal index over the existing note model. Reading and walking never
   write a note. Only the standard material viewer can edit or remove one. */
(()=>{
  'use strict';
  const icon=d=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+d+'"/></svg>';
  const bookIcon=icon('M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14');
  const starIcon=icon('m12 3 2.9 5.8 6.4.9-4.7 4.6 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.7-4.6 6.4-.9Z');
  const walkIcon=icon('M4 17a2 2 0 1 0 .1 0M6 19h10a3.5 3.5 0 1 0 0-7H8a3.5 3.5 0 1 1 0-7h12m-3-3 3 3-3 3');
  const compact=value=>value.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
  // A space joins independent keywords, not adjacent characters. Keep
  // coordinates like “约 3 16” together, including in “约 3 16 盼望”.
  function searchParts(value,parser){
    const raw=value.normalize('NFKC').trim();
    if(!raw)return [];
    function part(text){
      const key=compact(text),refs=text.length>40?[]:parser.finder(text).flatMap(hit=>
        hit.span?[hit.span]:hit.chapter?[hit.chapter]:hit.anchors);
      if(!refs.length)return {key};
      // 诗篇 and 1CO are book names; neither specifies a chapter.
      const bookOnly=!/[\d章節节]|[〇零一二三四五六七八九十百]$/u.test(key.replace(/^[1-3](?=[a-z])/u,''));
      const codes=new Set(refs.map(ref=>ref.code));
      if(bookOnly)return {key,at:r=>codes.has(r[0])};
      const targets=refs.flatMap(parser.segments);
      return {key,at:r=>codes.has(r[0])&&parser.segments(window.V25NoteRefs.decode(r)).some(a=>
        targets.some(b=>a.code===b.code&&a.ch===b.ch&&(b.lo==null||a.lo!=null&&a.lo<=b.hi&&a.hi>=b.lo)))};
    }
    const tokens=raw.split(/\s+/u);
    if(tokens.length===1)return [part(raw)];
    const coordinate=/^[\d〇零一二两兩三四五六七八九十百第章篇节節:至到–—-]+$/u;
    if(tokens.some(t=>coordinate.test(t))||/[a-z]/iu.test(raw)){
      const whole=part(raw);
      if(whole.at)return [whole];
    }
    const parts=[];
    for(let i=0;i<tokens.length;i++){
      let end=i;
      while(end+1<tokens.length&&coordinate.test(tokens[end+1]))end++;
      const joined=end>i&&part(tokens.slice(i,end+1).join(' '));
      if(joined?.at){parts.push(joined);i=end;}
      else parts.push(part(tokens[i]));
    }
    return parts;
  }
  const updated=item=>item.times?.updated||item.times?.created||0;
  function stamp(item,sort){
    const t=sort==='old'?item.times?.created:updated(item);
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
      '<h1>我的笔记</h1><span class="nl-count" role="status"></span></header>',
      '<div class="nl-tools"><label class="nl-find">'+icon('M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6'),
      '<input class="nl-query" type="search" aria-label="搜索笔记或经文出处" placeholder="搜索笔记或出处，空格分词" enterkeyhint="search" autocomplete="off" maxlength="256">',
      '<button type="button" class="nl-clear" aria-label="清空搜索" hidden>'+icon('M7 7l10 10M17 7 7 17')+'</button></label>',
      '<div class="nl-scope"></div></div><div class="nl-results"><div class="nl-choices" hidden></div>',
      '<div class="nl-list" aria-label="笔记列表"></div>',
      '<div class="nl-empty" hidden>'+bookIcon+'<h2></h2><p></p><button class="nl-login">登录</button>',
      '<button class="nl-reset">清除筛选</button><button class="nl-retry">重新读取</button></div></div>',
      '<footer class="nl-actions" aria-label="笔记工具栏">',
      '<button class="nl-sort" aria-label="笔记排序">'+icon('M3 5h11M3 10h8M3 15h5M17 8v12m-4-4 4 4 4-4')+'<span>最近编辑</span></button>',
      '<button class="nl-kind" aria-label="笔记类型">'+icon('M3 3h9l9 9-9 9-9-9ZM8 7a1 1 0 1 0 .1 0')+'<span>笔记类型</span></button>',
      '<button class="nl-stars" aria-pressed="false" aria-label="仅看本机收藏">'+starIcon+'收藏</button>',
      '<button class="nl-walk">'+walkIcon+'<span>随机漫步</span></button></footer></section>',
      '<section class="nl-read" hidden><nav aria-label="随机漫步" hidden>',
      '<button class="nl-prev">'+icon('M15 5l-7 7 7 7')+'上一篇</button><output></output>',
      '<button class="nl-next"></button></nav></section><div class="nl-toast" role="status"></div></div>'
    ].join('');
    document.body.append(dialog);
    window.PaperImmersion?.bindNotes?.(dialog);
    const $=sel=>dialog.querySelector(sel);
    const starred=$('.nl-stars'),index=$('.nl-index'),list=$('.nl-list'),query=$('.nl-query'),kind=$('.nl-kind'),sort=$('.nl-sort'),
      walk=$('.nl-walk'),empty=$('.nl-empty'),clear=$('.nl-clear'),toast=$('.nl-toast'),read=$('.nl-read'),
      nav=$('nav'),prev=$('.nl-prev'),next=$('.nl-next'),counter=$('output');
    const rank=new Map(books.map((b,i)=>[b.code,i])),picker=window.V25BookFilter;
    const sorts=[['recent','最近编辑'],['old','最早写下'],['bible','经文顺序']];
    const kinds=[['','全部类型'],...window.V25Notes.KINDS.map(k=>[k,k])];
    const scrolls=new Map(),matchedPlace=new Map();
    let range='all',listAnchor=null;
    const choices=$('.nl-choices');
    const filters=picker.mount({bar:$('.nl-scope'),panel:choices,parent:dialog,
      onChange(value){range=value;filter();},
      onToggle(open){list.inert=empty.inert=open;}
    });
    function menu(button,options,label){
      filters.menu({button,label,options,value:()=>button.value,
        onChange(value){button.value=value;filter();}});
    }
    menu(sort,sorts,'笔记排序');menu(kind,kinds,'笔记类型');
    query.addEventListener('focus',()=>filters.close());
    $('.nl-results').addEventListener('click',e=>{
      if(filters.open&&!choices.contains(e.target))filters.close(true);
    });
    function updateTools(){
      sort.querySelector('span').textContent=sorts.find(([key])=>key===sort.value)[1];
      kind.querySelector('span').textContent=kind.value||'笔记类型';
      kind.toggleAttribute('data-filtered',!!kind.value);
      for(const b of [sort,kind])b.title=b.querySelector('span').textContent;
    }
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
    starred.onclick=()=>{filters.close();starred.setAttribute('aria-pressed',String(!onlyStars()));filter();};
    function notice(message){
      clearTimeout(toastTimer);toast.textContent=message;
      toastTimer=setTimeout(()=>{toast.textContent='';},2500);
    }
    // Preserve progress in long text when a fold changes the line width.
    let readingWidth=0,fraction=0,restoredTop=null;
    const extent=()=>Math.max(0,page.scrollHeight-page.clientHeight);
    function resume(position){
      fraction=Math.min(1,Math.max(0,Number(position)||0));
      page.scrollTop=fraction*extent();
      // Ignore the resulting scroll event: on folds it can arrive between
      // a new width and a second reflow with a different font size or dvh.
      restoredTop=page.scrollTop;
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
    // The note store replaces the record on text or reference changes.
    // Keep search keys in this open session only, never in another data store.
    let keys=new WeakMap(),lastQuery='',terms=[];
    function searchKey(item){
      let cached=keys.get(item);
      if(!cached){
        cached={body:compact(item.text),label:compact(item.label)};
        keys.set(item,cached);
      }
      return cached;
    }
    function row(item){
      const el=document.createElement('button');
      el.className='nl-row';el.dataset.noteId=item.id;
      const saved=favorite(item.id);
      if(saved)el.dataset.saved='';
      el.innerHTML='<span class="nl-meta">'+(saved?starIcon:bookIcon)+'<strong></strong><span></span></span><span class="nl-text"></span>';
      const refs=(item.anchorObjects||item.refs);
      const first=window.V25NoteRefs.decode(refs[matchedPlace.get(item.id)??0]);
      el.querySelector('strong').textContent=refs.length===1?item.label:
        window.V25NoteRefs.label(books[rank.get(first.code)].name,first)+'  +'+(refs.length-1);
      el.title=item.label;
      const type=document.createElement('small');
      type.textContent=item.kind||kinds[1][0];
      el.querySelector('strong').after(type);
      el.querySelector('.nl-meta span').textContent=stamp(item,sort.value);
      const preview=el.querySelector('.nl-text'),text=item.text.trim();
      const body=terms.length&&searchKey(item).body;
      if(!body||!terms.some(term=>body.includes(term)))preview.textContent=text.slice(0,320);
      else{
        // Offset mapping is only needed for visible snippets, never for
        // scanning the whole library. Marks contain original text, not HTML.
        let hit=Infinity;
        for(const term of terms){
          const offset=body.indexOf(term);
          if(offset>=0)hit=Math.min(hit,offset);
        }
        if(hit&&body.length!==text.length){
          const first=window.V25Words.ranges(text.slice(0,hit+320),terms)[0];
          hit=(first||window.V25Words.ranges(text,terms)[0])?.[0]??0;
        }
        const start=Math.max(0,hit-12);
        if(start)preview.append('…');
        window.V25Words.paint(preview,text.slice(start,hit+320),terms);
      }
      return el;
    }
    // Match and count the entire collection, but only build a screenful
    // and a buffer. Scrolling and tabbing append from the current result set.
    const batch=32;
    function appendRows(end){
      const fragment=document.createDocumentFragment();
      for(let i=list.childElementCount;i<end&&i<matches.length;i++)fragment.append(row(matches[i]));
      list.append(fragment);
    }
    function extend(){
      if(list.childElementCount>=matches.length||!dialog.open||index.hidden)return;
      if(list.scrollTop+2*list.clientHeight>=list.scrollHeight||list.lastElementChild===document.activeElement)
        appendRows(list.childElementCount+batch);
    }
    list.addEventListener('scroll',extend,{passive:true});
    list.addEventListener('focusin',extend);
    new ResizeObserver(extend).observe(list);
    function filter(reset=true){
      if(reset)list.scrollTop=0;
      const end=reset?batch:Math.max(batch,list.childElementCount);
      const savedOnly=onlyStars(),type=kind.value,order=sort.value;
      const parts=searchParts(query.value,parser);
      terms=parts.map(part=>part.key);lastQuery=query.value;
      const target=n=>(n.anchorObjects||n.refs)[matchedPlace.get(n.id)??0];
      function bible(a,b){
        const x=target(a),y=target(b);
        return rank.get(x[0])-rank.get(y[0])||x[1]-y[1]||(x[2]||0)-(y[2]||0);
      }
      matchedPlace.clear();
      matches=items.filter(n=>{
        if(type&&(n.kind||kinds[1][0])!==type)return false;
        const anchors=n.anchorObjects||n.refs;
        const first=range==='all'?0:anchors.findIndex(r=>picker.matches(range,r[0]));
        if(first<0)return false;
        let hit=-1;
        if(parts.length){
          const {body,label}=searchKey(n);
          for(const part of parts){
            const at=part.at?anchors.findIndex(r=>picker.matches(range,r[0])&&part.at(r)):-1;
            if(at>=0){if(hit<0)hit=at;}
            else if(!body.includes(part.key)&&(part.at||!label.includes(part.key)))return false;
          }
        }
        if(savedOnly&&!favorite(n.id))return false;
        if(hit>=0||first>0)matchedPlace.set(n.id,hit>=0?hit:first);
        return true;
      });
      const earlier=n=>n.times?.created||Infinity;
      matches.sort((a,b)=>(order==='bible'?bible(a,b):order==='old'?earlier(a)-earlier(b):updated(b)-updated(a))||
        bible(a,b)||a.id.localeCompare(b.id));
      clear.hidden=!query.value;
      const total=matches.length;
      const filtered=!!(parts.length||range!=='all'||type||savedOnly);
      $('.nl-tools').hidden=$('.nl-actions').hidden=!model||(!items.length&&!filtered);
      $('.nl-count').textContent=model&&items.length?total+' 篇':'';
      updateTools();
      walk.querySelector('span').textContent=total===1?'读这一篇':'随机漫步';
      walk.disabled=!total;list.hidden=!total;empty.hidden=!!total;
      list.replaceChildren();
      if(total){appendRows(end);return;}
      if(!model){
        if(window.V25Account?.openDialog)message('登录后查看笔记','在这里查找和回顾你写过的读经笔记。','nl-login');
        else message('当前预览不支持账号笔记','请在正式站登录后查看。');
      }else if(!model.ready()&&items.length){
        const retry=failed||!navigator.onLine;
        message('本机没有匹配的笔记',retry?'暂未同步，请检查网络和登录状态。':'正在同步其他笔记…',retry?'nl-retry':'nl-reset');
      }else if(!model.ready()){
        if(model.local)message('无法读取本机笔记','请检查本机存储，稍后重新打开。');
        else if(failed||!navigator.onLine)message('暂时无法读取笔记','请检查网络和登录状态后重试。','nl-retry');
        else message('正在读取笔记…','');
      }else if(parts.length||range!=='all'||type)message('没有匹配的笔记','试试减少关键词，或调整筛选条件。','nl-reset');
      else if(onlyStars())message('还没有收藏','打开一篇笔记，点星标即可收藏到本机。','nl-reset');
      else message('还没有笔记','读经时长按经文，点「写笔记」。'+(model.local?'当前笔记只保存在本机。':''));
    }
    function reset(){
      starred.setAttribute('aria-pressed','false');kind.value='';filters.set(range='all');query.value='';filter();
    }
    $('.nl-reset').onclick=reset;$('.nl-retry').onclick=load;
    // Android IMEs may report the last replacement only as composing
    // input. Never leave a previous query's rows or walk action live.
    function search(){if(lastQuery!==query.value)filter();}
    for(const event of ['input','compositionend','search','change'])query.addEventListener(event,search);
    query.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){search();query.blur();}};
    clear.onclick=e=>{e.preventDefault();query.value='';filter();query.focus();};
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
    function locateList(id){
      const area=list.getBoundingClientRect();
      const row=id?[...list.children].find(el=>el.dataset.noteId===id):
        [...list.children].find(el=>el.getBoundingClientRect().bottom>area.top);
      return row?{id:row.dataset.noteId,y:row.getBoundingClientRect().top-area.top}:null;
    }
    function restoreList(){
      if(listAnchor){
        const position=matches.findIndex(n=>n.id===listAnchor.id);
        if(position>=list.childElementCount)appendRows(position+batch);
      }
      list.scrollTop=listTop;
      if(!listAnchor)return;
      const row=locateList(listAnchor.id);
      if(row)list.scrollTop+=row.y-Math.min(Math.max(-24,listAnchor.y),Math.max(0,list.clientHeight-80));
    }
    function back(){
      disposePage();editing=false;current=round=null;read.hidden=true;index.hidden=false;
      reload();restoreList();scrolls.clear();
      const trigger=returnId?[...list.children].find(n=>n.dataset.noteId===returnId):walk;
      (trigger||$('.nl-exit')).focus({preventScroll:true});
      handoff?.changed();
    }
    function progress(){
      nav.hidden=!round||editing;
      if(nav.hidden)return;
      const label=range==='all'?'':range.startsWith('book:')?books[rank.get(range.slice(5))]?.name:range;
      const context=label||kind.value||(onlyStars()?'收藏':query.value?'搜索结果':'');
      counter.textContent=(context?context+' · ':'')+(at+1)+' / '+round.length;
      prev.disabled=at===0;
      next.innerHTML=at<round.length-1?'下一篇'+icon('M9 5l7 7-7 7'):round.length>1?'再走一轮'+walkIcon:'返回列表';
    }
    function revealHit(){
      if(editing||round||!page)return;
      const body=page.querySelector('.study-notes__view-text');
      let target;
      if(terms.length&&body){
        const text=body.textContent;
        body.replaceChildren();window.V25Words.paint(body,text,terms);
        target=body.querySelector('mark');
      }
      if(!target&&matchedPlace.get(current)>0)
        target=page.querySelectorAll('.study-notes__passage')[matchedPlace.get(current)];
      if(!target)return;
      const box=target.getBoundingClientRect(),area=page.getBoundingClientRect();
      if(box.top<area.top+58||box.bottom>area.bottom){
        page.scrollTop+=box.top-area.top-Math.max(62,area.height*.28);
        fraction=page.scrollTop/(extent()||1);
      }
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
        preview:(reference,options)=>openCitation(reference,{...options,portal:dialog,leaveLibrary})});
      restoredTop=null;readingWidth=innerWidth;reflow.observe(page);
      const view=page.querySelector('.study-notes__view');if(view)reflow.observe(view);
      page.addEventListener('scroll',e=>{
        if(page!==e.target||editing||innerWidth!==readingWidth||restoredTop===page.scrollTop)return;
        restoredTop=null;fraction=page.scrollTop/(extent()||1);
      },{passive:true});
      viewport();
      if(scrolls.has(id))resume(scrolls.get(id));else revealHit();
      window.V25OverlayBack.sync();
    }
    function begin(id){
      filters.close();query.blur();listTop=list.scrollTop;returnId=id;listAnchor=locateList(id);scrolls.clear();
      round=id?null:shuffle(matches.map(n=>n.id));at=0;
      open(id||round[0]);
    }
    list.onclick=e=>{
      const button=e.target.closest('.nl-row');if(button)begin(button.dataset.noteId);
    };
    walk.onclick=()=>begin(matches.length===1?matches[0].id:null);
    function step(direction,explicit=false){
      if(!round||editing||dialog.querySelector('.compare-slip,dialog[open]'))return;
      const remaining=round.filter(id=>model.get(id));
      at=remaining.indexOf(current);round=remaining;
      if(at<0)return back();
      if(at+direction<0)return progress();
      scrolls.set(current,page.scrollTop/(extent()||1));
      if(at+direction===round.length){
        if(!explicit)return progress();
        if(round.length===1)return back();
        scrolls.clear();round=shuffle(round,current);at=0;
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
      starred.setAttribute('aria-pressed','false');sort.value='recent';query.value='';kind.value='';
      filters.set(range='all');listTop=0;returnId=listAnchor=null;scrolls.clear();
      read.hidden=true;index.hidden=false;
      window.PaperImmersion?.hideChrome();dialog.showModal();
      viewport();load();list.scrollTop=0;
    }
    entry.onclick=()=>{more.close();enter();};
    dialog.addEventListener('change',()=>handoff?.changed());
    function clearSession(){
      unlisten?.();unlisten=null;disposePage();editing=false;model=current=returnId=round=null;
      items=matches=[];terms=[];keys=new WeakMap();lastQuery=query.value='';
      filters.close();list.replaceChildren();
      listAnchor=null;scrolls.clear();matchedPlace.clear();
      clearTimeout(toastTimer);toast.textContent='';
    }
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      clearSession();
      if(!document.querySelector('dialog[open]')&&!document.activeElement?.closest('.compare-slip'))stage.focus({preventScroll:true});
    });
    window.addEventListener('paper-note-scope-changed',()=>{
      if(dialog.open){dialog.close();clearSession();}
    });
    function snapshot(){
      return model&&{current,round,onlyStars:onlyStars(),range,kind:kind.value,sort:sort.value,
        listTop:page?listTop:list.scrollTop,listAnchor:page?listAnchor:locateList(),
        fraction:page&&!editing?page.scrollTop/(extent()||1):0};
    }
    function reopen(state,session){
      if(!notes()||!state||dialog.open)return false;
      enter();
      starred.setAttribute('aria-pressed',String(!!state.onlyStars));
      if(picker.valid(state.range))filters.set(range=state.range);
      if(sorts.some(([v])=>v===state.sort))sort.value=state.sort;
      if(kinds.some(([v])=>v===state.kind))kind.value=state.kind;
      if(session){
        query.value=session.query;
        for(const [id,pos] of session.scrolls)scrolls.set(id,pos);
      }
      filter();listTop=Number(state.listTop)||0;listAnchor=state.listAnchor;restoreList();
      if(state.current&&model.get(state.current)){
        round=Array.isArray(state.round)?[...new Set(state.round.filter(id=>model.get(id)))]:null;
        at=round?.indexOf(state.current)??0;
        if(at<0)round=null;
        returnId=round?null:state.current;
        open(state.current);resume(state.fraction);
        if(session?.editing){
          page.querySelector('[aria-label="编辑笔记"]')?.click();
          const field=page.querySelector('textarea');
          if(field){field.setSelectionRange(session.start,session.end);field.scrollTop=session.top;}
        }
      }
      return true;
    }
    // Only this in-memory return ticket holds the current search and cursor.
    // Expired by the same chapter, page and account rules as the memory deck.
    function leaveLibrary(){
      const state=snapshot(),owner=profile,field=editing&&page.querySelector('textarea');
      const session={query:query.value,scrolls:new Map(scrolls),editing,
        start:field?.selectionStart,end:field?.selectionEnd,top:field?.scrollTop};
      dialog.close();
      return ()=>{if(owner===scope())reopen(state,session);};
    }
    const handoff=window.V25MemoryFold?.attach(dialog,scope,snapshot,state=>reopen(state),'notes');
    return handoff;
  }
  window.V25NoteLibrary={mount};
})();
