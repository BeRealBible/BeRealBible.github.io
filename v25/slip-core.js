/* Physical display pixels in, window geometry out. No DOM or host state. */
(function(root){
  'use strict';
  const LIMIT=3,MAX_PINNED=5,MAX_EXPANDED=3,clamp=(n,a,b)=>Math.max(a,Math.min(n,Math.max(a,b)));
  const slipScale=(scale,wide)=>wide&&Number.isFinite(scale)&&scale>0?Math.max(.88,scale):1;
  function slipSize(kind,w,h,compact,material,readingPreview){
    if(readingPreview&&!compact)return {width:clamp(w*.48,340,420),height:Math.min(440,h*.56)};
    if(kind==='study')return {width:compact?Math.min(330,w*.84):clamp(w*.39,360,520),
      height:material?(compact?Math.min(465,h*.64):Math.min(490,h*.67)):(compact?Math.min(360,h*.44):Math.min(460,h*.59))};
    if(kind==='note-pick')return {width:compact?Math.min(420,w-24):clamp(w*.40,330,480),
      height:compact?Math.min(400,h*.58):Math.min(480,h*.65)};
    const width=compact?kind==='footnote'?Math.min(273,w*.76):Math.min(300,w*.78):
      kind==='footnote'?clamp(w*.26,255,350):clamp(w*.31,310,460);
    const height=compact?(kind==='footnote'?215:kind==='search'?264:260):(kind==='footnote'?285:kind==='search'?350:380);
    return {width,height:Math.min(height,h*(compact ? .4 : .55))};
  }
  function windowRange(lo,hi,direction,last){
    if(direction<0&&lo>0){lo--;hi=Math.min(hi,lo+LIMIT-1);}
    else if(direction>0&&hi<last){hi++;lo=Math.max(lo,hi-LIMIT+1);}
    return {lo,hi};
  }
  // Screen coordinates only. Prefer a side-by-side reading line on a desk,
  // above a finger on a narrow screen. A dragged neighbour is an obstacle,
  // never a reason to rearrange the rest of the desk.
  function landing(lim,w,h,source,others){
    const {left:l,top:t,right:r,bottom:b}=lim,gap=12;
    const wide=r-l>=624,fitX=x=>clamp(x,l,r-w),fitY=y=>clamp(y,t,b-h);
    let x=fitX(l+(r-l-w)*(wide ? .82 : .5)),y=fitY(t+(b-t-h)*.4);
    const xs=new Set([l,r-w]),ys=new Set([t,b-h]);
    const addEdges=a=>{
      xs.add(fitX(a.left-w-gap));xs.add(fitX(a.right+gap));
      ys.add(fitY(a.top-h-gap));ys.add(fitY(a.bottom+gap));
    };
    if(source){
      const cx=(source.left+source.right)/2,cy=(source.top+source.bottom)/2;
      const parent=others.find(a=>a.left<=cx&&cx<=a.right&&a.top<=cy&&cy<=a.bottom);
      // Two windows read as a pair when their headings (or centres) line up.
      const a=parent||source,west=a.left-l,east=r-a.right,north=a.top-t,south=b-a.bottom;
      const beside=(wide||Math.max(north,south)<h+gap)&&Math.max(west,east)>=w+gap;
      x=fitX((a.left+a.right-w)/2);y=fitY(parent?a.top:cy-h/2);
      xs.add(x);ys.add(y);addEdges(source);
      if(beside)x=east>=west?a.right+gap:a.left-w-gap;
      else y=fitY(north>=h+gap||north>south?a.top-h-gap:a.bottom+gap);
    }
    if(!others.length)return {left:x,top:y};
    xs.add(x);ys.add(y);
    for(const a of others){
      addEdges(a);
      // Where full separation is impossible leave earlier titles operable.
      ys.add(fitY(a.head+4));
    }
    // At most two other expanded readers, plus the small folded-tab rail.
    // Check their edges, not a pixel grid. All measurements precede scoring.
    let best=Infinity,answer;
    for(const left of xs)for(const top of ys){
      const overlap=(a,end=a.bottom,pad=0)=>
        Math.max(0,Math.min(left+w,a.right+pad)-Math.max(left,a.left-pad))*
        Math.max(0,Math.min(top+h,end+pad)-Math.max(top,a.top-pad));
      let score=Math.hypot(left-x,top-y)/Math.hypot(w,h);
      if(source)score+=30*overlap(source,source.bottom,6)/Math.max(1,(source.right-source.left+12)*(source.bottom-source.top+12));
      for(const a of others){
        const width=Math.max(1,Math.min(a.right-a.left,w));
        score+=5*overlap(a)/(width*Math.min(h,a.bottom-a.top));
        score+=8*overlap(a,a.head)/(width*(a.head-a.top));
      }
      if(score<best){best=score;answer={left,top};}
    }
    return answer;
  }
  // Never scale down two expanded readers to force parallel reading.
  // In insufficient space the controller keeps the staggered headers.
  function searchColumn(room,zoom,count,rank){
    const gap=14,min=Math.max(275,216*zoom);
    if(count<2||rank<0||rank>=count||room<count*min+(count-1)*gap)return null;
    const width=Math.min(460*zoom,(room-(count-1)*gap)/count);
    const inset=(room-width*count-gap*(count-1))/2;
    return {width,offset:inset+rank*(width+gap)};
  }
  const api=Object.freeze({searchColumn,LIMIT,MAX_PINNED,MAX_EXPANDED,clamp,slipScale,slipSize,windowRange,landing});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.V25SlipCore=api;
})(globalThis);
