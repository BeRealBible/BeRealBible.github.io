/* Paper mass, independent of camera zoom, index artwork and leather covers.
 * A spread is expressed in fixed paper-face page numbers. Its left stack owns
 * (spread - firstSpread) / 2 sheets; the right stack retains the active recto at the end.
 * Fractional spreads are intentional while a leaf (or bundle) is turning.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.PaperBookMaterial=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const TOTAL_DEPTH=36;
  const finite=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

  function compute(spread,pageCount,books=[],firstSpread=0){
    const faces=Math.max(0,Math.floor(finite(pageCount)));
    const maxSpread=Math.max(0,(Math.ceil(faces/2)-1)*2);
    const minSpread=clamp(2*Math.floor(finite(firstSpread)/2),0,maxSpread),totalSheets=Math.ceil((faces-minSpread)/2);
    const at=clamp(finite(spread),minSpread,maxSpread),leftSheets=(at-minSpread)/2,rightSheets=totalSheets-leftSheets;
    const sheetDepth=totalSheets?TOTAL_DEPTH/totalSheets:0;
    const leftRatio=totalSheets?leftSheets/totalSheets:0,rightRatio=totalSheets?rightSheets/totalSheets:0;
    const leftBooks=[],rightBooks=[],leftBookIndices=[],rightBookIndices=[];
    const source=Array.isArray(books)?books:[];
    const bookStates=source.map((book,index)=>{
      const sheet=clamp(Math.floor((finite(book?.first)-minSpread)/2),0,Math.max(0,totalSheets-1));
      // Half-open ownership makes a book starting on the open recto remain on
      // the right. The fractional shares are available for labels on a leaf
      // that is in flight; categorical arrays remain mutually exclusive.
      const leftShare=totalSheets?clamp(leftSheets-sheet,0,1):0,rightShare=totalSheets?1-leftShare:0;
      const side=sheet<leftSheets?'left':'right';
      if(side==='left'){leftBooks.push(book);leftBookIndices.push(index);}
      else{rightBooks.push(book);rightBookIndices.push(index);}
      return {index,sheet,side,leftShare,rightShare,depth:sheet*sheetDepth};
    });
    return {spread:at,pageCount:faces,minSpread,maxSpread,totalSheets,leftSheets,rightSheets,
      leftRatio,rightRatio,leftDepth:leftSheets*sheetDepth,rightDepth:rightSheets*sheetDepth,
      totalDepth:totalSheets?TOTAL_DEPTH:0,sheetDepth,
      leftBooks,rightBooks,leftBookIndices,rightBookIndices,bookStates};
  }

  function sampleTurn(fromSpread,direction,count,progress,pageCount,books=[],firstSpread=0){
    const start=compute(fromSpread,pageCount,books,firstSpread);
    const sign=finite(direction)<0?-1:finite(direction)>0?1:0;
    const sheets=Math.max(0,finite(count,1));
    const target=clamp(start.spread+sign*sheets*2,start.minSpread,start.maxSpread);
    const t=clamp(finite(progress),0,1);
    const result=compute(start.spread+(target-start.spread)*t,pageCount,books,firstSpread);
    return Object.assign(result,{fromSpread:start.spread,targetSpread:target,turnProgress:t,
      turnedSheets:(target-start.spread)/2*t,turnSheets:Math.abs(target-start.spread)/2});
  }
  // Partition once per gesture, not per frame. Covers, tab widths, camera
  // zoom and the number of decorative ink strokes never own any sheets.
  function transfer(fromSpread,toSpread,pageCount,firstSpread=0){
    const a=compute(fromSpread,pageCount,[],firstSpread),b=compute(toSpread,pageCount,[],firstSpread);
    const direction=Math.sign(b.leftSheets-a.leftSheets);
    const leftSheets=Math.min(a.leftSheets,b.leftSheets),rightSheets=Math.min(a.rightSheets,b.rightSheets);
    const movingSheets=Math.abs(b.leftSheets-a.leftSheets),d=a.sheetDepth;
    return {from:a.spread,to:b.spread,totalSheets:a.totalSheets,sheetDepth:d,direction,
      leftSheets,rightSheets,movingSheets,leftDepth:leftSheets*d,rightDepth:rightSheets*d,movingDepth:movingSheets*d};
  }
  return {compute,sampleTurn,transfer,TOTAL_DEPTH};
});
