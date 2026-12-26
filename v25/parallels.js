/* Only explicit parallel-reference units create hit areas. No title
   matching, neighbouring words, or electronic fallback text. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();else root.V25Parallels=factory();
})(globalThis,function(){
  'use strict';
  function targets(page,words,book,source){
    if(!page?.print||!book||!source)return [];
    const groups=new Map(),out=[];
    for(const w of words){
      if(w.role!=='parallel'||!w.unit)continue;
      if(!groups.has(w.unit))groups.set(w.unit,[]);
      groups.get(w.unit).push(w);
    }
    for(const ink of groups.values()){
      if(ink[0]?.text!=='（'||ink.at(-1)?.text!=='）')continue;
      const sourceRef=ink[0].ref;
      let inherited=book,part=[];
      function emit(){
        if(!part.length)return;
        // Reference parsing is separate from the verbatim printed string.
        const raw=part.map(w=>w.text).join('').normalize('NFKC');
        const named=source.books.filter(b=>raw.startsWith(b.short)).sort((a,b)=>b.short.length-a.short.length)[0];
        if(named)inherited=named;
        let citation=named?raw:inherited.short+raw;
        const label=raw.slice(named?.short.length||0);
        if(/^\d+$/.test(label)){
          const ch=inherited.chapters[Number(label)-1];
          if(!ch)return;
          citation+=':1-'+ch.verses.at(-1)[0];
        }
        const rows=new Map();
        for(const w of part){
          if(!rows.has(w.lineNo))rows.set(w.lineNo,[]);
          rows.get(w.lineNo).push(w.box);
        }
        for(const row of rows.values()){
          const x=Math.min(...row.map(w=>w[0])),y=Math.min(...row.map(w=>w[1]));
          const r=Math.max(...row.map(w=>w[0]+w[2])),b=Math.max(...row.map(w=>w[1]+w[3]));
          out.push({sourceRef,citation,x:x-1,y:y-2,width:r-x+2,height:b-y+4});
        }
      }
      for(const w of ink.slice(1,-1)){
        if(w.text==='；'||w.text===';'){emit();part=[];}
        else part.push(w);
      }
      emit();
    }
    return out;
  }
  return {targets};
});
