/* A personal index over the existing note model. Reading and walking never
   write a note. Only the standard material viewer can edit or remove one. */
(()=>{
  'use strict';
  const icon=d=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+d+'"/></svg>';
  const bookIcon=icon('M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14');
  const starIcon=icon('m12 3 2.9 5.8 6.4.9-4.7 4.6 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.7-4.6 6.4-.9Z');
  const walkIcon=icon('M4 17a2 2 0 1 0 .1 0M6 19h10a3.5 3.5 0 1 0 0-7H8a3.5 3.5 0 1 1 0-7h12m-3-3 3 3-3 3');
  const {compact,searchParts}=window.V25NoteCore;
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
  function mount({finderOnly=false,stage,notes,scope,books,parser,openCitation,closeCitation,passages,render}){
    const more=document.getElementById('memory-more');
    if(!more)return;
    // A host may still expose the original classification. It is orthogonal
    // to tags, which are always derived from the unmodified body.
    const showKinds=document.documentElement.hasAttribute('data-note-kinds');
    const entry=document.createElement('button'),dialog=document.createElement('dialog');
    entry.innerHTML=icon('M5 3h13a1 1 0 0 1 1 1v16H6a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1M4 18c0-1 .8-2 2-2h13M8 7h7m-7 4h4')+'我的笔记<span aria-hidden="true">›</span>';
    entry.setAttribute('aria-controls','note-library');
    if(!finderOnly)more.insertBefore(entry,more.querySelector('[data-settings]'));
    dialog.id='note-library';dialog.setAttribute('aria-label','我的笔记');
    dialog.innerHTML=[
      '<div class="nl-frame"><section class="nl-index">',
      '<header><button class="nl-exit" autofocus aria-label="返回读经">'+icon('M15 5l-7 7 7 7')+'</button>',
      '<h1>我的笔记</h1><button class="nl-count" title="选择顺序和数量"></button>',
      '<button class="nl-search" aria-label="搜索笔记" aria-expanded="false">'+icon('M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6')+'</button>',
      '<button class="nl-settings" aria-label="笔记设置" aria-controls="nl-preferences" aria-haspopup="dialog">'+icon('M10 2h4l.6 2.6 2.3 1.3 2.6-.8 2 3.5-2 1.9v3l2 1.9-2 3.5-2.6-.8-2.3 1.3L14 22h-4l-.6-2.6-2.3-1.3-2.6.8-2-3.5 2-1.9v-3l-2-1.9 2-3.5 2.6.8 2.3-1.3zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0')+'</button>',
      '<label class="nl-find" hidden>',
      '<input class="nl-query" type="search" aria-label="搜索笔记或经文出处" placeholder="搜索笔记或出处，空格分词" enterkeyhint="search" autocomplete="off" maxlength="256">',
      '<button type="button" class="nl-clear" aria-label="清空搜索" hidden>'+icon('M7 7l10 10M17 7 7 17')+'</button></label>',
      '<button class="nl-cancel" hidden>取消</button></header>',
      '<div class="nl-tools"><div class="nl-scope"></div>',
      '<button class="nl-tag" aria-label="标签"><span>标签</span></button>',
      showKinds?'<button class="nl-kind" aria-label="笔记类型">类型</button>':'',
      '<button class="nl-stars" aria-pressed="false" aria-label="仅看本机收藏">'+starIcon+'收藏</button></div>',
      '<div class="nl-results"><div class="nl-choices" hidden></div>',
      '<div class="nl-list" aria-label="笔记列表"></div>',
      '<div class="nl-empty" hidden>'+bookIcon+'<h2></h2><p></p><button class="nl-login">登录</button>',
      '<button class="nl-reset">清除筛选</button><button class="nl-retry">重新读取</button></div></div>',
      '<footer class="nl-actions" aria-label="笔记工具栏">',
      '<button class="nl-expand" aria-pressed="false"></button>',
      '<button class="nl-sort" title="选择顺序和数量">'+icon('M3 5h11M3 10h8M3 15h5M17 8v12m-4-4 4 4 4-4')+'<span>最近编辑</span></button></footer></section>',
      '<section class="nl-read" hidden><footer class="nl-tail"><nav aria-label="随机漫步" hidden>',
      '<button class="nl-prev">'+icon('M15 5l-7 7 7 7')+'上一篇</button><output></output>',
      '<button class="nl-next"></button></nav></footer></section><div class="nl-toast" role="status"></div>',
      '<dialog id="nl-preferences" aria-label="笔记设置">',
      '<div><strong>笔记字号</strong><button data-done autofocus>完成</button></div>',
      '<p>记下今天的思考</p>',
      '<div role="group" aria-label="列表与详情字号">',
      '<button data-smaller aria-label="缩小字号">A−</button>',
      '<button data-reset title="恢复默认字号" aria-live="polite"></button>',
      '<button data-larger aria-label="放大字号">A+</button></div>',
      '<small></small></dialog></div>'
    ].join('');
    document.body.append(dialog);
    window.PaperImmersion?.bindNotes?.(dialog);
    const $=sel=>dialog.querySelector(sel);
    const starred=$('.nl-stars'),index=$('.nl-index'),list=$('.nl-list'),query=$('.nl-query'),tag=$('.nl-tag'),sort=$('.nl-sort'),
      expand=$('.nl-expand'),count=$('.nl-count'),find=$('.nl-find'),magnifier=$('.nl-search'),empty=$('.nl-empty'),clear=$('.nl-clear'),toast=$('.nl-toast'),read=$('.nl-read'),
      nav=$('nav'),prev=$('.nl-prev'),next=$('.nl-next'),counter=$('output');
    const rank=new Map(books.map((b,i)=>[b.code,i])),picker=window.V25BookFilter;
    const sorts=[['recent','最近编辑'],['old','最早写下'],['bible','经文顺序'],['walk','随机']];
    const kind=showKinds?$('.nl-kind'):null,kinds=window.V25Notes.KINDS;
    function setKindFilter(value){
      if(!kind)return;
      kind.value=kinds.includes(value)?value:'';
      kind.title=kind.textContent=kind.value||'类型';
      kind.toggleAttribute('data-filtered',!!kind.value);
    }
    const tags=[],tagSources=new Map();
    function indexTags(){
      // One count per saved note, before any search, scope, draw or page limit.
      const untagged=items.reduce((n,item)=>n+Number(!window.V25Notes.tags(item.text).length),0);
      const next=[['','全部标签',items.length],['none','无标签',untagged]];
      tagSources.clear();
      for(const {name,count,id,i} of window.V25Notes.tagIndex(items)){
        tagSources.set(name,{id,i});next.push([name,name,count]);
      }
      if(tags.length===next.length&&next.every(([id,,n],i)=>tags[i][0]===id&&tags[i][2]===n))return;
      if(tag.getAttribute('aria-expanded')==='true')filters.close(true);
      tags.length=0;
      for(const row of next)tags.push(row);
    }
    const scrolls=new Map(),matchedPlace=new Map();
    let range='all',listAnchor=null;
    const choices=$('.nl-choices');
    const filters=picker.mount({bar:$('.nl-scope'),panel:choices,parent:dialog,
      onChange(value){range=value;filter();},
      onToggle(open){list.inert=empty.inert=open;}
    });
    filters.menu({button:tag,label:'标签',options:tags,value:()=>tag.value,
      render(button,[,name,n]){
        const text=document.createElement('span'),count=document.createElement('small');
        text.textContent=name;count.textContent=n+' 篇';button.append(text,count);
      },
      onChange(value){tag.value=value;filter();}});
    if(kind)filters.menu({button:kind,label:'笔记类型',options:[['','全部类型'],...kinds.map(k=>[k,k])],
      value:()=>kind.value,onChange(value){setKindFilter(value);filter();}});
    const orderMenu=window.V25MemoryWeb.menu(index,()=>filter(),()=>filter(true,true),()=>filters.close(),{
      trigger:sort,count,orders:sorts,canDeal:d=>total>1&&(d.order==='walk'||d.limit>0&&d.limit<total)
    });
    function searching(on){
      filters.close();
      find.hidden=$('.nl-cancel').hidden=!on;
      index.toggleAttribute('data-search',on);
      magnifier.setAttribute('aria-expanded',String(on));
      if(on)query.focus();
      else if(query.value){query.value='';filter();}
    }
    magnifier.onclick=()=>searching(true);
    $('.nl-cancel').onclick=()=>searching(false);
    query.addEventListener('focus',()=>filters.close());
    $('.nl-results').addEventListener('click',e=>{
      if(filters.open&&!choices.contains(e.target))filters.close(true);
    });
    function updateTools(){
      const short=matches.length<total;
      count.textContent=short&&sort.value!=='walk'?(offset+1)+'–'+(offset+matches.length)+' / '+total:total+' 篇';
      if(short&&sort.value==='walk'){
        // On narrow screens the footer already shows the draw and its size.
        const draw=document.createElement('span');draw.textContent=' · 随机 '+matches.length;count.append(draw);
      }
      count.setAttribute('aria-label',count.textContent+'，选择顺序和数量');
      count.disabled=expand.disabled=!total;
      count.hidden=magnifier.hidden=incomplete||!model||!items.length&&!query.value;
      count.title=sort.title='选择顺序和数量';
      expand.setAttribute('aria-pressed',String(full));
      expand.innerHTML=full?icon('M5 12h14M8 5l4 4 4-4m-4 4V2M8 19l4-4 4 4m-4-4v7')+'收起全文':
        icon('M5 12h14M8 6l4-4 4 4M12 2v6M8 18l4 4 4-4m-4 4v-6')+'展开全文';
      list.toggleAttribute('data-full',full);
      tag.querySelector('span').textContent=tag.value==='none'?'无标签':tag.value||'标签';
      tag.toggleAttribute('data-filtered',!!tag.value);
      tag.toggleAttribute('data-named',tag.value.startsWith('#'));
      tag.title=tag.querySelector('span').textContent;
    }
    let model,profile,unlisten,items=[],matches=[],round=null,at=0,detail,page,current,editing=false,related=null;
    let full=false,total=0,offset=0,sequence=[];
    let refreshFrame,toastTimer,failed=false,incomplete=false,listTop=0,returnId=null,login=false;
    // A per-owner display preference, not a change to the note, editor or paper.
    const settings=$('.nl-settings'),prefs=$('#nl-preferences'),resetSize=prefs.querySelector('[data-reset]');
    const sizeKey=()=>'paper:v25:note-display-size:1:'+encodeURIComponent(profile||'guest');
    const smaller=prefs.querySelector('[data-smaller]'),larger=prefs.querySelector('[data-larger]');
    const sizeNotice=prefs.querySelector('small'),sizeHint='仅调整列表和详情的显示';
    let size;
    function displaySize(value){
      size=Number.isInteger(value)&&value>=14&&value<=30&&value%2===0?value:18;
      dialog.style.setProperty('--nl-size',size+'px');
      smaller.disabled=size<=14;larger.disabled=size>=30;
      resetSize.textContent=size;resetSize.setAttribute('aria-label','当前字号 '+size+'，恢复默认字号');
    }
    function adjust(value){
      if(!prefs.open||profile!==scope())return;
      const anchor=!page&&locateList();
      displaySize(value);
      if(anchor){
        const row=locateList(anchor.id);
        if(row)list.scrollTop+=row.y-anchor.y;
      }
      try{localStorage.setItem(sizeKey(),String(size));sizeNotice.textContent=sizeHint;}
      catch{sizeNotice.textContent='本机无法保存，字号仅本次有效';}
    }
    settings.onclick=()=>{
      if(!dialog.open||editing||profile!==scope()||dialog.querySelector('dialog[open],.compare-slip'))return;
      filters.close();orderMenu.close();query.blur();prefs.showModal();
    };
    smaller.onclick=()=>adjust(size-2);larger.onclick=()=>adjust(size+2);resetSize.onclick=()=>adjust(18);
    prefs.querySelector('[data-done]').onclick=()=>prefs.close();
    prefs.onclick=e=>{
      if(e.target!==prefs)return;
      const r=prefs.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)prefs.close();
    };
    // Keep the settings trigger in the header and the shared switcher in
    // the footer. Neither belongs to the editor or its keyboard toolbar.
    let switcher;
    if(!finderOnly&&typeof more.showFor==='function'){
      switcher=document.createElement('button');switcher.type='button';switcher.dataset.more='';
      switcher.setAttribute('aria-controls',more.id);switcher.setAttribute('aria-haspopup','dialog');
      switcher.setAttribute('aria-label','更多');switcher.title='更多';
      switcher.innerHTML=icon('M5 12h.2m6.7 0h.2m6.7 0h.2')+'<span>更多</span>';
      switcher.onclick=()=>{
        if(!dialog.open||editing||profile!==scope()||more.open||dialog.querySelector('dialog[open],.compare-slip'))return;
        if(filters.open)return filters.close();
        if(current){
          const state=model.status(current);
          if(state.removing||model.local&&(state.pending||state.warn)||state.pending&&state.warn)return notice(state.text);
        }
        query.blur();more.showFor(switcher);
      };
      placeSwitcher();
    }
    function placeSwitcher(view){
      settings.classList.toggle('study-notes__icon',!!view);
      (view?view.querySelector('.study-notes__view-actions'):$('.nl-index header')).append(settings);
      if(switcher)$(view?'.nl-tail':'.nl-actions').append(switcher);
    }
    // This marker is a device preference, never a synthetic edit or a cloud field.
    const keyFor=id=>'paper:v25:favorite-note:1:'+encodeURIComponent(profile||'guest')+':'+encodeURIComponent(id);
    const onlyStars=()=>starred.getAttribute('aria-pressed')==='true';
    function favorite(id){
      try{return localStorage.getItem(keyFor(id))==='1';}catch{return false;}
    }
    function favoriteButton(id,inline=false){
      const star=document.createElement('button');
      star.className=inline?'nl-fav':'study-notes__icon nl-star';star.innerHTML=starIcon;
      function update(){
        const saved=favorite(id);
        star.setAttribute('aria-pressed',String(saved));
        star.title=saved?'取消本机收藏':'收藏到本机';star.setAttribute('aria-label',star.title);
      }
      update();
      star.onclick=()=>{
        if(!dialog.open||profile!==scope()||!model?.get(id))return;
        try{
          if(favorite(id))localStorage.removeItem(keyFor(id));else localStorage.setItem(keyFor(id),'1');
          update();
          if(inline&&onlyStars())filter(false);
          if(!inline)notice(favorite(id)?'已收藏到本机':'已取消收藏');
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
    let fullHeight=0,fullWidth=0,keyboardFrame=0,keyboardSettle=0,restingTop=null;
    function scheduleKeyboard(){
      if(!keyboardFrame)keyboardFrame=requestAnimationFrame(()=>{keyboardFrame=0;viewport();});
    }
    function viewport(){
      if(!dialog.open)return;
      const v=window.visualViewport;
      const ime=v&&v.scale===1&&v.height<innerHeight-60;
      dialog.style.setProperty('--nl-height',ime?v.height+'px':'100dvh');
      dialog.style.setProperty('--nl-top',ime?v.offsetTop+'px':'0px');
      const field=document.activeElement;
      const typing=editing&&page?.contains(field)&&field.matches('textarea,input');
      // Some WebViews resize the layout as well as the visual viewport.
      // Keep the resting height through focus transfers, not a change of
      // width. Resizing a desktop finder window is not a keyboard event.
      if(!editing)restingTop=null;
      if(!editing||fullWidth!==innerWidth||innerHeight>fullHeight){
        fullHeight=innerHeight;fullWidth=innerWidth;
      }
      const keyboard=editing&&page&&(ime||(!finderOnly&&fullHeight-innerHeight>60));
      if(keyboard){
        restingTop??=page.scrollTop;
        dialog.style.setProperty('--nl-editor-height',fullHeight+'px');
      }else{
        dialog.style.removeProperty('--nl-editor-height');
        if(restingTop!==null){page.scrollTop=restingTop;restingTop=null;}
      }
      if(typing){
        const box=field.getBoundingClientRect(),area=page.getBoundingClientRect();
        const top=area.top+$('.nl-page .study-material__header').offsetHeight+5;
        if(keyboard){
          if(box.top<top)page.scrollTop+=box.top-top;
          window.V25Compare.revealNoteCaret(field,page,top,area.bottom,1,()=>{
            scheduleKeyboard();
            clearTimeout(keyboardSettle);keyboardSettle=setTimeout(scheduleKeyboard,65);
          });
          return;
        }
        field.style.removeProperty('--note-keyboard-inset');
        if(box.bottom>area.bottom||box.top<top)page.scrollTop+=Math.min(box.top-top,box.bottom-area.bottom+6);
      }
    }
    window.visualViewport?.addEventListener('resize',viewport);
    window.visualViewport?.addEventListener('scroll',viewport);
    window.addEventListener('resize',viewport);
    dialog.addEventListener('focusin',scheduleKeyboard);
    dialog.addEventListener('focusout',e=>{
      if(e.target.matches('.study-notes__field'))e.target.style.removeProperty('--note-keyboard-inset');
    });
    for(const type of ['input','click','keyup','select','selectionchange','compositionupdate','compositionend'])
      dialog.addEventListener(type,e=>{
        if(editing&&e.target===document.activeElement&&e.target.matches('.study-notes__field')&&
          dialog.style.getPropertyValue('--nl-editor-height'))scheduleKeyboard();
      },true);
    function message(title,description,button){
      empty.hidden=false;empty.querySelector('h2').textContent=title;empty.querySelector('p').textContent=description;
      for(const b of empty.querySelectorAll('button'))b.hidden=!b.classList.contains(button);
    }
    function reload(){
      // Use one complete scan for rows and all counts. A refused read is
      // not a real zero, even when this profile previously finished syncing.
      const ids=model?model.ids({requireComplete:true}):[];
      incomplete=ids===null;
      items=related&&!incomplete?window.V25Notes.related(model,related):(ids||[]).map(id=>model.get(id)).filter(Boolean);
      indexTags();
      if(!read.hidden){
        if(!incomplete&&!editing&&(!model.get(current)||related&&!items.some(n=>n.id===current)))back();
        return;
      }
      filter(false);
    }
    function schedule(id,source){
      if(!dialog.open||profile!==scope())return;
      if(source==='removed'||source==='cloud'&&id&&!model?.get(id)){
        try{localStorage.removeItem(keyFor(id));}catch{}
      }
      if(refreshFrame)return;
      refreshFrame=requestAnimationFrame(()=>{
        refreshFrame=null;
        if(dialog.open&&scope()===profile&&!editing)reload();
      });
    }
    function load(){
      failed=false;reload();
      if(incomplete||!model||model.local||model.ready())return;
      const session=unlisten;
      model.refresh().then(ok=>{
        if(session!==unlisten||profile!==scope()||!dialog.open)return;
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
    function paintSnippet(preview,item,terms,skip=0){
      const text=item.text.slice(skip).trim();
      const body=terms.length&&(skip?compact(text):searchKey(item).body);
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
    }
    function row(item){
      const el=document.createElement('article');
      el.className='nl-entry';el.dataset.noteId=item.id;
      el.innerHTML='<div class="nl-meta"><button class="nl-ref"><strong></strong></button><span></span></div>'+
        '<div class="nl-text"></div>';
      const meta=el.firstChild,content=el.lastChild;
      // Sibling controls let the prefix and the rest of the sentence flow
      // together without nesting buttons or making the whole note a tag.
      const tokens=window.V25Notes.tagTokens(item.text),skip=tokens.at(-1)?.next||0;
      for(const {name,end,next} of tokens){
        const link=document.createElement('button');
        link.type='button';link.className='nl-note-tag';link.title=name;
        link.setAttribute('aria-label','查看标签 '+name+' 的笔记');
        window.V25Words.paint(link,name,terms);
        link.onclick=()=>openTag(name);
        content.append(link,item.text.slice(end,next));
      }
      const preview=document.createElement(tokens.length?'span':'button');
      preview.className='nl-row';preview.dataset.noteId=item.id;preview.title='打开笔记详情';
      if(tokens.length){
        preview.setAttribute('role','button');preview.tabIndex=0;
        preview.onkeydown=e=>{
          if(!e.isComposing&&(e.key==='Enter'||e.key===' ')){e.preventDefault();preview.click();}
        };
      }
      content.append(preview);
      const refs=(item.anchorObjects||item.refs),first=matchedPlace.get(item.id)??0;
      function link(button,i){
        const ref=window.V25NoteRefs.decode(refs[i]);
        const title=window.V25NoteRefs.label(books[rank.get(ref.code)].name,ref);
        button.firstChild.textContent=title+(!full&&refs.length>1?'  +'+(refs.length-1):'');
        button.setAttribute('aria-label','查看上下文：'+title);
        button.onclick=()=>openCitation({locations:parser.locations(ref)},{anchor:button,portal:dialog,readOnly:!!related,leaveLibrary:related?null:leaveLibrary});
        return ref;
      }
      const primary=link(meta.firstChild,first);
      if(kind){
        const label=document.createElement('small');
        label.textContent=item.kind||kinds[0];meta.firstChild.after(label);
      }
      meta.querySelector('span').textContent=stamp(item,sort.value);
      meta.append(favoriteButton(item.id,true));
      const text=item.text.slice(skip).trim();
      if(!text)preview.setAttribute('aria-label','打开笔记详情');
      if(full){
        const passagesBox=document.createElement('div');
        passagesBox.className='nl-passages';
        function quote(anchor){
          for(const {ch,rows} of passages(anchor)){
            const p=document.createElement('p');
            if(anchor.endCh&&anchor.endCh!==anchor.ch)p.append('第 '+ch+' 章 ');
            for(const r of rows){
              if(rows.length>1){
                const n=document.createElement('sup');n.textContent=r.lo===r.hi?r.lo:r.lo+'–'+r.hi;p.append(n);
              }
              p.append(r.text+' ');
            }
            passagesBox.append(p);
          }
        }
        quote(primary);
        refs.forEach((_,i)=>{
          if(i===first)return;
          const b=document.createElement('button');b.className='nl-ref';b.innerHTML='<strong></strong>';
          passagesBox.append(b);quote(link(b,i));
        });
        content.before(passagesBox);
        if(terms.length)window.V25Words.paint(preview,text,terms);else preview.textContent=text;
        return el;
      }
      paintSnippet(preview,item,terms,skip);
      return el;
    }
    // Match and count the entire collection, but only build a screenful
    // and a buffer. Scrolling and tabbing append from the current result set.
    const batch=32;
    function appendRows(end){
      const fragment=document.createDocumentFragment();
      for(let i=list.childElementCount;i<end&&i<matches.length;i++)fragment.append(row(matches[i]));
      list.append(fragment);
      if(list.childElementCount===matches.length&&matches.length&&(total>matches.length||sort.value==='walk'&&total>1)){
        const another=document.createElement('button');another.className='nl-again';
        another.textContent='换一组';another.onclick=()=>filter(true,true);list.append(another);
      }
    }
    function extend(){
      if(list.childElementCount>=matches.length||!dialog.open||index.hidden)return;
      if(list.scrollTop+2*list.clientHeight>=list.scrollHeight||list.lastElementChild===document.activeElement)
        appendRows(list.childElementCount+batch);
    }
    list.addEventListener('scroll',extend,{passive:true});
    list.addEventListener('focusin',extend);
    new ResizeObserver(extend).observe(list);
    // A note counts once, even if several references match. Both entry
    // points use the same body, label, verse overlap and book-scope rules.
    function matchIndex(n,parts,range){
      const anchors=n.anchorObjects||n.refs;
      const first=range==='all'?0:anchors.findIndex(r=>picker.matches(range,r[0]));
      if(first<0)return -1;
      let hit=-1;
      if(parts.length){
        const {body,label}=searchKey(n);
        for(const part of parts){
          const at=part.at?anchors.findIndex(r=>picker.matches(range,r[0])&&part.at(r)):-1;
          if(at>=0){if(hit<0)hit=at;}
          else if(!body.includes(part.key)&&(part.at||!label.includes(part.key)))return -1;
        }
      }
      return hit>=0?hit:first;
    }
    function filter(reset=true,nextGroup=false){
      if(reset)list.scrollTop=0;
      const end=reset?batch:Math.max(batch,list.childElementCount);
      const savedOnly=onlyStars(),selectedTag=tag.value,type=kind?.value,order=sort.value;
      const parts=searchParts(query.value,parser);
      terms=parts.map(part=>part.key);lastQuery=query.value;
      const target=n=>(n.anchorObjects||n.refs)[matchedPlace.get(n.id)??0];
      function bible(a,b){
        const x=target(a),y=target(b);
        return rank.get(x[0])-rank.get(y[0])||x[1]-y[1]||(x[2]||0)-(y[2]||0);
      }
      matchedPlace.clear();
      matches=items.filter(n=>{
        if(type&&(n.kind||kinds[0])!==type)return false;
        if(selectedTag){
          const own=window.V25Notes.tags(n.text);
          if(selectedTag==='none'?own.length:!own.includes(selectedTag))return false;
        }
        const hit=related&&!parts.length&&range==='all'?relatedPlace(n):matchIndex(n,parts,range);
        if(hit<0||savedOnly&&!favorite(n.id))return false;
        if(hit>0)matchedPlace.set(n.id,hit);
        return true;
      });
      const earlier=n=>n.times?.created||Infinity;
      matches.sort((a,b)=>(order==='bible'?bible(a,b):order==='old'?earlier(a)-earlier(b):updated(b)-updated(a))||
        bible(a,b)||a.id.localeCompare(b.id));
      total=matches.length;
      const limit=orderMenu.limit;
      // Keep the live draw through expansion, editing, syncing and folding.
      // Scope changes start a fresh draw; a plain repaint must not shuffle.
      if(order==='walk'){
        const byId=new Map(matches.map(item=>[item.id,item]));
        if(reset){
          const ids=shuffle([...byId.keys()],sequence[0]);
          if(nextGroup&&limit&&limit<total){
            const last=new Set(sequence.slice(0,limit));
            ids.sort((a,b)=>Number(last.has(a))-Number(last.has(b)));
          }
          sequence=ids;
        }else{
          const kept=sequence.filter(id=>byId.has(id));
          const known=new Set(kept);
          sequence=kept.concat(shuffle([...byId.keys()].filter(id=>!known.has(id))));
        }
        matches=sequence.map(id=>byId.get(id));offset=0;
      }else{
        sequence=[];
        if(reset)offset=nextGroup?offset+limit:0;
        if(!limit||offset>=total)offset=0;
      }
      if(limit)matches=matches.slice(offset,offset+limit);
      clear.hidden=!query.value;
      const filtered=!!(parts.length||range!=='all'||selectedTag||type);
      $('.nl-tools').hidden=$('.nl-actions').hidden=incomplete||!model||(!items.length&&!filtered&&!savedOnly);
      updateTools();
      list.hidden=!total;empty.hidden=!!total;
      list.replaceChildren();visibleRow=null;
      handoff?.changed();
      if(total){appendRows(end);rememberRow();return;}
      if(!model){
        if(window.V25Account?.openDialog)message('登录后查看笔记','在这里查找和回顾你写过的读经笔记。','nl-login');
        else message('当前预览不支持账号笔记','请在正式站登录后查看。');
      }else if(incomplete){
        message('无法读取本机笔记','请检查本机存储，稍后重试。','nl-retry');
      }else if(!model.ready()&&items.length){
        const retry=failed||!navigator.onLine;
        message('本机没有匹配的笔记',retry?'暂未同步，请检查网络和登录状态。':'正在同步其他笔记…',retry?'nl-retry':'nl-reset');
      }else if(!model.ready()){
        if(model.local)message('无法读取本机笔记','请检查本机存储，稍后重新打开。');
        else if(failed||!navigator.onLine)message('暂时无法读取笔记','请检查网络和登录状态后重试。','nl-retry');
        else message('正在读取笔记…','');
      }else if(filtered)message('没有匹配的笔记','试试减少关键词，或调整筛选条件。','nl-reset');
      else if(onlyStars())message('还没有收藏','打开一篇笔记，点星标即可收藏到本机。','nl-reset');
      else if(related)message('暂无关联笔记','所选经节目前没有关联的笔记。');
      else message('还没有笔记','读经时长按经文，点「写笔记」。'+(model.local?'当前笔记只保存在本机。':''));
    }
    function reset(){
      setKindFilter('');
      starred.setAttribute('aria-pressed','false');tag.value='';filters.set(range='all');query.value='';searching(false);filter();
    }
    $('.nl-reset').onclick=reset;$('.nl-retry').onclick=load;
    // Android IMEs may report the last replacement only as composing
    // input. Never leave a previous query's rows or walk action live.
    function search(){if(lastQuery!==query.value)filter();}
    for(const event of ['input','compositionend','search','change'])query.addEventListener(event,search);
    query.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){search();query.blur();}};
    clear.onclick=e=>{e.preventDefault();query.value='';filter();query.focus();};
    $('.nl-exit').onclick=()=>tagTrail.length?returnFromTag():dialog.close();
    $('.nl-login').onclick=()=>{login=true;dialog.close();window.V25Account.openDialog();};
    document.getElementById('paper-account-dialog')?.addEventListener('close',()=>{
      if(!login)return;
      login=false;if(scope())enter();
    });
    function disposePage(){
      peers.cancel();
      restingTop=null;clearTimeout(keyboardSettle);
      if(keyboardFrame){cancelAnimationFrame(keyboardFrame);keyboardFrame=0;}
      if(!page)return;
      placeSwitcher();
      reflow.disconnect();closeCitation(page);detail?.dispose();page.remove();page=detail=null;
    }
    function locateList(id){
      const area=list.getBoundingClientRect();
      const row=id?[...list.children].find(el=>el.dataset.noteId===id):
        [...list.children].find(el=>el.getBoundingClientRect().bottom>area.top);
      return row?.dataset.noteId?{id:row.dataset.noteId,y:row.getBoundingClientRect().top-area.top}:null;
    }
    function restoreList(){
      if(listAnchor){
        const position=matches.findIndex(n=>n.id===listAnchor.id);
        if(position>=list.childElementCount)appendRows(position+batch);
      }
      list.scrollTop=listTop;
      if(!listAnchor)return;
      const row=locateList(listAnchor.id);
      if(row)list.scrollTop+=row.y-Math.min(Math.max(full?-list.scrollHeight:-24,listAnchor.y),Math.max(0,list.clientHeight-80));
    }
    expand.onclick=()=>{
      filters.close();query.blur();
      listAnchor=locateList();listTop=list.scrollTop;
      if(listAnchor)listAnchor.y=0;
      full=!full;filter(false);restoreList();handoff?.changed();
    };
    // Scroll anchors are local to this live view. On a fold the first
    // visible note is a better reference than an absolute pixel position.
    let listWidth=0,visibleRow=null;
    function rememberRow(){
      if(!dialog.open||index.hidden||!list.clientWidth||list.clientWidth!==listWidth)return;
      const y=list.getBoundingClientRect().top;
      let lo=0,hi=list.childElementCount;
      while(lo<hi){
        const mid=(lo+hi)>>1;
        if(list.children[mid].getBoundingClientRect().bottom<=y)lo=mid+1;
        else hi=mid;
      }
      const r=list.children[lo],box=r?.getBoundingClientRect();
      visibleRow=r?.dataset.noteId?{el:r,ratio:(y-box.top)/box.height}:null;
    }
    list.addEventListener('scroll',rememberRow,{passive:true});
    new ResizeObserver(()=>{
      if(!list.clientWidth||index.hidden)return;
      if(listWidth!==list.clientWidth&&list.contains(visibleRow?.el||null)){
        const r=visibleRow.el.getBoundingClientRect();
        list.scrollTop+=r.top-list.getBoundingClientRect().top+Math.max(0,visibleRow.ratio)*r.height;
      }
      listWidth=list.clientWidth;rememberRow();
    }).observe(list);
    let fromFinder=false,fromPaper=false;
    const tagTrail=[];
    function labelExit(){
      $('.nl-exit').setAttribute('aria-label',tagTrail.length?'返回上一级':fromPaper||related?'返回原位置':'返回读经');
    }
    // Following a tag is a temporary visit, not a change to the caller's
    // search or walk. The trail stays in memory and dies on account change.
    function pushTagVisit(visit){
      // A disposed detail used to own its own Back step above the list.
      // Reserve both steps while the linked results replace those surfaces.
      const layers=visit.state.current?2:1;
      const release=Array.from({length:layers},()=>window.V25OverlayBack.register(index,{
        layer:0,active:()=>dialog.open,dismiss:returnFromTag
      }));
      tagTrail.push({visit,dispose:()=>release.forEach(fn=>fn())});
    }
    function showTag(name){
      setKindFilter('');
      query.blur();query.value='';searching(false);orderMenu.close();
      starred.setAttribute('aria-pressed','false');filters.set(range='all');
      tag.value=name;sequence=[];offset=0;orderMenu.set('recent',0);scrolls.clear();
      disposePage();current=round=returnId=listAnchor=null;listTop=0;
      fromFinder=false;index.hidden=false;read.hidden=true;labelExit();
      list.scrollTop=0;reload();tag.focus({preventScroll:true});
      return true;
    }
    function openTag(name){
      if(!dialog.open||!model||profile!==scope()||editing||dialog.querySelector('dialog[open],.compare-slip:not([hidden])'))return false;
      if(!current&&tag.value===name&&!kind?.value&&!query.value&&range==='all'&&!onlyStars()&&!orderMenu.limit)return true;
      pushTagVisit({state:snapshot(),query:query.value,searching:!find.hidden,scrolls:new Map(scrolls),
        tag:tag.value,fromFinder,terms,hit:matchedPlace.get(current)});
      return showTag(name);
    }
    function openPaperTag(name){
      if(dialog.open||!notes())return false;
      showLibrary();fromPaper=true;return showTag(name);
    }
    function returnFromTag(){
      if(!tagTrail.length||!dialog.open||profile!==scope()||!read.hidden)return;
      const {visit,dispose}=tagTrail.pop();
      dispose();labelExit();orderMenu.close();filters.close();scrolls.clear();
      query.value='';searching(false);tag.value=visit.tag;
      if(visit.fromFinder){
        const {current:id,fraction}=visit.state;
        if(!model.get(id))return dialog.close();
        fromFinder=true;terms=visit.terms;matchedPlace.set(id,visit.hit);
        open(id);resume(fraction);return;
      }
      restore(visit.state,visit);
      if(read.hidden)tag.focus({preventScroll:true});
    }
    function back(){
      if(fromFinder){dialog.close();return;}
      disposePage();editing=false;current=round=null;read.hidden=true;index.hidden=false;
      reload();restoreList();scrolls.clear();
      const trigger=returnId?[...list.children].find(n=>n.dataset.noteId===returnId)?.querySelector('.nl-row'):expand;
      (trigger||$('.nl-exit')).focus({preventScroll:true});
      handoff?.changed();
    }
    function progress(){
      $('.nl-tail').hidden=editing;
      nav.hidden=!round||editing;
      if(nav.hidden)return;
      const label=range==='all'?'':range.startsWith('book:')?books[rank.get(range.slice(5))]?.name:range;
      const context=label||(tag.value==='none'?'无标签':tag.value)||kind?.value||(onlyStars()?'收藏':query.value?'搜索结果':'');
      counter.textContent=(context?context+' · ':'')+(at+1)+' / '+round.length;
      prev.disabled=at===0;
      next.innerHTML=at<round.length-1?'下一篇'+icon('M9 5l7 7-7 7'):round.length>1?'再走一轮'+walkIcon:'返回列表';
    }
    function revealHit(){
      if(editing||round||!page)return;
      const body=page.querySelector('.study-notes__view-text');
      let target;
      if(terms.length&&body){
        // Mark runs of text, not the container: a tag may be an active link.
        const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT),nodes=[];
        while(walker.nextNode())nodes.push(walker.currentNode);
        for(const node of nodes){
          const fragment=document.createDocumentFragment();
          window.V25Words.paint(fragment,node.data,terms);node.replaceWith(fragment);
        }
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
    function open(id,quick=null){
      if(!quick&&!model?.get(id)||profile!==scope())return back();
      disposePage();
      current=id;fraction=0;index.hidden=true;read.hidden=false;
      page=document.createElement('div');page.className='nl-page';read.prepend(page);
      const heading=document.createElement('h2');heading.tabIndex=-1;
      detail=render(page,model,{id,dialog,heading,back,notice,quick,openTag,star:quick?document.createDocumentFragment():favoriteButton(id),
        screen(screen){
          editing=screen==='edit';heading.textContent=quick?'记笔记':editing?'编辑笔记':round?'随机漫步':'笔记详情';
          progress();handoff?.changed();
        },
        preview:(reference,options)=>openCitation(reference,{...options,portal:dialog,readOnly:!!related,leaveLibrary:editing||related?null:leaveLibrary})});
      placeSwitcher(page);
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
      round=sort.value==='walk'&&matches.length>1?matches.map(n=>n.id):null;
      at=round?round.indexOf(id):0;
      open(id);
    }
    list.onclick=e=>{
      const button=e.target.closest('.nl-row');
      if(button&&(!full||window.getSelection()?.isCollapsed!==false))begin(button.dataset.noteId);
    };
    function step(direction,explicit=false){
      if(!dialog.open||profile!==scope()||!round||editing||dialog.querySelector('.compare-slip,dialog[open]'))return;
      const remaining=round.filter(id=>model.get(id));
      at=remaining.indexOf(current);round=remaining;
      if(at<0)return back();
      if(at+direction<0)return progress();
      scrolls.set(current,page.scrollTop/(extent()||1));
      if(at+direction===round.length){
        if(!explicit)return progress();
        if(round.length===1)return back();
        scrolls.clear();round=shuffle(round,current);at=0;
        const ids=new Set(round);sequence=round.concat(sequence.filter(id=>!ids.has(id)));
      }else at+=direction;
      open(round[at]);
    }
    const peers=window.V25PeerMotion.bind({
      host:read,sticky:true,surface:()=>page?.querySelector('.study-material__panel:not([hidden])'),
      index:()=>at,count:()=>round?.length||0,
      accept:target=>round&&!editing&&profile===scope()&&!dialog.querySelector('.compare-slip,dialog[open]')&&
        !target.closest('.study-material__header,summary,nav,button,a,input,textarea,select,[contenteditable]'),
      preview(i){return {node:detail.peekNote(round[i]),ratio:scrolls.get(round[i])||0};},
      choose(i){step(i-at);}
    });
    prev.onclick=()=>peers.go(at-1);
    next.onclick=()=>at+1===round?.length?step(1,true):peers.go(at+1);
    read.addEventListener('keydown',e=>{
      if(!round||editing||e.isComposing||!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();peers.go(at+(e.key==='ArrowLeft'?-1:1));
    });
    function showLibrary(selection=null){
      // close events are asynchronous; a fast reopen must not inherit the
      // old detail, tag trail, pending animation or model subscription.
      if(model)clearSession();
      related=selection;
      dialog.toggleAttribute('data-related',!!related);
      const title=related?'已有笔记':'我的笔记';
      dialog.setAttribute('aria-label',title);$('.nl-index h1').textContent=title;
      if(switcher)switcher.hidden=!!related;
      labelExit();
      profile=scope();model=notes();unlisten=model?.listen(schedule);
      let saved;
      try{saved=Number(localStorage.getItem(sizeKey()));}catch{}
      displaySize(saved);sizeNotice.textContent=sizeHint;
      setKindFilter('');incomplete=false;
      starred.setAttribute('aria-pressed','false');query.value='';tag.value='';
      full=false;sequence=[];offset=0;orderMenu.set('recent',0);searching(false);
      filters.set(range='all');listTop=0;returnId=listAnchor=null;scrolls.clear();
      read.hidden=true;index.hidden=false;
      window.PaperImmersion?.hideChrome();dialog.showModal();
      viewport();
    }
    function enter(found,quick=null){
      showLibrary();
      if(quick){
        // Keep the live deck under this editor, including its exact reading position.
        fromFinder=true;open(null,quick);
      }else if(found){
        // Open only the requested detail, without rendering a second list.
        fromFinder=true;terms=found.terms;matchedPlace.set(found.item.id,found.hit);
        open(found.item.id);
      }else{load();list.scrollTop=0;}
    }
    entry.onclick=()=>{more.close();enter();};
    dialog.addEventListener('change',()=>handoff?.changed());
    function clearSession(){
      prefs.close();
      if(refreshFrame)cancelAnimationFrame(refreshFrame);
      refreshFrame=null;setKindFilter('');
      while(tagTrail.length)tagTrail.pop().dispose();
      related=null;dialog.removeAttribute('data-related');
      fromPaper=fromFinder=false;labelExit();
      unlisten?.();unlisten=null;disposePage();editing=false;model=current=returnId=round=null;
      items=matches=[];terms=[];keys=new WeakMap();lastQuery=query.value='';
      tags.length=0;tagSources.clear();tag.value='';tag.title=tag.firstElementChild.textContent='标签';
      counter.textContent='';tag.removeAttribute('data-named');tag.removeAttribute('data-filtered');
      choices.replaceChildren();
      filters.close();orderMenu.close();sequence=[];visibleRow=null;list.replaceChildren();
      listAnchor=null;scrolls.clear();matchedPlace.clear();
      clearTimeout(toastTimer);toast.textContent='';
    }
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      const done=profile===scope()&&related?.done;
      clearSession();
      if(done)done();
      if(!document.querySelector('dialog[open]')&&!document.activeElement?.closest('.compare-slip'))stage.focus({preventScroll:true});
    });
    let accountEpoch=0;
    window.addEventListener('paper-note-scope-changed',()=>{
      accountEpoch++;keys=new WeakMap();
      if(dialog.open)dialog.close();
      if(model||unlisten)clearSession();
    });
    function snapshot(){
      return model&&{current,round,onlyStars:onlyStars(),range,kind:kind?.value,tagSource:tagSources.get(tag.value),untagged:tag.value==='none',sort:sort.value,full,offset,limit:orderMenu.limit,sequence,
        listTop:page?listTop:list.scrollTop,listAnchor:page?listAnchor:locateList(),
        fraction:page&&!editing?page.scrollTop/(extent()||1):0};
    }
    function reopen(state,session){
      if(!notes()||!state||dialog.open)return false;
      // Apply the saved filters before the first load, not after a default list.
      showLibrary();
      fromPaper=!!session?.fromPaper;
      for(const visit of session?.trail||[])pushTagVisit(visit);
      labelExit();
      return restore(state,session);
    }
    function restore(state,session){
      setKindFilter(state.kind);
      starred.setAttribute('aria-pressed',String(!!state.onlyStars));
      if(picker.valid(state.range))filters.set(range=state.range);
      if(sorts.some(([v])=>v===state.sort))orderMenu.set(state.sort,[3,5,10].includes(state.limit)?state.limit:0);
      full=!!state.full;offset=Number.isSafeInteger(state.offset)&&state.offset>0?state.offset:0;
      if(Array.isArray(state.sequence))sequence=[...new Set(state.sequence)];
      // Never store a tag (private body text) in a library return ticket.
      const source=state.tagSource&&model.get(state.tagSource.id);
      if(session?.tag!==undefined)tag.value=session.tag;
      else if(state.untagged)tag.value='none';
      else if(source)tag.value=window.V25Notes.tags(source.text)[state.tagSource.i]||'';
      if(session){
        query.value=session.query;
        if(query.value||session.searching){find.hidden=$('.nl-cancel').hidden=false;index.toggleAttribute('data-search',true);magnifier.setAttribute('aria-expanded','true');}
        for(const [id,pos] of session.scrolls)scrolls.set(id,pos);
      }
      const hasDetail=state.current&&model.get(state.current);
      // An in-session search needs its highlighted terms now. A cold
      // detail doesn't need to build hidden rows until the first Back.
      if(!hasDetail||session)load();
      listTop=Number(state.listTop)||0;listAnchor=state.listAnchor;
      if(hasDetail){
        round=Array.isArray(state.round)?[...new Set(state.round.filter(id=>model.get(id)))]:null;
        at=round?.indexOf(state.current)??0;
        if(at<0)round=null;
        returnId=round?null:state.current;
        open(state.current);resume(state.fraction);
        if(!session)load();
        if(session?.editing){
          page.querySelector('[aria-label="编辑笔记"]')?.click();
          const field=page.querySelector('.study-notes__field');
          if(field){field.setSelectionRange(session.start,session.end);field.scrollTop=session.top;}
        }
      }else restoreList(); // A detail restores its list anchor on back().
      return true;
    }
    // Only this in-memory return ticket holds the current search and cursor.
    // Expired by the same chapter, page and account rules as the memory deck.
    function leaveLibrary(){
      const state=snapshot(),owner=profile,epoch=accountEpoch,field=editing&&page.querySelector('.study-notes__field');
      const session={query:query.value,scrolls:new Map(scrolls),editing,trail:tagTrail.map(t=>t.visit),fromPaper,
        start:field?.selectionStart,end:field?.selectionEnd,top:field?.scrollTop};
      dialog.close();
      return ()=>{if(epoch===accountEpoch&&owner===scope())reopen(state,session);};
    }
    // An explicit personal search stays in memory; don't create a library
    // restore point or a second copy of the user's notes for the finder.
    const handoff=window.V25MemoryFold?.attach(dialog,scope,()=>related||fromFinder||fromPaper||tagTrail[0]?.visit.fromFinder?null:snapshot(),state=>reopen(state),'notes');
    // Use the same canonical anchor overlap as the editor, not a text search
    // or the surrounding passages visible on a card. A gap stays a gap.
    function selectedRows(rows){
      const objects=[];
      for(const row of rows){
        const {code,endCh}=row;
        let {ch,lo,hi}=row;
        if(!ch||lo==null){
          const match=/^(\d+):(\d+)(?:[-–](\d+))?$/.exec(row.ref);
          if(!match)return null;
          ch=+match[1];lo=+match[2];hi=+(match[3]||match[2]);
        }
        if(!rank.has(code)||!Number.isInteger(ch)||ch<1||!Number.isInteger(lo)||lo<1||
          hi!=null&&(!Number.isInteger(hi)||hi<1||(!endCh||endCh===ch)&&hi<lo))return null;
        const spans=parser.segments({code,ch,lo,hi:hi??lo,endCh});
        if(!spans.length)return null;
        objects.push(...spans);
      }
      return objects.length?{objects}:null;
    }
    function relatedPlace(item){
      // Prefer the matching reference in a note with several linked passages.
      return (item.anchorObjects||item.refs).findIndex(r=>
        parser.segments(window.V25NoteRefs.decode(r)).some(a=>related.objects.some(b=>
          a.code===b.code&&a.ch===b.ch&&(a.lo==null||a.lo<=b.hi&&a.hi>=b.lo))));
    }
    function relatedCount(store,selection){
      if(!store)return {state:'login',count:null};
      const unavailable={state:'unavailable',count:null};
      try{
        if(!selection||store.ids({requireComplete:true})===null||store.local&&!store.ready())return unavailable;
        const count=window.V25Notes.related(store,selection).length;
        // An Android delta reader can have a usable cache before its first
        // successful check. Show local hits, but never turn an unknown into 0.
        if(!count&&!store.local){
          if(navigator.onLine===false)return unavailable;
          const state=store.searchState?.()||(store.ready()?'ready':'pending');
          if(state!=='ready')return {state,count:null};
        }
        return {state:'ready',count};
      }catch{return unavailable;}
    }
    function watchRelated(rows,changed){
      const selection=selectedRows(rows),store=notes(),owner=scope(),epoch=accountEpoch;
      let active=true,queued=false;
      const update=()=>{
        queued=false;
        if(!active||epoch!==accountEpoch||owner!==scope())return stop();
        changed(relatedCount(store,selection));
      };
      function request(){
        if(active&&!queued){queued=true;queueMicrotask(update);}
      }
      const off=store?.listen(request);
      function stop(){
        if(!active)return;
        active=false;off?.();
        window.removeEventListener('online',request);
        window.removeEventListener('offline',request);
        window.removeEventListener('paper-note-scope-changed',stop);
      }
      window.addEventListener('paper-note-scope-changed',stop);
      window.addEventListener('online',request);
      window.addEventListener('offline',request);
      update();return stop;
    }
    function openRelated(rows,done){
      if(dialog.open)return false;
      const selection=selectedRows(rows);
      if(!relatedCount(notes(),selection).count)return false;
      showLibrary({...selection,done});
      load();list.scrollTop=0;
      return true;
    }
    function findNotes(value,within,changed,countOnly=false){
      const store=notes(),rows=[];
      if(!store)return {rows,login:true};
      // The inactive tab needs the same matching rules, not private snippets,
      // headings or a sorted second result list. Never report an unloaded 0.
      const ids=store.ids({requireComplete:true});
      if(ids===null)return {rows,pending:false,unavailable:true,stop:store.listen(changed)};
      const state=store.searchState?.();
      const pending=state==='pending',unavailable=store.local?!store.ready():state==='unavailable'&&!ids.length;
      let count=0;
      const parts=searchParts(value,parser),words=parts.map(part=>part.key);
      for(const id of ids){
        const item=store.get(id);
        if(!item)continue;
        const hit=matchIndex(item,parts,within);
        if(hit<0)continue;
        count++;
        if(countOnly)continue;
        const ref=window.V25NoteRefs.decode((item.anchorObjects||item.refs)[hit]);
        const heading=window.V25NoteRefs.label(books[rank.get(ref.code)].name,ref);
        rows.push({item,hit,heading,terms:words});
      }
      rows.sort((a,b)=>updated(b.item)-updated(a.item)||a.item.id.localeCompare(b.item.id));
      return {rows,count,pending:pending&&!ids.length,unavailable,stop:store.listen(changed)};
    }
    function openFound(found,done){
      if(dialog.open||notes()?.get(found.item.id)!==found.item)return false;
      dialog.addEventListener('close',done,{once:true});
      enter(found);return true;
    }
    function writeEntry(description,draft){
      if(!notes()||dialog.open)return false;
      enter(null,{description,draft});return true;
    }
    function recoverEditor(state){
      if(!notes()?.get(state.id))return false;
      if(!dialog.open)enter();
      if(current!==state.id)open(state.id);
      return !!detail?.resumeDraft(state);
    }
    return {...handoff,findNotes,openFound,openTag:openPaperTag,paintSnippet,recoverEditor,writeEntry,watchRelated,openRelated};
  }
  window.V25NoteLibrary={mount};
})();
