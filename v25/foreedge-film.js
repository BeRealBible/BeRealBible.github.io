/* A section through one closed object, not a film strip of intermediate
   spreads. The two page blocks share a spine, an atlas and a conserved
   number of sheets. All drawing/printing happens before the clock starts. */
(() => {
  'use strict';
  const W=480,H=704,PI=Math.PI,clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,t)=>a+(b-a)*t;
  const ease=t=>(t=clamp(t),t*t*(3-2*t)), u=(t,a,b)=>ease((t-a)/(b-a));
  const times=(k,phone=false)=>k==='jump'?{pull:680,oldFlat:760,side:1830,splitStart:1880,splitEnd:2470,openStart:2530,flat:3720,focus:3810,end:5010}
    :{pull:0,oldFlat:0,side:0,splitStart:0,splitEnd:0,openStart:100,flat:1730,focus:1900,end:phone?3300:3030};
  const n=v=>+v.toFixed(6), translate=(x,y)=>'translate('+n(x)+'px,'+n(y)+'px)';
  // Matching transform functions interpolate directly. A decomposed matrix
  // turning edge-on can otherwise grow a paper-sized spike near det=0.
  const wall=(a,b,x,y)=>translate(x,y)+' scaleX('+n(Math.max(.00001,a))+') skewY('+n(Math.atan(b))+'rad)';
  const mat=(a,b,c,d,x,y)=>'matrix('+[a,b,c,d,x,y].map(n).join(',')+')';
  const cameraTransform=(p,d=1)=>translate(p.x/d,p.y/d)+' scale('+n(p.scale/d)+')';
  function cameraMix(a,b,q,w,h){
    // Move the optical centre in page coordinates, interpolate magnification
    // in stops. Exact endpoints, including a restored bookmark at high zoom.
    if(q<=0)return a;if(q>=1)return b;
    const scale=Math.exp(mix(Math.log(a.scale),Math.log(b.scale),q));
    return {x:w/2-mix((w/2-a.x)/a.scale,(w/2-b.x)/b.scale,q)*scale,
      y:h/2-mix((h/2-a.y)/a.scale,(h/2-b.y)/b.scale,q)*scale,scale};
  }
  function play(o){
    const {stage,book,from,to,indexArt,kind='opening'}=o,doc=stage?.ownerDocument,wnd=doc?.defaultView;
    if(!book||!from||!to||!indexArt||(kind==='jump'&&!indexArt.canvas)||!o.cover||!wnd?.Element?.prototype.animate)return;
    const isJump=kind==='jump',T=times(kind,o.phone),D=indexArt.paperWidth||148,total=to.totalSheets;
    if(!(total>0)||from.totalSheets!==total||!o.pose?.scale)return;
    const desk=book.parentElement;
    if(!desk||!stage.contains(desk)||wnd.getComputedStyle(stage).getPropertyValue('--v25-fe-rig').trim()!=='ready')return;
    let pose={...o.pose},cold=o.initialRect,active=true,committed=!isJump,ready=false,rebuilding=false,epoch=null,arm=0,timeout=0,offset=0;
    let layoutWatch=null,indexWindow=null;
    const make=(tag='div')=>doc.createElement(tag),outer=make(),world=make(),assets=[],tracks=[],parts=[],source=from,target=to;
    const under=make(),backWorld=make(),liveNodes=[];
    under.className='v25-fe-base';under.setAttribute('aria-hidden','true');backWorld.className='v25-fe-world';under.append(backWorld);
    outer.className='v25-foreedge-film';outer.dataset.kind=kind;outer.setAttribute('aria-hidden','true');
    world.className='v25-fe-world';outer.append(world);
    function put(el,cls,w,h){el.className='v25-fe-plane '+cls;el.style.width=w+'px';el.style.height=h+'px';world.append(el);return el;}
    function raster(img,l,r,w,h){
      const el=make('canvas'),s=img.width*(r-l);
      el.width=Math.max(1,Math.ceil(s));el.height=img.height;
      const c=el.getContext('2d');if(!c)throw Error('no book impression');
      if(s>0)c.drawImage(img,img.width*l,0,s,img.height,0,0,el.width,el.height);
      assets.push(el);return put(el,'',w,h);
    }
    function surface(el,style){parts.push({el,style});}
    const extent=(f,side)=>f.index?.bounds?.[side+'Extent']??D*(side==='left'?f.leftSheets:f.rightSheets)/total;
    function wide(f){
      const le=Math.max(8,extent(f,'left')),re=Math.max(8,extent(f,'right')),g=Math.min(32,Math.max(13,Math.min(pose.w,pose.h)*.044)),
        scale=Math.min((pose.w-2*g)/(2*W+le+re+18),(pose.h-2*g)/(H+36),1);
      return {x:pose.w/2-(W+(re-le)/2)*scale,y:pose.h/2-(H/2+1)*scale,scale};
    }
    // Cold opening is not a book jump. The back board and the right-hand
    // page stay on the table; only the front board and the block fastened to
    // it rotate, in one sweep. The selected page is the parting plane.
    function flatModel(ms){
      const q=u(ms,T.openStart,T.flat),l=q*PI,c=Math.cos(l),s=Math.sin(l);
      const dl=D*target.leftSheets/total,le=target.index.bands.left.width,re=target.index.bands.right.width;
      // Before the crest we see the cut of this actual number of sheets.
      // Beyond the crest it settles to the real, fanned reading-edge width.
      // Do not add the two projections: that overshoots and recoils.
      const lw=q<=.5?dl*s:mix(dl,le,-c),rw=re*ease(clamp(q/.68));
      // A rising edge can only tilt over its *projected* width. Transfer
      // the rise to the cut as the paper turns edge-on. Past vertical the
      // page, index and leather all lie on y = slope * (x - spine).
      const slope=.056*s/Math.hypot(c,lw/W,.25),gauge=6*s;
      const run=lw+Math.max(0,-c)*(W+7)+gauge;
      const A={a:c,b:-slope*Math.abs(c)},edgeX=W+c*W,edgeY=A.b*W;
      const end=wide(target),r=cold||{x:pose.w/2-93,y:pose.h/2-135,w:186,h:270},z=r.w/(W+16);
      // Exactly the cold front face, including its seven-pixel case lip.
      const start={x:r.x-(W-8)*z,y:r.y+6*z,scale:z};
      const cam=cameraMix(start,end,ease(clamp((q-.20)/.80)),pose.w,pose.h);
      return {ms,q,l,A,edgeX,edgeY,lw,rw,le,re,slope,gauge,run,cam};
    }
    function model(ms){
      if(!isJump)return flatModel(ms);
      let l,r,f,ratio,whole=false,phase='opening';
      if(isJump&&ms<T.side){
        const q=u(ms,T.oldFlat,T.side);l=PI*(1-.5*q);r=PI*.5*q;f=source;phase='source';ratio=source.leftSheets/total;
      }else if(ms<T.openStart){
        const q=isJump?1:u(ms,75,T.side);l=r=PI*.5*q;whole=true;phase='side';
        ratio=mix(source.leftSheets/total,target.leftSheets/total,isJump?u(ms,T.splitStart,T.splitEnd):1);f=isJump&&ms<T.splitEnd?source:target;
      }else{
        const q=u(ms,T.openStart,T.flat);l=PI*.5*(1+q);r=PI*.5*(1-q);ratio=target.leftSheets/total;f=target;phase='target';
      }
      const dl=ratio*D,dr=D-dl,tilt=.033*Math.max(Math.sin(l),Math.sin(r));
      function axis(a,left){
        const s=Math.sin(a),c=Math.cos(a),free=left?dl:dr;
        // Once the stack is lying on the desk, the cut is fanned out as on
        // the real printed book. This is optical projection, not extra leaves.
        const flat=(left?clamp((a-PI*.58)/(PI*.42)):clamp((PI*.42-a)/(PI*.42)));
        const fan=whole||!free?0:ease(flat)*Math.min(1.65,extent(f,left?'left':'right')/free);
        return {a:c,b:tilt*s,d:-s-fan,e:tilt*c};
      }
      const A=axis(l,true),B=axis(r,false);
      const pt=(m,x,z,y=0)=>[W+m.a*x+m.d*z,y+m.b*x+m.e*z];
      const xs=[];
      for(const [m,z] of [[A,dl+3],[B,-dr-3]])for(const x of [-8,W+8])for(const depth of [0,z])xs.push(pt(m,x,depth)[0]);
      const min=Math.min(...xs),max=Math.max(...xs),g=Math.min(32,Math.max(13,Math.min(pose.w,pose.h)*.044));
      const scale=Math.min((pose.w-2*g)/(max-min+14),(pose.h-2*g)/(H+52),1);
      let cam={x:pose.w/2-(max+min)/2*scale,y:pose.h/2-(H/2+tilt*W/2)*scale,scale};
      if(!isJump&&ms<T.side){
        const c=cold||{x:pose.w/2-93,y:pose.h/2-135,w:186,h:270},s=c.w/(W+16);
        const q=u(ms,0,T.side),z=Math.min(scale,Math.exp(mix(Math.log(s),Math.log(scale),q)));
        // Track the BOOK'S moving silhouette, not the old world-coordinate
        // centre of its front cover. Otherwise a thick front block can exit
        // the phone's frame on its way to the side-on shot.
        cam={x:mix(c.x+c.w/2,pose.w/2,q)-(max+min)/2*z,
          y:mix(c.y+c.h/2,pose.h/2,q)-(H/2+2+tilt*W/2)*z,scale:z};
      }
      if(isJump&&ms<T.side){
        const q=u(ms,T.oldFlat,T.side-120),old=wide(source),z=Math.min(scale,Math.exp(mix(Math.log(old.scale),Math.log(scale),q)));
        const hx=(max+min)/2,home=W+(extent(source,'right')-extent(source,'left'))/2;
        cam={x:pose.w/2-mix(home,hx,u(ms,T.oldFlat,T.oldFlat+200))*z,y:pose.h/2-(H/2+1+tilt*W/2)*z,scale:z};
      }
      if(ms>=T.openStart)cam=cameraMix(cam,wide(target),u(ms,T.flat-450,T.flat),pose.w,pose.h);
      if(isJump&&ms<T.pull)cam=cameraMix(committed?o.pose:livePose,wide(source),u(ms,0,T.pull),pose.w,pose.h);
      return {ms,f,l,r,A,B,dl,dr,ratio,phase,whole,pt,cam};
    }
    // A zero-width surface is hidden, never drawn mirrored or as a fuzzy
    // semi-transparent face. Face changes happen behind the real leather.
    function projected(m,p,sign=1,show=true){const [x,y]=p,a=m.a*sign;
      return {transform:wall(a,m.b*sign,x,y),opacity:show&&a>.0005?1:0};}
    const openFraction=g=>g.whole?0:clamp(g.l/(PI*.5)-1);
    // Project both the real index sleeve and its distant cut from the same
    // endpoints. Native minimum hit widths only apply once the book is flat.
    function bandPose(g,side,f){
      const b=f.index.bands[side],left=side==='left',m=left?g.A:g.B,d=left?g.dl:g.dr;
      const p0=g.pt(m,W,left?d:0),p1=g.pt(m,W,left?0:-d),q=u(openFraction(g),.58,1);
      return [mix(p0[0],b.x,q),mix(p0[1],0,q),mix(p1[0],b.x+b.width,q),mix(p1[1],0,q)];
    }
    function cropSides(f,which){
      const split=f.leftSheets/total;
      for(const left of [true,false]){
        const lo=left?0:split,hi=left?split:1;if(hi<=lo)continue;
        const side=left?'left':'right',w=(hi-lo)*D,b=f.index.bands[side];
        const rect=put(make(),'',w,H);rect.style.overflow='hidden';rect.dataset.foreedgeSide=side;
        rect.dataset.folio=String(f.spread);rect.dataset.part=which;
        const sourceCut=indexArt.canvas,base=indexArt.paper,marks=indexArt.cuts;
        const original=raster(sourceCut,lo,hi,w,H);rect.append(original);
        // Narrow, prepared sheets only; never an intermediate page or viewport
        // bitmap. Move the registered thumb impressions to the photographed
        // open cut while the dense paper gently fans outward. Sampling this
        // 13-frame contact sheet requires one compositor translation for a
        // block, not a native track and layer for every book in the canon.
        const frames=13,tw=Math.max(1,Math.ceil(w*1.22)),th=H;
        const sprite=make('canvas');sprite.width=tw*frames;sprite.height=th;assets.push(sprite);
        const cx=sprite.getContext('2d');if(!cx||!base||!marks)throw Error('missing registered cuts');
        const byId=new Map(indexArt.marks.map(m=>[m.groupIndex,m]));
        for(let frame=0;frame<frames;frame++){
          const q=frame/(frames-1),x0=frame*tw;cx.save();cx.beginPath();cx.rect(x0,0,tw,th);cx.clip();
          if(frame===0){cx.drawImage(sourceCut,lo*sourceCut.width,0,(hi-lo)*sourceCut.width,sourceCut.height,x0,0,tw,th);cx.restore();continue;}
          cx.drawImage(base,lo*base.width,0,(hi-lo)*base.width,base.height,x0,0,tw,th);
          for(const i of f.index.groups){if(i.side!==side)continue;
            const r=byId.get(i.groupIndex)?.rect;if(!r)continue;
            const px=mix((r.x-lo*D)/w,(i.x-b.x)/b.width,q)*tw,
              pw=mix(r.w/w,i.width/b.width,q)*tw,py=mix(r.y,i.y,q),ph=mix(r.h,i.height,q);
            cx.drawImage(marks,r.x/D*marks.width,r.y/H*marks.height,r.w/D*marks.width,r.h/H*marks.height,x0+px,py,pw,ph);
          }
          cx.restore();
        }
        Object.assign(sprite.style,{position:'absolute',left:0,top:0,width:(w*frames)+'px',height:H+'px',transformOrigin:'0 0'});rect.append(sprite);
        const on=g=>!g.whole&&(which==='both'||g.phase===which),amount=g=>u(openFraction(g),.10,.64);
        surface(rect,g=>{
          const [x,y,end,ey]=bandPose(g,side,f),v=openFraction(g),reveal=u(v,.68,.91);
          // One opaque cutter uncovers the actual native thumb pockets from
          // top to bottom AFTER their x/y registrations agree. There are
          // never two translucent impressions of a letter on the same pixel.
          return {transform:wall((end-x)/w,(ey-y)/w,x,y),opacity:on(g)&&v<.92?1:0,
            clipPath:'inset('+n(reveal*100)+'% 0 0 0)'};
        });
        surface(sprite,g=>{
          const idx=Math.round((frames-1)*amount(g));return {transform:translate(-idx*w,0),
            opacity:idx&&on(g)?1:0,easing:'steps(1,end)'};
        });
      }
    }
    // Native ink stays in its own .paper, under its original stylesheet
    // and at the final reading DPI. This includes selected verses and badge
    // hit rectangles, which are intentionally transparent ONLY in that tree.
    function mountLive(){
      for(const f of new Set([source,target])){f.svg(0);f.svg(1);}
      function add(el,get,tag){if(!el)throw Error('missing book surface');liveNodes.push({el,get,tag});}
      const flat=g=>g.whole?0:clamp((g.l-PI*.5)/(PI*.5));
      const exact=g=>!g.whole&&flat(g)>1-1e-6;
      const on={transform:'none',opacity:1},off={transform:'none',opacity:0};
      for(const left of [false,true]){
        const side=left?'left':'right';
        add(book.querySelector('#'+side+'-half'),g=>{
          if(exact(g))return on;if(g.whole)return off;
          const m=left?g.A:g.B,p=g.pt(m,left?W:0,0);
          p[0]-=left?0:W;
          return projected(m,p,left?-1:1);
        },'live-'+side);
        // The reading cover is broader than a bare sheet because the
        // photographed page edges fan outward. Attach its inner end to the
        // hinge and its far end to the underside of the physical block.
        add(book.querySelector(left?'.v25-front-binding':'#reference-cover'),g=>{
          if(exact(g))return on;if(g.whole)return off;
          const m=left?g.A:g.B,edge=extent(g.f,side),ww=W+edge+7,x0=left?-edge-7:W;
          const far=g.pt(m,W+7,left?g.dl:-g.dr),a=left?(W-far[0])/ww:(far[0]-W)/ww;
          const p=left?far:[W,0],yd=left?-far[1]:far[1];
          return {transform:wall(a,yd/ww,p[0]-x0,p[1]),opacity:a>.001?u(flat(g),.02,.12):0};
        },'binding-'+side);
        const leaf=book.querySelector('.edge-index__leaf[data-side="'+side+'"]');
        add(leaf,g=>{
          if(exact(g))return on;if(g.whole)return off;
          const base=g.f.index.bands[side],[x,y,end,ey]=bandPose(g,side,g.f),
            ax=(end-x)/base.width,by=(ey-y)/base.width;
          // The whole native index wing is a SINGLE surface, with all its
          // actual buttons already attached and precisely registered.
          return {transform:wall(ax,by,x-ax*base.x,y-by*base.x),opacity:flat(g)>.55?1:0};
        },'native-index-'+side);
      }
      add(book.querySelector('.gutter'),g=>({opacity:g.whole?0:u(flat(g),.26,.91)}),'gutter');
    }
    function setup(){
      if(!isJump){setupFlat();return;}
      // The back boards and the cut across the top of each page block make
      // them solids even viewed at grazing angles. Two cover plies sit OUTSIDE D.
      for(const left of [false,true]){
        const leather=put(make(),'v25-fe-leather',W+16,H+16);backWorld.append(leather);
        surface(leather,g=>{const m=left?g.A:g.B,z=left?g.dl+3:-g.dr-3;
          return projected(m,g.pt(m,left?W+8:-8,z,-6),left?-1:1,g.whole);});
        // The head of an edge-on book also shows the slim leather plies.
        // Connect the upper ends of the boards to their actual fore-edge
        // lips instead of leaving the paper block hovering above its case.
        const cap=put(make(),'v25-fe-leather',W+12,2.3);backWorld.append(cap);
        surface(cap,g=>{const m=left?g.A:g.B,[x,y]=g.pt(m,-5,left?g.dl+3:-g.dr-3,-4);
          const span=Math.hypot(m.a,m.b);return {transform:translate(x,y)+' rotate('+n(Math.atan2(m.b,m.a))+'rad) scaleX('+n(span)+')',
            opacity:g.whole&&g.r>.04||!g.whole&&Math.abs(m.b)>.002?1:0};});
        // Real cut across the head: soft, tightly packed paper. A repeating
        // CSS gradient on the nearly edge-on top used to alias into teeth.
        const top=put(make('canvas'),'v25-fe-head',W,D);backWorld.append(top);assets.push(top);top.width=144;top.height=632;
        const ink=top.getContext('2d');if(!ink)throw Error('no top stock');
        const shade=ink.createLinearGradient(0,0,144,0);shade.addColorStop(0,'#d6c9b2');shade.addColorStop(.45,'#e6dcc8');shade.addColorStop(1,'#e1d6be');
        ink.fillStyle=shade;ink.fillRect(0,0,144,632);
        for(let i=0;i<632;i++){ink.fillStyle=i%5===0?'#65574112':'#fbf4e513';ink.fillRect(0,i,144,1);}
        surface(top,g=>{const m=left?g.A:g.B,depth=left?g.dl:g.dr,
          [x,y]=g.pt(m,0,left?0:-g.dr);
          // Preserve a positive determinant throughout rather than encoding
          // a reflection into a flattened native animation near the horizon.
          return {transform:mat(m.a,m.b,m.d*(depth/D),m.e*(depth/D),x,y),opacity:g.ms>40&&depth>.001&&Math.abs(m.e*m.a-m.d*m.b)>.001?1:0};});
      }
      if(isJump&&source.spread!==target.spread){cropSides(source,'source');cropSides(target,'target');}
      else {cropSides(target,'both');}
      const full=raster(indexArt.canvas,0,1,D,H);full.dataset.foreedgeSide='whole';
      surface(full,g=>{const p=g.pt(g.A,W,g.dl);return {transform:wall(-g.A.d,-g.A.e,p[0],p[1]),opacity:g.whole&&-g.A.d>.001?1:0};});
      // A shallow compression shadow travels over the fixed atlas; the ink
      // never slides from leaf to leaf. The two covers stay at the same
      // physical outer boundaries while the thumb finds the new opening.
      const compression=put(make(),'v25-fe-compression',D,H);
      surface(compression,g=>{const p=g.pt(g.A,W,g.dl);
        return {transform:wall(-g.A.d*g.ratio,-g.A.e*g.ratio,p[0],p[1]),opacity:g.whole&&g.r>PI*.25&&g.dl>.1?1:0};});
      const seam=put(make(),'v25-fe-seam',3.4,H);seam.dataset.foreedgeSeam='';
      surface(seam,g=>{const [x,y]=g.pt(g.A,W,0);return {transform:wall(-g.A.d,-g.A.e,x-.8,y),
        opacity:g.whole&&g.r>PI*.25?.85:0};});
      // Narrow leather lips bracket the fore-edge. They are distinct from the
      // conserved paper mass (even Genesis has a hard front board).
      for(const left of [true,false]){
        const e=put(make(),'v25-fe-leather',3.2,H+10);backWorld.append(e);
        surface(e,g=>{const m=left?g.A:g.B,[x,y]=g.pt(m,W+4,left?g.dl+3.2:-g.dr,-4);
          return {transform:wall(-m.d,-m.e,x,y),opacity:-m.d>.001?(g.whole?1:clamp((Math.sin(g.r)+Math.sin(g.l))*2)):0};});
      }
      mountLive();
      const front=raster(o.cover,0,1,W+16,H+16);front.dataset.foreedgeCover='';
      surface(front,g=>projected(g.A,g.pt(g.A,-8,g.dl+3,-6),1));
    }
    function setupFlat(){
      // Native target paper, frontispieces, note ink and the *actual* index
      // wings stay mounted, at reading resolution, through the final focus.
      // No screenshot of the spread, no atlas resampling, no pocket handoff.
      const on={transform:'none',opacity:1},off={transform:'none',opacity:0};
      function live(selector,tag,get){
        const el=book.querySelector(selector);if(!el)throw Error('missing '+tag);
        liveNodes.push({el,get,tag});
      }
      for(const left of [true,false]){
        const side=left?'left':'right';
        if(!target.svg(left?0:1))throw Error('missing target page');
        live('#'+side+'-half','live-'+side,g=>{
          // The opaque front board already hides the stationary right page.
          // Paint it under the closed cover instead of revealing a cold
          // layer on the first moving frame.
          if(!left||g.q===1)return on;
          // Keep the inside face edge-on under the board rather than
          // waking a full sheet and its leather shadow at the crest.
          if(g.A.a>=0)return {transform:wall(0,0,W,0),opacity:1};
          return {transform:wall(-g.A.a,-g.A.b,g.edgeX,g.edgeY),opacity:1};
        });
        live(left?'.v25-front-binding':'#reference-cover','binding-'+side,g=>{
          if(g.q===1)return on;
          // The opaque front already hides this board. Raster its leather
          // and shadow while closed, not on the first moving frame.
          if(!left)return {transform:wall((W+g.rw+7)/(W+g.re+7),0,0,0),opacity:1};
          // Even before the crest the exposed block needs a backing
          // all the way to the spine, including its outer leather lip.
          const ax=g.run/(W+g.le+7);
          // When only the rim is visible a squeezed box-shadow would
          // otherwise project above and below a nearly empty left block.
          const backing=clamp((g.run-g.gauge)/12);
          return {transform:wall(ax,g.slope*ax,W-g.run+g.le+7,-g.slope*g.run),opacity:backing};
        });
        // The real lower edge extends under the tabs, even with the
        // index hidden. Keep that sliver inside the closed board too.
        if(!left&&book.querySelector('#right-paper-edges .bound-foot')){
          live('#right-paper-edges .bound-foot','foot-right',g=>({
            transform:'scaleX('+n((W+g.rw)/(W+g.re))+')'
          }));
        }
        if(!left){
          // Old WebViews rasterise an animated clip-path on the main
          // thread, leaving bare leather behind the book. Translate a
          // rectangular window and countertranslate the *same* live tabs.
          const leaf=book.querySelector('.edge-index__leaf[data-side="right"]');
          if(!leaf)throw Error('missing right index');
          indexWindow=make();
          indexWindow.className='v25-fe-index-window';
          indexWindow.style.width=(2*W+target.index.bands.right.width)+'px';
          leaf.before(indexWindow);indexWindow.append(leaf);
          liveNodes.push({el:indexWindow,tag:'index-window',get:g=>({transform:translate(g.rw-g.re,0)})});
          liveNodes.push({el:leaf,tag:'native-index-right',get:g=>({transform:translate(g.re-g.rw,0)})});
          continue;
        }
        live('.edge-index__leaf[data-side="left"]','native-index-left',g=>{
          if(!g.q)return off;if(g.q===1)return on;
          const ax=g.lw/g.le;
          return {transform:wall(ax,g.slope*ax,g.edgeX,g.edgeY),opacity:ax>.00001?1:0};
        });
      }
      live('.gutter','gutter',g=>({opacity:u(g.q,.52,.95)}));
      // The native foot scales with the page. Extend its exposed cut
      // under only the part of the index that still stands beyond it.
      const depth=Number(book.querySelector('#left-paper-edges .bound-foot')?.dataset.bottomExtent);
      if(depth>0){
        const cut=put(make(),'v25-fe-head',D,W);
        surface(cut,g=>{
          const open=Math.max(0,-g.A.a),fold=Math.max(0,g.A.a);
          const gap=g.lw-open*g.le;
          // Overlap the native foot's rounded tip and one unit of seam.
          const ax=Math.max(.00001,(gap+Math.min(gap,1+5*open))/D);
          const x=g.edgeX-g.lw,y=H+g.edgeY-g.slope*g.lw;
          // A positive area even at the crest: the underside shears into
          // the narrow paper edge without flipping its normal.
          return {transform:mat(ax,g.slope*ax,-fold,g.slope*fold+(depth+.5)/W,x,y-.5),opacity:gap>.001?1:0};
        });
      }
      const shadow=put(make(),'v25-fe-contact',1,H);
      shadow.style.background='linear-gradient(to right,#3d3027,transparent)';
      surface(shadow,g=>{
        const x=W+Math.max(0,g.A.a)*W,width=Math.min(46*Math.sin(g.l),2*W-x);
        return {transform:wall(width,0,x,0),opacity:.13*Math.sin(g.l)};
      });
      // Trace the actual board, not a second rotating rectangle.
      // Keep the same transform list on both sides of vertical so the
      // compositor never decomposes a reflected, nearly singular matrix.
      const caseW=W+16,caseH=H+16;
      for(const edge of ['fore','head','foot']){
        const upright=edge==='fore',rim=put(make(),'v25-fe-board-edge',upright?1:caseW,upright?caseH:1);
        rim.style.backgroundColor=edge==='head'?'#49382c':'#35261e';
        rim.dataset.caseEdge=edge;
        surface(rim,g=>{
          const x=W-g.run,y=-g.slope*g.run-6;
          // Before the crest the rising index occludes the head.
          const covered=edge==='head'?2*g.slope*Math.max(0,g.A.a)*W:0;
          const sx=g.run/caseW,lip=Math.max(0,g.gauge/2-covered);
          const transform=upright?wall(g.gauge,g.slope*g.gauge,x,y):
            wall(sx,g.slope*sx,x,y+(edge==='head'?0:caseH-lip))+' scaleY('+n(Math.max(.00001,lip))+')';
          return {transform,opacity:lip>.0005?1:0};
        });
      }
      const front=raster(o.cover,0,1,W+16,H+16);front.dataset.foreedgeCover='';
      surface(front,g=>projected(g.A,[W-g.lw-8*g.A.a,-6-g.slope*g.lw-8*g.A.b]));
    }
    // Keep one layout for the live SVG during opening. A saved close-up can
    // be 10x the desk scale. Don't make the moving halves allocate those
    // future tiles, or change CSS zoom and reflow every glyph during focus.
    const deskDensity=!isJump&&pose.scale>wide(target).scale*1.2;
    const samples=new Set([0,T.pull,T.oldFlat,T.side,T.splitStart,T.splitEnd,T.openStart,T.flat,T.focus,T.end]);
    if(!isJump){
      const crest=(T.openStart+T.flat)/2;
      // Hold the opaque cover until its width is below one paper unit.
      for(const d of [-8,-.25,-.02,0,.02,8])samples.add(crest+d);
    }
    for(let x=32;x<T.end;x+=32)samples.add(x);
    // Retain exact states at every book/cover handoff. The small transition
    // window is sub-frame rather than cross-dissolving ink on unequal pages.
    for(const x of [T.side,T.openStart,T.flat])if(x>0){samples.add(x-.015);samples.add(x+.015);}
    const points=[...samples].sort((a,b)=>a-b);
    const eq=(a,b)=>a.transform===b.transform&&a.opacity===b.opacity&&a.clipPath===b.clipPath;
    const thin=list=>list.filter((k,i)=>!i||i===list.length-1||!eq(k,list[i-1])||!eq(k,list[i+1]));
    let bookTrack=null,livePose={...pose};
    function animation(el,frames,name,duration=T.end){
      const a=el.animate(frames,{duration,fill:'both',easing:'linear'});a.id='v25-foreedge-'+name;
      a.pause();a.currentTime=offset;tracks.push(a);
      if(epoch!==null){a.play();a.startTime=epoch;}
      return a;
    }
    let statesNow=[];
    function syncBook(){
      const landing=committed?target:source,reading=livePose,w=pose.w,h=pose.h,full=wide(landing);
      const density=deskDensity?full.scale:Math.max(reading.scale,full.scale);
      // Submit the complete move before frame one. A late 'flat' event
      // must never replace the curve under a running composited camera.
      const states=statesNow;
      book.style.setProperty('--v25-fe-density',density);stage.dataset.v25FeCamera='';
      const k=thin(states.map(g=>{
        const ms=g.ms;
        let p=g.cam;
        if(isJump&&!committed&&ms<T.pull)p=cameraMix(reading,full,u(ms,0,T.pull),w,h);
        if(committed&&ms>T.focus)p=cameraMix(full,reading,u(ms,T.focus,T.end),w,h);
        return {offset:ms/T.end,transform:cameraTransform(p,density)};
      }));
      // Reuse a single native track while the destination is installed under
      // the opaque closed book. Never cancel the actual source reading pose
      // until a replacement transform is ready.
      if(bookTrack)bookTrack.effect.setKeyframes(k);else bookTrack=animation(book,k,'ink-camera');
    }
    function cue(ms,name,fn){
      // Clock only. This does not read the camera or wake JS on every frame.
      const a=animation(outer,[{},{}],'cue-'+name,ms);
      a.onfinish=()=>{if(active&&!rebuilding)fn();};
    }
    function phase(label){
      stage.dataset.v25ForeedgePhase=label;
      // This switch matches selectors under every printed glyph. Keep it
      // constant until retirement; only the diagnostic phase changes.
      if(!isJump&&label==='cover')stage.dataset.v25Opening='foreedge';
    }
    function commit(){
      if(committed||!active)return;
      committed=true;const got=o.onCommit?.();if(!active)return;
      livePose={...pose,...(got?.scale?got:o.getPose?.()||pose)};syncBook();
    }
    function retire(){
      if(!active)return; active=false;wnd.cancelAnimationFrame(arm);wnd.clearTimeout(timeout);layoutWatch?.disconnect();
      for(const a of tracks){a.onfinish=a.oncancel=null;a.cancel();}tracks.length=0;bookTrack=null;
      book.style.removeProperty('--v25-fe-density');delete stage.dataset.v25FeCamera;delete stage.dataset.v25ForeedgePhase;
      if(!isJump)delete stage.dataset.v25Opening;
      if(indexWindow?.firstElementChild)indexWindow.replaceWith(indexWindow.firstElementChild);
      outer.remove();under.remove();for(const c of assets){c.width=c.height=0;}
    }
    function finish(){if(!active)return;
      try{commit();}finally{if(active){retire();o.onDone?.();}}}
    function cancel(){if(!active)return;const shouldCancel=isJump&&!committed;retire();if(shouldCancel)o.onCancel?.();else o.onDone?.();}
    function refresh(){
      // Geometry and the two source impressions are immutable while playing.
      // Computing these matrices once bounds paint work to two page blocks.
      const states=statesNow=points.map(t=>model(t));
      // Opening actors travel in paper coordinates. On rotation, only
      // their cameras change, not the hinge, native tabs or page ink.
      if(isJump||!rebuilding)for(const item of parts){
        const k=thin(states.map(g=>({offset:g.ms/T.end,...item.style(g)})));
        if(item.track)item.track.effect.setKeyframes(k);else item.track=animation(item.el,k,item.el.dataset.foreedgeSide||item.el.dataset.foreedgePage||'surface');
      }
      const fk=thin(states.map(g=>({offset:g.ms/T.end,transform:cameraTransform(g.cam)})));
      if(world._feTrack)world._feTrack.effect.setKeyframes(fk);else world._feTrack=animation(world,fk,'world');
      if(backWorld.firstChild){
        if(backWorld._feTrack)backWorld._feTrack.effect.setKeyframes(fk);else backWorld._feTrack=animation(backWorld,fk,'back-world');
      }
      if(isJump||!rebuilding)for(const node of liveNodes){
        // The tiny cut sprites have the very same clock as the heavy book
        // and share geometry samples. Only the carrier's motion is animated.
        const tags=node.tag.startsWith('cut-');
        // Hold the flat pose through focus. Retiring the local layers
        // at contact makes older WebViews merge and repaint the paper
        // just as the camera starts moving, sometimes losing a tile.
        const k=thin(states.filter((g,i)=>!tags||i%2===0||g.ms%32!==0||i===states.length-1)
          .map(g=>({offset:g.ms/T.end,...node.get(g)})));
        if(node.track)node.track.effect.setKeyframes(k);
        else node.track=animation(node.el,k,node.tag);
      }
      syncBook();
    }
    function reframe(next){
      if(!active||!next?.scale)return;pose={...pose,...next};livePose={...pose};
      try{if(!isJump)cold=(typeof o.initialRect==='function'?o.initialRect(stage):wnd.V25OpeningCover?.initialRect(stage))||cold;
        rebuilding=true;refresh();}catch{finish();}finally{rebuilding=false;}
    }
    try{
      if(typeof cold==='function')cold=cold(stage);
      setup();refresh();
      // The actual live book is already rasterised at reading resolution.
      // On a directory move it pulls back FIRST. During the short flat
      // contact overlap the two images occupy identical page coordinates.
      // Neither desk nor original text is faded. Face visibility follows
      // its physical normal. Only the outside of the closed case occludes
      // the paper, with native surfaces attached continuously through focus.
      // Old and new wings first become identical behind the opaque, intact
      // fore-edge here. Install the already prepared destination now: the
      // whole side-view interval remains available for its native paint.
      if(isJump){
        cue(T.side,'edge',()=>{phase('edge');commit();});
        cue(T.splitStart,'split',()=>phase('split'));
      }else cue(T.flat,'flat',()=>phase('flat'));
      cue(T.openStart,'open',()=>{commit();phase('unfold');});
      cue(T.focus,'focus',()=>phase('focus'));
      cue(T.end,'end',finish);
      stage.append(under,outer);phase(isJump?'withdraw':'cover');ready=true;
      if(!isJump)o.handoff?.();
      const launch=()=>{
        if(!active)return;
        // Play the paused group in one task. Let the native timeline
        // choose its common start when compositing is ready. Backdating
        // it to a stale rAF stamp can eat the hinge on a cold WebView.
        if(isJump)epoch=wnd.performance.now();
        for(const a of tracks){a.play();if(isJump)a.startTime=epoch;}
        timeout=wnd.setTimeout(finish,T.end+1400);
      };
      // All faces/labels and keyframes are prepared above. Wait for their
      // native paused effects to be committed and the real reader to be
      // ready, not for an arbitrary 'one-second' cover timeout.
      const submitted=()=>{if(active)arm=wnd.requestAnimationFrame(()=>{if(active)arm=wnd.requestAnimationFrame(launch);});};
      // A paused effect is not necessarily rasterised in Android WebView.
      // Let the real group enter the compositor in the still, closed part
      // of the shot. Wait for presentation cadence, never seek or replay.
      // At 1/40 speed, a whole second of tile preparation consumes only
      // 25 ms of the initial 100 ms without motion. No delay during focus.
      const warm=()=>{
        const since=wnd.performance.now();
        for(const a of tracks){a.playbackRate=.025;a.play();}
        let last=0,steady=0;
        function sample(now){
          if(!active)return;
          // Three frames at >= ~20 fps; a slow GPU cannot hold us forever.
          steady=last&&now-last<=52?steady+1:0;last=now;
          if(now-since<1000&&(steady<3||now-since<90)){
            arm=wnd.requestAnimationFrame(sample);return;
          }
          try{for(const a of tracks)a.updatePlaybackRate(1);}catch{finish();}
        }
        timeout=wnd.setTimeout(finish,T.end+2400);
        Promise.all(tracks.map(a=>a.ready)).then(()=>{
          if(active)arm=wnd.requestAnimationFrame(sample);
        },()=>{if(active)finish();});
      };
      const armReady=()=>{
        if(!active)return;const r=doc.documentElement.dataset.ruleLayout;
        if(!isJump&&r==='unavailable'){cancel();return;}
        if(!isJump&&r!=='ready'){
          if(!layoutWatch){layoutWatch=new wnd.MutationObserver(armReady);layoutWatch.observe(doc.documentElement,{attributes:true,attributeFilter:['data-rule-layout']});}
          return;
        }
        layoutWatch?.disconnect();layoutWatch=null;
        if(!isJump&&wnd.PAPER_ANDROID===true&&tracks.every(a=>typeof a.updatePlaybackRate==='function')){warm();return;}
        Promise.all(tracks.map(a=>a.ready)).then(submitted,()=>{if(active)finish();});
      };
      armReady();
    }catch{retire();return;}
    return {finish,cancel,reframe,get active(){return active&&ready;}};
  }
  window.V25ForeedgeFilm={play,times};
})();
