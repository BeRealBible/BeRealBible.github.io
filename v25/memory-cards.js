/* Shared card rules only. memory-web owns presentation, memory-sync owns the journal. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.V25MemoryCards=api;
})(globalThis,function(){
  'use strict';

  function selection(scripture,locs){
    if(!locs.length||locs.some(loc=>!loc.ref||!scripture.resolve(loc).length))return null;
    const rows=scripture.from(locs,true),a=rows[0],b=rows.at(-1);
    if(!a||b.hi-a.lo>=5||rows.some((v,i)=>v.code!==a.code||v.ch!==a.ch||
        (i&&v.lo!==rows[i-1].hi+1)))return null;
    const ref=scripture.label(a,b);
    return {id:a.code+'.'+ref,code:a.code,ref,ch:a.ch,lo:a.lo,hi:b.hi,label:a.name+' '+ref,rows};
  }

  // A race of exponential clocks samples without replacement. With no
  // limit every card remains accessible, but familiar ones tend to come later.
  function walk(cards,limit,random=Math.random){
    return cards.map(card=>({card,rank:-Math.log1p(-random())*(1+card.count)}))
      .sort((a,b)=>a.rank-b.rank).slice(0,limit||cards.length).map(item=>item.card);
  }

  return {selection,walk};
});
