/* Main-book directory turns (not floating readers or the desk's separate
   history volumes). Keep the endpoint faces sharp; the few intermediate
   impressions are small and drawn once. Storage belongs to reader.jump. */
((root,factory)=>{
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.V25PacketJump=api;
})(typeof window==='undefined'?globalThis:window,()=>{
  'use strict';
  const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
  const mix=(a,b,t)=>a+(b-a)*t;
  function camera(a,b,t,w,h){
    const scale=Math.exp(mix(Math.log(a.scale),Math.log(b.scale),t));
    return {scale,x:w/2-scale*mix((w/2-a.x)/a.scale,(w/2-b.x)/b.scale,t),
      y:h/2-scale*mix((h/2-a.y)/a.scale,(h/2-b.y)/b.scale,t)};
  }
  // A close-up should not rush two screenfuls in the same short beat as a
  // tiny framing correction. Measure camera travel, not screen pixels.
  function cameraTime(a,b,w,h,wideToPage){
    const middle=Math.sqrt(a.scale*b.scale);
    const pan=Math.hypot(((w/2-a.x)/a.scale-(w/2-b.x)/b.scale)*middle/w,
      ((h/2-a.y)/a.scale-(h/2-b.y)/b.scale)*middle/h);
    const travel=Math.min(1,Math.abs(Math.log2(b.scale/a.scale))+.8*pan);
    // With coincident poses all that remains is the canvas/vector handoff.
    return Math.round(160+travel*(wideToPage?760:440));
  }
  function create(stage,{pose,paint,paintLeaf=paint}){
    const win=stage.ownerDocument.defaultView,B=win.V25PaperBlock;
    const fixedTouch=stage.dataset?.paperPaint==='flat-touch'&&new URLSearchParams(win.location?.search||'').get('motion')!=='full';
    let stop=null,physical=null;
    // Touch: match cut between the two real reading positions. The ONLY moving
    // surface is a narrow fore-edge at the margin, not a book-sized screenshot,
    // transformed SVG or mask over the text. The directory still owns its
    // one commit (including selection/history) and can cancel before landing.
    function edgeJump(dir,onFinish,onCancel){
      const doc=stage.ownerDocument,m=win.matchMedia('(prefers-reduced-motion: reduce)');
      if(m.matches||doc.hidden){if(doc.hidden)onCancel();else onFinish();return;}
      const edge=doc.createElement('i');
      edge.className='v25-jump-edge';edge.setAttribute('aria-hidden','true');
      edge.dataset.side=dir>0?'right':'left';
      let animation=null,committed=false,ended=false;
      function unbindInput(){
        win.removeEventListener('pointerdown',input,true);
        win.removeEventListener('keydown',input,true);
      }
      function release(){
        if(ended)return;ended=true;if(stop===cancel)stop=null;
        unbindInput();doc.removeEventListener('visibilitychange',visibility);
        win.removeEventListener('pagehide',cancel);m.removeEventListener?.('change',skip);
        if(animation){animation.onfinish=null;animation.oncancel=null;animation.cancel();}
        edge.remove();
      }
      function cancel(){if(!ended){release();if(!committed)onCancel();}}
      function skip(){if(!ended){release();if(!committed){committed=true;onFinish();}}}
      function visibility(){if(doc.hidden)cancel();}
      function input(e){
        if(e.type==='keydown'?e.key!=='Escape':!stage.contains(e.target))return;
        e.preventDefault();e.stopImmediatePropagation();if(e.type==='keydown')cancel();else skip();
      }
      const tucked={transform:'translateX('+(dir*100)+'%)',opacity:0},lifted={transform:'translateX(0)',opacity:.86};
      function track(from,to,ms,done){
        if(animation){animation.onfinish=null;animation.oncancel=null;animation.cancel();}
        animation=edge.animate([from,to],{duration:ms,easing:'cubic-bezier(.25,.1,.25,1)',fill:'both'});
        animation.onfinish=done;animation.oncancel=cancel;
      }
      function land(){
        if(ended||committed)return;
        committed=true;unbindInput(); // the newly presented page is immediately interactive
        try{onFinish();}finally{
          if(!ended){try{track(lifted,tucked,220,release);}catch{release();}}
        }
      }
      stop=cancel;
      try{
        if(typeof edge.animate!=='function'){skip();return;}
        stage.appendChild(edge);
        win.addEventListener('keydown',input,true);win.addEventListener('pointerdown',input,{capture:true,passive:false});
        doc.addEventListener('visibilitychange',visibility);win.addEventListener('pagehide',cancel);
        m.addEventListener?.('change',skip);
        track(tucked,lifted,180,land);
      }catch{skip();}
    }
    function start({block,onFinish,onCancel,foreedge}){
      stop?.();const {from,to,direction:dir}=block;
      // An explicit directory selection is a block transition, even when
      // two chapter headings happen to share a spread (zero moving stock).
      // Other navigation continues to use its previously chosen presentation.
      if(foreedge){
        if(stage.ownerDocument.hidden){onCancel();return;}
        let committed=false,done=false,film;
        function commit(){if(!done&&!committed){committed=true;return onFinish();}}
        function cleanup(){if(done)return;done=true;if(stop===abort)stop=null;if(physical===film)physical=null;}
        function abort(){film?.cancel();if(!done){cleanup();if(!committed)onCancel();}}
        try{
          film=win.V25Opening?.playForeedge?.({...foreedge(),kind:'jump',stage,block,onCommit:commit,
            onCancel:()=>{if(done)return;cleanup();if(!committed)onCancel();},onDone:cleanup});
          if(film?.active&&!done){physical=film;stop=abort;return;}
        }catch{/* No partial imitation: an unsupported renderer goes straight to readable ink. */}
        if(!done){commit();cleanup();}return;
      }
      if(!dir){onFinish();return;}
      if(fixedTouch){
        edgeJump(dir,onFinish,onCancel);return;
      }
      const a=pose(),doc=stage.ownerDocument,view=doc.createElement('canvas'),textures=new Map(),book=stage.querySelector?.('#book');
      const {w,h}=a,wideScale=Math.min((w-16)/1040,(h-16)/775,1);
      const wide={scale:wideScale,x:w/2-480*wideScale,y:h/2-362*wideScale};
      const faces=dir>0?[from,to+1,from+1,to]:[to,from+1,from,to+1];
      const stockTurn=680+840*Math.sqrt(block.movingSheets/block.totalSheets);
      const pull=cameraTime(a,wide,w,h,false),land=pull+stockTurn;
      const touch=win.matchMedia('(pointer:coarse)').matches;
      // This canvas only depicts the distant book, never the reading zoom.
      // Spend the device pixels on live text instead of overdraw behind it.
      const dpr=Math.min((win.devicePixelRatio||1)*(win.visualViewport?.scale||1),touch?1.5:2.25,Math.sqrt((touch?620000:1600000)/(w*h)));
      view.width=Math.max(1,Math.floor(w*dpr));view.height=Math.max(1,Math.floor(h*dpr));
      view.className='v25-packet-view';view.setAttribute('aria-hidden','true');
      let c,frame,t=0,previous=null,next=0,committed=false,ended=false,lastCamera,settle;
      const motion=win.matchMedia('(prefers-reduced-motion: reduce)');
      // The source and then the destination already exist as printed SVG.
      // Give the real book a temporary visual camera, rasterised at the
      // *larger* endpoint scale. Only minify during camera travel. Never
      // update the reader's actual pose, bookmark, selection or chapter.
      const cameraView=book?B.readerCamera(book):null;
      function release(){
        if(ended)return;ended=true;if(stop===cancel)stop=null;
        cameraView?.release();
        win.cancelAnimationFrame(frame);view.remove();view.width=view.height=0;
        for(const image of textures.values())B.releaseTexture(image);textures.clear();
        motion.removeEventListener?.('change',skip);view.removeEventListener('contextlost',skip);
        doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('pagehide',cancel);
        win.removeEventListener('keydown',input,true);win.removeEventListener('pointerdown',input,true);
      }
      function cancel(){if(!ended){release();if(!committed)onCancel();}}
      function visibility(){if(doc.hidden)cancel();}
      function skip(){if(ended)return;release();if(!committed){committed=true;onFinish();}}
      function input(e){
        if(e.type==='keydown'?e.key!=='Escape':!stage.contains(e.target))return;
        e.preventDefault();e.stopImmediatePropagation();if(e.type==='keydown')cancel();else skip();
      }
      function image(c,i,x=0){c.drawImage(textures.get(i),x,0,B.W,B.H);}
      const pending=[...new Set(B.riffle(block,0).layers.flatMap(l=>[l.frontPage,l.backPage]))].filter(i=>!faces.includes(i));
      function prepare(i,detail){
        if(textures.has(i))return;
        // Only these few faces can ever occupy the moving wide shot. Sample
        // them at projected screen density, not the final reading zoom.
        const d=detail?Math.min(2,Math.max(1,wide.scale*dpr)):Math.max(.48,Math.min(1.25,wide.scale*dpr));
        textures.set(i,B.texture(doc,d,(c,d)=>(detail?paint:paintLeaf)(c,i,d)));
      }
      function draw(cam,p){
        const state=B.riffle(block,p);
        c.setTransform(view.width/w,0,0,view.height/h,0,0);c.fillStyle='#e8e1d4';c.fillRect(0,0,w,h);
        c.translate(cam.x,cam.y);c.scale(cam.scale,cam.scale);
        c.fillStyle='#654f3c';c.fillRect(-6,-5,972,716);
        image(c,faces[0]);image(c,faces[1],B.W);
        B.drawRiffle(c,block,state,(ctx,back,l,lo,hi)=>{
          const i=back?l.backPage:l.frontPage;prepare(i,false);B.strip(ctx,textures.get(i),lo,hi);
        },touch?4:8);
      }
      function step(now){
        if(ended)return;
        try{
          if(next<faces.length){
            const i=faces[next++];
            // Until the turn commits, only the two source pages can carry
            // live annotations. The destination in this distant shot can
            // use its own accurate, lightweight print, not reader typesetting.
            prepare(i,!touch||i===from||i===from+1);
          }else{
            if(previous!==null)t+=Math.min(48,Math.max(0,now-previous));previous=now;
            if(pending.length)prepare(pending.shift(),false);
            if(!view.isConnected)stage.appendChild(view);
            if(t>=land&&!committed){
              // Position the vector reader underneath the still-opaque wide
              // shot. Its actual final camera, not an estimated anchor, is
              // the endpoint. No later frame may write history or a bookmark.
              cameraView?.release();committed=true;onFinish();if(ended)return;lastCamera=pose();
              settle=cameraTime(wide,lastCamera,w,h,true);
            }
            if(committed&&t>=land+settle){release();return;}
            const cam=committed?camera(wide,lastCamera,ease((t-land)/settle),w,h):camera(a,wide,ease(t/pull),w,h);
            if(!book){draw(cam,ease((t-pull)/stockTurn));}
            else{
              const opacity=committed?Math.max(0,1-(t-land)/70):Math.max(0,Math.min(1,(t-pull+70)/70));
              // Never redraw / upscale the flat canvas as the destination
              // text grows to reading size. Keep the measured final reader
              // pose underneath and release the visual camera on every exit.
              cameraView.move(cam.x,cam.y,cam.scale,cam.scale,Math.max(wide.scale,committed?lastCamera.scale:a.scale));
              view.style.opacity=String(opacity);
              if(opacity>0)draw(cam,ease((t-pull)/stockTurn));
            }
          }
          frame=win.requestAnimationFrame(step);
        }catch{skip();}
      }
      stop=cancel;
      try{
        c=view.getContext('2d',{alpha:false});if(!c||w<=0||h<=0){skip();return;}
        motion.addEventListener?.('change',skip);view.addEventListener('contextlost',skip);
        doc.addEventListener('visibilitychange',visibility);win.addEventListener('pagehide',cancel);
        win.addEventListener('keydown',input,true);win.addEventListener('pointerdown',input,{capture:true,passive:false});
        frame=win.requestAnimationFrame(step);
      }catch{skip();}
    }
    return {start,cancel:()=>stop?.(),get activeForeedge(){return !!physical?.active;},reframe:p=>physical?.reframe(p),fixedTouch};
  }
  return {create};
});
