/* Shared local finder rules. No document, persistent state or network. */
(function(root){
  'use strict';
  const node=typeof module==='object'&&module.exports;
  const words=node?require('./words.js'):root.V25Words,norm=words.key,limit=500;
  const {groups,matches}=node?require('./book-filter.js'):root.V25BookFilter;
  // Match a single character outside any run of that character. A verse
  // with both forms is a single result, eligible for the non-run sample.
  function hasNonRepeated(key,term){
    const width=term.length;
    for(let i=key.indexOf(term);i>=0;i=key.indexOf(term,i+width)){
      if((i<width||!key.startsWith(term,i-width))&&!key.startsWith(term,i+width))return true;
    }
    return false;
  }
  function singleHanPreview(rows){
    if(rows.bySound||rows.terms?.length!==1||!/^\p{Script=Han}$/u.test(rows.terms[0]))return rows;
    const single=r=>hasNonRepeated(r.key,rows.terms[0]);
    // Only intervene if at least 90% of the first rendered batch is
    // repeated-only. Keep the exact scope, cap, hits and highlight terms.
    const batch=rows.slice(0,24);
    if(batch.filter(single).length*10>batch.length||!rows.some(single))return rows;
    const preview=Object.assign([],rows);
    // Three pairs at most. Each pick is the next canonical match of that
    // kind. Unpicked verses retain their original relative order.
    for(let slot=0;slot<6;slot++){
      const next=preview.findIndex((row,i)=>i>=slot&&single(row)===(slot%2===0));
      if(next<0)break;
      if(next!==slot)preview.splice(slot,0,preview.splice(next,1)[0]);
    }
    return preview;
  }
  function catalogue(source,lookup,scripture){
    const rows=[],byBook=new Map();
    // Build the same ordered catalogue in small book-sized slices on finder
    // open. A real lookup always finishes any outstanding work synchronously.
    let cursor=0;
    function addBook(){
      const b=source.books[cursor++];
      for(const alias of [b.code,b.short,b.name])byBook.set(norm(alias),b.code);
      if(scripture?.visitSearchRows&&scripture.searchPage){
        scripture.visitSearchRows(b.code,(ref,text,display,page)=>{
          rows.push({book:b.name,code:b.code,ref,page,text,key:undefined,display});
        });
        return;
      }
      if(scripture){
        for(const r of scripture.index(b.code).rows)rows.push({book:b.name,code:b.code,ref:r.ref,page:r.page,text:r.text,key:norm(r.text),display:r.display});
        return;
      }
      for(const ch of b.chapters)for(const [n,text] of ch.verses){
        const ref=ch.chapter+':'+n,page=lookup(b.code,ref);
        if(!Number.isInteger(page)||typeof text!=='string')continue;
        rows.push({book:b.name,code:b.code,ref,page,text,key:norm(text)});
      }
    }
    function search(raw,scope="all",{keywordsOnly=false}={}){
      while(cursor<source.books.length)addBook();
      const q=norm(raw);
      if(!q)return [];
      const addr=!keywordsOnly&&/^(.+?)(\d+)(?:章|:)(\d+)节?$/.exec(q);
      const book=addr&&byBook.get(addr[1]),ref=book&&(+addr[2]+':'+(+addr[3]));
      const target=book&&(scripture?.resolve({code:book,ref})[0]?.ref||ref);
      const result=[],need=book?[]:words.terms(raw),allowed=Array.isArray(scope)?new Set(scope):null;
      const exclude=words.rawExclusion?.(need[0]);
      function collect(bySound){
        for(const r of rows){
          if(allowed?!allowed.has(r.code):!matches(scope,r.code))continue;
          if(book&&(r.code!==book||r.ref!==target))continue;
          if(r.key===undefined){
            // Only a literal scan can reject an unnormalized row. Sound
            // fallback always gets the complete corpus, in canonical order.
            if(!bySound&&exclude?.(r.text))continue;
            r.key=norm(r.text);
          }
          let matched;
          if(bySound){
            matched=bySound(r.key);if(!matched)continue;
          }else if(!book&&!words.ordered(r.key,need))continue;
          if(result.length===limit){result.truncated=true;break;}
          // Undefined is an unresolved projection. Null is a resolved verse
          // with no printed destination, not a reason to look it up again.
          if(r.page===undefined&&scripture?.searchPage)r.page=scripture.searchPage(r.code,r.ref);
          result.push(matched?{...r,matched}:r);
        }
      }
      collect();
      // Preserve the exact corpus result set whenever possible. A fallback
      // has per-verse spellings for the list, preview and printed highlights.
      if(!book&&!result.length){
        const match=words.soundMatcher(need);
        if(match)collect(match);
        if(result.length)result.bySound=true;
      }
      result.terms=need;return result;
    }
    search.ready=()=>cursor===source.books.length;
    search.warm=()=>{
      const until=performance.now()+5;
      while(!search.ready()&&performance.now()<until)addBook();
    };
    return search;
  }
  const api={catalogue,groups,hasNonRepeated,singleHanPreview,limit};
  if(node)module.exports=api;else root.V25SearchCore=api;
})(typeof window!=='undefined'?window:globalThis);
