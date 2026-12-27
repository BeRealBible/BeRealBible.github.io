/* The text edition owns words and verse order. Print data supplies addresses only. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.V25Scripture=api;
})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const parse=ref=>{
    const m=/^(\d+):(\d+)(?:[-–](\d+))?$/.exec(ref||'');
    return m?{ch:+m[1],lo:+m[2],hi:+(m[3]||m[2])}:null;
  };
  const label=(a,b)=>a.ch+':'+a.lo+(a.ch===b.ch&&a.lo===b.hi?'':'–'+(a.ch===b.ch?'':b.ch+':')+b.hi);
  // Verified content metadata for the immutable rules-3 text (chapter*1000+lo -> hi).
  // A dash alone may also mean a missing verse. Never take aliases from a layout.
  const rules3Joins={
    GEN:{24029:30},
    EXO:{38014:15},
    LEV:{3014:15},
    NUM:{1020:21,1022:23,1024:25,1026:27,1028:29,1030:31,1032:33,1034:35,1036:37,1038:39,1040:41,1042:43,1045:46,4039:40,4043:44,4047:48},
    DEU:{4032:33,13012:13,13017:18,15004:5,28013:14,28058:59,29010:11,30009:10},
    JOS:{3010:11,21009:10},
    JDG:{20027:28},
    '1SA':{25030:31},
    '2SA':{3009:10},
    '1CH':{16012:13,16039:40},
    '2CH':{30018:19},
    NEH:{12028:29},
    EST:{1013:14,8011:12},
    JOB:{3002:3,10020:21,38037:38,38039:40},
    PSA:{8006:8,49008:9,63005:6,76008:9,92002:3,105005:6,116018:19},
    PRO:{23031:32,26018:19},
    ECC:{7027:28},
    ISA:{4003:4,65006:7},
    JER:{34008:9,34018:19,43005:6},
    EZK:{16056:57,18010:11,39026:27},
    HOS:{12004:5},
    ZEP:{2001:2},
    LUK:{1001:2,2034:35,21029:30},
    ACT:{1024:25,4029:30},
    EPH:{6002:3},
    COL:{2020:21}
  };

  // Build fresh rows for the requesting view only. The source, ID and order
  // never depend on ink. No second 31k-row cache behind the production view.
  // Scope live objects without changing serialized legacy row/mark shapes.
  // Identical across independently loaded copies (e.g. cross-host checks).
  const sourceKey=Symbol.for('v25.scripture.contentEdition');
  function hasVerse(text){
    if(typeof text!=='string')return false;
    const value=text.trim();
    return value!==''&&value!=='-';
  }
  function aliasesFor(chapter,ch,joins){
    const aliases=new Map();
    if(!joins)return aliases;
    const text=new Map(chapter.verses);
    for(const [lo,value] of chapter.verses){
      const hi=joins[ch*1000+lo];
      if(!Number.isInteger(hi)||hi<=lo||hi-lo>=text.size||!hasVerse(value))continue;
      let end=lo;
      while(end<hi&&text.get(end+1)==='-')end++;
      if(end===hi)for(let v=lo;v<=hi;v++)aliases.set(v,{lo,hi});
    }
    return aliases;
  }
  function buildBook(book,joins,edition){
    const {code}=book,rows=[],byRef=new Map(),chunks=[];
    for(const chapter of book.chapters){
      const ch=Number(chapter.chapter),paras=new Set(chapter.paragraphs||[]);
      const titles=new Map(),aliases=aliasesFor(chapter,ch,joins);
      for(const [n,t] of chapter.titles||[]){
        const ref=aliases.get(n)?.lo??n;
        if(!titles.has(ref))titles.set(ref,[]);
        if(t?.trim())titles.get(ref).push(chapter.annotations?t:t.trim());
      }
      let chunk=null,pendingBreak=false;
      for(const [lo,value] of chapter.verses){
        // A marked empty milestone has no visible row. Do not move its
        // address, but let the next live verse open the paragraph.
        if(!hasVerse(value)){
          if(chapter.empty?.includes(lo)&&paras.has(lo))pendingBreak=true;
          continue;
        }
        const ref=ch+':'+lo,hi=aliases.get(lo)?.hi??lo;
        const row={code,name:book.name,short:book.short,ch,lo,hi,ref,id:code+'.'+ref,text:value,page:null,
          display:label({ch,lo},{ch,hi}),order:rows.length,bookOrder:book.index,titles:titles.get(lo)||[],paragraph:pendingBreak||paras.has(lo)};
        pendingBreak=false;
        // Keep the literal shape fast on the very first (cold) book build.
        row[sourceKey]=edition;
        if(!chunk){chunk={chapter:ch,index:chunks.length,rows:[]};chunks.push(chunk);}
        row.chunk=chunk.index;chunk.rows.push(row);rows.push(row);
        for(let v=lo;v<=hi;v++)byRef.set(ch+':'+v,row);
      }
    }
    return {book,rows,byRef,chunks};
  }

  // Chunks omit chapters with only explicit empty milestones. A partial
  // volume can also begin at any chapter and skip non-consecutive numbers.
  function chapterFor(book,row){
    const ch=book.chapters[row.chunk];
    return Number(ch?.chapter)===row.ch?ch:book.chapters.find(c=>Number(c.chapter)===row.ch);
  }

  // Heading identity is independent of printing. A positive 'at' anchors
  // a heading within the verse body (Unicode code points, excluding rubric).
  function headingsFor(row,book,extras){
    const before=row.id,code=row.code,contentEdition=row[sourceKey];
    const chapter=chapterFor(book,row);
    const list=row.titles.map((text,i)=>({kind:'heading',code,before,text,contentEdition,id:'heading:'+before+':'+(i+1)}));
    const rubric=row.lo===1&&chapter.superscription?{kind:'superscription',code,before,
      text:chapter.superscription,contentEdition,id:'superscription:'+before}:null;
    if(!chapter.annotations&&contentEdition!=='paper-b')return rubric?[...list,rubric]:list;
    // Keep the title-only legacy IDs. USJ can place d before another title
    // or before a heading inserted later inside verse one's pure body.
    const ordered=[];
    let titleIndex=0,rubricSeen=false;
    // An ordinal in publication order is NOT the serial in a USJ sidecar
    // ID (one per marker) or an old heading ID (all non-rubric titles).
    let ordinal=0,previous=0;
    const serials=new Map();
    for(const [marker,id,v,at] of chapter.annotations||[]){
      if(v!==row.lo||marker==='f'||marker==='x')continue;
      const h=marker==='d'?(rubricSeen?null:rubric):list[titleIndex++],key=marker==='s1'?'s':marker;
      const n=(serials.get(key)||0)+1;
      serials.set(key,n);
      if(!h||typeof id!=='string'||!id||(marker==='d')!==(h.kind==='superscription')||
         !Number.isSafeInteger(at)||at<previous||marker==='d'&&at!==0||
         at>Array.from(row.lo===1?chapter.firstBody??row.text:row.text).length||
         contentEdition==='paper-b'&&(id!==key+':'+before+':'+n||extras?.[id]!==h.text))
        throw Error('Invalid publication: '+id);
      if(marker==='d')rubricSeen=true;
      ordered.push(Object.assign(h,{marker,legacyId:h.id,id,at,ordinal:++ordinal}));
      previous=at;
    }
    if(titleIndex!==list.length||rubricSeen!==!!rubric)throw Error('Heading count mismatch: '+before);
    return ordered;
  }

  // Optional per-volume manifest, in the edition's reading order. Explicit
  // empty links denote print-only material. Unknown links are errors, not
  // instructions to borrow the previous verse. Never load a bitmap/ink pack.
  function linkFragments(data,entries,{contentEdition,edition,layoutHash},extras){
    const units=new Map(),byUnit=new Map(),byFragment=new Map();
    function add(id,unit){
      if(units.has(id))throw Error('Duplicate reading unit: '+id);
      units.set(id,unit);
    }
    for(const row of data.rows){
      add(row.id,row);
      if(row.titles.length||row.lo===1){
        for(const h of headingsFor(row,data.book,extras)){
          add(h.id,Object.freeze(h));
          if(h.legacyId)add(h.legacyId,h);
        }
      }
    }
    for(const f of entries){
      if(!f||typeof f.id!=='string'||!f.id||byFragment.has(f.id)||
         !Number.isSafeInteger(f.page)||f.page<1||!Array.isArray(f.units)||
         new Set(f.units).size!==f.units.length)throw Error('Invalid visual fragment');
      const members=f.units.map(id=>{
        const unit=units.get(id);
        if(!unit)throw Error('Unknown reading unit: '+id);
        return unit;
      });
      if(new Set(members).size!==members.length)throw Error('Duplicate unit alias');
      const fragment=Object.freeze({...f,units:Object.freeze(members.map(u=>u.id)),
        code:data.book.code,fragment:f.id,contentEdition,edition,layoutHash});
      for(const unit of members){
        if(!byUnit.has(unit.id))byUnit.set(unit.id,[]);
        const links=byUnit.get(unit.id);
        links.push(fragment);
        if(unit.legacyId)byUnit.set(unit.legacyId,links);
        // Keep the first destination for existing navigation consumers.
        if(unit.page===null)unit.page=f.page;
      }
      byFragment.set(f.id,{fragment,members});
    }
    return {byUnit,byFragment};
  }

  function createContent(source){
    const books=new Map(source.books.map((book,index)=>[book.code,{...book,index}]));
    const joins=source.joined??(source.edition==='rules-3'?rules3Joins:null);
    return view(books,joins,source.edition,null,source.superscriptionPolicy,source.extras);
  }
  function create(source,paper){
    const content=createContent(source);
    return paper?content.bind(paper):content;
  }
  function view(books,joins,edition,paper,rubricPolicy,extras){
    if((paper?.contentEdition!=null&&paper.contentEdition!==edition)||
       (paper?.fragments&&(!paper.edition||!paper.contentEdition)))throw Error('Layout / text edition mismatch');
    const cache=new Map(),links=new Map();
    function bind(layout){return view(books,joins,edition,layout,rubricPolicy,extras);}
    function index(code){
      if(cache.has(code))return cache.get(code);
      const book=books.get(code);if(!book)return null;
      const data=buildBook(book,joins?.[code],edition);
      const entries=paper?.fragments?.[code];
      if(entries!=null){
        links.set(code,linkFragments(data,entries,paper,extras));
      }else if(paper?.lookup){
        for(const r of data.rows)r.page=paper.lookup(code,r.ref)??null;
      }
      cache.set(code,data);return data;
    }
    // Keyword scans do not need chapter chunks, titles, a by-ref map or a
    // print lookup for every verse. Reuse existing books and retain the full
    // manifest validation path for layouts with explicit unit fragments.
    function visitSearchRows(code,visit){
      if(cache.has(code)||paper?.fragments?.[code]!=null){
        for(const row of index(code).rows)visit(row.ref,row.text,row.display,row.page);
        return;
      }
      for(const chapter of books.get(code).chapters){
        const ch=Number(chapter.chapter),aliases=aliasesFor(chapter,ch,joins?.[code]);
        for(const [lo,text] of chapter.verses){
          if(!hasVerse(text))continue;
          const ref=ch+':'+lo,joined=aliases.get(lo);
          visit(ref,text,joined?label({ch,lo},{ch,hi:joined.hi}):ref,undefined);
        }
      }
    }
    function searchPage(code,ref){
      if(cache.has(code)||paper?.fragments?.[code]!=null)return index(code).byRef.get(ref)?.page??null;
      return paper?.lookup?.(code,ref)??null;
    }
    function headings(loc){
      const row=resolve(loc)[0];
      return row?headingsFor(row,books.get(row.code),extras):[];
    }
    // Resolve only within the supplied edition/row. Do not infer a heading
    // from its wording, search neighboring verses or treat it as scripture.
    function publication(loc){
      if(!loc||isForeign(loc))return null;
      const id=typeof loc==='string'?loc:loc.id;
      const match=/^[a-z][a-z0-9]*:([A-Z0-9]{3})\.(\d+:\d+)(?::\d+)?$/.exec(id);
      if(!match||loc.code!=null&&loc.code!==match[1])return null;
      return headings({code:match[1],ref:match[2]}).find(h=>h.id===id||h.legacyId===id)??null;
    }
    function isForeign(loc){
      return (loc[sourceKey]!=null&&loc[sourceKey]!==edition)||
             (loc.contentEdition!=null&&loc.contentEdition!==edition);
    }
    function fragments(unit){
      if(!unit||isForeign(unit)||unit.fragment!=null)return [];
      index(unit.code);
      return links.get(unit.code)?.byUnit.get(unit.id)?.slice()||[];
    }
    function at(loc){
      if(!paper?.fragments||loc?.edition!==paper.edition||loc.contentEdition!==edition||
         loc.layoutHash!==paper.layoutHash)return;
      index(loc.code);
      const hit=links.get(loc.code)?.byFragment.get(loc.fragment);
      // An explicit physical destination is a constraint, not a fallback.
      if(loc.page!=null&&loc.page!==hit?.fragment.page)return;
      return hit;
    }
    function unitsAt(loc){return at(loc)?.members.slice()||[];}
    function fragmentAt(loc){return at(loc)?.fragment??null;}
    function resolve(loc){
      if(!loc||isForeign(loc))return [];
      if(loc.fragment!=null)return unitsAt(loc).filter(unit=>!unit.kind);
      if(loc.kind==='heading'||loc.kind==='superscription'||
         /^(?:heading|superscription|s\d*|r|sp|ms\d*|d|mr|sr|cl|cd|mt\d*|x|f):/.test(loc.id))return [];
      if(loc.page!=null&&(loc.edition!=null&&loc.edition!==paper?.edition||
         loc.layoutHash!=null&&loc.layoutHash!==paper?.layoutHash))return [];
      const code=loc?.code||loc?.bookCode||paper?.books?.[paper?.pages?.[loc?.page]?.b]?.code;
      const ref=loc?.ref||((loc?.chapter&&loc?.verse)?loc.chapter+':'+loc.verse:paper?.pages?.[loc?.page]?.start);
      const pos=parse(ref),b=index(code);if(!pos||!b)return [];
      const out=[];
      for(let n=pos.lo;n<=pos.hi;n++){
        const row=b.byRef.get(pos.ch+':'+n);if(!row)return [];
        if(out.at(-1)!==row)out.push(row);
      }
      return out;
    }
    function from(locs,sort=false){
      const list=[...new Map(locs.flatMap(loc=>resolve(loc)).map(row=>[row.id,row])).values()];
      return sort?list.sort((a,b)=>a.bookOrder-b.bookOrder||a.order-b.order):list;
    }
    function groups(rows){
      const list=[];
      for(const row of rows){
        const p=list.at(-1),last=p?.at(-1);
        if(last?.code===row.code&&last.order+1===row.order)p.push(row);
        else list.push([row]);
      }
      return list;
    }
    function pinSelection(locs){
      if(locs.some(loc=>!resolve(loc).length))return [];
      const rows=from(locs,true),first=rows[0];
      if(!first)return [];
      // All selections pin just the first continuous run in the first chapter,
      // even when a selected verse immediately follows it in the next chapter.
      const boundary=rows.findIndex((row,i)=>row.code!==first.code||row.ch!==first.ch||row.order!==first.order+i);
      return boundary<0?rows:rows.slice(0,boundary);
    }
    // cp counts Unicode scalars of the pure body; rubric/notes never consume cp.
    // Search a predecessor, not just this verse: a single q line may span
    // several milestones. The presence of a new verse is not itself a break.
    const previousStarts=new WeakMap();
    function startsFor(row){
      const chapter=chapterFor(books.get(row.code),row);
      if(chapter.blockStarts)return chapter.blockStarts;
      if(previousStarts.has(chapter))return previousStarts.get(chapter);
      // Historical projections did not preserve a line ID. Only explicit
      // paragraph boundaries, never each run or verse, can begin a new line.
      const starts=(chapter.paragraphs||[]).map(v=>[v,0]);
      for(const {verse,offset,marker} of chapter.paragraphBreaks||[])starts.push([verse,offset,marker]);
      if(!starts.some(([v,at])=>v===chapter.verses[0][0]&&!at))starts.push([chapter.verses[0][0],0,'m']);
      for(const item of starts){
        const [v,at]=item;
        item[2]??=chapter.poetryRuns?.find(r=>r[0]===v&&r[1]===at)?.[3]||'p';
        item[3]=chapter.stanzaBreaks?.some(s=>s.verse===v&&s.offset===at)?1:0;
      }
      starts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
      previousStarts.set(chapter,starts);
      return starts;
    }
    function predecessor(starts,v,cp){
      let lo=0,hi=starts.length;
      while(lo<hi){
        const m=(lo+hi)>>>1,[n,at]=starts[m];
        if(n<v||n===v&&at<=cp)lo=m+1;
        else hi=m;
      }
      if(!lo)throw Error('Missing chapter start: '+v);
      return lo-1;
    }
    function resolveActiveBlock(loc,cp=0){
      const row=resolve(loc)[0];
      if(!row)return null;
      if(!Number.isSafeInteger(cp)||cp<0||cp>=[...quote([row],{bodyOnly:true})].length)
        throw Error('Invalid body offset: '+row.id);
      const starts=startsFor(row);
      return starts[predecessor(starts,row.lo,cp)].slice();
    }
    function blocks(loc){
      const row=resolve(loc)[0];
      if(!row)return [];
      const starts=startsFor(row),parts=[];
      const previous=index(row.code).rows[row.order-1];
      const lastVisible=previous?.chunk===row.chunk?previous.hi:0;
      for(let i=predecessor(starts,row.lo,0);i<starts.length;i++){
        const [v,at,marker,gap]=starts[i];
        if(v>row.lo)break;
        // A stanza starting on an explicit empty address is still pending
        // if there has not been a single visible row in this block.
        const start=v>lastVisible,offset=v===row.lo?at:0;
        if(!['p','m','q1','q2'].includes(marker)||![0,1].includes(gap)||
          !Number.isSafeInteger(offset)||offset<0||offset<=(parts.at(-1)?.offset??-1))
          throw Error('Invalid semantic boundary: '+row.id);
        parts.push({offset,marker,start,stanza:start&&gap===1,line:row.code+'.'+row.ch+'#'+i});
      }
      return parts;
    }
    function quote(locs,{bodyOnly=false}={}){
      const out=[];
      function verseText(row){
        if(row.lo!==1)return row.text;
        const chapter=chapterFor(books.get(row.code),row);
        if(chapter?.firstBody!=null){
          // In the paper edition the descriptive title and the verse are
          // different publication units. No matching against displayed ink.
          const include=bodyOnly?rubricPolicy?.bodyOnly===true:rubricPolicy?.quote!==false;
          return include?row.text:chapter.firstBody;
        }
        if(!bodyOnly)return row.text;
        // Psalm superscriptions are also embedded in verse one. Only remove
        // the edition's exact prefix; parentheses can be scripture elsewhere.
        const rubric=chapter?.superscription;
        return rubric&&row.text.startsWith(rubric)?row.text.slice(rubric.length):row.text;
      }
      for(const row of from(locs,true)){
        let part=out.at(-1);
        // Adjacency across chapters still matters to the reading window,
        // but the clipboard gives each chapter its own citation block.
        if(part?.code!==row.code||part.ch!==row.ch){part={code:row.code,name:row.name,ch:row.ch,rows:[]};out.push(part);}
        part.rows.push(row);
      }
      return out.map(({name,ch,rows})=>{
        const runs=groups(rows);
        const body=runs.map(run=>run.map(verseText).join('')).join('...');
        if(bodyOnly)return body;
        const names=runs.map((run,i)=>{
          const a=run[0],b=run.at(-1);
          return (i?'':ch+':')+a.lo+(a.lo===b.hi?'':'-'+b.hi);
        });
        return body+'\n( '+name+' '+names.join(',')+' 和合本 )';
      }).join('\n\n');
    }
    return {index,resolve,from,groups,pinSelection,quote,label,bind,headings,publication,fragments,unitsAt,fragmentAt,
      visitSearchRows,searchPage,blocks,resolveActiveBlock};
  }
  return {create,createContent,parse};
});
