/* One canonical directory. A reader opens a book's chapter slip; a filter
   returns a scope only. The latter must never turn a page or move the camera. */
(()=>{
  'use strict';
  function directory(list,books,choose){
    const byCode=new Map(books.map((b,i)=>[b.code,{book:b,i}])),cells=[];
    const firstNew=byCode.get('MAT')?.i??39;
    for(const [groupIndex,[group,codes]] of Object.entries(window.V25BookGroups).entries()){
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
        const bits=Array.from(item.book.short);
        if(bits.length===2&&/^[上下前后一二三]$/.test(bits[1])){
          const suffix=document.createElement('span');suffix.className='v25-book-directory__suffix';suffix.textContent=bits[1];
          name.append(document.createTextNode(bits[0]),suffix);
        }else name.textContent=item.book.short;
        button.append(name);button.onclick=()=>choose(item.i,code);section.append(button);
        cells.push({button,groupIndex,testament:item.i<firstNew?'old':'new'});
      }
      list.append(section);
    }
    // Set a separate weight for cell, category and testament boundaries.
    // Every cell is one book in both orientations.
    const edge=(cell,other)=>!other?'none':other.groupIndex===cell.groupIndex?'1px solid var(--dir-inner-edge)':
      other.testament===cell.testament?'1px solid var(--dir-category-edge)':'2px solid var(--dir-testament-edge)';
    for(const [i,cell] of cells.entries())for(const cols of [6,11]){
      cell.button.style.setProperty('--north-'+cols,edge(cell,cells[i-cols]));
      cell.button.style.setProperty('--west-'+cols,edge(cell,i%cols?cells[i-1]:null));
    }
    list.addEventListener('keydown',e=>{
      const i=cells.findIndex(cell=>cell.button===e.target);if(i<0)return;
      const n=parseInt(getComputedStyle(list).getPropertyValue('--dir-columns'),10),col=i%n;
      const step={ArrowUp:-n,ArrowDown:n,ArrowLeft:col>0?-1:0,ArrowRight:col<n-1?1:0}[e.key];
      if(step===undefined)return;e.preventDefault();if(step)cells[i+step]?.button.focus();
    });
  }

  let sequence=0;
  const books=()=>window.V25OriginalData?.books||window.BIBLE_SOURCE.books;
  const matches=(scope,code)=>scope==='all'||scope==='book:'+code||
    (Object.hasOwn(window.V25BookGroups,scope)&&window.V25BookGroups[scope].split(' ').includes(code));
  const valid=scope=>typeof scope==='string'&&(scope==='all'||Object.hasOwn(window.V25BookGroups,scope)||
    books().some(b=>'book:'+b.code===scope));

  // The owning surface positions the second face and keeps its own content
  // anchor. Nested menus and the book grid consume a single Back step.
  function mount({bar,panel,parent,onChange,onToggle}){
    const buttons=['all','groups','books'].map((key,i)=>{
      const b=bar.children[i]||document.createElement('button');
      b.type='button';b.dataset.scope=key;
      if(!b.parentNode)bar.append(b);
      return b;
    });
    const [all,groups,pick]=buttons;
    bar.classList.add('v25-book-bar');bar.setAttribute('role','group');
    if(!bar.hasAttribute('aria-label'))bar.setAttribute('aria-label','书卷范围');
    panel.classList.add('v25-book-panel');panel.id||='v25-book-panel-'+(++sequence);
    panel.setAttribute('role','group');panel.hidden=true;
    let opener=null,current=null;
    function set(scope){
      if(scope===current)return current;
      current=valid(scope)?scope:'all';
      const book=books().find(b=>'book:'+b.code===current),grouped=Object.hasOwn(window.V25BookGroups,current);
      all.textContent='全书';all.setAttribute('aria-pressed',String(current==='all'));
      groups.textContent=grouped?current:'书卷分类';groups.toggleAttribute('data-current',grouped);
      pick.textContent=book?.name||'书卷';pick.toggleAttribute('data-current',!!book);
      pick.setAttribute('aria-label',book?'指定书卷：'+book.name:'指定书卷');
      return current;
    }
    function close(focus=false){
      if(!opener)return;
      const previous=opener;opener=null;
      previous.setAttribute('aria-expanded','false');
      panel.hidden=true;panel.replaceChildren();onToggle?.(false);
      if(focus)previous.focus({preventScroll:true});
    }
    function select(value){
      if(value!==current)onChange(set(value));
    }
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
      target?.focus({preventScroll:true});
      // Scroll only this panel, not an underlying list or the reading surface.
      if(target&&target.getBoundingClientRect().bottom>panel.getBoundingClientRect().bottom){
        panel.scrollTop=target.getBoundingClientRect().top-panel.getBoundingClientRect().top-panel.clientHeight/2;
      }
    }
    function bind(button,show){
      button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls',panel.id);
      button.addEventListener('click',show);
    }
    function menu({button,label,options,value,onChange},kind='menu'){
      bind(button,()=>open(button,kind,label,host=>{
        const selected=value(),grouped=kind==='groups',list=document.createElement('div');
        list.className='v25-book-options';
        for(const [i,[id,text]] of options.entries()){
          const item=document.createElement('button');
          item.type='button';item.textContent=text;item.setAttribute('aria-pressed',String(id===selected));
          if(grouped){
            item.dataset.group=id;item.dataset.palette=String(i);
            item.className='v25-book-directory__group';
          }else item.dataset.value=id;
          item.onclick=()=>{close(true);if(id!==selected)onChange(id);};
          list.append(item);
        }
        list.onkeydown=e=>{
          const cols=grouped?2:1,step={ArrowRight:1,ArrowLeft:-1,ArrowDown:cols,ArrowUp:-cols}[e.key];
          if(!step)return;
          e.preventDefault();e.stopPropagation();
          const items=[...list.children];
          items[(items.indexOf(e.target)+step+items.length)%items.length].focus();
        };
        host.append(list);
      }));
    }
    all.onclick=()=>{close();select('all');};
    menu({button:groups,label:'书卷分类',options:Object.keys(window.V25BookGroups).map(name=>[name,name]),
      value:()=>current,onChange:select},'groups');
    bind(pick,()=>open(pick,'books','指定书卷',host=>{
      const list=document.createElement('div');
      list.id=panel.id+'-books';list.className='v25-book-directory__groups';host.append(list);
      directory(list,books(),(_,code)=>{close(true);select('book:'+code);});
      for(const item of list.querySelectorAll('button')){
        const selected=current==='book:'+item.dataset.book;
        item.setAttribute('aria-pressed',String(selected));
        if(selected)item.setAttribute('aria-current','true');
      }
    }));
    const dialog=parent.localName==='dialog';
    window.V25OverlayBack.register(panel,{layer:dialog?3:1,parent:dialog?undefined:parent,
      active:()=>!panel.hidden&&(dialog?parent.open:!parent.hidden),dismiss:()=>close(true)});
    if(dialog)parent.addEventListener('close',()=>{if(!parent.open)close();});
    set('all');
    return {set,close,menu,get open(){return !panel.hidden;}};
  }
  window.V25BookFilter={mount,directory,matches,valid};
})();
