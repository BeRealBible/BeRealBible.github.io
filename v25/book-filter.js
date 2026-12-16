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
        const bits=Array.from(item.book.short);
        if(bits.length===2&&/^[上下前后一二三]$/.test(bits[1])){
          const suffix=document.createElement('span');suffix.className='v25-book-directory__suffix';suffix.textContent=bits[1];
          name.append(document.createTextNode(bits[0]),suffix);
        }else name.textContent=item.book.short;
        button.append(name);button.onclick=()=>choose(item.i,code);section.append(button);
        cells.push({button,groupIndex,testament:matches('旧约',code)?'old':'new'});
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
  // The owning surface positions the second face and keeps its own content
  // anchor. Nested menus and the book grid consume a single Back step.
  function mount({bar,panel,parent,onChange,onToggle}){
    const buttons=['all','groups','books'].map((key,i)=>{
      const b=bar.children[i]||document.createElement('button');
      b.type='button';b.dataset.scope=key;
      if(!b.parentNode)bar.append(b);
      return b;
    });
    const [all,groupButton,pick]=buttons;
    bar.classList.add('v25-book-bar');bar.setAttribute('role','group');
    if(!bar.hasAttribute('aria-label'))bar.setAttribute('aria-label','书卷范围');
    panel.classList.add('v25-book-panel');panel.id||='v25-book-panel-'+(++sequence);
    panel.setAttribute('role','group');panel.hidden=true;
    let opener=null,current=null;
    function set(scope){
      if(scope===current)return current;
      current=valid(scope)?scope:'all';
      const book=books().find(b=>'book:'+b.code===current),grouped=scopes.has(current);
      all.textContent='全书';all.setAttribute('aria-pressed',String(current==='all'));
      groupButton.textContent=grouped?current:'书卷分类';groupButton.toggleAttribute('data-current',grouped);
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
        const columns=(grouped?options:[options]).map(entries=>{
          const column=grouped?document.createElement('div'):list;
          if(grouped)list.append(column);
          for(const [id,text] of entries){
            const item=document.createElement('button');
            item.type='button';item.textContent=text;item.setAttribute('aria-pressed',String(id===selected));
            if(grouped){
              item.dataset.group=id;item.setAttribute('aria-label',text);
              if(Object.hasOwn(testaments,id))item.dataset.count=scopes.get(id).size+' 卷';
            }else item.dataset.value=id;
            item.onclick=()=>{close(true);if(id!==selected)onChange(id);};
            column.append(item);
          }
          return column;
        });
        list.onkeydown=e=>{
          const step={ArrowRight:1,ArrowLeft:-1,ArrowDown:1,ArrowUp:-1}[e.key];
          if(!step)return;
          e.preventDefault();e.stopPropagation();
          const column=e.target.parentElement,items=[...column.children],i=items.indexOf(e.target);
          if(grouped&&(e.key==='ArrowRight'||e.key==='ArrowLeft')){
            const other=columns[columns.indexOf(column)+step]?.children;
            if(other)other[Math.min(i,other.length-1)].focus();
          }else items[(i+step+items.length)%items.length].focus();
        };
        host.append(list);
      }));
    }
    all.onclick=()=>{close();select('all');};
    const sections=Object.entries(testaments).map(([name,children])=>
      [name,...Object.keys(children)].map(title=>[title,title]));
    menu({button:groupButton,label:'书卷分类',options:sections,value:()=>current,onChange:select},'groups');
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
  const api={groups,matches,valid,mount,directory};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else window.V25BookFilter=api;
})();
