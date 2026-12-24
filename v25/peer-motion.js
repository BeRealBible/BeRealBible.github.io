/* Same-level panels only. The live view owns focus, data and navigation.
   The other side of the seam is disposable ink: never a second controller. */
window.V25PeerMotion=(()=>{
  'use strict';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const edge=e=>e.pointerType==='touch'&&(e.clientX<24||e.clientX>innerWidth-24);
  const horizontal=(x,y)=>Math.abs(x)>1.3*Math.abs(y);
  const direction=(x,width)=>Math.abs(x)>=Math.min(72,width*.18)?-Math.sign(x):0;
  const shift=x=>'translate3d('+x+'px,0,0)';

  function snapshot(source){
    const node=source.cloneNode(true);
    return {node,top:source.scrollTop};
  }
  // A scrolling result pane moves as a unit. For a sticky material header
  // only the body underneath moves; pin the copy to that scrollport.
  function mount(live,view,body){
    const {node}=view,parent=live.parentElement,frame=document.createElement('div');
    const inset=body?live.offsetTop:0;
    frame.inert=true;frame.setAttribute('aria-hidden','true');frame.dataset.peerCopy='';
    Object.assign(frame.style,{position:'absolute',pointerEvents:'none',overflow:'hidden',
      left:live.offsetLeft+'px',top:(live.offsetTop+parent.scrollTop)+'px',width:live.offsetWidth+'px',
      height:(body?parent.clientHeight-inset:live.offsetHeight)+'px'});
    node.querySelectorAll('[hidden],dialog').forEach(n=>n.remove());
    node.removeAttribute('data-peer-motion');node.removeAttribute('hidden');
    node.style.removeProperty('transform');
    for(const n of [node,...node.querySelectorAll('[id]')]){
      if(n.id.startsWith('vf-'))n.classList.add(n.id);
      n.removeAttribute('id');
    }
    if(!body)Object.assign(node.style,{height:'100%',overflow:'hidden'});
    frame.append(node);parent.append(frame);
    view.layout?.(node);
    const scroller=body?frame:node;
    if(view.ratio!=null)scroller.scrollTop=view.ratio*(scroller.scrollHeight-scroller.clientHeight);
    else if(view.top!=null)scroller.scrollTop=view.top;
    return frame;
  }
  function bind({host,surface,index,count,accept,preview,choose,signal,sticky=false}){
    let drag,motion,ignore=false,changing=false;
    const valid=i=>i>=0&&i<count();
    function clear(){
      if(!motion)return;
      const {live,copy,animations}=motion;
      motion=null;
      animations?.forEach(a=>a.cancel());
      copy?.remove();delete live.dataset.peerMotion;live.style.removeProperty('transform');
    }
    function cancel(){
      if(changing)return;
      drag=null;clear();
    }
    function settle(live,x,copy,side,stride){
      const duration=Math.round(115+145*Math.min(1,Math.abs(x)/stride));
      const animate=(node,start,end)=>node.animate([{transform:shift(start)},{transform:shift(end)}],
        {duration,easing:'cubic-bezier(.2,.72,.24,1)',fill:'both'});
      live.dataset.peerMotion='settle';
      const animations=[animate(live,x,0)];
      if(copy)animations.push(animate(copy,x+side*stride,side*stride));
      motion={live,copy,side,animations};
      animations[0].onfinish=()=>{if(motion?.animations===animations)clear();};
    }
    function position(){
      return motion?new DOMMatrixReadOnly(getComputedStyle(motion.live).transform).m41:0;
    }
    function go(to,swiped=false){
      const from=index(),dir=Math.sign(to-from),live=surface();
      if(!dir||!valid(to))return;
      const visible=!reduced.matches&&live?.offsetWidth&&live.animate;
      const stride=visible?live.offsetWidth+12:0;
      // If the reader turns back mid-settle, pick up the moving seam.
      const x=visible&&motion?.side===dir?position():0;
      const old=visible?snapshot(live):null;
      if(old&&sticky)old.top=live.parentElement.scrollTop;
      cancel();
      changing=true;
      try{choose(to,swiped);}finally{changing=false;}
      const next=surface();
      if(!old||!next?.offsetWidth||index()!==to)return;
      settle(next,x+dir*stride,mount(next,old,sticky),-dir,stride);
    }
    function paint(p){
      const {live,stride}=p;
      const delta=Math.max(-stride,Math.min(stride,p.offset+p.dx)),side=-Math.sign(delta);
      const available=side&&valid(p.from+side);
      const x=available?delta:delta*.16;
      if(!motion||motion.side!==side){
        clear();
        live.dataset.peerMotion='drag';
        const copy=available?mount(live,preview(p.from+side),sticky):null;
        motion={live,copy,side};
      }
      live.style.transform=shift(x);
      if(motion.copy)motion.copy.style.transform=shift(x+side*stride);
    }
    function move(e){
      const p=drag;if(!p||p.id!==e.pointerId)return;
      p.dx=(e.clientX-p.x)/p.scale;
      const dy=(e.clientY-p.y)/p.scale;
      if(!p.locked){
        if(Math.hypot(p.dx,dy)<9)return;
        const selection=getSelection();
        if(!horizontal(p.dx,dy)||e.timeStamp-p.time>420||
            !selection?.isCollapsed&&host.contains(selection?.anchorNode)){drag=null;return;}
        ignore=p.locked=true;
        if(e.type==='pointermove')host.setPointerCapture(e.pointerId);
        p.offset=position();
        clear();
      }
      if(!reduced.matches)paint(p);
    }
    function finish(e,abort=false){
      const p=drag;if(!p||p.id!==e.pointerId)return;
      if(!abort&&p.locked)move(e);
      drag=null;
      if(!p.locked)return;
      const dir=abort?0:direction(p.dx,p.width);
      if(dir&&(!motion||motion.side===dir)&&valid(p.from+dir)&&index()===p.from&&surface()===p.live){
        go(p.from+dir,true);
      }else if(motion){
        const {live,copy,side}=motion;
        settle(live,position(),copy,side,p.stride);
      }
    }
    const options={signal,passive:true};
    document.addEventListener('pointerdown',e=>{
      ignore=false;
      if(drag&&drag.id!==e.pointerId)finish({pointerId:drag.id},true);
    },{...options,capture:true});
    host.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.pointerType==='mouse'||e.button!==0||edge(e)||!accept(e.target))return;
      const live=surface(),width=live?.offsetWidth;
      if(!width)return;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp,from:index(),
        live,width,stride:width+12,scale:live.getBoundingClientRect().width/width};
    },options);
    host.addEventListener('pointermove',move,options);
    host.addEventListener('pointerup',e=>finish(e),options);
    host.addEventListener('pointercancel',e=>finish(e,true),options);
    host.addEventListener('lostpointercapture',e=>{if(e.target===host)finish(e,true);},options);
    host.addEventListener('touchmove',e=>{
      if(drag?.locked&&e.touches.length===1&&e.cancelable)e.preventDefault();
    },{passive:false,signal});
    host.addEventListener('click',e=>{
      if(!ignore||!e.detail)return;
      ignore=false;e.preventDefault();e.stopImmediatePropagation();
    },{capture:true,signal});
    for(const name of ['resize','blur','pagehide','paper-note-scope-changed'])window.addEventListener(name,cancel,options);
    reduced.addEventListener('change',cancel,options);
    signal?.addEventListener('abort',cancel,{once:true});
    return {go,cancel};
  }
  return {bind,edge,horizontal,direction};
})();
