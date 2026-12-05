/* The photographed fore-edge index, printed once in physical sheet coordinates.
   Geometry can turn or split this one impression, but may not re-order its ink. */
((root,factory)=>{const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.V25ForeedgeIndex=api;})(typeof window==='undefined'?globalThis:window,()=>{
 'use strict';
 const paperWidth=148,height=704,cache=new WeakMap(),clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
 function positions(index,books,total,firstSpread){
   return index.GROUPS.filter(g=>books[g.members[0]]).map(g=>{
     // carrierSheet names the right boundary of a leaf (<= split is left).
     // Place the ink at the centre of that very leaf, not on its successor.
     const bookIndices=g.members.filter(i=>books[i]),carrier=clamp(index.carrierSheet(books[bookIndices[0]])-firstSpread/2-1,0,total-1);
     return {groupIndex:g.index,label:g.label,nt:g.nt,face:g.face,track:g.track,bookIndices,carrier,percent:g.percent,
       x:paperWidth*(carrier+.5)/total,y:height*g.percent/100};
   });
 }
 function prepare(doc,books,pageCount,firstSpread=0){
   const totalSheets=Math.ceil((pageCount-firstSpread)/2),index=doc.defaultView?.PaperEdgeIndex;
   if(!index||!books?.length||!(totalSheets>0))return null;
   const hit=cache.get(doc);if(hit&&hit.books===books&&hit.firstSpread===firstSpread&&hit.totalSheets===totalSheets)return hit.value;
   const canvas=doc.createElement('canvas');canvas.dataset.v25ForeedgeAtlas='';canvas.width=444;canvas.height=1408;
   const surface=()=>{const n=doc.createElement('canvas');n.width=canvas.width;n.height=canvas.height;return n;};
   const paper=surface(),cuts=surface(),combined=canvas.getContext('2d');let c=paper.getContext('2d');
   if(!c||!combined)return null;
   const marks=positions(index,books,totalSheets,firstSpread);
   c.scale(canvas.width/paperWidth,canvas.height/height);
   const ground=c.createLinearGradient(0,0,paperWidth,0);
   for(const [n,col] of [[0,'#d7c6a4'],[.05,'#ede0c5'],[.44,'#f3e8d0'],[.85,'#e7d8ba'],[1,'#cdb893']])ground.addColorStop(n,col);
   c.fillStyle=ground;c.fillRect(0,0,paperWidth,height);
   for(let i=0;i<totalSheets;i++){
     const grain=((Math.imul(i+11,162564379)>>>9)%99)/99;
     const x=paperWidth*(i+.5)/totalSheets;c.fillStyle='rgba(97,66,36,'+(.07+.21*grain)+')';c.fillRect(x,0,.09+.10*grain,height);
   }
   // One consistent set of ink and scoop shapes. The moving parts can
   // crop individual cuts without ghosting a differently registered atlas.
   c=cuts.getContext('2d');if(!c)return null;cuts.dataset.v25ForeedgeAtlas='';
   c.scale(canvas.width/paperWidth,canvas.height/height);
   const pocket=(x,y,w,h)=>{c.beginPath();c.moveTo(x+w,y);c.bezierCurveTo(x-w*.25,y,x-w*.25,y+h,x+w,y+h);c.closePath();};
   for(const g of marks){
     // Shared first/last carriers stay on the edge. The scoop extends into the
     // block; never wrap Revelation's label back onto the first folio.
     const near=marks.filter(k=>k!==g&&Math.abs(k.y-g.y)<26);
     const dx=near.reduce((n,k)=>Math.min(n,Math.abs(k.x-g.x)),Infinity);
     const w=clamp(dx*.85,5.2,10.6),h=g.face==='stack'&&g.bookIndices.length>2?40:35;
     const x=clamp(g.x-w*.53,.4,paperWidth-w-.45),y=g.y-h/2;
     const x0=Math.max(0,x-1.1),x1=Math.min(paperWidth,x+w+1);
     g.rect={x:x0,y:y-1.8,w:x1-x0,h:h+3.6};
     c.save();pocket(x-.7,y-1.35,w+1.1,h+2.7);c.fillStyle='#b6a584';c.fill();pocket(x-.45,y,w+.9,h);c.fillStyle='#fff5da';c.fill();
     pocket(x+1.2,y+1.3,w-1.2,h-2.6);c.fillStyle=g.nt?'#903c35':'#38322e';c.fill();c.clip();
     c.fillStyle='#ffedbd';c.textAlign='center';c.textBaseline='middle';
     const chars=Array.from(g.label),cx=x+w*.65;
     const ink=(str,xx,yy,size,width)=>{c.font='600 '+size+'px "PaperHeading","Songti SC",serif';c.fillText(str,xx,yy,width);};
     if(g.face==='shared'){
       // As on the interactive cut: one shared stem and its two suffixes,
       // not three generic labels or the name of a different book.
       ink(chars[0],x+w*.47,g.y,9.4,w*.43);
       ink(chars[1],x+w*.80,g.y-5,8.4,w*.37);ink(chars[2],x+w*.80,g.y+5,8.4,w*.37);
     }else if(g.face==='john-jude'){
       ink('约',cx,g.y-8,8.9,w*.74);ink('123',cx,g.y,6.4,w*.76);ink('犹',cx,g.y+9,8.9,w*.74);
     }else{
       const step=Math.min(11,(h-4)/chars.length);
       for(let i=0;i<chars.length;i++)ink(chars[i],cx,g.y+(i-(chars.length-1)/2)*step,Math.min(11,step+.3),w*.77);
     }
     c.restore();
   }
   combined.drawImage(paper,0,0);combined.drawImage(cuts,0,0);
   const value={canvas,paper,cuts,totalSheets,paperWidth,height,marks};cache.set(doc,{books,firstSpread,totalSheets,value});return value;
 }
 return {positions,prepare,paperWidth,height};
});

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
  function create(stage,{pose,paint,paintLeaf=paint}){
    const win=stage.ownerDocument.defaultView,B=win.V25PaperBlock;
    let stop=null;
    function start({block,onFinish,onCancel}){
      stop?.();const {from,to,direction:dir}=block;
      if(!dir){onFinish();return;}
      const a=pose(),doc=stage.ownerDocument,view=doc.createElement('canvas'),textures=new Map();
      // C is a comparison build of the Dec 4 reader. The history algorithms and
      // paper remain B's: replace only its directory shot, never its cold opening.
      const {w,h}=a,E=win.PaperEdgeIndex,D=win.BIBLE_DATA,depth=stage.dataset.edgeProfile==='slim'?.7:1;
      const touch=win.matchMedia('(pointer:coarse)').matches||w<600;
      const layoutAt=spread=>E.layout(D.books,D.pages.length,spread,depth).bounds;
      const first=layoutAt(from),last=layoutAt(to),board=a.board;
      // Each sample is the location of the inner reading surface in the SAME
      // physical case. Its gutter can slide as stock transfers; the case cannot.
      const leftOf=b=>b.leftExtent+7+(board.width-974-b.leftExtent-b.rightExtent)/2;
      const samples=board?Array.from({length:33},(_,i)=>leftOf(layoutAt(mix(from,to,i/32)))):null;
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
      shell.style.cssText='position:absolute;inset:0;z-index:29;overflow:hidden;pointer-events:none;background:#e8e1d4';
      world.className='v25-cut-world';world.style.cssText='position:absolute;left:0;top:0;width:960px;height:704px;transform-origin:0 0;pointer-events:none;will-change:transform';
      shell.append(world,view);
      function clipToCase(b){
        // Geometry lives inside the lip, on the desk side of the perimeter.
        // In particular a tilted paper corner may not repaint black leather.
        const lip=4*b.scale,L=b.ox+lip,T=b.oy+lip,R=b.ox+b.width*b.scale-lip,H=b.oy+(b.bottom-b.top)*b.scale-lip;
        shell.style.clipPath='inset('+T+'px '+(w-R)+'px '+(h-H)+'px '+L+'px round '+(3*b.scale)+'px)';
      }
      if(board)clipToCase(board);
      // Use the actual edge-index controller/markup. Left and right refer to
      // different split points while sheets are airborne; one global "current
      // spread" would duplicate those sheets (and their printed index).
      const holders={},models={},lastSheets={},feet={};
      const ink=win.V25ForeedgeIndex?.prepare(doc,D.books,D.pages.length,0);
      const cutsByLayer=new Map();
      if(ink)for(const l of B.riffle(block,0).layers){
        const u=dir>0?(l.frontPage-1)/2:l.frontPage/2,v=dir>0?l.backPage/2:(l.backPage-1)/2;
        const low=Math.min(u,v),hi=Math.max(u,v);
        // Only the carriers that have left BOTH beds may travel with a packet.
        // The boundary printed on a shared cut is not also stamped on a flying leaf.
        const marks=ink.marks.filter(m=>m.bookIndices.every(i=>{const n=E.carrierSheet(D.books[i]);return n>low&&n<=hi;}));
        cutsByLayer.set(l.index,{u,v,marks});
      }
      function movingCut(g,l){
        const flight=cutsByLayer.get(l.index);if(!flight?.marks.length)return;
        const src=ink.cuts,px=src.width/ink.paperWidth,py=src.height/ink.height;
        const [ax,ay]=g.front[1],[bx,by]=g.back[1],dx=bx-ax,dy=by-ay;
        if(Math.abs(dx)<.45)return; // Less than an actual projected cut; no invented printable width.
        for(const m of flight.marks){
          const f=Math.max(0,Math.min(1,(m.carrier+.5-flight.u)/(flight.v-flight.u))),r=m.rect;
          const width=Math.min(Math.abs(dx),Math.abs(dx)*r.w*ink.totalSheets/(ink.paperWidth*Math.abs(flight.v-flight.u))),x=ax+f*dx;
          const left=Math.min(ax,bx)+Math.max(0,Math.min(Math.abs(dx)-width,x-Math.min(ax,bx)-width/2));
          c.save();c.translate(left,ay+(left-ax)*dy/dx+r.y);
          c.transform(1,dy/dx,0,1,0,0);
          c.drawImage(src,r.x*px,r.y*py,r.w*px,r.h*py,0,0,width,r.h);c.restore();
        }
      }
      for(const side of ['left','right']){
        if(board){
          const foot=feet[side]=doc.createElement('div');
          foot.className='paper-edge-host d-foot';foot.style.left=(side==='left'?0:480)+'px';world.append(foot);
        }
        const holder=holders[side]=doc.createElement('div');holder.className='v25-cut-bed';holder.dataset.side=side;world.append(holder);
        const model=models[side]=E.create(holder,{books:D.books,pageCount:D.pages.length,depthScale:depth,splitLeaves:true});
        model.element.querySelector('.edge-index__leaf[data-side="'+(side==='left'?'right':'left')+'"]').style.display='none';
      }
      function updateBeds(state){
        for(const side of ['left','right']){
          const sheets=state[side+'Sheets'];
          if(lastSheets[side]===sheets)continue;lastSheets[side]=sheets;
          holders[side].hidden=!sheets;
          if(board)feet[side].innerHTML=win.PaperEdges.render(side,sheets*block.sheetDepth,.16);
          models[side].update({spread:2*(side==='left'?sheets:block.totalSheets-sheets),turning:true});
        }
      }
      const faces=dir>0?[from,to+1,from+1,to]:[to,from+1,from,to+1];
      const stockTurn=350+460*Math.sqrt(block.movingSheets/block.totalSheets);
      const pull=!board&&needsRoom?170:0,land=pull+stockTurn,settle=board?.whole?0:230,
        dpr=board?Math.min(win.devicePixelRatio||1,2,Math.max(1,Math.sqrt(5000000/(w*h)))):Math.min(win.devicePixelRatio||1,2,Math.sqrt(900000/(w*h)));
      view.width=Math.max(1,Math.floor(w*dpr));view.height=Math.max(1,Math.floor(h*dpr));
      view.className='v25-packet-view';view.setAttribute('aria-hidden','true');
      let c,frame,t=0,previous=null,next=0,committed=false,ended=false,lastCamera;
      const motion=win.matchMedia('(prefers-reduced-motion: reduce)');
      function release(){
        if(ended)return;ended=true;if(stop===cancel)stop=null;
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
      const pending=[...new Set(B.riffle(block,0).layers.flatMap(l=>[l.frontPage,l.backPage]))].filter(i=>!faces.includes(i));
      function prepare(i,detail){
        if(textures.has(i))return;
        const d=detail?Math.min(board?3:1.4,Math.max(1,a.scale*dpr)):.48;
        textures.set(i,B.texture(doc,d,(c,d)=>(detail?paint:paintLeaf)(c,i,d)));
      }
      function draw(cam,p){
        const state=B.riffle(block,p);
        updateBeds(state);
        world.style.transform='matrix('+cam.scale+',0,0,'+cam.scale+','+cam.x+','+cam.y+')';
        c.setTransform(view.width/w,0,0,view.height/h,0,0);c.clearRect(0,0,w,h);
        c.translate(cam.x,cam.y);c.scale(cam.scale,cam.scale);
        if(!board){c.fillStyle='#654f3c';c.fillRect(-6,-5,972,716);}
        image(c,faces[0]);image(c,faces[1],B.W);
        const print=(ctx,back,l,lo,hi)=>{
          const i=back?l.backPage:l.frontPage;prepare(i,false);B.strip(ctx,textures.get(i),lo,hi);
        };
        // Ink on a moving cut is drawn as part of its paper, not as an overlay
        // over every sheet. Later, nearer paper can therefore occlude it.
        B.drawRiffle(c,block,board?{...state,leftDepth:0,rightDepth:0,layers:[]}:{...state,layers:[]},print);
        const flight=state.layers.filter(l=>l.p>0&&l.p<1).sort((a,b)=>Math.abs(b.p-.5)-Math.abs(a.p-.5));
        for(const l of flight){
          const g=B.geometry({direction:dir,totalSheets:block.totalSheets,movingSheets:l.sheets,movingDepth:l.depth},l.p,!!board);
          B.turn(c,g,(ctx,back,lo,hi)=>print(ctx,back,l,lo,hi));movingCut(g,l);
        }
        shell.style.opacity=board?"1":String(Math.min(1,t/75,Math.max(0,(land+settle-t)/100)));
      }
      function step(now){
        if(ended)return;
        try{
          if(next<faces.length){
            prepare(faces[next++],true);
          }else{
            if(previous!==null)t+=Math.min(48,Math.max(0,now-previous));previous=now;
            if(pending.length)prepare(pending.shift(),false);
            if(!view.isConnected){if(board)stage.classList.add('v25-fixed-turn');stage.appendChild(shell);}
            if(t>=land&&!committed){
              // Position the vector reader underneath the still-opaque wide
              // shot. Its actual final camera, not an estimated anchor, is
              // the endpoint. No later frame may write history or a bookmark.
              committed=true;onFinish();if(ended)return;lastCamera=pose();if(board&&!board.whole&&lastCamera.board)clipToCase(lastCamera.board);
            }
            if(t>=land+settle){release();return;}
            const p=ease((t-pull)/stockTurn),wide=shot(mix(from,to,p));
            const cam=committed?camera(wide,lastCamera,ease((t-land)/settle),w,h):pull?camera(a,wide,ease(t/pull),w,h):wide;
            draw(cam,p);
          }
          frame=win.requestAnimationFrame(step);
        }catch{skip();}
      }
      stop=cancel;
      try{
        c=view.getContext('2d',{alpha:true});if(!c||w<=0||h<=0){skip();return;}
        motion.addEventListener?.('change',skip);view.addEventListener('contextlost',skip);
        doc.addEventListener('visibilitychange',visibility);win.addEventListener('pagehide',cancel);
        win.addEventListener('keydown',input,true);win.addEventListener('pointerdown',input,{capture:true,passive:false});
        frame=win.requestAnimationFrame(step);
      }catch{skip();}
    }
    return {start,cancel:()=>stop?.()};
  }
  return {create};
});
