/* A paper note has one publication ID shared by its caller and its
   printed citation. Do not maintain a second editable copy of that text. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.PaperFootnotePassages=factory(root);
})(typeof window==='undefined'?globalThis:window,function(root){
  'use strict';
  const seal='d0879f1d68d147f910c8f6d741ed8ebdb3f5677b057526ededc4d1620e7e7380';
  const cache=new WeakMap(),empty=Object.freeze([]);
  function notesForPage(n,sheet,book){
    const page=Number(n),db=root?.V25OriginalData;
    sheet??=db?.get(page);
    if(!sheet?.print||sheet[0]!==page)return empty;
    if(cache.has(sheet))return cache.get(sheet);
    book??=db?.books[db.pages[page]?.b]?.code;
    const grouped=new Map();
    for(const w of sheet.print.words){
      if(w.role!=='caller'&&w.role!=='footnote')continue;
      if(!w.noteId||!w.ref)return empty;
      const group=grouped.get(w.noteId)||{caller:[],footnote:[]};
      group[w.role].push(w);grouped.set(w.noteId,group);
    }
    const notes=[];
    for(const [id,{caller,footnote}] of grouped){
      const ordinal=Number(id.split(':')[1]);
      if(!Number.isInteger(ordinal)||ordinal<1||ordinal>20||page+':'+ordinal!==id||caller.length!==1)return empty;
      const {text:marker,ref}=caller[0];
      if(String.fromCharCode(0x245f+ordinal)!==marker||footnote.length<2||
          footnote[0].text!==marker||footnote.some(w=>w.ref!==ref))return empty;
      const citation=footnote.slice(1).map(w=>w.text).join('');
      const sourceRef=book+'.'+ref;
      notes.push(Object.freeze({id,page,ordinal,marker,sourceRef,citation}));
    }
    cache.set(sheet,Object.freeze(notes.sort((a,b)=>a.ordinal-b.ordinal)));
    return notes;
  }
  function byOrdinal(page,ordinal){return notesForPage(page).find(n=>n.ordinal===Number(ordinal))||null;}

  const sources=new WeakMap();
  function index(source){
    if(!Array.isArray(source?.books))return null;
    if(sources.has(source))return sources.get(source);
    const names=new Map(),chapters=new Map(),verses=new Map();
    for(const book of source.books){
      for(const key of [book.name,book.short,book.code])if(key)names.set(key,book);
    }
    const idx={names,aliases:[...names.keys()].sort((a,b)=>b.length-a.length),chapters,verses};
    sources.set(source,idx);return idx;
  }
  function chapterOf(idx,book,n){
    if(!idx.chapters.has(book))idx.chapters.set(book,new Map((book.chapters||[]).map(c=>[c.chapter,c])));
    return idx.chapters.get(book).get(n);
  }
  function verseMap(idx,c){
    if(!idx.verses.has(c))idx.verses.set(c,new Map((c.verses||[]).map(row=>[row[0],row[1]])));
    return idx.verses.get(c);
  }
  // Only accept a complete unambiguous reference. "、" lists specific
  // verses (3:5、7 is NOT 3:5–7); ";" may carry a book to another chapter.
  // A range is inclusive. Never show a plausible fragment of a broken note.
  function resolveParts(citation,source){
    const idx=index(source);if(!idx||typeof citation!=='string'||citation.length>1024)return empty;
    const text=citation.normalize('NFKC').trim().replace(/[。. ]$/u,'');
    const tokens=text.split(/([、,;])/u),out=[];let book=null,chapter=0;
    for(let i=0;i<tokens.length;i+=2){
      let term=tokens[i].trim();
      const alias=idx.aliases.find(n=>term.startsWith(n));
      if(alias){book=idx.names.get(alias);chapter=0;term=term.slice(alias.length).trim();}
      const hit=/^(?:(\d+)\s*:\s*)?(\d+)(?:\s*[-—–]\s*(?:(\d+)\s*:\s*)?(\d+))?$/u.exec(term);
      if(!book||!hit||(!hit[1]&&(!chapter||tokens[i-1]===';')))return empty;
      const c1=hit[1]===undefined?chapter:Number(hit[1]),v1=Number(hit[2]);
      const c2=hit[3]===undefined?c1:Number(hit[3]),v2=hit[4]===undefined?v1:Number(hit[4]);
      if(![c1,v1,c2,v2].every(k=>Number.isSafeInteger(k)&&k>0)||c2<c1||(c1===c2&&v2<v1))return empty;
      if(!chapterOf(idx,book,c1)||!chapterOf(idx,book,c2))return empty;
      const part=[];
      for(let c=c1;c<=c2;c++){
        const ch=chapterOf(idx,book,c);if(!ch?.verses?.length)return empty;
        const verses=verseMap(idx,ch),first=c===c1?v1:ch.verses[0][0],last=c===c2?v2:ch.verses[ch.verses.length-1][0];
        if(!verses.has(first)||!verses.has(last)||last<first)return empty;
        for(let v=first;v<=last;v++){
          const value=verses.get(v);
          if(typeof value!=='string'||!value.trim())return empty;
          part.push({code:book.code,name:book.name,chapter:c,verse:v,text:value});
        }
      }
      out.push(part);
      chapter=c2;
    }
    return out;
  }
  function resolve(citation,source){return resolveParts(citation,source).flat();}
  function passages(note,source){return note?resolve(note.citation,source):empty;}
  return Object.freeze({seal,notesForPage,byOrdinal,passages,resolve,resolveParts});
});
