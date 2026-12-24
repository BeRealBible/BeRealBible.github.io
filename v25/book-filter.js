/* One canonical directory. A reader opens a book's chapter slip; a filter
   returns a scope only. The latter must never turn a page or move the camera. */
(()=>{
  'use strict';
  // Only the eleven categories form the leaf directory. Both testament
  // scopes are unions of their own categories, never extra directory cells.
  const testaments={
    '旧约':{
      '摩西五经':'GEN EXO LEV NUM DEU','历史书':'JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST',
      '诗歌智慧书':'JOB PSA PRO ECC SNG','大先知书':'ISA JER LAM EZK DAN','小先知书':'HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL'
    },
    '新约':{
      '四福音书':'MAT MRK LUK JHN','使徒行传':'ACT','保罗书信':'ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM',
      '希伯来书':'HEB','普通书信':'JAS 1PE 2PE 1JN 2JN 3JN JUD','启示录':'REV'
    }
  };
  const groups=Object.freeze({...testaments.旧约,...testaments.新约});
  const scopes=new Map(),booksById=new Set();
  for(const [name,children] of Object.entries(testaments)){
    const union=new Set();
    for(const [group,codes] of Object.entries(children)){
      const members=new Set(codes.split(' '));
      scopes.set(group,members);
      for(const code of members){union.add(code);booksById.add('book:'+code);}
    }
    scopes.set(name,union);
  }
  const matches=(scope,code)=>scope==='all'||scope==='book:'+code||scopes.get(scope)?.has(code)===true;
  const valid=scope=>scope==='all'||scopes.has(scope)||booksById.has(scope);

  function directory(list,books,choose){
    const byCode=new Map(books.map((b,i)=>[b.code,{book:b,i}])),cells=[];
    for(const [groupIndex,[group,codes]] of Object.entries(groups).entries()){
      const section=document.createElement('section'),description=list.id+'-category-'+groupIndex;
      section.className='v25-book-directory__group';section.setAttribute('aria-label',group);
      section.dataset.palette=String(groupIndex);
      for(const code of codes.split(' ')){
        const item=byCode.get(code);if(!item)continue;
        const button=document.createElement('button'),name=document.createElement('span');
        button.type='button';button.className='v25-book-directory__book';
        button.dataset.book=code;button.title=item.book.name;button.setAttribute('aria-label',item.book.name);
        button.setAttribute('aria-describedby',description);
        if(!section.childElementCount){
          const label=document.createElement('span');label.className='v25-book-directory__label';
          label.id=description;label.textContent=group;button.append(label);
        }
        name.className='v25-book-directory__name';
        button.append(name);button.onclick=()=>choose(item.i,code);section.append(button);
        cells.push({button,name,book:item.book,groupIndex,testament:matches('旧约',code)?'old':'new'});
      }
      list.append(section);
    }
    // Set a separate weight for cell, category and testament boundaries.
    // Every cell is one book in both orientations.
    const edge=(cell,other)=>!other?'none':other.groupIndex===cell.groupIndex?'1px solid var(--dir-inner-edge)':
      other.testament===cell.testament?'1px solid var(--dir-category-edge)':'2px solid var(--dir-testament-edge)';
    for(const [i,cell] of cells.entries())for(const cols of [3,4,6,11]){
      cell.button.style.setProperty('--north-'+cols,edge(cell,cells[i-cols]));
      cell.button.style.setProperty('--west-'+cols,edge(cell,i%cols?cells[i-1]:null));
    }
    // Only change the printed names. Keep the actual bookmark targets, focus
    // and the first visible book, even when a full title needs a wider cell.
    const key='paper:v25:directory-names:1',switcher=document.createElement('div');
    switcher.className='v25-book-names';
    switcher.setAttribute('role','group');switcher.setAttribute('aria-label','书卷名称');
    list.closest('dialog')?.querySelector('.v25-book-directory__reading')?.before(switcher);
    function show(kind){
      if(list.dataset.bookNames===kind)return;
      const scroll=list.parentElement,top=scroll.getBoundingClientRect().top;
      const first=scroll.scrollTop?cells.find(c=>c.button.getBoundingClientRect().bottom>top):null;
      list.dataset.bookNames=kind;
      for(const el of switcher.children)el.setAttribute('aria-pressed',String(el.dataset.bookNamesChoice===kind));
      for(const {name,book} of cells){
        const bits=Array.from(book.short);
        if(kind==='full')name.textContent=book.name;
        else if(bits.length===2&&/^[上下前后一二三]$/.test(bits[1])){
          const suffix=document.createElement('span');suffix.className='v25-book-directory__suffix';suffix.textContent=bits[1];
          name.replaceChildren(bits[0],suffix);
        }else name.textContent=book.short;
      }
      if(first)scroll.scrollTop+=first.button.getBoundingClientRect().top-top;
    }
    for(const [kind,text] of [['short','简称'],['full','全称']]){
      const choice=button(text);choice.dataset.bookNamesChoice=kind;
      choice.onmousedown=e=>{if(document.activeElement?.id==='vf-input')e.preventDefault();};
      choice.onclick=()=>{show(kind);try{localStorage.setItem(key,kind);}catch{}};
      switcher.append(choice);
    }
    let initial;try{initial=localStorage.getItem(key);}catch{}
    show(initial==='full'?'full':'short');
    list.addEventListener('keydown',e=>{
      const i=cells.findIndex(cell=>cell.button===e.target);if(i<0)return;
      const n=parseInt(getComputedStyle(list).getPropertyValue('--dir-columns'),10),col=i%n;
      const step={ArrowUp:-n,ArrowDown:n,ArrowLeft:col>0?-1:0,ArrowRight:col<n-1?1:0}[e.key];
      if(step===undefined)return;e.preventDefault();if(step)cells[i+step]?.button.focus();
    });
  }

  let sequence=0;
  const books=()=>window.V25OriginalData?.books||window.BIBLE_SOURCE.books;
  function button(label){
    const item=document.createElement('button');
    item.type='button';item.textContent=label;return item;
  }
  // Unlike the home directory, this is a single set of choices at three
  // levels. A one-book category needs just one target, not two synonyms.
  function ranges(host,current,choose){
    const byCode=new Map(books().map(b=>[b.code,b]));
    const palette=Object.keys(groups);
    const make=(cls,parent)=>{
      const el=document.createElement('div');
      el.className=cls;parent.append(el);return el;
    };
    const pick=(value,label,cls)=>{
      const el=button(''),span=document.createElement('span');
      span.textContent=label;el.append(span);el.className=cls;
      el.setAttribute('aria-pressed',String(current===value));
      el.onclick=()=>choose(value);
      return el;
    };
    const heading=(name,cls)=>{
      const el=pick(name,name,cls),count=scopes.get(name).size+' 卷';
      el.dataset.group=name;el.setAttribute('aria-label',name+'全部 '+count);
      return el;
    };
    const tint=(el,name)=>{
      // Use the home directory's CSS palette, including its paper wash.
      el.classList.add('v25-book-directory__group');
      el.dataset.palette=String(palette.indexOf(name));
    };
    const volume=(code,solo)=>{
      const book=byCode.get(code),key='book:'+code;
      const el=pick(key,solo?book.name:book.short,'bf-volume');
      el.dataset.book=code;el.title=book.name;el.setAttribute('aria-label',book.name);
      const suffix=!solo&&/^(.)([上下前后一二三])$/.exec(book.short);
      if(suffix){
        const sup=document.createElement('sup');sup.textContent=suffix[2];
        el.firstChild.replaceChildren(suffix[1],sup);
      }
      if(solo){
        el.dataset.group=solo;el.classList.add('bf-solo');tint(el,solo);
        // A saved search may still name this single-book category.
        if(current===solo)el.setAttribute('aria-pressed','true');
      }
      return el;
    };
    const canon=make('bf-canon',host);
    const all=pick('all','全部书卷','bf-all');all.dataset.scope='all';canon.append(all);
    for(const [name,categories] of Object.entries(testaments)){
      const section=make('bf-testament',canon),top=make('bf-top',section);
      section.setAttribute('role','group');section.setAttribute('aria-label',name);
      const title=heading(name,'bf-whole'),count=document.createElement('small');
      count.textContent=scopes.get(name).size+' 卷';title.append(count);top.append(title);
      const parts=Object.keys(categories);
      for(const [i,group] of parts.entries()){
        const codes=[...scopes.get(group)];
        if(codes.length===1)continue; // Attached to the preceding ribbon below.
        const ribbon=make('bf-ribbon',section);tint(ribbon,group);
        ribbon.append(heading(group,'bf-family'));
        const rack=make('bf-rack',ribbon),next=parts[i+1],end=scopes.get(next);
        // 12 books: 6+6. Paul: 5+5+3. General letters: 4+3.
        const columns=codes.length===7?4:codes.length===13?5:6;
        for(let n=0;n<codes.length;n+=columns){
          const row=make('bf-row',rack);
          for(const code of codes.slice(n,n+columns))row.append(volume(code));
        }
        ribbon.style.flexGrow=rack.childElementCount;
        if(end?.size===1)ribbon.append(volume(categories[next],next));
      }
    }
    canon.onkeydown=e=>{
      const {key,target}=e;
      if(e.altKey||e.metaKey||e.ctrlKey||e.isComposing||!['ArrowLeft','ArrowUp','ArrowRight','ArrowDown','Home','End'].includes(key))return;
      e.preventDefault();e.stopPropagation();
      const items=[...canon.querySelectorAll('button')];
      if(key==='Home'||key==='End')return (key==='Home'?all:items.at(-1)).focus();
      const across=key==='ArrowLeft'||key==='ArrowRight',sign=key==='ArrowLeft'||key==='ArrowUp'?-1:1;
      if(target.classList.contains('bf-whole')&&across){
        const other=canon.querySelectorAll('.bf-whole');
        if(target===other[sign===1?0:1])return other[sign===1?1:0].focus();
      }
      // Rows have different lengths and a category may span several rows.
      // Follow the rendered geometry, including a two-column foldable layout.
      const start=target.getBoundingClientRect();
      let best,distance=Infinity;
      for(const item of items){
        const box=item.getBoundingClientRect();
        const x=(box.left+box.right-start.left-start.right)/2,y=(box.top+box.bottom-start.top-start.bottom)/2;
        const along=sign*(across?x:y),cross=Math.abs(across?y:x);
        if(along<=0||cross>=(across?box.height+start.height:box.width+start.width)/2)continue;
        const score=along+cross;
        if(score<distance){best=item;distance=score;}
      }
      best?.focus();
    };
  }
  // The owning surface positions the second face and keeps its own content
  // anchor. Nested menus and the book grid consume a single Back step.
  function mount({bar,panel,parent,onChange,onToggle,keepEditing=()=>false}){
    const pick=button(''),clear=button('×'),name=document.createElement('span');
    pick.dataset.scope='books';pick.append(name);clear.dataset.scope='clear';
    clear.setAttribute('aria-label','清除书卷筛选');clear.title='清除书卷筛选';
    bar.replaceChildren(pick,clear);
    bar.classList.add('v25-book-bar');bar.setAttribute('role','group');
    if(!bar.hasAttribute('aria-label'))bar.setAttribute('aria-label','书卷范围');
    panel.classList.add('v25-book-panel');panel.id||='v25-book-panel-'+(++sequence);
    panel.setAttribute('role','group');panel.hidden=true;
    let opener=null,current=null;
    function set(scope){
      if(scope===current)return current;
      current=valid(scope)?scope:'all';
      const book=books().find(b=>'book:'+b.code===current);
      clear.hidden=current==='all';
      name.textContent=clear.hidden?'全部书卷':book?.name||current;
      pick.toggleAttribute('data-current',!clear.hidden);
      return current;
    }
    function close(focus=false){
      if(!opener)return;
      const previous=opener;opener=null;
      previous.setAttribute('aria-expanded','false');
      panel.hidden=true;panel.replaceChildren();onToggle?.(false);
      if(focus&&!keepEditing())previous.focus({preventScroll:true});
    }
    function select(value){
      close(true);
      if(value!==current)onChange(set(value));
    }
    // A folding display or an IME can move the active choice between rows.
    // Only scroll this panel, never the results or the reading surface.
    function revealFocus(){
      const target=keepEditing()?panel.querySelector('[aria-pressed=true]'):document.activeElement;
      if(panel.hidden||!panel.contains(target))return;
      const r=target.getBoundingClientRect(),area=panel.getBoundingClientRect();
      if(r.bottom>area.bottom+1||r.top<area.top-1)
        panel.scrollTop+=r.top-area.top-Math.max(0,(panel.clientHeight-r.height)/2);
    }
    new ResizeObserver(revealFocus).observe(panel);
    function open(button,kind,label,content){
      if(opener===button)return close(true);
      opener?.setAttribute('aria-expanded','false');
      opener=button;button.setAttribute('aria-expanded','true');
      panel.dataset.kind=kind;panel.setAttribute('aria-label',label);
      const host=document.createElement('div');
      host.className='v25-book-directory v25-book-grid';
      content(host);
      const first=panel.hidden;
      panel.replaceChildren(host);panel.hidden=false;panel.scrollTop=0;
      if(first)onToggle?.(true);
      const target=host.querySelector('[aria-pressed=true]')||host.querySelector('button');
      // If the phone search field is still editing, don't dismiss the IME
      // and move the whole sheet just to expand or narrow the results.
      if(!keepEditing())target?.focus({preventScroll:true});
      revealFocus();
    }
    function bind(button,show){
      button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls',panel.id);
      button.addEventListener('click',show);
    }
    function menu({button,label,options,value,onChange,render}){
      bind(button,()=>open(button,'menu',label,host=>{
        const selected=value(),list=document.createElement('div');
        list.className='v25-book-options';
        for(const option of options){
          const [id,text]=option;
          const item=document.createElement('button');
          item.type='button';item.setAttribute('aria-pressed',String(id===selected));
          if(render)render(item,option);else item.textContent=text;
          item.dataset.value=id;
          item.onclick=()=>{close(true);if(id!==selected)onChange(id);};
          list.append(item);
        }
        list.onkeydown=e=>{
          const step={ArrowRight:1,ArrowLeft:-1,ArrowDown:1,ArrowUp:-1}[e.key];
          if(!step)return;
          e.preventDefault();e.stopPropagation();
          const items=[...list.children],i=items.indexOf(e.target);
          items[(i+step+items.length)%items.length].focus();
        };
        host.append(list);
      }));
    }
    clear.onclick=()=>{select('all');if(!keepEditing())pick.focus({preventScroll:true});};
    bind(pick,()=>open(pick,'books','书卷范围',host=>ranges(host,current,select)));
    const dialog=parent.localName==='dialog';
    window.V25OverlayBack.register(panel,{layer:dialog?3:1,parent:dialog?undefined:parent,
      active:()=>!panel.hidden&&(dialog?parent.open:!parent.hidden),dismiss:()=>close(true)});
    if(dialog)parent.addEventListener('close',()=>{if(!parent.open)close();});
    set('all');
    return {set,close,menu,get open(){return !panel.hidden;}};
  }
  const api={groups,matches,valid,mount,directory};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else window.V25BookFilter=api;
})();
