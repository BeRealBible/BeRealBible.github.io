/* Transient overview of a printed spread. Coordinates always come from the
   main camera; this control has no scripture, pagination or bookmark model. */
(function(root){
  'use strict';
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const posKey='paper:v25:edge-map-position:1';
  const iconMode=()=>document.documentElement.dataset.columnNav==='icon';
  function mount(api){
    const {stage}=api;
    let card,grip,atlas,lens,prev,next,go,faces,press,fade,clock,flashTimer,at=null,drawn='',frame;
    try{
      const p=JSON.parse(localStorage.getItem(posKey));
      if(p&&[p.u,p.v].every(v=>Number.isFinite(v)&&v>=0&&v<=1))at=p;
    }catch{}
    const visible=()=>card&&!card.hidden;
    function wake(){
      clearTimeout(clock);fade?.cancel();fade=null;
    }
    function hide(){
      if(!visible())return;
      if(press?.kind==='pan')api.pan(press.x,press.y,true);
      press=null;card.hidden=true;wake();card.removeAttribute('data-moving');
      clearTimeout(flashTimer);prev.removeAttribute('data-flash');next.removeAttribute('data-flash');
    }
    function idle(){
      wake();
      if(!visible()||press)return;
      const own=fade=card.animate([{opacity:1},{opacity:1,offset:.5},{opacity:0}],{duration:2000,fill:'forwards'});
      own.startTime=performance.now();
      own.onfinish=()=>{if(fade===own)hide();};
      clock=setTimeout(()=>{if(fade===own)hide();},2050);
    }
    function flash(dir){
      const hit=dir>0?next:prev;
      clearTimeout(flashTimer);prev.removeAttribute('data-flash');next.removeAttribute('data-flash');
      hit.setAttribute('data-flash','');
      flashTimer=setTimeout(()=>hit.removeAttribute('data-flash'),380);
    }
    function bounds(){
      const r=api.frame(),left=r.left+9,top=r.top+8;
      return {left,top,w:Math.max(0,r.right-left-card.offsetWidth-9),h:Math.max(0,r.bottom-top-card.offsetHeight-8)};
    }
    function place(u,v){
      const b=bounds();
      card.style.left=(b.left+b.w*clamp(u,0,1))+'px';
      card.style.top=(b.top+b.h*clamp(v,0,1))+'px';
    }
    function locate(){
      if(!visible()||press)return;
      const r=api.area();
      card.style.width=Math.max(138,Math.min(220,r.w*.56,(r.h-68)*1.5))+'px';
      if(at)place(at.u,at.v);
      else {
        const b=bounds();
        place(1,(r.bottom-10-card.offsetHeight-b.top)/Math.max(1,b.h));
      }
    }
    function remember(){
      const b=bounds();
      at={u:clamp((parseFloat(card.style.left)-b.left)/Math.max(1,b.w),0,1),
          v:clamp((parseFloat(card.style.top)-b.top)/Math.max(1,b.h),0,1)};
      try{localStorage.setItem(posKey,JSON.stringify(at));}catch{}
    }
    function draw(){
      if(!visible())return;
      const p=api.pose(),r=api.area(),box=api.envelope();
      const w=atlas.clientWidth,h=atlas.clientHeight;
      if(!w||!h)return;
      const factor=Math.min(w/(box.right-box.left),h/box.bottom);
      const ox=(w-(box.right+box.left)*factor)/2,oy=(h-box.bottom*factor)/2;
      frame={ox,oy,factor};
      const key=p.spread+':'+(document.documentElement.dataset.readingTheme||'paper');
      faces.forEach((page,i)=>{
        Object.assign(page.style,{left:(ox+i*480*factor)+'px',top:oy+'px',width:480*factor+'px',height:704*factor+'px'});
        if(drawn!==key)api.paint(page,i);
      });
      drawn=key;
      const k=factor/p.scale;
      const l=clamp(ox+(r.left-p.x)*k,1,w-2),t=clamp(oy+(r.top-p.y)*k,1,h-2);
      const right=clamp(ox+(r.right-p.x)*k,l+1,w-1),bottom=clamp(oy+(r.bottom-p.y)*k,t+1,h-1);
      Object.assign(lens.style,{left:l+'px',top:t+'px',width:right-l+'px',height:bottom-t+'px'});
    }
    function update(){
      if(!visible())return;
      locate();draw();
      const p=api.pose();
      prev.disabled=!p.prev;next.disabled=!p.next;
      go.disabled=!p.label;go.textContent=p.label||'当前视野';
    }
    function show(){
      if(iconMode()||!api.ready())return;
      if(!card)create();
      card.hidden=false;update();idle();
    }
    function turn(dir){
      if(!api.ready()||(dir>0?next:prev).disabled)return;
      flash(dir);api.turn(dir);idle();
    }
    function down(e){
      if(e.button!==0)return;
      e.preventDefault();e.stopPropagation();
      if(press){press.cancel=true;return;}
      if(!e.isPrimary||!api.ready())return;
      wake();api.prepare();
      card.setPointerCapture(e.pointerId);
      const btn=e.target.closest('button'),inside=atlas.contains(e.target);
      const box=lens.getBoundingClientRect(),hit=e.clientX>=box.left-2&&e.clientX<=box.right+2&&e.clientY>=box.top-2&&e.clientY<=box.bottom+2;
      press={id:e.pointerId,startX:e.clientX,startY:e.clientY,btn,hit,inside,handle:grip.contains(e.target),
        left:parseFloat(card.style.left),top:parseFloat(card.style.top),time:performance.now(),...api.pose()};
    }
    function motion(e){
      const g=press;if(!g||e.pointerId!==g.id||g.cancel)return;
      const dx=e.clientX-g.startX,dy=e.clientY-g.startY;
      if(!g.kind&&Math.hypot(dx,dy)<(g.handle?4:7))return;
      if(!g.kind)g.kind=g.handle?'move':!g.inside?'cancel':g.hit?'pan':Math.abs(dx)>Math.abs(dy)*1.35?'turn':'cancel';
      if(g.kind==='move'){
        card.setAttribute('data-moving','');
        const b=bounds();place((g.left+dx-b.left)/Math.max(1,b.w),(g.top+dy-b.top)/Math.max(1,b.h));
      }else if(g.kind==='pan'){
        const k=g.scale/frame.factor;
        api.pan(g.x-dx*k,g.y-dy*k,false);draw();
      }else if(g.kind==='turn'){
        g.dir=Math.abs(dx)>Math.max(32,atlas.clientWidth*.18)&&Math.abs(dx)>1.35*Math.abs(dy)?(dx<0?1:-1):0;
      }
    }
    function click(btn){
      if(!btn||btn.disabled||!visible()||!api.ready())return;
      if(btn===prev||btn===next)turn(btn===next?1:-1);
      else if(btn===go)api.step();
    }
    function release(e,cancel){
      const g=press;if(!g||g.id!==e.pointerId)return;
      if(!cancel)motion(e);
      press=null;card.removeAttribute('data-moving');
      if(cancel||g.cancel){
        if(g.kind==='pan')api.pan(g.x,g.y,true);
        update();idle();return;
      }
      api.consume(e);
      if(g.kind==='move')remember();
      else if(g.kind==='pan'){const p=api.pose();api.pan(p.x,p.y,true);update();}
      else if(g.kind==='turn'&&g.dir)turn(g.dir);
      else if(!g.kind&&performance.now()-g.time<600){
        if(g.btn)click(g.btn);
        else if(g.inside&&!g.hit){
          const rect=atlas.getBoundingClientRect(),r=api.area(),k=g.scale/frame.factor;
          api.pan(r.left+r.w/2-(g.startX-rect.left-frame.ox)*k,r.top+r.h/2-(g.startY-rect.top-frame.oy)*k,true);
          update();
        }
      }
      idle();
    }
    function create(){
      card=document.createElement('div');card.id='edge-map';card.hidden=true;
      card.setAttribute('role','group');card.setAttribute('aria-label','纸页导航');
      card.innerHTML='<div id="edge-map-grip" title="拖动并记住小窗位置" aria-label="拖动小窗"></div>'+
        '<div id="edge-map-atlas"><canvas width="240" height="352"></canvas><canvas width="240" height="352"></canvas>'+
        '<div id="edge-map-lens" aria-label="拖动蓝框调整视野"><svg viewBox="0 0 22 22" aria-hidden="true">'+
        '<circle cx="11" cy="11" r="10" fill="#185ac3" stroke="#fff"/><path fill="none" stroke="#fff" stroke-linejoin="round" stroke-width="1.4" d="M4 11h14M11 4v14M7 8l-3 3 3 3m8-6 3 3-3 3M8 7l3-3 3 3M8 15l3 3 3-3"/></svg></div></div>'+
        '<div id="edge-map-actions"><button type="button" id="edge-map-prev" aria-label="上页，回右上">‹ 上页</button>'+
        '<button type="button" id="edge-map-step"></button><button type="button" id="edge-map-next" aria-label="下页，回左上">下页 ›</button></div>';
      stage.append(card);
      [grip,atlas,lens,prev,next,go]=['grip','atlas','lens','prev','next','step'].map(id=>card.querySelector('#edge-map-'+id));
      faces=atlas.querySelectorAll('canvas');
      card.addEventListener('pointerdown',down);
      card.addEventListener('pointermove',motion);
      card.addEventListener('pointerup',e=>release(e,false));
      for(const type of ['pointercancel','lostpointercapture'])card.addEventListener(type,e=>release(e,true));
      card.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault();},{passive:false});
      card.addEventListener('click',e=>{e.stopPropagation();if(!e.detail)click(e.target.closest('button'));});
      card.addEventListener('keydown',e=>{if(e.key==='Escape'){hide();e.stopPropagation();}});
      card.addEventListener('wheel',e=>{e.preventDefault();e.stopPropagation();},{passive:false});
      new MutationObserver(()=>{if(visible()&&!press)update();}).observe(document.documentElement,
        {attributes:true,attributeFilter:['data-reader-chrome','data-reading-theme']});
      new ResizeObserver(()=>{if(visible()&&!press)update();}).observe(stage);
      window.addEventListener('pointerdown',e=>{if(visible()&&!card.contains(e.target)&&!press)hide();},true);
      for(const k of ['pagehide','paper-reader-paused','paper-note-scope-changed','v25-column-nav-change','blur'])window.addEventListener(k,hide);
      document.addEventListener('visibilitychange',()=>{if(document.hidden)hide();});
    }
    function icon(button,id,bottom){
      const x=[7.8,17.4,30.6,40.2][id],y=bottom?14:4;
      const rows=[5,14,28,37].map(n=>'M'+n+' 9h5.5m-5.5 4h5.5m-5.5 4h5.5m-5.5 4h4').join('');
      button.classList.add('edge-tab');
      button.insertAdjacentHTML('afterbegin','<svg class="edge-book" viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.7" aria-hidden="true">'+
        '<path d="M2 5Q12 1.5 24 6Q35 1.5 46 5V27Q35 24 24 28Q13 24 2 27ZM24 6V28"/><path opacity=".6" d="'+rows+'"/>'+
        '<rect data-blue-frame="" x="'+(x-5)+'" y="'+y+'" width="10" height="13" rx="1.7" fill="#c1dcff" stroke="#165fcc" stroke-width="2.3"/>'+
        '<path d="M'+(x-2.4)+' '+(bottom?23:8)+'h4.8" stroke="#165fcc" stroke-width="2.3"/></svg>');
    }
    return {show,hide,draw,update,icon,iconMode,owns:e=>!!press||card?.contains(e.target)};
  }
  root.V25EdgeNavigation={mount};
})(window);
