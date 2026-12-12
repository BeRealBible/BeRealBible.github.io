/* Mobile Web only. The directory and the locator keep their original nodes,
   handlers and reading model. No second copy of the 66 books or query state. */
'use strict';
window.V25PhoneFinder=({panel,input,trigger,toolLabel,stage,layout,finish,dialog,markCurrentBook})=>{
  if(window.PAPER_ANDROID)return;
  const mobile=matchMedia('(pointer:coarse) and (max-width:639px), (pointer:coarse) and (orientation:landscape) and (max-height:520px) and (max-width:960px)');
  const eleven=matchMedia('(min-width:660px)');
  const books=dialog.querySelector('.v25-book-directory__scroll');
  if(!books)return;
  const home=document.createComment('directory list'),slot=document.createElement('div');
  slot.className='v25-book-directory vf-directory';
  const close=document.createElement('button');
  close.type='button';close.className='vf-dismiss';close.textContent='关闭';
  close.setAttribute('aria-label','关闭目录与搜索');
  close.onclick=finish;
  const name=trigger.getAttribute('aria-label'),title=trigger.title,placeholder=input.placeholder;
  const active=()=>mobile.matches;
  const reading=()=>active()&&!panel.hidden&&!panel.hasAttribute('data-note-search');
  let empty=false,tappedWhileEditing=false;
  function syncBooks(){
    const show=!input.value.trim();
    slot.hidden=!show;
    panel.toggleAttribute('data-show-books',show);
    if(show&&!empty){markCurrentBook();books.scrollTop=0;}
    empty=show;
  }
  function syncProfile(){
    document.documentElement.toggleAttribute('data-phone-finder',active());
    if(active()){
      if(dialog.open)dialog.close();
      books.before(home);slot.append(books);
      panel.querySelector('#vf-scroll').before(slot);
      panel.querySelector('#vf-form').after(close);
      trigger.setAttribute('aria-label','目录与搜索');trigger.title='目录与搜索';
      toolLabel.textContent='目录';input.placeholder='输入坐标或关键词，如约3:16';
      syncBooks();
    }else{
      if(home.isConnected)home.replaceWith(books);
      slot.remove();close.remove();empty=false;
      panel.removeAttribute('data-show-books');panel.style.removeProperty('--vf-panel-height');
      trigger.setAttribute('aria-label',name);trigger.title=title;
      toolLabel.textContent='定位';input.placeholder=placeholder;
    }
  }
  syncProfile();
  mobile.addEventListener('change',()=>{syncProfile();layout();});
  eleven.addEventListener('change',layout);
  // Reveal the list before the finder measures its first row. Hidden rows all
  // have zero height, so measuring early can scroll past the first candidate.
  for(const event of ['input','compositionend'])input.addEventListener(event,()=>{if(reading())syncBooks();},true);
  input.addEventListener('focus',()=>{tappedWhileEditing=false;});
  document.addEventListener('pointerdown',event=>{
    tappedWhileEditing=reading()&&document.activeElement===input&&stage.contains(event.target);
  },true);
  // A tap on the sheet can synthesize a mouse down after touchend. Keep
  // the caret in place without cancelling touch scrolling or button clicks.
  panel.addEventListener('mousedown',event=>{
    if(reading()&&document.activeElement===input&&event.target!==input)event.preventDefault();
  });
  document.addEventListener('click',event=>{
    if(!reading()||panel.contains(event.target)||trigger.contains(event.target))return;
    if(document.activeElement===input)input.blur();
  },true);
  // Keep focus and native momentum in both directions. Only recover the
  // displacement if the first swipe didn't produce any native scroll.
  let drag=null;
  books.addEventListener('touchstart',e=>{
    const t=e.touches[0];
    drag=reading()&&document.activeElement===input&&e.touches.length===1?
      {x:t.clientX,y:t.clientY,top:books.scrollTop,moved:false}:null;
  },{passive:true});
  books.addEventListener('touchmove',e=>{
    if(!drag)return;
    if(e.touches.length!==1||!reading()){drag=null;return;}
    const t=e.touches[0],dy=drag.y-t.clientY;
    if(!drag.moved&&Math.abs(dy)>Math.max(6,Math.abs(t.clientX-drag.x))){
      drag.moved=true;
    }
  },{passive:true});
  books.addEventListener('touchend',e=>{
    const start=drag;drag=null;
    if(!start?.moved||!reading()||e.touches.length)return;
    const dy=start.y-e.changedTouches[0].clientY;
    if(books.scrollTop===start.top&&Math.abs(dy)>6)books.scrollTop=start.top+dy;
  },{passive:true});
  books.addEventListener('touchcancel',()=>{drag=null;},{passive:true});
  // Close the finder before the existing book button opens its actual edge menu.
  books.addEventListener('click',event=>{
    if(reading()&&event.target.closest?.('button[data-book]'))finish();
  },true);
  return {active,width:()=>eleven.matches?720:460,height:()=>eleven.matches?294:480,
    update(height){
      panel.style.setProperty('--vf-panel-height',height+'px');
      syncBooks();
      if(empty)markCurrentBook();
    },
    dismissKeyboard(){
      const editing=tappedWhileEditing||document.activeElement===input;
      tappedWhileEditing=false;
      if(editing)input.blur();
      return editing;
    }};
};
