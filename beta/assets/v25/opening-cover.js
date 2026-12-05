/* One cold-start front board. Its grain and stamped lettering are baked once
   per document. The loading panel, touch canvas and hinged cover use the same
   bitmap (including the matte fallback); a late font/image cannot reskin it. */
(()=>{
  'use strict';
  const doc=document,win=window,face=doc.getElementById('v25-cold-cover');
  if(!face)return;
  const touch=()=>win.matchMedia('(pointer:coarse)').matches||/Android/i.test(navigator.userAgent);
  const CW=496,CH=720;
  let painted=false,skin,timer,pose;
  // The isolated test host can hand us the *actual* prepainted board.
  // Import pixels, not layout: initialRect still belongs to this reader.
  const bridge=win.__betaOpeningBoard;
  // A gesture belongs to the surface where its first finger landed.
  // Never let its second finger arrive as a fresh book pan after handoff.
  const fingers=new Set(),cap={capture:true,passive:false},events=['pointerdown','pointermove','pointerup','pointercancel'];
  function releaseTouches(){
    fingers.clear();for(const kind of events)win.removeEventListener(kind,drain,true);
    win.removeEventListener('blur',releaseTouches);win.removeEventListener('pagehide',releaseTouches);
  }
  function drain(e){
    if(e.pointerType!=='touch')return;
    if(e.type==='pointerdown'){
      if(e.isPrimary&&!fingers.has(e.pointerId)){releaseTouches();return;}
      fingers.add(e.pointerId);
    }
    if(!fingers.has(e.pointerId))return;
    if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();
    if(e.type==='pointerup'||e.type==='pointercancel'){
      fingers.delete(e.pointerId);if(!fingers.size)releaseTouches();
    }
  }
  function holdTouch(e){
    if(e.type!=='pointerdown'||e.pointerType!=='touch')return;
    if(!fingers.size){
      for(const kind of events)win.addEventListener(kind,drain,cap);
      win.addEventListener('blur',releaseTouches);win.addEventListener('pagehide',releaseTouches);
    }
    fingers.add(e.pointerId);if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();
  }
  function touchColdBoard(e){
    if(face.parentElement?.contains(e.target)&&doc.documentElement.dataset.ruleLayout!=='unavailable')holdTouch(e);
  }
  win.addEventListener('pointerdown',touchColdBoard,cap);
  function place(){
    const el=doc.getElementById('stage'),r=el?.getBoundingClientRect();
    const w=r?.width||win.innerWidth,h=r?.height||win.innerHeight,ox=r?.width?r.left:0,oy=r?.height?r.top:0;
    const g=Math.min(32,Math.max(12,Math.min(w,h)*.045)),m=Math.min(w<560?24:56,w*.15,h*.15);
    const z=touch()?Math.min((w-2*g)/1130,(h-2*g)/752,1):Math.min((w-2*m)/532,(h-2*m)/742,.88);
    const width=CW*Math.max(.01,z),height=CH*Math.max(.01,z);
    pose={x:ox+(w-width)/2,y:oy+(h-height)/2,width,height};
    Object.assign(face.style,{left:pose.x+'px',top:pose.y+'px',width:width+'px',height:height+'px'});
    return pose;
  }
  function bake(){
    if(painted)return face;
    clearTimeout(timer);const c=face.getContext('2d');if(!c)return null;
    painted=true;const w=face.width=CW,h=face.height=CH;
    const board=bridge?.take?.();
    if(board){
      try{
        if(board instanceof ImageData)c.putImageData(board,0,0);else c.drawImage(board,0,0,w,h);
        face.style.visibility='visible';bridge.shown();return face;
      }catch{}finally{board.close?.();}
    }
    c.save();c.beginPath();if(c.roundRect)c.roundRect(0,0,w,h,7);else c.rect(0,0,w,h);c.clip();
    c.fillStyle='#503a2b';c.fillRect(0,0,w,h);
    if(skin?.complete&&skin.naturalWidth)c.drawImage(skin,0,0,w,h);
    const g=c.createLinearGradient(0,0,w,h);
    g.addColorStop(0,'#8a684934');g.addColorStop(.55,'#48352835');g.addColorStop(1,'#21160dac');
    c.fillStyle=g;c.fillRect(0,0,w,h);c.fillStyle='#281b14a6';c.fillRect(w*.035,0,w*.012,h);
    c.strokeStyle='#39291e';c.lineWidth=2;c.strokeRect(0,0,w,h);
    c.strokeStyle='#c3a47844';c.lineWidth=1.4;c.strokeRect(w*.082,h*.05,w*.865,h*.90);
    c.fillStyle='#dfbd80';c.textAlign='center';c.font='600 53px PaperHeading,serif';c.fillText('圣 经',w*.52,h*.445);
    c.fillStyle='#cfb183';c.font='22px PaperSerif,serif';c.fillText('和 合 本',w*.52,h*.516);
    c.restore();face.style.visibility='visible';bridge?.shown();return face;
  }
  function initialRect(stage){const p=place(),r=stage.getBoundingClientRect();return {x:p.x-r.left,y:p.y-r.top,w:p.width,h:p.height};}
  // Shift the real *initial* board to the same screen rectangle, not just
  // a guessed fraction of the viewport. Different page-edge tab extents can
  // otherwise cause a jump even though the front artwork itself is identical.
  function correction(a,b){const sx=b.w/a.w,sy=b.h/a.h;return {sx,sy,x:b.x-a.x*sx,y:b.y-a.y*sy};}
  function handoff(){observer?.disconnect();state?.disconnect();win.removeEventListener('resize',place);win.removeEventListener('pointerdown',touchColdBoard,true);}
  function hinge(binding){
    const title=binding?.querySelector('.v25-binding-title');
    if(!title||!bake())return;
    const copy=doc.createElement('canvas');copy.className='v25-board-face';
    copy.width=CW;copy.height=CH;copy.setAttribute('aria-hidden','true');
    const c=copy.getContext('2d');if(!c)return;c.drawImage(face,0,0);
    title.dataset.sharedFace='';title.append(copy);return copy;
  }
  const observer=win.ResizeObserver&&new ResizeObserver(place);const stage=doc.getElementById('stage');
  if(stage)observer?.observe(stage);
  win.addEventListener('resize',place);place();
  const state=new MutationObserver(()=>{if(['ready','unavailable'].includes(doc.documentElement.dataset.ruleLayout))handoff()});
  state.observe(doc.documentElement,{attributes:true,attributeFilter:['data-rule-layout']});
  win.V25OpeningCover={face:bake,initialRect,correction,handoff,hinge,holdTouch};
  const grain=doc.getElementById('v25-binding-grain')?.href;
  if(bridge?.seeded)bake();
  else if(grain){skin=new Image();skin.onload=bake;skin.onerror=bake;skin.src=grain;
    // Decorative IO must never hold up reading. Once we choose matte the
    // same matte board is used all the way through the opening.
    timer=win.setTimeout(bake,240);if(skin.complete&&skin.naturalWidth)bake();
  }else bake();
})();
