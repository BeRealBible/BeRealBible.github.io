/* The directory and the locator keep their original nodes,
   handlers and reading model. No second copy of the 66 books or query state. */
'use strict';
{
const touchOnly=document.currentScript?.hasAttribute('data-touch-only');
window.V25PhoneFinder=({panel,input,trigger,toolLabel,stage,finish,chooseBook=finish,dialog,markCurrentBook})=>{
  // Choose the interaction model once. An Android foldable can start with
  // the inner screen open and omit "Mobile"; a convertible PC may have a
  // touch screen as well as a mouse. Resizing neither changes the host nor
  // moves an active directory between two panels.
  const device=navigator.userAgentData;
  const handset=device?.mobile||device?.platform==='Android'||
    /Android|iPhone|iPod|HarmonyOS/i.test(navigator.userAgent);
  const touchFirst=matchMedia('(pointer: coarse) and (hover: none)').matches&&
    !matchMedia('(any-pointer: fine), (any-hover: hover)').matches;
  const phone=!!(window.PAPER_ANDROID||handset||touchFirst);
  if(touchOnly&&!phone)return;
  const books=dialog.querySelector('.v25-book-directory__scroll');
  if(!books)return;
  const slot=document.createElement('div');
  slot.className='v25-book-directory vf-directory';
  // Reuse the finder action row when present. Older finder assets leave
  // their end button in the footer, which is hidden while browsing books.
  const end=panel.querySelector('.vf-head #vf-end'),close=end||document.createElement('button');
  close.classList.add('vf-dismiss');
  if(!end){
    close.type='button';close.onclick=finish;
    panel.querySelector('#vf-form').after(close);
  }
  const reading=()=>!panel.hidden&&!panel.hasAttribute('data-note-search');
  let empty=false,tappedWhileEditing=false,drag=null;
  function syncBooks(){
    const show=!input.value.trim();
    slot.hidden=!show;
    panel.toggleAttribute('data-show-books',show);
    if(show!==empty){
      close.textContent=show||!end?'关闭':'×';
      close.setAttribute('aria-label',show||!end?'关闭目录与搜索':'结束检索');
    }
    if(show&&!empty){markCurrentBook();books.scrollTop=0;}
    empty=show;
  }
  document.documentElement.setAttribute(phone?'data-phone-finder':'data-pc-finder','');
  slot.append(books);
  panel.querySelector('#vf-scroll').before(slot);
  const names=dialog.querySelector('.v25-book-names');
  if(names)panel.querySelector('#vf-form').append(names);
  trigger.setAttribute('aria-label','目录与搜索');trigger.title='目录与搜索';
  toolLabel.textContent='目录';input.placeholder='坐标或关键词';
  syncBooks();
  // Reveal the list before the finder measures its first row. Hidden rows all
  // have zero height, so measuring early can scroll past the first candidate.
  for(const event of ['input','compositionend'])input.addEventListener(event,()=>{if(reading())syncBooks();},true);
  // The finder owns any parked results. Let it put them back before the
  // selected book opens its real chapter slip.
  books.addEventListener('click',event=>{
    if(reading()&&event.target.closest?.('button[data-book]'))chooseBook();
  },true);
  const update=height=>{
    panel.style.setProperty('--vf-panel-height',height+'px');
    syncBooks();
    if(empty)markCurrentBook();
  };
  if(!phone){
    trigger.title='目录与搜索（Ctrl / ⌘ + K）';
    const icon=document.querySelector('.rh-directory svg');
    if(icon)trigger.querySelector('svg').replaceWith(icon.cloneNode(true));
    input.addEventListener('keydown',e=>{
      if(e.key!=='ArrowDown'||e.isComposing||e.keyCode===229||!reading()||!empty)return;
      e.preventDefault();books.querySelector('button[data-book]')?.focus();
    });
    return {active:()=>true,update,
      // The shelf keeps its layout even when hidden (e.g. Ctrl+K). Measure
      // the actual button instead of guessing its offset from the screen.
      shelf({w,h}){
        const button=trigger.getBoundingClientRect(),frame=stage.getBoundingClientRect();
        const width=Math.max(1,Math.min(344,w-8)),left=Math.max(4,Math.min(button.left-frame.left,w-width-4));
        const bottom=Math.min(h-4,button.top-frame.top-7);
        const height=Math.max(1,Math.min(412,bottom-4));
        return {width,height,left,top:bottom-height};
      }};
  }
  input.addEventListener('focus',()=>{
    tappedWhileEditing=false;
    if(reading())books.style.touchAction='none';
  });
  input.addEventListener('blur',()=>{drag=null;books.style.removeProperty('touch-action');});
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
  // While editing, the IME may swallow native panning on the first swipe.
  // Own that pan from the first move, never catch up on release. Without
  // input focus leave the browser's scrolling and momentum alone.
  books.addEventListener('touchstart',e=>{
    const t=e.touches[0];
    drag=reading()&&document.activeElement===input&&e.touches.length===1?
      {x:t.clientX,y:t.clientY,top:books.scrollTop,max:books.scrollHeight-books.clientHeight,moved:false}:null;
  },{passive:true});
  books.addEventListener('touchmove',e=>{
    if(!drag)return;
    if(e.touches.length!==1||!reading()){drag=null;return;}
    const t=e.touches[0],dy=drag.y-t.clientY;
    if(!drag.moved&&Math.abs(dy)<=Math.max(4,Math.abs(t.clientX-drag.x)))return;
    if(e.cancelable)e.preventDefault();
    drag.moved=true;
    drag.y=t.clientY;
    drag.top=Math.max(0,Math.min(drag.max,drag.top+dy));
    books.scrollTop=drag.top;
  },{passive:false});
  books.addEventListener('touchend',e=>{
    if(drag?.moved&&e.cancelable)e.preventDefault(); // no synthetic book tap
    drag=null;
  },{passive:false});
  books.addEventListener('touchcancel',()=>{drag=null;},{passive:true});
  // Keep the same column of paper for books, suggestions and results. The
  // finder clamps it to the visible viewport above the keyboard on every resize.
  return {active:()=>true,width:()=>390,height:()=>480,update,
    dismissKeyboard(){
      const editing=tappedWhileEditing||document.activeElement===input;
      tappedWhileEditing=false;
      if(editing)input.blur();
      return editing;
    }};
};
}
