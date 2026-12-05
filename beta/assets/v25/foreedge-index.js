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
