/* Mobile book-opening only. Record actual recto/verso impressions once,
   then move independent, opaque pieces on a common compositor clock. The
   original PDF spread underneath is the print master during the approach. */
(() => {
  'use strict';
  const W=480,H=704,N=2,clamp=x=>Math.min(1,Math.max(0,x));
  const mat=(a,b,d,x,y)=>'matrix('+[a,b,0,d,x,y].map(v=>+v.toFixed(6)).join(',')+')';
  // Do not interpolate arbitrary matrix() values on curved paper. At the
  // fore-edge a nearly singular CSS matrix decomposes into huge rotations /
  // shear, which can draw a triangle many pages taller between two samples.
  // translate * scaleX * skewY has the same [[k,0],[slope,1]] affine map;
  // because scale is on the LEFT, its shear stays bounded even at zero.
  const plane=(a,b,x,y)=>'translate('+(+x.toFixed(4))+'px,'+(+y.toFixed(4))+'px) scaleX('+(+a.toFixed(6))+') skewY('+(+Math.atan(b).toFixed(6))+'rad)';
  const mix=(a,b,t)=>a+(b-a)*t;
  function play({stage,book,pose,motion,paintFace,paintLeaf,block,shot,drawMarks,duration,paperFlat}){
    const doc=stage.ownerDocument,win=doc.defaultView,B=win.V25PaperBlock,C=win.V25OpeningCover;
    if(!block?.movingSheets||block.direction!==1||!win.Element.prototype.animate||!win.CSS?.supports('zoom','1')||
       typeof paintLeaf!=='function'||typeof paintFace!=='function'||!B||!C)return;
    const originals=['#left-paper','#right-paper'].map(x=>book.querySelector(x+'>svg[data-pdf]')),art=C.face();
    if(!art||!originals.every(Boolean))return;
    const dom=(tag='div')=>doc.createElement(tag),outer=dom(),world=dom(),planes=dom(),tracks=[],raster=[];
    outer.className='v25-opening-surface';outer.dataset.v25OpeningActors='';outer.setAttribute('aria-hidden','true');
    outer.append(world);world.append(planes);
    let active=true,arm=0,deadline=0,clock,worldTrack,bookTrack,landed=false,density=1,start=null;
    const cfg={duration,fill:'both',easing:'linear'},inputs={capture:true,passive:false};
    const css=(el,options)=>Object.assign(el.style,options),px=v=>v+'px';
    function place(el,x,y,w,h){
      css(el,{position:'absolute',left:px(x),top:px(y),width:px(w),height:px(h),transformOrigin:'0 0',pointerEvents:'none'});
      return el;
    }
    place(world,0,0,0,0);place(planes,0,0,0,0);
    function node(parent,x,y,w,h,background){
      const el=place(dom(),x,y,w,h);if(background)el.style.background=background;parent.append(el);return el;
    }
    function canvas(parent,x,y,w,h,d){
      const el=place(dom('canvas'),x,y,w,h);raster.push(el);
      el.width=Math.max(1,Math.ceil(w*d));el.height=Math.max(1,Math.ceil(h*d));
      const c=el.getContext('2d');if(!c)throw Error('no 2d board');
      parent.append(el);el.addEventListener('contextlost',finish);
      return [el,c];
    }
    function anim(el,keys,role,ms=duration){
      const a=el.animate(keys,{...cfg,duration:ms});tracks.push(a);
      a.id='v25-opening-actors-'+role;a.pause();a.currentTime=0;return a;
    }
    function releasePictures(){
      for(const el of raster){el.removeEventListener('contextlost',finish);el.width=el.height=0;}raster.length=0;
    }
    function land(){
      if(!active||landed)return;landed=true;
      // Unclip the real verso and retire the corresponding airborne verso in
      // the SAME task. There is never a blank/duplicated landing frame.
      outer.style.display='none';delete stage.dataset.v25FirstFilm;stage.dataset.v25Opening='focus';
      for(const a of tracks)if(a!==bookTrack){a.onfinish=null;a.cancel();}
      outer.remove();releasePictures();
    }
    function finish(){
      if(!active)return;active=false;win.cancelAnimationFrame(arm);win.clearTimeout(deadline);
      for(const a of tracks){a.onfinish=a.oncancel=null;a.cancel();}tracks.length=0;
      outer.remove();releasePictures();book.style.removeProperty('--v25-ink-zoom');
      delete stage.dataset.v25Opening;delete stage.dataset.v25FirstFilm;delete stage.dataset.v25FirstCamera;
      for(const n of ['pointerdown','wheel','keydown'])win.removeEventListener(n,skip,true);
      doc.removeEventListener('visibilitychange',finish);win.removeEventListener('pagehide',finish);
      motion?.removeEventListener?.('change',finish);
    }
    function skip(e){
      if(e.type!=='keydown'&&stage.contains(e.target)){C.holdTouch?.(e);if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();}
      finish();
    }
    const leafState=B.riffle(block,0).layers;
    const amount=leafState.length,edgeSize=Math.max(1,-pose.left),rightSize=pose.right-2*W;
    // At most 8 * (2 half-width bands) * 2 faces; the core never creates
    // canvases for the pages between these actual physical impressions.
    const preview=Math.min(.85,Math.max(.60,Math.sqrt(2.75e6/(amount*2*W*H))));
    function print(group,i,back,holder){
      const dest=i===block.to||i===block.to+1,side=i-block.to;
      // Target verso becomes large immediately before the handoff. Sample
      // this one leaf at near screen density; the right target is live SVG.
      const d=dest?Math.min(1.8,Math.max(1,shot(paperFlat,pose,true).scale*(win.devicePixelRatio||1))):preview;
      const tex=B.texture(doc,d,(c,r)=>dest?paintFace(c,side,r,{beforeInk:p=>drawMarks(p,originals[side],false),afterInk:p=>drawMarks(p,originals[side],true)}):paintLeaf(c,i,r));
      try{
        for(let j=0;j<N;j++){
          // Extend the shared boundary by half a paper unit to close AA
          // hairlines. Source coordinates are unreversed on a revealed verso.
          const lo=Math.max(0,(back?N-j-1:j)*W/N-.45),hi=Math.min(W,(back?N-j:j+1)*W/N+.45);
          const [el,c]=canvas(holder,0,0,hi-lo,H,d);
          c.drawImage(tex,lo/W*tex.width,0,(hi-lo)/W*tex.width,tex.height,0,0,el.width,el.height);
          el.dataset.v25LeafGroup=group.index;el.dataset.v25LeafFace=back?'back':'front';el.dataset.folio=i;
          group[back?'back':'front'].push({el,lo,keys:[]});
        }
      }finally{B.releaseTexture(tex);}
    }
    const times=new Set([0,paperFlat,duration]);
    for(let t=32;t<paperFlat;t+=32)times.add(t);
    for(let t=paperFlat+55;t<duration;t+=55)times.add(t);
    const ts=[...times].sort((a,b)=>a-b);
    function cameraFrames(){
      const first=shot(0,pose,true),fw=W+rightSize*.12+8;
      const seam=C.correction({x:first.x+W*first.scale,y:first.y-6*first.scale,w:fw*first.scale,h:(H+16)*first.scale},C.initialRect(stage));
      density=Math.max(pose.scale,shot(paperFlat,pose,true).scale);
      const wf=[],bf=[];
      for(const t of ts){
        const f=shot(t,pose,true),k=1-f.coverOpen,sx=mix(1,seam.sx,k),sy=mix(1,seam.sy,k);
        const x=f.x*sx+seam.x*k,y=f.y*sy+seam.y*k,ax=f.scale*sx,ay=f.scale*sy,offset=t/duration;
        wf.push({offset,transform:mat(ax,0,ay,x,y)});
        bf.push({offset,transform:mat(ax/density,0,ay/density,x/density,y/density),opacity:clamp(f.coverOpen/.026)});
      }
      return {wf,bf};
    }
    function compact(frames){
      // Elide constant waiting/landed frames, but retain both boundaries.
      const same=(a,b)=>a.transform===b.transform&&a.opacity===b.opacity&&a.clipPath===b.clipPath;
      return frames.filter((f,i)=>i===0||i===frames.length-1||!same(f,frames[i-1])||!same(f,frames[i+1]));
    }
    try{
      const destLeft=pose.left-6,outerWidth=W+rightSize*.12+8;
      // Actual right stock and its tabs are part of the live reader. Reveal
      // its outer edge behind the physical lid as the binding opens.
      // Clip the real backing stock; a desk-coloured mask would expose a rectangle on the reader's gradient surface.
      const liner=node(planes,0,0,W-destLeft,H+16,'#594334');
      liner.style.borderRadius='6px';
      node(liner,4,5,W-destLeft-8,H+5,'linear-gradient(110deg,#c2b397,#cbbca1 54%,#ad9978)');
      const beds=['left','right'].map(side=>{
        const sign=side==='right'?1:-1,extent=side==='right'?2*W:0;
        const fore=node(planes,0,0,8,H,'repeating-linear-gradient(90deg,#d3c2a3 0,#efe4cb 1.5px,#c1ac8c 2px)');
        const foot=node(planes,0,0,W,1,'linear-gradient(#e5d7be,#c9b796)');
        return {side,sign,extent,fore,foot,fk:[],bk:[]};
      });
      const leftEdge=node(planes,0,0,edgeSize,H+3,'repeating-linear-gradient(90deg,#cebea1 0px,#e7d9bd 2px,#c6b391 3px)');
      for(const n of book.querySelectorAll('.edge-index__group[data-side=left]:not([hidden])')){
        const val=p=>parseFloat(n.style[p])||0;
        const badge=node(leftEdge,edgeSize+val('left'),val('top'),val('width'),val('height'),n.classList.contains('edge-index__nt')?'#a34e43':'#403c33');
        css(badge,{color:'#fff9e9',font:'11px PaperHeading,serif',textAlign:'center',overflow:'hidden'});badge.textContent=n._edgeItem?.label||n.textContent;
      }
      const frontRoot=node(planes,0,0,0,0),backRoot=node(planes,0,0,0,0);
      const groups=leafState.map(l=>({...l,front:[],back:[],wallKeys:[],
        plan:{direction:1,totalSheets:block.totalSheets,movingSheets:l.sheets,movingDepth:l.depth}}));
      for(const g of [...groups].reverse())print(g,g.frontPage,false,frontRoot);
      for(const g of groups){
        // Compositor transforms deform this solid fore-edge; linework is
        // embedded in one CSS surface rather than painted at every angle.
        if(g.depth>.16){
          g.wall=node(backRoot,0,0,8,H,'repeating-linear-gradient(90deg,#d6c4a4 0px,#efe4cd 1.5px,#bfa889 2px)');
          g.wall.dataset.v25LeafGroup=g.index;g.wall.dataset.v25LeafFace='cut';
        }
        print(g,g.backPage,true,backRoot);
      }
      const [lid,dc]=canvas(planes,0,-6,outerWidth,H+16,1);
      dc.drawImage(art,0,0,lid.width,lid.height);lid.dataset.v25FrontBoard='';
      const lk=[],ik=[],rk=[],ek=[];
      for(const t of ts){
        if(t>paperFlat)break;
        const offset=t/paperFlat,f=shot(t,pose,true),p=1-f.paperAngle/180,state=B.riffle(block,p);
        // Each stationary cut has *only* the sheets which have not left or
        // have already landed. Airborne volumes are on their own actors.
        for(const bed of beds){
          const d=state[bed.side+'Depth'],opacity=d?clamp(f.coverOpen/.026):0;
          bed.fk.push({offset,opacity,transform:plane(Math.max(.00001,.55*d/8),bed.sign*.85*d/8,
            bed.extent+(bed.sign<0?-.55*d:0),bed.sign<0?.85*d:0)});
          bed.bk.push({offset,opacity,transform:'translate('+W+'px,'+H+'px) skewX('+bed.sign*.5743+'rad) scale('+bed.sign+','+Math.max(.00001,.85*d)+')'});
        }
        const a=f.coverAngle*Math.PI/180,c=Math.cos(a);
        lk.push({offset,transform:plane(Math.max(.00001,-c),-Math.sin(a)*.038,W,0),opacity:c<0?1:0});
        ik.push({offset,transform:mat(Math.max(.00001,c),0,1,W-(W-destLeft)*Math.max(0,c),-6),opacity:c>0?1:0});
        rk.push({offset,clipPath:'inset(-30px '+px(-rightSize*f.rightEdge-8)+' -40px 480px)'});
        const depth=state.leftSheets/block.movingSheets;
        ek.push({offset,transform:mat(Math.max(.00001,depth),0,1,-edgeSize*depth,0),opacity:depth?1:0});
        for(const g of groups){
          const leaf=state.layers[g.index],q=leaf.p,still=q===0||q===1,
            hidden=f.coverOpen===0,
            frontVisible=q===0?state.waiting?.index===g.index:q<1,
            backVisible=q===1?state.landed?.index===g.index:q>0;
          // Most of the film each packet is motionless in one stack.
          // Keep its ending keyframe for precise timing, without rebuilding
          // the same geometry, numbers and CSS transform strings each time.
          const flags=(hidden?1:0)|(frontVisible?2:0)|(backVisible?4:0);
          if(still&&g.lastQ===q&&g.lastFlags===flags){
            for(const list of g.lists){const k=list[list.length-1];if(g.repeated)k.offset=offset;else list.push({...k,offset});}
            g.repeated=true;continue;
          }
          g.lastQ=q;g.lastFlags=flags;g.repeated=false;
          g.lists??=[...g.front,...g.back].map(b=>b.keys).concat(g.wall?[g.wallKeys]:[]);
          const shape=B.geometry(g.plan,q);
          for(let j=0;j<N;j++){
            const u=j/N,v=(j+1)/N;
            for(const back of [false,true]){
              const x=(back?1-u:u)*W,z=(back?1-v:v)*W,band=g[back?'back':'front'][j];
              const A=shape.point(u,0,back),E=shape.point(v,0,back);
              const h=(E[0]-A[0])/(z-x),b=(E[1]-A[1])/(z-x);
              // Squash the hidden side at the actual edge instead of
              // interpolating through a negative mirrored text transform.
              const show=h>0&&(back?backVisible:frontVisible)&&!hidden;
              band.keys.push({offset,transform:plane(Math.max(.00001,h),b,A[0]+h*(band.lo-x),A[1]+b*(band.lo-x)),opacity:show?1:0});
            }
          }
          if(g.wall){
            const a=shape.front[1],b=shape.back[1];
            g.wallKeys.push({offset,transform:plane((b[0]-a[0])/8,(b[1]-a[1])/8,a[0],a[1]),opacity:!still&&!hidden?1:0});
          }
        }
      }
      const {wf,bf}=cameraFrames();
      stage.dataset.v25Opening='surface';stage.dataset.v25FirstFilm='open';stage.dataset.v25FirstCamera='';
      book.style.setProperty('--v25-ink-zoom',String(density));
      stage.append(outer);worldTrack=anim(world,wf,'camera');bookTrack=anim(book,bf,'ink-camera');
      for(const [el,keys,id] of [[lid,lk,'cover'],[liner,ik,'inside'],[book,rk,'edge-aperture'],[leftEdge,ek,'stock']]){
        const a=anim(el,compact(keys),id,paperFlat);if(el===lid)clock=a;
      }
      for(const bed of beds){anim(bed.fore,compact(bed.fk),'fore-'+bed.side,paperFlat);anim(bed.foot,compact(bed.bk),'foot-'+bed.side,paperFlat);}
      for(const g of groups){
        for(const s of [...g.front,...g.back])anim(s.el,compact(s.keys),'leaf-'+g.index,paperFlat);
        if(g.wall)anim(g.wall,compact(g.wallKeys),'cut-'+g.index,paperFlat);
      }
      for(const n of ['pointerdown','wheel','keydown'])win.addEventListener(n,skip,inputs);
      doc.addEventListener('visibilitychange',finish);win.addEventListener('pagehide',finish);motion?.addEventListener?.('change',finish);
      C.handoff();clock.onfinish=land;bookTrack.onfinish=finish;
      // The rAF timestamp may predate a long reader boot task. Anchor to
      // performance.now *after* static faces and vector zoom were submitted.
      arm=win.requestAnimationFrame(()=>{arm=win.requestAnimationFrame(()=>{
        if(!active)return;start=win.performance.now();
        for(const a of tracks){a.play();a.startTime=start;}
        deadline=win.setTimeout(finish,duration+400);
      });});
    }catch{finish();return;}
    return {finish,get active(){return active;},reframe(next){
      if(!active)return;
      try{
        if(next.left!==pose.left||next.right!==pose.right){finish();return;}
        pose=next;const {wf,bf}=cameraFrames();book.style.setProperty('--v25-ink-zoom',String(density));
        // Preserve all hinge/leaf times during browser chrome or orientation
        // resize. Replace only the two camera curves, without restarting them.
        if(!landed)worldTrack.effect.setKeyframes(wf);
        bookTrack.effect.setKeyframes(bf);
      }catch{finish();}
    }};
  }
  window.V25OpeningActors={play};
})();
