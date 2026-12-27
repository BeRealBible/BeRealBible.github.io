/* The desktop hinges the live spread. Touch uses one viewport-sized drawing
   surface; the final vector spread stays mounted at its exact resting pose. */
((root,factory)=>{
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.V25Opening=api;
})(typeof window==='undefined'?globalThis:window,()=>{
  'use strict';
  const clamp=v=>Math.min(1,Math.max(0,v));
  const mix=(a,b,t)=>a+(b-a)*t;
  const ease=t=>t*t*(3-2*t);
  // Stretch the motion itself, rather than inserting still frames before a
  // fast swing. The final touch-camera approach has a little more headroom.
  const pace=ms=>ms*1.70,SPINE=480,HEIGHT=704,DURATION=pace(1510),DESKTOP_APPROACH=pace(415);
  // The board must clear the fastest (leading) leaf, not just the mean angle.
  const LID_START=pace(85),LID_TRAVEL=pace(680),PAPER_START=pace(252),PAPER_TRAVEL=pace(1125);
  const PAPER_FLAT=PAPER_START+PAPER_TRAVEL;
  const APPROACH=pace(900)*1.10,MOBILE_DURATION=PAPER_FLAT+APPROACH;
  // A page-width frame is a waypoint, not a shot boundary. Interpolate log
  // magnification so the apparent zoom speed is identical on both sides.
  function flyScale(t,start,via,end,moveAt){
    const a=Math.log(start),b=Math.log(via),c=Math.log(end),arrive=PAPER_FLAT-moveAt;
    const v1=(b-a)/arrive,v2=(c-b)/APPROACH;
    // A harmonic tangent stays monotone. Only a genuine zoom reversal (e.g.
    // a saved whole-book overview) should come to zero scale velocity here.
    const speed=v1*v2>0?2*v1*v2/(v1+v2):0;
    if(t<=PAPER_FLAT){
      const u=clamp((t-moveAt)/arrive);
      return Math.exp(mix(a,b,ease(u))-speed*arrive*u*u*(1-u));
    }
    const u=clamp((t-PAPER_FLAT)/APPROACH);
    return Math.exp(mix(b,c,ease(u))+speed*APPROACH*u*(1-u)*(1-u));
  }
  function travelThroughPage(t){
    // Approach the photographically exact waypoint already moving toward
    // the saved line. Use a very short tangent handle (<1% of the pan),
    // not a second ease-in which starts at rest on the fully-open page.
    const handle=pace(150),tangent=.36;
    if(t<=PAPER_FLAT){
      const u=clamp(1+(t-PAPER_FLAT)/handle);return -tangent*handle/APPROACH*u*u*(1-u);
    }
    const u=clamp((t-PAPER_FLAT)/APPROACH);
    return ease(u)+tangent*u*(1-u)*(1-u);
  }
  function shot(elapsed,{x,y,scale,w,h,left=-70,right=1030,pageSide},mobile=false){
    const c=clamp((elapsed-LID_START)/LID_TRAVEL),p=clamp((elapsed-PAPER_START)/PAPER_TRAVEL);
    const coverOpen=ease(c),paperOpen=ease(p);
    const coverAngle=180*(1-coverOpen),paperAngle=180*(1-paperOpen);
    const bend=p===1?0:Math.pow(Math.sin(p*Math.PI),1.55);
    // Actual cut positions stay fixed on each stock; their projected width
    // only starts to grow once the front cover clears the fore-edge.
    const cuts=ease(clamp((coverOpen-.15)/.77));
    const binding={coverAngle,paperAngle,bend,coverOpen,cuts,
      coverLift:21*(1-coverOpen),paperLift:9*(1-paperOpen),
      leftEdge:mix(.12,1,paperOpen),rightEdge:mix(.12,1,cuts)};
    const duration=mobile?MOBILE_DURATION:DURATION;
    if(elapsed>=duration)return {x,y,scale,...binding};
    if(mobile){
      const gutter=Math.min(32,Math.max(12,Math.min(w,h)*.045));
      const fit=Math.min((w-2*gutter)/(right-left+30),(h-2*gutter)/(HEIGHT+48),1);
      const focus=travelThroughPage(elapsed);
      if(h>w){
        // Two legs of one camera, in paper coordinates. The first leg starts
        // with the hinge, not after it. A physical leaf is 480 units across:
        // exclude the leather and fore-edge tabs from the single-page fit.
        const cx=(w/2-x)/scale,cy=(h/2-y)/scale;
        const side=pageSide??(cx<SPINE?0:1),pageScale=w/SPINE;
        const lift=ease(clamp((elapsed-LID_START)/(PAPER_FLAT-LID_START)));
        // Before the left leaf crosses the hinge it is still on the RIGHT.
        // Follow its projected centre, not the empty desk on the left.
        const leafX=side===1?1.5*SPINE:SPINE-.5*SPINE*Math.cos(paperAngle*Math.PI/180);
        const closedX=1.5*SPINE+((right-2*SPINE)*.12+8)/2;
        const oneX=leafX+(closedX-1.5*SPINE)*(1-lift);
        // In short portrait windows, full width may crop the top and bottom;
        // keep the destination in view without sacrificing the edge-to-edge fit.
        const half=h/(2*pageScale),oneY=half>=HEIGHT/2?HEIGHT/2:Math.max(half,Math.min(HEIGHT-half,cy));
        const s=flyScale(elapsed,fit,pageScale,scale,LID_START);
        return {x:w/2-mix(oneX,cx,focus)*s,
          y:h/2-mix(mix(HEIGHT/2,oneY,lift),cy,focus)*s,scale:s,...binding};
      }
      // In landscape the whole spread still fits at flat. Spend a little of
      // its safety margin as the leaf lowers; don't park the lens on it.
      const silhouette=SPINE+(left-SPINE)*Math.max(0,Math.cos(coverAngle*Math.PI/180));
      const full=Math.min((w-12)/(right-left+12),(h-12)/(HEIGHT+16));
      const via=Math.max(fit,Math.min(full,fit*1.12,scale));
      const s=flyScale(elapsed,fit,via,scale,PAPER_START+pace(500));
      return {x:w/2-mix((silhouette+right)/2,(w/2-x)/scale,focus)*s,
        y:h/2-mix(HEIGHT/2,(h/2-y)/scale,focus)*s,scale:s,...binding};
    }
    // Begin over the closed book. As the left leaf lowers, the silhouette
    // grows leftward. Track its centre before settling on the reader's anchor.
    const centre=SPINE*(1.5-.5*Math.max(0,Math.cos(coverAngle*Math.PI/180)));
    const margin=Math.min(w<560?24:56,w*.15,h*.15);
    const wide=Math.min((w-margin*2)/532,(h-margin*2)/742,.88);
    // Hold scale through the initial separation. Touch then uses the reader's
    // usual layout zoom, rather than making a large transformed book texture.
    const aim=ease(clamp((elapsed-DESKTOP_APPROACH)/(DURATION-DESKTOP_APPROACH)));
    const s=wide*Math.pow(scale/wide,aim);
    return {x:w/2-mix(centre,(w/2-x)/scale,aim)*s,
      y:h/2-mix(HEIGHT/2,(h/2-y)/scale,aim)*s,scale:s,...binding};
  }
  // Only the unprinted margins bend in silhouette. Both sides share the
  // same shape, while the live face carries all glyphs, saved ink and notes.
  // No DOM duplicate, readback, rasterisation, or per-frame SVG repaint call.
  function paperOutline(bend,back=false){
    if(bend<=.005)return 'none';
    const a=9*bend,f=n=>n.toFixed(2),x=n=>back?SPINE-n:n;
    return `path("M ${x(0)} ${f(a*.67)} C ${x(92)} ${f(a*2.25)} ${x(302)} ${f(a*.2)} ${x(SPINE)} 0 L ${x(SPINE)} ${HEIGHT} C ${x(317)} ${HEIGHT} ${x(105)} ${f(HEIGHT-a*1.6)} ${x(0)} ${f(HEIGHT-a*.85)} Z")`;
  }
  // Paint only overlays on the physical text. Never walk/style all the glyphs
  // or use a screenshot, foreignObject, SVG serialization or a GPU readback.
  function drawMarks(c,svg,top){
    const ink=svg.ownerDocument.defaultView.V25PaperMarks;
    if(ink)return ink.drawLive(c,svg,top);
    const nodes=svg.querySelectorAll(top?'[data-qap-paper-cues] line,[data-chapter-total] path,[data-chapter-total] text,circle:not(defs circle)':
      '.paper-ink-mark rect,.paper-ink-mark--saved rect,.vf-word-layer rect');
    for(const el of nodes){
      const style=svg.ownerDocument.defaultView.getComputedStyle(el);
      if(style.display==='none'||style.visibility==='hidden')continue;
      const num=k=>Number(el.getAttribute(k))||0;
      c.save();
      const parents=[];for(let n=el;n&&n!==svg;n=n.parentElement)if(n.hasAttribute('transform'))parents.unshift(n);
      for(const n of parents){const list=n.transform?.baseVal;for(let i=0;list&&i<list.numberOfItems;i++){
        const m=list.getItem(i).matrix;c.transform(m.a,m.b,m.c,m.d,m.e,m.f);}}
      const fill=style.fill!=='none',stroke=style.stroke!=='none';
      c.fillStyle=style.fill;c.strokeStyle=style.stroke;c.lineWidth=parseFloat(style.strokeWidth)||1;
      c.globalAlpha=Number(style.opacity);c.beginPath();
      if(el.localName==='rect')c.rect(num('x'),num('y'),num('width'),num('height'));
      else if(el.localName==='circle')c.arc(num('cx'),num('cy'),num('r'),0,2*Math.PI);
      else if(el.localName==='line'){c.moveTo(num('x1'),num('y1'));c.lineTo(num('x2'),num('y2'));}
      else if(el.localName==='text'){c.font=(style.fontWeight||'400')+' '+style.fontSize+' '+style.fontFamily;c.fillText(el.textContent,num('x'),num('y'));}
      const path=el.localName==='path'?new Path2D(el.getAttribute('d')):null;
      if(fill){c.save();c.globalAlpha*=Number(style.fillOpacity);if(path)c.fill(path);else c.fill();c.restore();}
      if(stroke){c.globalAlpha*=Number(style.strokeOpacity);if(path)c.stroke(path);else c.stroke();}
      c.restore();
    }
  }
  const MAX_PIXELS=620000,MAX_STEP=34;
  // First read (Genesis 1:1): there is no moving paper stock. Use two tiny
  // rigid sprites for the outside/inside of that ONE board. Paint them once,
  // then only transform them; never clear/repaint a full-screen film.
  function playFirstSurface(stage,book,pose,motion,paintFace){
    const doc=stage.ownerDocument,win=doc.defaultView,shared=win.V25OpeningCover,stock=win.V25PaperBlock,art=shared?.face();
    const svg=book.querySelector('#left-paper>svg[data-pdf]');
    if(!art||!svg||typeof paintFace!=='function')return;
    const view=doc.createElement('div'),world=doc.createElement('div'),sprites=[];
    const live=stock.readerCamera(book),capture={capture:true,passive:false};
    let frame,active=true,t=0,prev=null,seam,density,outer,inner,side=null,revealed=false,focused=false,prepared=false,arm=0;
    const flat=LID_START+LID_TRAVEL,tracks=[];
    let camera;
    view.className='v25-opening-surface v25-first-film';view.setAttribute('aria-hidden','true');view.append(world);
    function sprite(x,y,w,h,d,origin,paint){
      const c=doc.createElement('canvas');sprites.push(c);c.width=Math.ceil(w*d);c.height=Math.ceil(h*d);
      Object.assign(c.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px',transformOrigin:origin});
      const ctx=c.getContext('2d');if(!ctx)throw Error('no board surface');
      ctx.scale(c.width/w,c.height/h);paint(ctx);world.append(c);return c;
    }
    function measure(){
      const f=shot(0,pose,true),closed=SPINE+(pose.right-960)*.12+8;
      seam=shared.correction({x:f.x+SPINE*f.scale,y:f.y-6*f.scale,w:closed*f.scale,h:(HEIGHT+16)*f.scale},shared.initialRect(stage));
      density=Math.max(pose.scale,shot(PAPER_FLAT,pose,true).scale);
    }
    function finish(){
      if(!active)return;active=false;win.cancelAnimationFrame(frame);live.release();
      clearTracks();book.style.removeProperty('--v25-first-right-cut');delete stage.dataset.v25FirstCamera;
      delete stage.dataset.v25FirstFilm;delete stage.dataset.v25Opening;view.remove();
      for(const name of ['pointerdown','wheel','keydown'])win.removeEventListener(name,skip,true);
      doc.removeEventListener('visibilitychange',finish);win.removeEventListener('pagehide',finish);motion.removeEventListener?.('change',finish);
      for(const c of sprites){c.removeEventListener('contextlost',finish);c.width=c.height=0;}
    }
    function clearTracks(){
      for(const a of tracks){a.onfinish=null;a.cancel();}tracks.length=0;camera=null;
    }
    function flatBoard(){
      if(!active||focused)return;
      focused=true;stage.dataset.v25Opening='focus';view.style.display='none';delete stage.dataset.v25FirstFilm;
      book.style.removeProperty('--v25-first-right-cut');
      // The physical board has landed. The live left title now occupies exactly
      // its position; neither dead hinge layers nor their textures follow focus.
      for(let i=tracks.length-1;i>=0;i--)if(tracks[i]!==camera){
        const a=tracks[i];a.onfinish=null;a.cancel();tracks.splice(i,1);
      }
      for(const c of sprites){c.removeEventListener('contextlost',finish);c.width=c.height=0;}
    }
    function skip(e){
      if(e.type!=='keydown'&&stage.contains(e.target)){shared.holdTouch?.(e);e.preventDefault();e.stopImmediatePropagation();}finish();
    }
    // Sample the same continuous camera/hinge as the ordinary film just
    // once. Native transform/opacity animations have a common document
    // clock and keep compositing when JS is busy loading the reader. No
    // per-frame custom-property / style mutation on the large text tree.
    function launch(){
      for(const a of tracks)a.play();
      // A rAF timestamp refers to the START of its render opportunity.
      // During cold boot it can already be hundreds of ms old by the time
      // this callback is reached. Never skip that much of the real cover.
      const start=win.performance.now()-t;for(const a of tracks)a.startTime=start;
    }
    function nativeFilm(warm=false){
      if(!world.animate)return false;
      const total=MOBILE_DURATION,edge=LID_START+LID_TRAVEL/2,desk=book.parentElement;
      // Only the reader's dedicated overflow window may move. A custom host
      // with controls must instead clip the book, never transform its UI.
      const windowCut=desk?.id==='desk-surface'&&desk.childElementCount===1;
      const times=new Set([0,LID_START,LID_START+30,edge,flat-.01,flat,PAPER_FLAT,total]);
      for(let ms=40;ms<total;ms+=40)times.add(ms);
      const ts=[...times].sort((a,b)=>a-b),worldFrames=[],bookFrames=[],frontFrames=[],insideFrames=[],cutFrames=[];
      const matrix=(a,b,d,x,y)=>`matrix(${a},${b},0,${d},${x},${y})`;
      for(const ms of ts){
        const f=shot(ms,pose,true),keep=1-f.coverOpen,sx=mix(1,seam.sx,keep),sy=mix(1,seam.sy,keep);
        const x=f.x*sx+seam.x*keep,y=f.y*sy+seam.y*keep,ax=f.scale*sx,ay=f.scale*sy;
        const cut=(pose.right-960)*f.rightEdge+8;
        // Shift the fixed-size scissor's right boundary to the actual fore-edge.
        // Cancel that translation in the book: its ink and hinge still follow
        // exactly shot(). No animated clip-path around thousands of glyphs.
        const shift=windowCut&&!focused&&ms<flat?Math.min(0,x+(960+cut)*ax-pose.w):0;
        bookFrames.push({offset:ms/total,transform:matrix(ax/density,0,ay/density,(x-shift)/density,y/density)});
        if(focused||ms>flat)continue;
        const offset=ms/flat;
        worldFrames.push({offset,transform:matrix(ax,0,ay,x,y)});
        const cos=Math.cos(f.coverAngle*Math.PI/180),sin=Math.sin(f.coverAngle*Math.PI/180);
        frontFrames.push({offset,transform:matrix(Math.max(.0001,-cos),-sin*.038,1,0,0),opacity:ms<edge?1:0});
        insideFrames.push({offset,transform:'scaleX('+Math.max(.0001,cos)+')',opacity:ms<=edge?0:1});
        // Reveal the actual stock, not an opaque beige rectangle pretending
        // to be the desk. The ambient desk also has a gradient on real phones.
        cutFrames.push(windowCut?{offset,transform:'translateX('+shift+'px)'}:
          {offset,clipPath:'inset(-30px '+(-cut)+'px -40px 480px)'});
      }
      try{
        clearTracks();live.release();stage.dataset.v25FirstCamera='';
        book.style.setProperty('--v25-ink-zoom',String(density));
        if(windowCut&&!focused)book.style.setProperty('--v25-first-right-cut','-250px');
        const track=(el,keys,options)=>{
          const a=el.animate(keys,options);a.id='v25-first-board';tracks.push(a);a.pause();a.currentTime=t;return a;
        };
        camera=track(book,bookFrames,{duration:total,fill:'both'});
        camera.onfinish=()=>{if(active)frame=win.requestAnimationFrame(finish);};
        if(!focused){
          stage.dataset.v25FirstFilm='open';inner.style.visibility=outer.style.visibility='visible';
          for(const [el,keys] of [[outer,frontFrames],[inner,insideFrames],[windowCut?desk:book,cutFrames],[world,worldFrames]]){
            const a=track(el,keys,{duration:flat,fill:'both'});if(el===world)a.onfinish=flatBoard;
          }
          // Fade only while the board first uncovers the SVG. An opacity
          // channel held for the whole camera move creates an unnecessary
          // blending group around the high-resolution reader.
          track(book,[{opacity:0},{opacity:1}],{delay:LID_START,duration:30,fill:'backwards'});
        }
        // Submit the fixed initial sprites before their clock leaves zero.
        // This is preparation for actual presentation, not a timed hold.
        if(warm)arm=2;else launch();return true;
      }catch{
        clearTracks();delete stage.dataset.v25FirstCamera;
        book.style.removeProperty('--v25-ink-zoom');side=null;return false;
      }
    }
    function draw(){
      const f=shot(t,pose,true),keep=1-f.coverOpen,sx=mix(1,seam.sx,keep),sy=mix(1,seam.sy,keep);
      const x=f.x*sx+seam.x*keep,y=f.y*sy+seam.y*keep,ax=f.scale*sx,ay=f.scale*sy;
      if(f.coverOpen>0){
        if(!revealed){stage.dataset.v25FirstFilm='open';revealed=true;}
        live.move(x,y,ax,ay,density);
      }
      if(f.coverAngle===0){
        if(!focused)flatBoard();
        return;
      }
      const cs=Math.cos(f.coverAngle*Math.PI/180),inside=cs>=0;
      world.style.transform=`matrix(${ax},0,0,${ay},${x},${y})`;
      if(side!==inside){
        side=inside;outer.style.visibility=inside?'hidden':'visible';if(inner)inner.style.visibility=inside?'visible':'hidden';
      }
      if(inside&&inner)inner.style.transform='scaleX('+cs+')';
      else outer.style.transform=`matrix(${-cs},${-Math.sin(f.coverAngle*Math.PI/180)*.038},0,1,0,0)`;
      book.style.setProperty('--v25-first-right-cut',(-((pose.right-960)*f.rightEdge+8))+'px');
    }
    function step(now){
      if(!active)return;
      try{
        if(!prepared){
          const left=pose.left-6,w=SPINE-left,h=HEIGHT+16,d=Math.min(1.75,Math.max(1,pose.w/SPINE*(win.devicePixelRatio||1)));
          // The mobile first spread's verso is the printed Old Testament
          // title. Preserve actual type and any existing marks on this sheet.
          const face=stock.texture(doc,d,(c,d)=>paintFace(c,0,d,{beforeInk:p=>drawMarks(p,svg,false),afterInk:p=>drawMarks(p,svg,true)}));
          try{inner=sprite(left,-6,w,h,d,'100% 6px',c=>{
            c.fillStyle='#594334';c.fillRect(0,0,w,h);
            const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,'#c2b397');g.addColorStop(.55,'#cbbca1');g.addColorStop(1,'#ad9978');
            c.fillStyle=g;c.fillRect(4,5,w-8,h-11);c.drawImage(face,-left,6,SPINE,HEIGHT);
          });}finally{stock.releaseTexture(face);}
          inner.style.visibility='hidden';inner.addEventListener('contextlost',finish);prepared=true;
          nativeFilm(true);
        }else if(camera){
          // Once submitted, there is nothing for JS to sample on each frame.
          // Native finish events retire the board and the still-selectable
          // camera independently, including on high-refresh displays.
          if(--arm<=0){launch();return;}
        }else{
          if(prev!==null)t+=Math.min(MAX_STEP,Math.max(0,now-prev));prev=now;
          if(t>=MOBILE_DURATION){t=MOBILE_DURATION;draw();frame=win.requestAnimationFrame(finish);return;}draw();
        }
        frame=win.requestAnimationFrame(step);
      }catch{finish();}
    }
    try{
      measure();outer=sprite(SPINE,-6,SPINE+(pose.right-960)*.12+8,HEIGHT+16,1,'0 6px',c=>c.drawImage(art,0,0,SPINE+(pose.right-960)*.12+8,HEIGHT+16));
      outer.addEventListener('contextlost',finish);stage.dataset.v25Opening='surface';stage.dataset.v25FirstFilm='closed';
      stage.append(view);draw();shared.handoff();
      for(const name of ['pointerdown','wheel','keydown'])win.addEventListener(name,skip,capture);
      doc.addEventListener('visibilitychange',finish);win.addEventListener('pagehide',finish);motion.addEventListener?.('change',finish);
      frame=win.requestAnimationFrame(step);
    }catch{finish();return;}
    return {finish,get active(){return active;},reframe(next){if(active){try{
      pose=next;measure();if(camera){
        t=Math.max(0,Math.min(MOBILE_DURATION,Number(camera.currentTime)||0));
        if(t>=flat)flatBoard();
        if(!nativeFilm(!!arm)){prev=null;draw();win.cancelAnimationFrame(frame);frame=win.requestAnimationFrame(step);}
      }else draw();
    }catch{finish();}}}};
  }
  function playSurface(stage,book,pose,motion,paintFace,block,paintLeaf){
    if(!block.movingSheets)return playFirstSurface(stage,book,pose,motion,paintFace);
    const doc=stage.ownerDocument,win=doc.defaultView;
    const originals=['#left-paper','#right-paper'].map(s=>book.querySelector(s+'>svg[data-pdf]'));
    if(typeof paintFace!=='function'||originals.some(n=>!n))return;
    const all=[],make=()=>{const c=doc.createElement('canvas');all.push(c);return c;};
    const view=make(),faces=[],edges={},capture={capture:true,passive:false};
    const shared=win.V25OpeningCover,cover=shared?.face(),stock=win.V25PaperBlock;
    if(!cover)return;
    const impressions=new Map(),pending=[...new Set(stock.riffle(block,0).layers.flatMap(l=>[l.frontPage,l.backPage]))]
      .filter(i=>i!==block.to&&i!==block.to+1);
    function impression(i){
      if(i===block.to||i===block.to+1)return faces[i-block.to];
      if(!impressions.has(i)){
        const image=stock.texture(doc,.48,(c,d)=>paintLeaf(c,i,d));impressions.set(i,image);
      }
      return impressions.get(i);
    }
    const live=stock.readerCamera(book);
    let ctx,frame,active=true,ready=0,t=0,prev=null,rx,ry,seam,prepared=false,density,focusOnly=false;
    // Small, fixed budget independent of print zoom and phone DPR.
    function size(){
      const ratio=Math.min(win.devicePixelRatio||1,2,Math.sqrt(MAX_PIXELS/(pose.w*pose.h)));
      view.width=Math.max(1,Math.floor(pose.w*ratio));view.height=Math.max(1,Math.floor(pose.h*ratio));
      rx=view.width/pose.w;ry=view.height/pose.h;
      const f=shot(0,pose,true),closedWidth=SPINE+(pose.right-960)*.12+8;
      seam=shared.correction({x:f.x+SPINE*f.scale,y:f.y-6*f.scale,w:closedWidth*f.scale,h:(HEIGHT+16)*f.scale},shared.initialRect(stage));
    }
    function finish(){
      if(!active)return;active=false;win.cancelAnimationFrame(frame);
      live.release();view.remove();delete stage.dataset.v25Opening;
      for(const type of ['pointerdown','wheel','keydown'])win.removeEventListener(type,skip,true);
      doc.removeEventListener('visibilitychange',finish);win.removeEventListener('pagehide',finish);
      motion.removeEventListener?.('change',finish);view.removeEventListener('contextlost',finish);
      for(const c of all){c.width=0;c.height=0;}
      for(const face of faces)if(face)stock.releaseTexture(face);
      for(const image of impressions.values())stock.releaseTexture(image);impressions.clear();
    }
    function skip(e){
      if(e.type!=='keydown'&&stage.contains(e.target)){shared?.holdTouch?.(e);e.preventDefault();e.stopImmediatePropagation();}
      finish();
    }
    const tabs=[...book.querySelectorAll('.edge-index__group:not([hidden])')].map(n=>{
      const v=p=>parseFloat(n.style[p])||0;
      return {side:n.dataset.side,x:v('left'),y:v('top'),w:v('width'),h:v('height'),label:n._edgeItem?.label||n.textContent,nt:n.classList.contains('edge-index__nt')};
    });
    function prepareEdge(side){
      const L=side==='left',edge=L?0:960,extent=L?-pose.left:pose.right-960;
      const surf=edges[side]=make();surf.width=Math.ceil(extent*1.4);surf.height=Math.ceil((HEIGHT+3)*1.4);
      const c=surf.getContext('2d');c.scale(surf.width/extent,surf.height/(HEIGHT+3));c.translate(L?extent:-edge,0);
      const grad=c.createLinearGradient(L?-extent:960,0,L?0:960+extent,0);
      grad.addColorStop(0,'#c6b695');grad.addColorStop(.4,'#e4d8bd');grad.addColorStop(1,'#cdbf9f');
      c.fillStyle=grad;c.fillRect(L?-extent:960,0,extent,HEIGHT+3);
      c.fillStyle='#a38c6560';for(let i=2;i<extent;i+=3)c.fillRect(L?-i:960+i,1,.65,HEIGHT);
      c.font='11px PaperHeading,serif';c.textAlign='center';c.textBaseline='middle';
      for(const a of tabs)if(a.side===side){
        c.fillStyle=a.nt?'#a34e43':'#403c33';c.fillRect(a.x,a.y,a.w,a.h);
        c.fillStyle='#fffcf0';c.fillText(a.label,a.x+a.w/2,a.y+a.h/2,Math.max(1,a.w-2));}
    }
    function edge(side,depth){
      const left=side==='left',w=(left?-pose.left:pose.right-960)*depth;
      ctx.drawImage(edges[side],left?-w:960,0,w,HEIGHT+3);
    }
    function board(x,y,w,h,outside){
      ctx.save();ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x,y,w,h,7);else ctx.rect(x,y,w,h);
      ctx.clip();if(!outside){ctx.fillStyle='#594334';ctx.fillRect(x,y,w,h);}
      if(outside)ctx.drawImage(cover,x,y,w,h);
      else{const g=ctx.createLinearGradient(x,y,x+w,y+h);g.addColorStop(0,'#c2b397');g.addColorStop(.5,'#cbbca1');g.addColorStop(1,'#ad9978');
        ctx.fillStyle=g;ctx.fillRect(x+4,y+5,w-8,h-11);}
      ctx.restore();
    }
    function draw(){
      const f=shot(t,pose,true),ca=Math.cos(f.coverAngle*Math.PI/180);
      density??=Math.max(pose.scale,shot(PAPER_FLAT,pose,true).scale);
      const keep=1-f.coverOpen,sx=mix(1,seam.sx,keep),sy=mix(1,seam.sy,keep);
      const flat=f.coverAngle===0&&(!block.movingSheets||f.paperAngle===0);
      const leaves=flat?null:stock.riffle(block,1-f.paperAngle/180);
      // A sheet that has not lifted is opaque and covers the ENTIRE right
      // page. Don't move/repaint the hidden vector spread until a corner of
      // that target can actually be seen. Genesis has no such sheets.
      const exposesInk=!leaves?.waiting;
      if(f.coverOpen>0&&prepared&&exposesInk){
        live.move(f.x*sx+seam.x*keep,f.y*sy+seam.y*keep,f.scale*sx,f.scale*sy,density);
        // No painted leaf remains in front. Show the original, fully typeset
        // pages throughout the approach, not a bitmap dissolved at the end.
        if(flat){
          if(!focusOnly){focusOnly=true;stage.dataset.v25Opening='focus';view.style.display='none';}return;
        }
      }
      ctx.setTransform(rx,0,0,ry,0,0);
      ctx.fillStyle='#e8e1d4';ctx.fillRect(0,0,pose.w,pose.h);
      ctx.transform(sx,0,0,sy,seam.x*keep,seam.y*keep);
      ctx.translate(f.x,f.y);ctx.scale(f.scale,f.scale);
      const width=SPINE+(pose.right-960)*f.rightEdge;
      if(f.coverOpen===0){ctx.drawImage(cover,SPINE,-6,SPINE+(pose.right-960)*.12+8,HEIGHT+16);return;}
      const limit=SPINE-(SPINE-pose.left+6)*Math.max(0,ca);
      // At rest nothing protrudes from the closed board. Let the stack and
      // its small shadow emerge with the lid rather than pop into frame two.
      ctx.save();ctx.globalAlpha=ease(clamp(f.coverOpen/.035));
      // A small stack of translucent, overlapping silhouettes (no blur,
      // no live filter and no screen-sized shadow texture).
      ctx.fillStyle='#513d2510';for(let n=3;n>=1;n--)ctx.fillRect(limit+1-n*2,3+n*2,SPINE+width-limit+7+n*4,HEIGHT+7);
      board(SPINE-1,-5,width+8,HEIGHT+14,false);
      if(prepared){
        edge('right',f.rightEdge);
        // The right destination is already flat and in register underneath.
        // Keep the opening's very short stack fade, then use an aperture.
        // All airborne paper, shadows and the board still occlude it in order.
        if(exposesInk)ctx.clearRect(SPINE,0,SPINE,HEIGHT);
        if(ca>0){ctx.save();ctx.translate(SPINE,0);ctx.scale(ca,1);
          board(pose.left-SPINE-6,-6,SPINE-pose.left+7,HEIGHT+16,false);ctx.restore();}
        if(leaves.leftSheets)edge('left',leaves.leftSheets/block.movingSheets);
        if(!block.movingSheets&&ca>0){ctx.save();ctx.translate(SPINE,0);ctx.scale(ca,1);
          ctx.drawImage(faces[0],-SPINE,0,SPINE,HEIGHT);ctx.restore();}
        stock.drawRiffle(ctx,block,leaves,(ctx,back,l,lo,hi)=>{
          stock.strip(ctx,impression(back?l.backPage:l.frontPage),lo,hi);
        },4);
        if(ca>0&&leaves.progress>.5){const g=ctx.createLinearGradient(SPINE-14,0,SPINE+15,0);
          g.addColorStop(0,'#59472d00');g.addColorStop(.48,'#634b2e40');g.addColorStop(.53,'#634b2e38');g.addColorStop(1,'#42301800');
          ctx.fillStyle=g;ctx.fillRect(SPINE-14,0,29,HEIGHT);}
      }
      ctx.restore();
      if(ca<0){ctx.save();ctx.translate(SPINE,0);ctx.transform(-ca,-Math.sin(f.coverAngle*Math.PI/180)*.038,0,1,0,0);
        board(0,-6,SPINE+(pose.right-960)*.12+8,HEIGHT+16,true);ctx.restore();}
    }
    function step(now){
      if(!active)return;
      try{
        if(ready<2){
          const side=ready++,d=Math.min(1.55,Math.max(1,pose.scale*rx));
          // As with the intermediate faces, freeze the result. Sampling a
          // recording canvas in a bent strip must not replay its glyphs.
          // The right face is never airborne: the aperture exposes that
          // exact live page. Don't lay out/raster its glyphs a second time.
          if(side===0)faces[side]=stock.texture(doc,d,(c,d)=>paintFace(c,side,d,{beforeInk:p=>drawMarks(p,originals[side],false),afterInk:p=>drawMarks(p,originals[side],true)}));
          prepareEdge(side?'right':'left');
          if(ready===2)prepared=true;
        }else{
          if(prev!==null)t+=Math.min(MAX_STEP,Math.max(0,now-prev));prev=now;
          if(pending.length)impression(pending.shift());
          if(t>=MOBILE_DURATION){t=MOBILE_DURATION;draw();frame=win.requestAnimationFrame(finish);return;}
          draw();
        }
        frame=win.requestAnimationFrame(step);
      }catch{finish();} // A complete, usable vector spread is always underneath.
    }
    try{
      size();ctx=view.getContext('2d',{alpha:true});if(!ctx){finish();return;}
      draw();shared.handoff();view.className='v25-opening-surface';view.setAttribute('aria-hidden','true');
      stage.dataset.v25Opening='surface';stage.appendChild(view);
      for(const type of ['pointerdown','wheel','keydown'])win.addEventListener(type,skip,capture);
      doc.addEventListener('visibilitychange',finish);win.addEventListener('pagehide',finish);motion.addEventListener?.('change',finish);
      view.addEventListener('contextlost',finish);frame=win.requestAnimationFrame(step);
    }catch{finish();return;}
    return {finish,get active(){return active;},reframe(next){if(active){
      try{const resized=next.w!==pose.w||next.h!==pose.h;pose=next;density=undefined;if(resized)size();draw();}catch{finish();}}}};
  }
  // The same physical camera is used at boot and on an explicit directory
  // choice. Input is managed here, outside the renderer: no stale paper may
  // keep an Escape/touch listener or mutate the reader after a replacement.
  function playForeedge(options){
    const {kind,stage}=options,doc=stage.ownerDocument,win=doc.defaultView;
    const motion=win.matchMedia('(prefers-reduced-motion: reduce)'),boot=kind==='opening';
    if(!win.V25ForeedgeFilm?.play||motion.matches||doc.hidden)return;
    let ctrl,ended=false;
    const capture={capture:true,passive:false};
    function unbind(){
      if(ended)return;ended=true;
      for(const n of ['pointerdown','wheel','keydown'])win.removeEventListener(n,input,true);
      win.removeEventListener('pagehide',hide);doc.removeEventListener('visibilitychange',visibility);
      motion.removeEventListener?.('change',reduce);
    }
    function finish(){if(!ended)try{ctrl?.finish();}finally{unbind();}}
    function cancel(){if(!ended)try{ctrl?.cancel();}finally{unbind();}}
    function hide(){if(boot)finish();else cancel();}
    function visibility(){if(doc.hidden)hide();}
    function reduce(){if(motion.matches)finish();}
    function input(e){
      if(e.type==='keydown'){
        if(!boot){
          if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancel();}
          else if(!e.altKey&&!e.metaKey&&!e.ctrlKey&&e.target?.nodeType&&stage.contains(e.target)&&
            ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key)){
            // Even after the midpoint commit the camera still owns the book.
            // Consume the skip instead of starting a new single-page turn under it.
            e.preventDefault();e.stopImmediatePropagation();finish();
          }
        }else finish();
        return;
      }
      if(!e.target?.nodeType||!stage.contains(e.target)){if(boot)finish();return;}
      // A skip with the first finger cannot start a pan/pinch on the
      // newly exposed page with the second finger of this same gesture.
      win.V25OpeningCover?.holdTouch?.(e);
      if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();finish();
    }
    try{
      ctrl=win.V25ForeedgeFilm.play({...options,onCancel:()=>{unbind();options.onCancel?.();},onDone:()=>{unbind();options.onDone?.();}});
      if(!ctrl||ended||!ctrl.active)return;
      for(const n of ['pointerdown','wheel','keydown'])win.addEventListener(n,input,capture);
      win.addEventListener('pagehide',hide);doc.addEventListener('visibilitychange',visibility);motion.addEventListener?.('change',reduce);
      return {finish,cancel,get active(){return !ended&&ctrl.active;},reframe(next){if(!ended)ctrl.reframe?.(next);}};
    }catch{unbind();try{ctrl?.cancel();}catch{}return;}
  }
  const started=new WeakSet();
  function play({stage,book,pose,layoutZoom=false,mobile=layoutZoom,paintFace,paintLeaf,block,foreedge}){
    const doc=stage.ownerDocument,win=doc.defaultView;
    if(started.has(doc)||!stage.clientWidth||!stage.clientHeight||!(pose.scale>0))return;
    started.add(doc);
    const motion=win.matchMedia('(prefers-reduced-motion: reduce)');
    if(doc.hidden||motion.matches)return;
    // When this edition asks for a split-block opening, never bring the old
    // page fan back (not even with ?motion=full or missing optional assets).
    if(foreedge){
      try{return playForeedge({...foreedge(),kind:'opening',stage,book,pose});}catch{return;}
    }
    if(mobile){
      // The physical opening is the regular reader, not an optional movie.
      // An older engine falls back to the same choreography, never a swipe.
      if(block?.movingSheets){
        const actors=win.V25OpeningActors?.play({stage,book,pose,motion,paintFace,paintLeaf,block,shot,drawMarks,duration:MOBILE_DURATION,paperFlat:PAPER_FLAT});
        if(actors)return actors;
      }
      return playSurface(stage,book,pose,motion,paintFace,block,paintLeaf);
    }
    if(!win.CSS.supports('transform-style','preserve-3d'))return;
    const find=selector=>book.querySelector(selector);
    const leaf=find('#left-half'),paper=find('#left-paper'),binding=find('.v25-front-binding');
    const left=find('.edge-index__leaf[data-side=left]'),right=find('.edge-index__leaf[data-side=right]');
    const back=find('#reference-cover');
    if(!leaf||!paper?.querySelector('svg[data-pdf]')||!find('#right-paper>svg[data-pdf]')||!binding||!left||!right||!back)return;
    const duration=DURATION,B=win.V25PaperBlock,volume=leaf.parentElement;
    // The last layer is the real, selected verso, including any live ink.
    // Earlier layers are small, non-interactive impressions of their own
    // pages. Never clone the SVG or allocate an element per physical sheet.
    const transient=[],layers=B.riffle(block,0).layers,images=new Map();
    if(!layers.length)leaf.setAttribute('data-v25-pastedown','');
    const add=(tag,cls,parent)=>{
      const el=doc.createElement(tag);el.className=cls;el.setAttribute('aria-hidden','true');
      parent.appendChild(el);transient.push(el);return el;
    };
    const planes=layers.map((_,i)=>i===layers.length-1?leaf:add('div','v25-riffle-leaf',volume));
    const sheets=planes.map((plane,i)=>{
      add('i','v25-block-rim v25-block-fore',plane);add('i','v25-block-rim v25-block-foot',plane);
      return add('canvas',plane===leaf?'v25-riffle-live-back':'v25-riffle-ink',plane);
    });
    const beds=(layers.length?['left','right']:[]).map(side=>add('i','v25-riffle-bed v25-riffle-bed-'+side,volume));
    const rightFoot=find('#right-paper-edges');
    function impression(i,pageNumber){
      const c=sheets[i];if(!paintLeaf||images.get(c)===pageNumber)return;
      images.set(c,pageNumber);
      // Near the spine these are seen edge-on. Reserve full-resolution type
      // and annotations for the actual landed left/right vector spreads.
      const ratio=.75;c.width=SPINE*ratio;c.height=HEIGHT*ratio;paintLeaf(c,pageNumber,ratio);
    }
    const pending=new Map();let readerTransform=book.style.transform;
    const set=(element,name,value)=>{
      const key='--v25-open-'+name;
      let last=pending.get(element);
      if(!last)pending.set(element,last=new Map());
      if(last.get(key)===value)return;
      element.style.setProperty(key,value);last.set(key,value);
    };
    const shared=win.V25OpeningCover,front=shared?.hinge(binding);
    const live=win.CSS.supports('zoom','1')?B.readerCamera(book):null;
    let camera,surfaceFlat=false,seam;
    const render=elapsed=>{
      const f=shot(elapsed,pose);
      // The existing desktop camera does not move while only the board lifts.
      const keep=1-ease(clamp((elapsed-DESKTOP_APPROACH)/(DURATION-DESKTOP_APPROACH)));
      const adjust=seam&&keep?`translate(${seam.x*keep}px,${seam.y*keep}px) scale(${mix(1,seam.sx,keep)},${mix(1,seam.sy,keep)}) `:'';
      const next=elapsed>=duration?readerTransform:adjust+`translate(${f.x.toFixed(4)}px,${f.y.toFixed(4)}px) scale(${f.scale.toFixed(7)})`;
      if(live&&!surfaceFlat){
        const sx=seam?mix(1,seam.sx,keep):1,sy=seam?mix(1,seam.sy,keep):1;
        live.move(f.x*sx+(seam?.x||0)*keep,f.y*sy+(seam?.y||0)*keep,
          f.scale*sx,f.scale*sy,Math.max(1,pose.scale,shot(0,pose).scale));
      }else if(next!==camera){book.style.transform=next;camera=next;}
      if(surfaceFlat)return;
      const opening=1-f.paperAngle/180,r=B.riffle(block,opening),n=r.layers.length,last=n-1;
      const leadingRest=r.layers.findIndex(l=>l.p===0);
      let landed=-1;for(let i=0;i<n&&r.layers[i].p===1;i++)landed=i;
      set(binding,'cover-angle',f.coverAngle.toFixed(3)+'deg');set(binding,'cover-lift',f.coverLift.toFixed(3)+'px');
      for(let i=0;i<n;i++){
        const l=r.layers[i],plane=planes[i],p=l.p,active=p>0&&p<1;
        // At any moment only the first waiting and the last landed sheet
        // can be the exposed surface of their respective flat stacks.
        const exposed=active||i===leadingRest||i===landed;
        const bend=active?Math.sin(Math.PI*p):0;
        const angle=(180*(1-p)).toFixed(3)+'deg',lift=(9*(1-p)).toFixed(3)+'px',skew=(-1.25*bend).toFixed(3)+'deg';
        set(plane,'paper-angle',angle);set(plane,'paper-lift',lift);set(plane,'paper-skew',skew);
        set(plane,'plane-visible',exposed?'visible':'hidden');
        // On the departing side the first to peel is nearest us; after
        // the spine the next to land is nearest. All in-flight leaves
        // must stay above the exposed stationary face on either side.
        set(plane,'plane-z',String(active?4+(p<.5?last-i:i):2));
        set(plane,'cut-depth',(active?l.depth*bend:0).toFixed(4)+'px');
        if(i===last){
          if(paper.hasAttribute('data-v25-curled')!==(bend>.005))paper.toggleAttribute('data-v25-curled',bend>.005);
          set(paper,'bend',bend.toFixed(3));set(paper,'paper-curve',paperOutline(bend));
          set(leaf,'back-curve',paperOutline(bend,true));
          if(exposed&&p<.5&&f.coverOpen>0)impression(i,l.frontPage);
        }else if(exposed){
          set(plane,'face-angle',p<.5?'180deg':'0deg');
          set(plane,'face-curve',paperOutline(bend,p<.5));
          set(plane,'bend',bend.toFixed(3));
          if(f.coverOpen>0)impression(i,p<.5?l.frontPage:l.backPage);
        }
      }
      if(!n){
        // The pastedown is the actual opaque title-page SVG riding on the
        // inside of the front cover. It shares the board's hinge (no separate
        // sheet transfer) and is never painted backwards over Genesis.
        set(leaf,'paper-angle',f.coverAngle.toFixed(3)+'deg');set(leaf,'paper-lift',f.coverLift.toFixed(3)+'px');
        set(leaf,'paper-skew','0deg');set(leaf,'plane-visible',f.coverAngle<90?'visible':'hidden');
      }
      // Stationary depth belongs to the beds, never duplicated on a flying
      // layer. Hand off to the reader's exact foot outline as the fan rests.
      const blend=n?ease(clamp((opening-.90)/.10)):1,reveal=ease(clamp(f.coverOpen/.06));
      for(let i=0;i<beds.length;i++){
        set(beds[i],'stock-depth',(i?r.rightDepth:r.leftDepth).toFixed(4)+'px');
        set(beds[i],'bed-opacity',String((1-blend)*reveal));
      }
      set(leaf,'rest-edge',String(blend));if(rightFoot)set(rightFoot,'rest-edge',String(blend));
      // The book-cut tabs belong to the accumulated bed, not to the one
      // last sheet that happens to carry the destination's live ink.
      const leftEdge=n?r.layers.reduce((v,l)=>v+l.sheets*ease(clamp((l.p-.64)/.36)),0)/block.movingSheets:f.coverOpen;
      set(left,'left-edge',leftEdge.toFixed(4));set(right,'right-projected',f.cuts.toFixed(4));
      set(binding,'cover-open',f.coverOpen.toFixed(4));
      set(binding,'cover-z',f.coverAngle>=90?24:0);
      set(back,'right-edge',f.rightEdge.toFixed(4));
      set(left,'left-cuts',(n?leftEdge>.001:f.coverOpen===1)?'visible':'hidden');
      set(right,'right-cuts',f.cuts>0?'visible':'hidden');
      surfaceFlat=f.coverAngle===0&&(!n||f.paperAngle===0);
      if(surfaceFlat){
        // Only the camera is moving now. Drop the 3-D compositing context
        // immediately: do not zoom a previously rasterised miniature of the
        // stationary right page and sharpen it only on the cleanup frame.
        stage.dataset.v25Opening='focus';
        if(live){live.release();book.style.transform=next;camera=next;}
        transient.forEach(el=>{el.style.display='none';});
      }
    };
    let frame,previous,elapsed=0,active=true;
    const capture={capture:true,passive:false};
    // During the shot the book is inert to hit testing, so a tap on the
    // moving paper skips, rather than selects whatever is under it at rest.
    function onInput(event){
      if((event.type==='pointerdown'||event.type==='wheel')&&stage.contains(event.target)){
        shared?.holdTouch?.(event);
        event.preventDefault();event.stopImmediatePropagation();
      }
      finish();
    }
    function finish(){
      if(!active)return;
      active=false;win.cancelAnimationFrame(frame);
      delete stage.dataset.v25Opening;transient.forEach(el=>el.remove());
      leaf.removeAttribute('data-v25-pastedown');paper.removeAttribute('data-v25-curled');
      sheets.forEach(c=>{c.width=c.height=0;});images.clear();
      front?.remove();if(front)delete binding.querySelector('.v25-binding-title').dataset.sharedFace;
      live?.release();book.style.transform=readerTransform;
      for(const [element,last] of pending)for(const key of last.keys())element.style.removeProperty(key);
      for(const type of ['pointerdown','keydown','wheel'])win.removeEventListener(type,onInput,true);
      doc.removeEventListener('visibilitychange',finish);motion.removeEventListener?.('change',finish);
      win.removeEventListener('pagehide',finish);
    }
    function step(now){
      // Preparing real intermediate print or a delayed compositor frame
      // can cost a beat. Slow down rather than skipping across the gutter.
      if(previous!==undefined)elapsed+=Math.min(48,Math.max(0,now-previous));
      previous=now;
      render(elapsed);
      // Leave the exact resting camera on screen for a frame. Cleanup only
      // removes the motion styles; it doesn't paint or restore any page.
      frame=win.requestAnimationFrame(elapsed>=duration?finish:step);
    }
    render(0);stage.dataset.v25Opening='transform';
    if(front){
      const r=front.getBoundingClientRect(),s=stage.getBoundingClientRect();
      if(r.width&&r.height){seam=shared.correction({x:r.left-s.left,y:r.top-s.top,w:r.width,h:r.height},shared.initialRect(stage));render(0);}
      shared.handoff();
    }
    for(const type of ['pointerdown','keydown','wheel'])win.addEventListener(type,onInput,capture);
    doc.addEventListener('visibilitychange',finish);motion.addEventListener?.('change',finish);
    win.addEventListener('pagehide',finish);
    frame=win.requestAnimationFrame(step);
    return {finish,get active(){return active;},reframe(next){
      if(!active)return;
      pose=next;readerTransform=book.style.transform;camera=null;
      render(elapsed);
    }};
  }
  return {play,playForeedge,shot,paperOutline,drawMarks,DURATION,MOBILE_DURATION,PAPER_FLAT};
});
