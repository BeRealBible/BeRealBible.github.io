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
  // Bound-book directory renderer, isolated from the cold opening scene.
  const createBound=(()=>{
  'use strict';
  const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
  const mix=(a,b,t)=>a+(b-a)*t;
  function camera(a,b,t,w,h){
    const scale=Math.exp(mix(Math.log(a.scale),Math.log(b.scale),t));
    return {scale,x:w/2-scale*mix((w/2-a.x)/a.scale,(w/2-b.x)/b.scale,t),
      y:h/2-scale*mix((h/2-a.y)/a.scale,(h/2-b.y)/b.scale,t)};
  }
  // Airborne leaves are already scaled down to an impression. Project their
  // real print slots through the bundled motion glyph atlas. Avoid measuring
  // and typesetting thousands of tiny characters a second time. The four
  // endpoint pages use the full painter when magnified or annotated.
  function impression(win,canvas,i,ratio,p){
    const atlas=win.V25MotionAtlas,layout=p?.print||p?.line11;
    if(!atlas?.paint||!layout||p[0]!==i||win.V25PrintFonts?.family)return false;
    const themeId=win.document.documentElement.dataset.readingTheme;
    let theme;
    if(themeId){
      const css=win.getComputedStyle(win.document.documentElement);
      const rgb=key=>css.getPropertyValue(key).trim().match(/^#([0-9a-f]{6})$/i)?.[1].match(/../g).map(v=>parseInt(v,16));
      theme={id:themeId,paper:rgb('--read-bg'),ink:rgb('--read-ink')};
      if(!theme.paper||!theme.ink)return false;
    }
    const s=Math.min(480/p[1],704/p[2])*ratio,x=(480*ratio-s*p[1])/2,y=(704*ratio-s*p[2])/2;
    const c=canvas.getContext('2d'),empty=new Map();
    const v={words:layout.words.map((w,index)=>({index,box:w.box,text:w.text,weight:w.bold?600:400,hideHatch:w.hideHatch})),
      pre:layout.pre||empty,post:layout.post||empty};
    // paint() also resumes a suspended atlas after reduced motion is turned
    // off. Keep exceptional glyphs in their real slots, including rare CJK.
    function localGlyph(z){
      const [left,top,w,h]=z.box;
      c.save();c.fillStyle=theme?'#'+theme.ink.map(v=>v.toString(16).padStart(2,'0')).join(''):'#29251f';
      c.font=(z.weight===600?'600 ':'')+Math.max(1,h*s)+'px "PaperGlyph2CE0A","PaperGlyph233B4","PaperGlyph2E64B","PaperSerif","PaperRares",serif';
      c.textBaseline='middle';c.fillText(z.text,x+s*left,y+s*(top+h/2),s*w);c.restore();
    }
    return atlas.paint(c,v,i,s,x,y,localGlyph,theme);
  }
  function create(stage,{pose,paint,paintLeaf=paint,firstSpread=0,markFace}){
    const win=stage.ownerDocument.defaultView,B=win.V25PaperBlock;
    let stop=null,landImmediately=null;
    // Once the stock lands, move the mounted vector ink and its own leather
    // together. Don't stretch the bitmap of the turn across the reading shot.
    // Nothing here writes the bookmark: complete() alone owns the final pose.
    function focusFrom(a,b){
      const doc=stage.ownerDocument,book=doc.getElementById('book'),{w,h}=b;
      const media=win.matchMedia('(prefers-reduced-motion: reduce)');
      if(a.board?.whole||media.matches||!book?.animate||w<=0||h<=0)return;
      const k=Math.sqrt(a.scale*b.scale),dx=((w/2-a.x)/a.scale-(w/2-b.x)/b.scale)*k,
        dy=((h/2-a.y)/a.scale-(h/2-b.y)/b.scale)*k,stops=Math.abs(Math.log2(a.scale/b.scale));
      if(Math.hypot(dx,dy)+stops*Math.max(w,h)<1)return;
      // A short reframe gets the rhythm of a column change; roughly one
      // screen of travel gets the opening's 1130ms. Ease longer camera moves.
      const ms=Math.round(Math.min(1680,830+300*Math.hypot(dx/w,dy/h,stops)));
      const stageBox=stage.getBoundingClientRect(),caseNode=doc.getElementById('reference-cover'),
        parts=caseNode?.parentNode===book.parentNode?[book,caseNode]:[book],tracks=[];
      function done(){
        for(const track of tracks){track.onfinish=null;track.cancel();}
        media.removeEventListener?.('change',done);win.removeEventListener('pagehide',done);
        doc.removeEventListener('visibilitychange',visibility);
        win.removeEventListener('pointerdown',input,true);win.removeEventListener('keydown',input,true);
        if(stop===done){stop=null;landImmediately=null;}
      }
      function visibility(){if(doc.hidden)done();}
      function input(e){if(e.type==='keydown'?e.key==='Escape':stage.contains(e.target))done();}
      try{
        for(const el of parts){
          const box=el.getBoundingClientRect(),bx=box.left-stageBox.left,by=box.top-stageBox.top;
          const rest=win.getComputedStyle(el).transform,prefix=rest==='none'?'':rest+' ';
          const keys=Array.from({length:25},(_,i)=>{
            const t=i/24,c=camera(a,b,ease(t),w,h),r=c.scale/b.scale;
            const tx=(c.x-b.x+(r-1)*(bx-b.x))/b.scale,ty=(c.y-b.y+(r-1)*(by-b.y))/b.scale;
            return {offset:t,transform:prefix+'translate('+tx+'px,'+ty+'px) scale('+r+')'};
          });
          const anim=el.animate(keys,{duration:ms,fill:'both',easing:'linear'});
          anim.id='v25-directory-focus';tracks.push(anim);
        }
        tracks[0].onfinish=done;stop=landImmediately=done;
        media.addEventListener?.('change',done);win.addEventListener('pagehide',done);
        doc.addEventListener('visibilitychange',visibility);
        win.addEventListener('pointerdown',input,true);win.addEventListener('keydown',input,true);
      }catch{done();} // Old WebViews still land on their real, committed verse.
    }
    function start({block,onFinish,onCancel,cutPages}){
      stop?.();const {from,to,direction:dir}=block;
      if(!dir){onFinish();return;}
      const a=pose(),doc=stage.ownerDocument,view=doc.createElement('canvas'),textures=new Map();
      // A directory turn transfers real packets between the open boards. The
      // cold opening and the navigation policy remain the production reader's.
      const {w,h}=a,E=win.PaperEdgeIndex,D=win.BIBLE_DATA,depth=stage.dataset.edgeProfile==='slim'?.7:1;
      const touch=win.matchMedia('(pointer:coarse)').matches||w<600;
      const registered=spread=>E.layout(D.books,D.pages.length,spread,depth,firstSpread),layoutAt=spread=>registered(spread).bounds;
      const initial=registered(from),final=registered(to);
      const first=initial.bounds,last=final.bounds,board=a.board;
      const layers=B.riffle(block,0).layers,home=dir>0?'right':'left',away=dir>0?'left':'right';
      // Each sample is the location of the inner reading surface in the SAME
      // physical case. Its gutter can slide as stock transfers; the case cannot.
      const leftOf=b=>b.leftExtent+7+(board.width-974-b.leftExtent-b.rightExtent)/2;
      const samples=board?Array.from({length:33},(_,i)=>leftOf(layoutAt(mix(from,to,i/32)))):null;
      const datum=b=>(b.leftExtent-b.rightExtent)*.5;
      const startDatum=datum(first),endDatum=datum(last);
      function spine(p){
        if(!samples)return mix(startDatum,endDatum,p);
        const k=Math.min(32,Math.max(0,32*p)),i=Math.min(31,Math.floor(k));
        return startDatum+(mix(samples[i],samples[i+1],k-i)-samples[0]);
      }
      // Coordinates in one binding, independent of the (moving) fold.
      // Extrema with no printed notch use the actual start/end margins;
      // their small real displacement is a single traverse, never a bounce.
      const firstArrival=Math.min(...layers.map(l=>l.arrival)),lastDeparture=Math.max(...layers.map(l=>l.departure));
      // The empty-edge surplus is a small real difference between two
      // openings. Finish the receiving adjustment BEFORE anything lands,
      // and don't adjust the source until its last transfer has departed.
      // Thus an arriving or an about-to-depart carrier never recoils.
      const bedPhase=(side,p)=>side===home?ease((p-lastDeparture)/(1-lastDeparture)):ease(p/firstArrival);
      const outerL=p=>mix(startDatum-first.leftExtent,endDatum-last.leftExtent,bedPhase('left',p));
      const outerR=p=>mix(startDatum+960+first.rightExtent,endDatum+960+last.rightExtent,bedPhase('right',p));
      const contacts=new Map();
      for(const [i,end,offset] of [[initial,'start',startDatum],[final,'end',endDatum]])
        for(const item of i.groups){
          const key=item.side+':'+item.groupIndex,r=contacts.get(key)||{};r[end]=offset+item.x;contacts.set(key,r);
        }
      function cutAnchor(side,group,p){
        const r=contacts.get(side+':'+group);
        return mix(r.start??r.end,r.end??r.start,bedPhase(side,p));
      }
      const gutter=12,testWidth=b=>960+b.leftExtent+b.rightExtent;
      const frameScale=Math.min(a.scale,(w-gutter*2)/Math.max(testWidth(first),testWidth(last)),(h-gutter*2)/744);
      const needsRoom=touch&&(a.x-first.leftExtent*a.scale<gutter||a.x+(960+first.rightExtent)*a.scale>w-gutter||
        a.x-last.leftExtent*a.scale<gutter||a.x+(960+last.rightExtent)*a.scale>w-gutter);
      const shot=spread=>{
        if(board){
          const k=Math.max(0,Math.min(32,32*(spread-from)/(to-from))),i=Math.min(31,Math.floor(k));
          return {...a,x:board.ox+mix(samples[i],samples[i+1],k-i)*a.scale};
        }
        if(!needsRoom)return a;
        const offset=(spread-from)/(to-from),l=mix(first.leftExtent,last.leftExtent,offset),r=mix(first.rightExtent,last.rightExtent,offset);
        return {x:w/2-(960+r-l)*frameScale/2,y:h/2-352*frameScale,scale:frameScale};
      };
      const shell=doc.createElement('div'),world=doc.createElement('div');
      shell.className='v25-cut-shot';shell.setAttribute('aria-hidden','true');shell.inert=true;
      shell.style.cssText='position:absolute;inset:0;z-index:29;overflow:hidden;pointer-events:none;background:inherit';
      world.className='v25-cut-world';world.style.cssText='position:absolute;left:0;top:0;width:960px;height:704px;transform-origin:0 0;pointer-events:none;will-change:transform';
      shell.append(world,view);
      function clipToCase(b){
        // Geometry lives inside the lip, on the desk side of the perimeter.
        // In particular a tilted paper corner may not repaint black leather.
        const lip=4*b.scale,L=b.ox+lip,T=b.oy+lip,R=b.ox+b.width*b.scale-lip,H=b.oy+(b.bottom-b.top)*b.scale-lip;
        shell.style.clipPath='inset('+T+'px '+(w-R)+'px '+(h-H)+'px '+L+'px round '+(3*b.scale)+'px)';
      }
      if(board)clipToCase(board);
      else{
        // The travelling case encloses the entire book, including the index.
        // It must not become a frame between the printed faces and their cuts.
        const binding=doc.createElement('div');binding.className='v25-cut-binding';world.append(binding);
      }
      // Use the actual edge-index controller/markup. Left and right refer to
      // different split points while sheets are airborne; one global "current
      // spread" would duplicate those sheets (and their printed index).
      const holders={},models={},lastSheets={},bedBounds={},feet={},shoulders={},compound={};
      const cutsByLayer=new Map();
      const stamps=new Map();
      // These are portions of one photographed group. If the turning range cuts
      // through e.g. 来/雅, never print the entire name on BOTH flying packets.
      function stamp(group,ids,side){
        const key=[group.index,side,ids.join(',')].join(':');
        if(stamps.has(key))return stamps.get(key);
        const w=E.constants.GROUP_WIDTH,h=E.constants.GROUP_HEIGHT,k=3;
        const n=doc.createElement('canvas');n.width=w*k;n.height=h*k;
        n.dataset.carrierGroup=group.index;n.dataset.carrierMembers=ids.join(',');
        const ctx=n.getContext('2d');ctx.scale(k,k);ctx.save();
        if(side==='right'){ctx.translate(w,0);ctx.scale(-1,1);}
        ctx.beginPath();ctx.moveTo(0,0);ctx.bezierCurveTo(w*.58,0,w,h*.22,w,h/2);
        ctx.bezierCurveTo(w,h*.78,w*.58,h,0,h);ctx.closePath();ctx.fillStyle=group.nt?'#933932':'#322b29';ctx.fill();ctx.restore();ctx.clip();
        const temp=doc.createElement('button'),face=temp.appendChild(doc.createElement('span'));
        E.paintFace(temp,{groupIndex:group.index,bookIndices:ids,label:ids.length===group.members.length?group.label:ids.map(i=>D.books[i].short).join('')});
        const parts=[...face.children],cx=w/2+(side==='right'?1.5:-1.5),left=side==='left';
        ctx.fillStyle='#ffedbd';ctx.textAlign='center';ctx.textBaseline='middle';
        const rule=(x,y)=>{ctx.fillStyle='#d9b978';ctx.fillRect(x,y-.4,w-x,.8);ctx.fillStyle='#ffedbd';};
        const paint=(t,x,y,size,max)=>{ctx.font='600 '+size+'px "Songti SC","STSong","SimSun","Noto Serif SC",serif';ctx.fillText(t,x,y,max);};
        if(face.dataset.face==='shared'){
          const vals=parts.map(s=>s.textContent);paint(vals[0],left?4.2:5.4,h/2,left?7.3:8,7);
          paint(vals[1],left?10.9:12.4,left?12:11,left?7:7.6,7);paint(vals[2],left?10.9:12.4,left?24:25,left?7:7.6,7);
          rule(w*(left?.51:.59),h/2);
        }else if(face.dataset.face==='john-jude'||face.dataset.face==='stack'){
          const weights=parts.map(s=>s.dataset.part==='letters'?2:1),sum=weights.reduce((a,b)=>a+b,0);let y=4;
          parts.forEach((s,i)=>{
            const n=weights[i]/sum*(h-8),sz=s.dataset.part==='letters'?7.5:parts.length>=3?8:9,lines=s.textContent.split('\n');
            if(i)rule(0,y);
            lines.forEach((line,j)=>paint(line,cx,y+n/2+(j-(lines.length-1)/2)*sz,sz,w-3));
            y+=n;
          });
        }else{
          const chars=face.textContent.split('\n'),size=10.5;
          chars.forEach((t,i)=>paint(t,cx,h/2+(i-(chars.length-1)*.5)*size,size,w-3));
        }
        stamps.set(key,n);return n;
      }
      for(const l of layers){
        const u=dir>0?(l.frontPage-1)/2:l.frontPage/2,v=dir>0?l.backPage/2:(l.backPage-1)/2;
        const low=Math.min(u,v),hi=Math.max(u,v);
        const marks=[];
        function contact(side,t,after){
          const st=B.riffle(block,Math.max(0,Math.min(1,t+(after?1:-1)*1e-7)));
          const lay=registered(firstSpread+2*(side==='left'?st.leftSheets:block.totalSheets-st.rightSheets));
          return lay.groups.filter(x=>x.side===side);
        }
        // First/last groups seldom leave or land at global progress 0/1.
        // Read the actual ink position right at EACH group's hand-off, not
        // the old/new scene's coordinates. This includes legitimate changes
        // of the empty-edge margin and the partial names on a compound cut.
        const take=contact(home,l.departure,false),put=contact(away,l.arrival,true);
        for(const source of take){
          const ids=source.bookIndices.filter(i=>{const n=E.carrierSheet(D.books[i]);return n>low&&n<=hi;});
          if(!ids.length)continue;
          const dest=put.find(x=>x.groupIndex===source.groupIndex);
          if(!dest)continue;
          const group=E.GROUPS[source.groupIndex],w=source.width;
          marks.push({x0:cutAnchor(home,source.groupIndex,l.departure),x1:cutAnchor(away,source.groupIndex,l.arrival),y:source.y,w,h:source.height,
            home:stamp(group,ids,home),away:stamp(group,ids,away)});
        }
        if(marks.length)cutsByLayer.set(l.index,{marks,
          low0:Math.min(...marks.map(m=>m.x0)),low1:Math.min(...marks.map(m=>m.x1)),
          high0:Math.max(...marks.map(m=>m.x0+m.w)),high1:Math.max(...marks.map(m=>m.x1+m.w))});
      }
      function movingCut(g,l,axis){
        const cut=cutsByLayer.get(l.index);if(!cut)return;
        const q=(1-g.c)*.5,lo=mix(cut.low0,cut.low1,q),hi=mix(cut.high0,cut.high1,q),mid=(lo+hi)*.5;
        // The face-on imprint has the SAME coordinates/width as the mounted
        // cut at each end. Foreshorten this physical strip only while airborne.
        // Interpolate by angle rather than linear time (zero speed at contact).
        const k=Math.abs(g.c)+(1-Math.abs(g.c))*Math.min(1,l.depth/(hi-lo));
        const x=v=>mid-axis+(v-mid)*k,X=x(lo),Z=x(hi);
        const side=dir*g.c>=0?1:-1,attach=side>0?Math.min(g.front[1][0],g.back[1][0]):Math.max(g.front[1][0],g.back[1][0]);
        const edgeA=g.front[1],edgeB=g.back[1],Y=(edgeA[1]+edgeB[1])*.5;
        const outer=side>0?Math.max(attach,Z):Math.min(attach,X);
        if(outer===attach)return; // Hidden behind the opaque printed face.
        c.save();c.beginPath();c.rect(Math.min(outer,attach),Y,Math.abs(outer-attach),B.H);c.clip();
        // A lifted index is a continuation of the sheet, not a bevel.
        const grad=c.createLinearGradient(attach,0,outer,0);grad.addColorStop(0,'#fbf7ec');grad.addColorStop(.92,'#f5ecd9');grad.addColorStop(1,'#dfd2b9');
        c.fillStyle=grad;c.fillRect(Math.min(attach,outer),Y,Math.abs(outer-attach),B.H);
        for(const m of cut.marks){
          const width=m.w*k;if(width*view.width/w*a.scale<.25)continue;
          c.drawImage(q<.5?m.home:m.away,x(mix(m.x0,m.x1,q)),Y+m.y,width,m.h);
        }
        c.restore();
      }
      // Both piles visit the same discrete layer boundaries in order, just
      // at different times. Share their layouts; don't rebuild the book in draw().
      const bedLayouts=new Map([[from,initial],[to,final]]);
      let boundary=from;
      for(const l of layers){
        boundary+=2*dir*l.sheets;
        if(!bedLayouts.has(boundary))bedLayouts.set(boundary,registered(boundary));
      }
      for(const side of ['left','right']){
        const shoulder=shoulders[side]=doc.createElement('div');shoulder.className='v25-bed-shoulder';
        shoulder.style.cssText='position:absolute;top:0;height:704px;pointer-events:none;background:repeating-linear-gradient(90deg,#ad947621 0 .7px,transparent .8px 3px),linear-gradient(90deg,#e4d8c1,#f2e9d7);';
        world.append(shoulder);
        const foot=feet[side]=doc.createElement('div');
        foot.className='paper-edge-host d-foot';foot.style.left=(side==='left'?0:480)+'px';world.append(foot);
        foot.innerHTML=win.PaperEdges.boundFoot(side,win.PaperEdges.MAX_DEPTH);
        const holder=holders[side]=doc.createElement('div');holder.className='v25-cut-bed';holder.dataset.side=side;world.append(holder);
        const model=models[side]=E.create(holder,{books:D.books,pageCount:D.pages.length,depthScale:depth,splitLeaves:true,firstSpread,bedSide:side,bedLayouts});
        compound[side]=[...model.element.querySelectorAll('.edge-index__group[data-side="'+side+'"]')].filter(b=>E.GROUPS[+b.dataset.group].members.length>1);
        model.element.querySelector('.edge-index__leaf[data-side="'+(side==='left'?'right':'left')+'"]').style.display='none';
      }
      const binding=world.querySelector('.v25-cut-binding');
      function updateBeds(state,p,axis){
        // Only the two feet and the leather use these dimensions. Setting
        // inherited variables on world restyled every glyph on both indexes.
        const L=(axis-outerL(p))+'px',R=(outerR(p)-960-axis)+'px';
        if(binding){
          binding.style.setProperty('--edge-left-extent',L);
          binding.style.setProperty('--edge-right-extent',R);
        }
        feet.left.style.setProperty('--edge-left-extent',L);
        feet.right.style.setProperty('--edge-right-extent',R);
        for(const side of ['left','right']){
          const sheets=state[side+'Sheets'];
          if(lastSheets[side]!==sheets){
            lastSheets[side]=sheets;holders[side].style.display=sheets?'':'none';
            win.PaperEdges.boundFoot(side,sheets*block.sheetDepth,feet[side].firstElementChild);
            bedBounds[side]=models[side].update({spread:firstSpread+2*(side==='left'?sheets:block.totalSheets-sheets),turning:true});
          }
          // A stationary leaf is fixed to its own pile, NOT to the approximate
          // spine of the flying surfaces. Move the paper band and ink together.
          const bb=bedBounds[side],dx=(side==='left'?outerL(p)+bb.leftExtent:outerR(p)-960-bb.rightExtent)-axis;
          holders[side].style.transform='translateX('+dx+'px)';
          // The still-visible half of a shared cut must not jump to the next
          // member's different calibrated X as other members change hands.
          for(const b of compound[side]){
            const item=b._edgeItem;if(!item)continue;
            const d=cutAnchor(side,item.groupIndex,p)-(axis+dx+item.x),v=Math.abs(d)<.002?'':'translateX('+d.toFixed(3)+'px)';
            if(b._carrierTransform!==v){b.style.transform=v;b._carrierTransform=v;}
          }
          // The exposed top of the bed does not float free of its thumb cut.
          // Fill only the uncovered inner shoulder; the moving page occludes
          // this unprinted material naturally. No extra ink or paper carriers.
          const span=side==='left'?Math.max(0,-dx):Math.max(0,dx);
          shoulders[side].style.left=(side==='left'?-span:960)+'px';
          shoulders[side].style.width=span+'px';shoulders[side].style.display=!sheets||span<.01?'none':'';
        }
      }
      const faces=dir>0?[from,to+1,from+1,to]:[to,from+1,from,to+1];
      const stockTurn=350+460*Math.sqrt(block.movingSheets/block.totalSheets);
      // Keep the original pullback duration, whether CSS or canvas owns it.
      const pullMs=170;
      let zoomOut=null;
      // Pull the actual print out to book scale on the compositor while the
      // moving stock is prepared. It stays selectable vector ink at rest.
      const book=doc.getElementById('book'),wideStart=shot(from);
      if(!board&&needsRoom&&book?.animate&&book.style.zoom&&book.style.transform==='none'){
        const dx=(wideStart.x-a.x)/a.scale,dy=(wideStart.y-a.y)/a.scale;
        try{
          zoomOut=book.animate([{transform:'none'},
            {transform:'translate('+dx+'px,'+dy+'px) scale('+wideStart.scale/a.scale+')'}],
            {duration:pullMs,easing:'cubic-bezier(.445,.05,.55,.95)',fill:'both'});
          zoomOut.id='v25-directory-pull';
        }catch{zoomOut?.cancel();zoomOut=null;}
      }
      const pull=!zoomOut&&!board&&needsRoom?pullMs:0,land=pull+stockTurn,
        dpr=board?Math.min(win.devicePixelRatio||1,2,Math.max(1,Math.sqrt(5000000/(w*h)))):Math.min(win.devicePixelRatio||1,2,Math.sqrt(900000/(w*h)));
      // After live pullback the spine only travels horizontally. A portrait
      // device need not clear/composite a screen of empty desk every frame.
      // Account for the full arc rise and either bound face's depth offset.
      const bleed=.14*B.W+.85*block.movingDepth+4;
      const bandTop=zoomOut?Math.max(0,Math.floor(wideStart.y-bleed*frameScale)):0;
      const bottom=zoomOut?Math.min(h,Math.ceil(wideStart.y+(B.H+bleed)*frameScale)):h;
      const bandHeight=bottom-bandTop;
      view.width=Math.max(1,Math.floor(w*dpr));view.height=Math.max(1,Math.floor(bandHeight*dpr));
      if(bandHeight<h)Object.assign(view.style,{top:bandTop+'px',bottom:'auto',height:bandHeight+'px'});
      view.className='v25-packet-view';view.setAttribute('aria-hidden','true');
      let c,frame,t=0,previous=null,next=0,committed=false,ended=false;
      const motion=win.matchMedia('(prefers-reduced-motion: reduce)');
      function release(){
        if(ended)return;ended=true;if(stop===cancel){stop=null;landImmediately=null;}
        zoomOut?.cancel();cutPages=null;
        win.cancelAnimationFrame(frame);if(board)stage.classList.remove('v25-fixed-turn');shell.remove();for(const m of Object.values(models))m.destroy();view.remove();view.width=view.height=0;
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
      const pending=[...new Set(layers.flatMap(l=>[l.frontPage,l.backPage]))].filter(i=>!faces.includes(i));
      function prepare(i,detail){
        if(textures.has(i))return;
        const zoom=zoomOut?wideStart.scale:a.scale;
        const d=detail?Math.min(board?3:1.4,Math.max(1,zoom*dpr)):.48;
        // At a wide shot the projected glyph fits the native 16px atlas.
        // A closeup or a current page with overlays retains the exact painter.
        const ink=detail&&book?.querySelector('.paper svg[data-pdf="'+i+'"]');
        const small=detail&&zoom*dpr<=1.30&&(!ink||(
          !ink.querySelector('.paper-ink-mark,.paper-ink-mark--saved,.vf-word-layer,[data-qap-paper-cues],[data-chapter-total],[data-reader-note-layer],[data-reader-strokes]')&&
          !Array.from(ink.querySelectorAll('circle')).some(el=>!el.closest('defs'))));
        textures.set(i,B.texture(doc,d,(c,d)=>{
          if((!detail||small)&&impression(win,c,i,d,cutPages?.get(i)||win.V25OriginalData?.get(i))){
            markFace?.(i)?.compose(c,d);return;
          }
          if(detail)paint(c,i,d,true);else paintLeaf(c,i,d);
        }));
        cutPages?.delete(i);
      }
      function draw(cam,p){
        const state=B.riffle(block,p);
        const axis=spine(p);
        updateBeds(state,p,axis);
        world.style.transform='matrix('+cam.scale+',0,0,'+cam.scale+','+cam.x+','+cam.y+')';
        c.setTransform(view.width/w,0,0,view.height/bandHeight,0,0);c.clearRect(0,0,w,bandHeight);
        c.translate(cam.x,cam.y-bandTop);c.scale(cam.scale,cam.scale);
        image(c,faces[0]);image(c,faces[1],B.W);
        const print=(ctx,back,l,lo,hi)=>{
          const i=back?l.backPage:l.frontPage;prepare(i,false);B.strip(ctx,textures.get(i),lo,hi);
        };
        // Ink on a moving cut is drawn as part of its paper, not as an overlay
        // over every sheet. Later, nearer paper can therefore occlude it.
        // The beds are the live side index and feet. Canvas owns only the
        // printed surfaces and airborne sheets, never a second set of walls.
        B.drawRiffle(c,block,{...state,leftDepth:0,rightDepth:0,layers:[]},print);
        const flight=state.layers.filter(l=>l.p>0&&l.p<1).sort((a,b)=>Math.abs(b.p-.5)-Math.abs(a.p-.5));
        for(const l of flight){
          const g=B.geometry({direction:dir,totalSheets:block.totalSheets,movingSheets:l.sheets,movingDepth:l.depth},l.p,!!board);
          B.turn(c,g,(ctx,back,lo,hi)=>print(ctx,back,l,lo,hi));movingCut(g,l,axis);
        }
        shell.style.opacity=board?"1":String(Math.min(1,t/75));
      }
      function step(now){
        if(ended)return;
        try{
          if(next<faces.length){
            prepare(faces[next++],true);
          }else if(pending.length){
            // No page creation or text rasterization on a running frame.
            const until=win.performance.now()+10;
            do prepare(pending.shift(),false);while(pending.length&&win.performance.now()<until);
          }else if(!zoomOut||(!zoomOut.pending&&zoomOut.playState!=='running')){
            cutPages=null;
            if(previous!==null)t+=Math.min(48,Math.max(0,now-previous));previous=now;
            if(!view.isConnected){if(board)stage.classList.add('v25-fixed-turn');stage.appendChild(shell);}
            if(t>=land&&!committed){
              // Position the vector reader underneath the still-opaque wide
              // shot. Its actual final camera, not an estimated anchor, is
              // the endpoint. No later frame may write history or a bookmark.
              committed=true;onFinish();if(ended)return;
              const lastCamera=pose(),landed=shot(to);release();focusFrom(landed,lastCamera);return;
            }
            const p=ease((t-pull)/stockTurn),wide=shot(mix(from,to,p));
            const cam=pull?camera(a,wide,ease(t/pull),w,h):wide;
            draw(cam,p);
          }
          frame=win.requestAnimationFrame(step);
        }catch{skip();}
      }
      stop=cancel;landImmediately=skip;
      try{
        c=view.getContext('2d',{alpha:true});if(!c||w<=0||h<=0){skip();return;}
        motion.addEventListener?.('change',skip);view.addEventListener('contextlost',skip);
        doc.addEventListener('visibilitychange',visibility);win.addEventListener('pagehide',cancel);
        win.addEventListener('keydown',input,true);win.addEventListener('pointerdown',input,{capture:true,passive:false});
        frame=win.requestAnimationFrame(step);
      }catch{skip();}
    }
    return {start,focusInPlace(commit){const a=pose();commit();focusFrom(a,pose());},cancel:()=>stop?.(),finish:()=>landImmediately?.()};
  }
  return create;})();
  return {create,createBound};
});
