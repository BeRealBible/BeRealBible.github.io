/* Recognize scripture in arbitrary prose, independently of where it is read. */
(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./words.js'):root.V25Words);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.V25CitationLinks=api;
})(typeof window==='undefined'?globalThis:window,function(words){
  'use strict';
  const trad=Object.fromEntries([...'創記歷曆詩傳約羅馬書啟啓猶亞彌鴻該瑪賽後門節兩爾紀'].map((c,i)=>[c,[...'创记历历诗传约罗马书启启犹亚弥鸿该玛赛后门节两尔纪'][i]]));
  const {english}=words.reference;
  // Normalize only the scanner's view; retain exact offsets into the original
  // text (including CJK punctuation, full-width digits, and surrogate pairs).
  function normalized(text){
    let value='',start=[],end=[],i=0;
    for(const char of text){
      const s=char.normalize('NFKC').replace(/./gu,c=>trad[c]||c);
      for(let j=0;j<s.length;j++){start.push(i);end.push(i+char.length);}
      value+=s;i+=char.length;
    }
    return {value,start,end};
  }
  const sane=n=>Number.isInteger(n)&&n>0;
  const addressTrad={數:'数',師:'师',結:'结',來:'来',錄:'录',貳:'二',贰:'二',壹:'一',叁:'三',參:'三'};
  const bookKey=name=>normalized(name).value.trim().toLowerCase().replace(/[數師結來錄貳贰壹叁參]/gu,c=>addressTrad[c])
    .replace(/\s*([\p{Script=Han}])\s*/gu,'$1')
    .replace(/^列王记/u,'列王纪').replace(/^历代[记纪]/u,'历代志');
  // Spoken/typed book names belong to the explicit address input. Leave the
  // prose citation scanner conservative so an alias is not a new inline link.
  function addressNames(source,canonical){
    const names=new Map(),standard=new Map(),initials=new Map();
    const index=(to,key,code)=>{
      if(!key)return;
      if(!to.has(key))to.set(key,new Set());
      to.get(key).add(code);
    };
    const add=(name,code,to=names)=>index(to,bookKey(name),code);
    // Limit initials to the actual titles, shorts and common stems. In
    // particular, don't generate extra collisions from every spoken alias.
    const letters='a埃哀阿 b伯巴比彼 c创出传 d得代道但底多大 e耳珥俄二 f番福弗腓 g歌谷该哥各 h何鸿哈翰后 j记及纪结迦基加 k可 l利路列历拉理罗林立来录 m民命母米摩弥玛马门 n尼拿那 p篇 q前启 s世数申书士师撒上斯诗赛司使所三示 t帖太徒提 w未王 x下希西行 y约亚以言雅耶音一犹 z志箴';
    const letter=new Map(letters.split(' ').flatMap(([first,...chars])=>chars.map(c=>[c,first])));
    function abbreviate(name,code){
      if(!name||name.length<2)return;
      const chars=Array.from(name,c=>letter.get(c));
      if(chars.every(Boolean))index(initials,chars.join(''),code);
      if(name==='使徒行传')index(initials,'stxz',code); // 行传 xíng zhuàn
    }
    for(const [name,code] of canonical){add(name,code,standard);add(name,code);}
    for(const {name,short,code} of source.books){
      const base=name.replace(/书$/u,'').replace(/福音$/u,'').replace(/[记纪志](?=[上下]?$)/u,'');
      for(const form of [name,short,base])abbreviate(form,code);
      add(base,code);
      if(!name.endsWith('书')){add(name+'书',code);if(base.length>=2)add(base+'书',code);}
      if(/[上下前后]$/u.test(base)){
        // Keep the division when supplied; an undivided title is a group.
        const group=base.slice(0,-1),fullStem=name.replace(/(?:[上下]|[前后]书)$/u,'');
        abbreviate(group,code);abbreviate(fullStem,code);
        add(group,code);add(group+'书',code);add(fullStem,code);
        const first=/[上前]$/u.test(base),num=first?'一':'二',digit=first?'1':'2';
        // Require an explicit unit: “列王2:3” is a chapter and verse,
        // not a disguised shortcut for the second volume.
        for(const stem of new Set([group,fullStem]))for(const order of [num,digit,'第'+num,'第'+digit])
          for(const unit of ['书','卷'])add(stem+order+unit,code);
      }
      const epistle=/^约翰([一二三])书$/u.exec(name);
      if(epistle){
        const digit='一二三'.indexOf(epistle[1])+1;
        for(const suffix of [digit,'第'+digit,'第'+epistle[1]])add('约翰'+suffix+'书',code);
      }
    }
    for(const [name,code] of Object.entries({
      路德:'RUT',路德记:'RUT',哀歌:'LAM',启示:'REV',徒行传:'ACT',使徒行:'ACT',使徒:'ACT',
      哥前:'1CO',哥后:'2CO',帖撒前:'1TH',帖撒后:'2TH'
    }))if(source.books.some(book=>book.code===code))add(name,code);
    const bookChoices=name=>{const key=bookKey(name);return [...(standard.get(key)||names.get(key)||[])];};
    const bookCode=name=>{const choices=bookChoices(name);return choices.length===1?choices[0]:undefined;};
    function bookMatches(prefix){
      const key=bookKey(prefix);if(!key)return [];
      const exact=bookChoices(prefix);if(exact.length)return exact;
      const found=new Set();
      for(const [name,codes] of names)if(name.startsWith(key))for(const code of codes)found.add(code);
      return [...found];
    }
    // Index whole names, not individual corrections. This also handles two
    // or more homophones in the same title (米家书). An isolated abbreviation
    // is too short; a two-character stem like 米家 needs a chapter or 书.
    let sounds;
    function bookSounds(value,hasChapter){
      const key=bookKey(value);
      const abbreviation=initials.get(key.replace(/\s+/gu,''));
      if(abbreviation)return [...abbreviation];
      if(key.length<2||key.length>12||!/^[\p{Script=Han}\d]+$/u.test(key)||names.has(key))return [];
      if(!sounds){
        sounds=new Map();
        for(const [name,codes] of names){
          if(!/^[\p{Script=Han}\d]{2,}$/u.test(name))continue;
          const signature=words.soundKey(name);
          for(const code of standard.get(name)||codes)index(sounds,signature,code);
        }
        // In Acts, 传 is read zhuàn, not the default chuán.
        if(names.has('使徒行传'))index(sounds,words.soundKey('使徒行转'),'ACT');
      }
      const codes=sounds.get(words.soundKey(key));
      if(!codes)return [];
      if(key.length===2&&!hasChapter)return source.books.filter(b=>codes.has(b.code)&&b.name.length===2).map(b=>b.code);
      return [...codes];
    }
    return {bookCode,bookChoices,bookMatches,bookSounds};
  }
  function create(source){
    const aliases=new Map(),books=new Map();
    function alias(name,code){if(name)aliases.set(normalized(name).value.toLowerCase(),code);}
    for(const [i,b] of source.books.entries()){
      books.set(b.code,new Map(b.chapters.map(c=>[Number(c.chapter),c.verses.map(v=>Number(v[0]))])));
      for(const name of [b.name,b.short,b.code,english[i]])alias(name,b.code);
    }
    for(const [name,code] of Object.entries({
      创世纪:'GEN',何西阿:'HOS',撒母耳上:'1SA',撒母耳下:'2SA',撒母耳纪上:'1SA',撒母耳纪下:'2SA',列王上:'1KI',列王下:'2KI',
      历上:'1CH',历下:'2CH',希:'HEB',雅各:'JAS',Psalm:'PSA',Jn:'JHN',Rom:'ROM',Matt:'MAT'
    }))if(books.has(code))alias(name,code);
    // The scanner works in canonical book order; the paper edition owns
    // verse numbering (including gaps), labels, and the reader's locations.
    const index=new Map(words.reference.books.map(([name],i)=>[name,i]));
    const byCode=new Map(source.books.map(b=>[b.code,index.get(b.name)]));
    const codes=[],lengths=[];
    for(const [code,i] of byCode){
      if(i==null)continue;
      codes[i]=code;
      const sizes=lengths[i]=[];
      for(const [ch,verses] of books.get(code))sizes[ch-1]=verses.at(-1);
    }
    const find=words.reference.createScanner(lengths,{
      profile:'study',extraAliases:[...aliases].map(([name,code])=>[name,byCode.get(code)]),
      validate({code,ch,lo,endCh,hi}){
        // An omitted boundary verse does not discard the next chapter of
        // a cross-chapter citation (e.g. 约 7:53–8:11). Emit only real rows.
        const sizes=lengths[code];
        return sizes[ch-1] && sizes[endCh-1] && (lo==null ||
          lo<=sizes[ch-1]+(ch!==endCh?1:0) && hi<=sizes[endCh-1]);
      }
    });
    function scan(text,{code:home,chapter:homeChapter,ch=homeChapter}={}){
      if(typeof text!=='string'||!text)return [];
      const {value,start,end}=normalized(text),out=[];
      const context={home:byCode.get(home),chapter:Number(ch)};
      for(const hit of find(value,context,{splitChapters:true})){
        const code=codes[hit.book],book=books.get(code),refs=[];
        for(const {a,b} of hit.parts){
          for(let n=a.ch;n<=b.ch;n++){
            const verses=book.get(n);
            if(!verses?.length)continue;
            const whole=a.v==null;
            const lo=n===a.ch?a.v:1,hi=n===b.ch?b.v:Infinity;
            const actual=whole?verses.slice(0,1):verses.filter(v=>v>=lo&&v<=hi);
            for(let j=0;j<actual.length;j++){
              const first=actual[j];
              while(actual[j+1]===actual[j]+1)j++;
              const last=actual[j];
              refs.push({code,ref:n+':'+first+(first===last?'':'-'+last),whole});
            }
          }
        }
        if(!refs.length)continue;
        const a=start[hit.start],z=end[hit.end-1];
        out.push({start:a,end:z,text:text.slice(a,z),locations:refs});
      }
      return out;
    }
    // Shared renderer: content is always plain text unless a trusted caller
    // supplies a *text* decorator for visual styles such as Markdown emphasis.
    function append(host,text,{context,open,write}={}){
      const doc=host.ownerDocument;
      const emit=write||((node,a,z)=>node.append(doc.createTextNode(text.slice(a,z))));
      if(typeof open!=='function'){emit(host,0,text.length);return;}
      let offset=0;
      for(const ref of scan(text,context)){
        emit(host,offset,ref.start);
        const link=doc.createElement('button');
        link.type='button';link.className='scripture-cite';
        link.setAttribute('aria-label','查看经文 '+ref.text);
        link.setAttribute('aria-expanded','false');
        emit(link,ref.start,ref.end);
        link.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();open(ref,link);});
        host.append(link);offset=ref.end;
      }
      emit(host,offset,text.length);
    }
    return {scan,append,...addressNames(source,aliases)};
  }
  return {create};
});
