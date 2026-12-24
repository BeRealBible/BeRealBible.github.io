/* Stateless rules for the personal finder and library. The caller supplies
   the existing reference parser; no note text or account state is cached. */
(function(root){
  'use strict';
  const compact=value=>value.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
  // A space joins independent keywords, not adjacent characters. Keep
  // coordinates like “约 3 16” together, including in “约 3 16 盼望”.
  function searchParts(value,parser){
    const raw=value.normalize('NFKC').trim();
    if(!raw)return [];
    function part(text){
      return {key:compact(text),at:parser.anchorMatcher(text)};
    }
    const tokens=raw.split(/\s+/u);
    if(tokens.length===1)return [part(raw)];
    const coordinate=/^[\d〇零一二两兩三四五六七八九十百第章篇节節:至到–—-]+$/u;
    if(tokens.some(t=>coordinate.test(t))||/[a-z]/iu.test(raw)){
      const whole=part(raw);
      if(whole.at)return [whole];
    }
    const parts=[];
    for(let i=0;i<tokens.length;i++){
      let end=i;
      while(end+1<tokens.length&&coordinate.test(tokens[end+1]))end++;
      const joined=end>i&&part(tokens.slice(i,end+1).join(' '));
      if(joined?.at){parts.push(joined);i=end;}
      else parts.push(part(tokens[i]));
    }
    return parts;
  }
  const api={compact,searchParts};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.V25NoteCore=api;
})(typeof window==='undefined'?globalThis:window);
