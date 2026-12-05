/* Project a solid cut of the existing 480 x 704 paper. Leaf counts belong
   exclusively to PaperBookMaterial.transfer. All dimensions below are in
   paper units, before the camera/DPR transform. No per-leaf textures or DOM. */
((root,factory)=>{
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.V25PaperBlock=api;
})(typeof window==='undefined'?globalThis:window,()=>{
  'use strict';
  const W=480,H=704,clamp=t=>Math.max(0,Math.min(1,t));
  // Store completed ink as an immutable image. Drawing a still-recording
  // text canvas into many projected strips can replay its whole command list.
  function texture(doc,d,paint){
    const Off=doc.defaultView.OffscreenCanvas,w=Math.ceil(W*d),h=Math.ceil(H*d);
    const solid=Off&&typeof Off.prototype.transferToImageBitmap==='function';
    const c=solid?new Off(w,h):doc.createElement('canvas');
    if(!solid){c.width=w;c.height=h;}
    paint(c,d);
    if(!solid)return c;
    const image=c.transferToImageBitmap();c.width=c.height=0;return image;
  }
  function releaseTexture(image){if(image.close)image.close();else image.width=image.height=0;}
  function strip(c,image,lo=0,hi=W){
    const span=hi-lo;
    c.drawImage(image,lo*image.width/W,0,span*image.width/W,image.height,lo,0,span,H);
  }
  const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  // The thumb releases successive ranges of the actual cut. Near neighbours
  // get individual leaves; even a whole-book jump has bounded drawing cost.
  const groups=new WeakMap();
  function partition(plan){
    if(groups.has(plan))return groups.get(plan);
    const n=plan.movingSheets,count=Math.min(8,Math.ceil(n)),layers=[];
    let at=0;
    for(let i=0;i<count;i++){
      // Keep the first and the final leaf light; the compressed middle passes faster.
      const end=i===count-1?n:count<=2||n<=8?i+1:i===0?1:1+Math.floor((n-2)*i/(count-2));
      const sheets=end-at,a=plan.from+2*plan.direction*at,b=plan.from+2*plan.direction*end;
      layers.push({index:i,sheets,depth:sheets*plan.sheetDepth,
        frontPage:plan.direction>0?a+1:a,backPage:plan.direction>0?b:b+1});
      at=end;
    }
    groups.set(plan,layers);return layers;
  }
  function riffle(plan,t){
    const bands=partition(plan),progress=clamp(t),n=bands.length;
    let leftSheets=plan.leftSheets,rightSheets=plan.rightSheets,waiting=null,landed=null;
    const layers=bands.map((band,i)=>{
      const duration=n<=1?1:n===2?.68:.44,start=n<=1?0:(1-duration)*i/(n-1);
      const u=progress<=start?0:progress>=start+duration||progress===1?1:(progress-start)/duration;
      const p=u*u*(3-2*u),layer={...band,p,departure:start,arrival:start+duration};
      if(p===0||p===1){
        if(p===0){if(!waiting)waiting=layer;}else landed=layer;
        if((p===1)===(plan.direction>0))leftSheets+=band.sheets;else rightSheets+=band.sheets;
      }
      return layer;
    });
    return {progress,layers,waiting,landed,leftSheets,rightSheets,
      leftDepth:leftSheets*plan.sheetDepth,rightDepth:rightSheets*plan.sheetDepth};
  }
  function geometry(plan,t,topDown=false){
    const p=clamp(t),s=p===1?0:Math.sin(Math.PI*p),c=Math.cos(Math.PI*p),d=plan.movingDepth,dir=plan.direction||1;
    const k=(1-c)/2;
    // Two distinct faces of the block. At 90 degrees their fore-edges are
    // one full thickness apart, rather than collapsing into a single line.
    const share=plan.totalSheets?plan.movingSheets/plan.totalSheets:0;
    const dx=dir*d*(s+.55*c*c),dy=.85*d*c;
    // A bound leaf does not rotate like a door. Its tangent changes from
    // gutter to free edge. Integrating that arc keeps its length constant.
    const theta=Math.PI*p,bend=(.72-.22*share)*s;
    function point(u,v,back){
      const layer=(back?1:0)-k;
      const a=bend*u,len=W*u*(a>.00001?Math.sin(a)/a:1),angle=theta-bend+a;
      return [W+dir*len*Math.cos(angle)+u*layer*dx, v*H-(topDown?0:.14)*len*Math.sin(angle)+(topDown?.16/.85:1)*u*layer*dy];
    }
    const corners=back=>[point(0,0,back),point(1,0,back),point(1,1,back),point(0,1,back)];
    return {p,c,dir,depth:d,front:corners(false),back:corners(true),point,bands:bend>.018?8:1,s,share};
  }
  function poly(c,ps,color){
    c.beginPath();ps.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=color;c.fill();
  }
  // Draw an opaque paper cross-section first; sparse strata are detail, not
  // a proxy for thickness. Bounded for a one-sheet or a thousand-sheet cut.
  function cut(c,a,b,d,e,outer,depth){
    if(depth<=0)return;
    const grad=c.createLinearGradient(a[0],a[1],e[0],e[1]);
    grad.addColorStop(0,outer?'#f4ead4':'#e6d8bb');grad.addColorStop(.32,outer?'#d7c6a8':'#cdbc9d');
    grad.addColorStop(.78,outer?'#e2d3b7':'#dfcfb0');grad.addColorStop(1,'#ae997b');
    poly(c,[a,b,d,e],grad);
    const n=Math.min(14,Math.floor(depth*.42));
    if(n<1)return;
    c.lineWidth=.48;c.strokeStyle=outer?'rgba(104,81,52,.34)':'rgba(111,87,54,.26)';
    c.beginPath();for(let i=1;i<=n;i++){
      const f=(i+(i%3)*.09)/(n+1),u=lerp(a,e,f),v=lerp(b,d,f);c.moveTo(...u);c.lineTo(...v);
    }c.stroke();
  }
  function walls(c,g){
    const a=g.front,b=g.back;
    for(let i=0;i<g.bands;i++){
      const u=i/g.bands,v=(i+1)/g.bands;
      cut(c,g.point(u,1,false),g.point(v,1,false),g.point(v,1,true),g.point(u,1,true),false,g.depth);
    }
    cut(c,a[1],a[2],b[2],b[1],true,g.depth);
  }
  // The fixed stock recedes under the packet while it is still lying on it.
  // At either endpoint its cut starts where the moving cut ends; at mid-turn
  // left, airborne, right are disjoint, with no duplicated stationary stack.
  function bed(c,side,plan,g){
    const sign=side==='right'?1:-1,d=plan[side+'Depth'];
    if(!d)return;
    const behind=sign===g.dir?Math.max(0,g.c):Math.max(0,-g.c);
    const gap=plan.movingDepth*behind*behind,x=W+sign*W;
    const at=(x,y,f)=>[x+sign*.55*f,y+.85*f];
    const a=at(x,0,gap),b=at(x,H,gap),e=at(x,0,gap+d),h=at(x,H,gap+d);
    cut(c,[W,H+.85*gap],b,h,[W,H+.85*(gap+d)],false,d);cut(c,a,b,h,e,true,d);
  }
  function turn(c,g,paint){
    if(g.s>.02){
      const reach=g.dir*g.s*(37+31*g.share),grad=c.createLinearGradient(W,0,W+reach,0);
      grad.addColorStop(0,'rgba(73,53,31,'+(.16*g.s)+')');grad.addColorStop(1,'rgba(73,53,31,0)');
      c.fillStyle=grad;c.fillRect(Math.min(W,W+reach),0,Math.abs(reach),H);
    }
    // Draw nearest (fore-edge) bands last. Where a curve folds back, the
    // other real printed face is visible, including as it passes 90 degrees.
    const shades=[];
    for(let i=0;i<g.bands;i++){
      const u=i/g.bands,v=(i+1)/g.bands;
      const back=g.dir*(g.point(v,0,false)[0]-g.point(u,0,false)[0])<0,outerAtRight=(g.dir>0)!==back;
      const a=g.point(u,0,back),b=g.point(v,0,back),x=(outerAtRight?u:1-u)*W,y=(outerAtRight?v:1-v)*W;
      if(Math.abs(b[0]-a[0])<.015)continue;
      const k=(b[0]-a[0])/(y-x),l=(b[1]-a[1])/(y-x);
      c.save();c.transform(k,l,0,1,a[0]-k*x,a[1]-l*x);
      const lo=Math.max(0,Math.min(x,y)-.50),hi=Math.min(W,Math.max(x,y)+.50);
      paint(c,back,lo,hi);
      if(g.s>.02){
        const side=outerAtRight?1:0;
        if(!shades[side]){
          const grad=c.createLinearGradient(outerAtRight?0:W,0,outerAtRight?W:0,0);
          grad.addColorStop(0,'rgba(82,65,42,'+(.19*g.s)+')');
          grad.addColorStop(.56,'rgba(82,65,42,0)');grad.addColorStop(1,'rgba(82,65,42,'+(.10*g.s)+')');
          shades[side]=grad;
        }
        c.fillStyle=shades[side];c.fillRect(lo,0,hi-lo,H);
      }
      c.restore();
    }
    walls(c,g);
  }
  function drawRiffle(c,plan,state,paint,maxBands=8){
    const dir=plan.direction,atRest={dir,c:0};
    // Resting sheets belong to the two beds, not to additional moving faces.
    // Only the exposed top face on either bed needs ink.
    for(const [layer,back] of [[state.waiting,false],[state.landed,true]]){
      if(!layer)continue;
      c.save();c.translate((dir>0)!==back?W:0,0);paint(c,back,layer);c.restore();
    }
    bed(c,'left',{...state,movingDepth:0},atRest);bed(c,'right',{...state,movingDepth:0},atRest);
    const flight=state.layers.filter(l=>l.p>0&&l.p<1);
    // Paint the nearly flat leaves first on each side; the upright leaves
    // are nearest the camera and must not disappear behind a lower leaf.
    flight.sort((a,b)=>Math.abs(b.p-.5)-Math.abs(a.p-.5));
    for(const l of flight){
      const g=geometry({direction:dir,totalSheets:plan.totalSheets,movingSheets:l.sheets,movingDepth:l.depth},l.p);
      // At book-wide scale only a few hundred screen pixels span a whole
      // leaf. Reduce projected strips, not the number or order of leaves.
      g.bands=Math.min(maxBands,g.bands);
      turn(c,g,(ctx,back,lo,hi)=>paint(ctx,back,l,lo,hi));
    }
  }
  function readerCamera(book){
    let density='',matrix='';
    return {
      move(x,y,sx,sy,z){
        // CSS zoom lays the final vector print out at reading resolution.
        // The numeric transform then only positions / reduces that print.
        const d=String(z),m=`matrix(${sx/z},0,0,${sy/z},${x/z},${y/z})`;
        if(d!==density){book.style.setProperty('--v25-ink-zoom',d);density=d;}
        if(m!==matrix){book.style.setProperty('--v25-ink-transform',m);matrix=m;}
        if(!book.hasAttribute('data-v25-ink-camera'))book.setAttribute('data-v25-ink-camera','');
      },
      release(){
        density=matrix='';
        book.removeAttribute('data-v25-ink-camera');
        book.style.removeProperty('--v25-ink-zoom');book.style.removeProperty('--v25-ink-transform');
      }
    };
  }
  return {W,H,geometry,bed,turn,riffle,drawRiffle,texture,releaseTexture,strip,readerCamera};
});
