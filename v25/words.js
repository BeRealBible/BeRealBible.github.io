/* One normalization and match definition for the index, the slip and printed ink. */
(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.V25Words=api;
})(globalThis,function(){
  // BEGIN shared reference core
// Pure coordinate and prose grammar. The caller owns the edition and context.
// Generated into V25Words by tools/sync-reference-core.mjs. The typed field
// accepts a book resolver; the article scanner only indexes explicit aliases.
function createReferenceCore(){
  const books = `创世记 创 創世記 創 创世纪 創世紀 Genesis Gen
出埃及记 出 出埃及記 Exodus Exod Ex
利未记 利 利未記 Leviticus Lev
民数记 民 民數記 Numbers Num
申命记 申 申命記 Deuteronomy Deut Dt
约书亚记 书 約書亞記 書 Joshua Josh
士师记 士 士師記 Judges Judg
路得记 得 路得記 Ruth
撒母耳记上 撒上 撒母耳上 撒母耳記上 1_Samuel 1_Sam
撒母耳记下 撒下 撒母耳下 撒母耳記下 2_Samuel 2_Sam
列王纪上 王上 列王記上 列王紀上 列王记上 1_Kings 1_Kgs
列王纪下 王下 列王記下 列王紀下 列王记下 2_Kings 2_Kgs
历代志上 代上 歷代志上 1_Chronicles 1_Chr
历代志下 代下 歷代志下 2_Chronicles 2_Chr
以斯拉记 拉 以斯拉記 Ezra
尼希米记 尼 尼希米記 Nehemiah Neh
以斯帖记 斯 以斯帖記 Esther Esth
约伯记 伯 約伯記 Job
诗篇 诗 詩篇 詩 Psalms Psalm Ps Psa
箴言 箴 Proverbs Prov
传道书 传 傳道書 傳 Ecclesiastes Eccl
雅歌 歌 Song_of_Songs Song_of_Solomon Song
以赛亚书 赛 以賽亞書 賽 Isaiah Isa
耶利米书 耶 耶利米書 Jeremiah Jer
耶利米哀歌 哀 Lamentations Lam
以西结书 结 以西結書 結 Ezekiel Ezek
但以理书 但 但以理書 Daniel Dan
何西阿书 何 何西阿書 Hosea Hos
约珥书 珥 約珥書 Joel
阿摩司书 摩 阿摩司書 Amos
俄巴底亚书 俄 俄巴底亞書 Obadiah Obad
约拿书 拿 約拿書 Jonah
弥迦书 弥 彌迦書 彌 Micah Mic
那鸿书 鸿 那鴻書 鴻 Nahum Nah
哈巴谷书 哈 哈巴谷書 Habakkuk Hab
西番雅书 番 西番雅書 Zephaniah Zeph
哈该书 该 哈該書 該 Haggai Hag
撒迦利亚书 亚 撒迦利亞書 亞 Zechariah Zech
玛拉基书 玛 瑪拉基書 瑪 Malachi Mal
马太福音 太 馬太福音 Matthew Matt Mt
马可福音 可 馬可福音 Mark Mk
路加福音 路 Luke Lk
约翰福音 约 約翰福音 約 John Jn
使徒行传 徒 使徒行傳 Acts
罗马书 罗 羅馬書 羅 Romans Rom
哥林多前书 林前 哥林多前書 1_Corinthians 1_Cor
哥林多后书 林后 哥林多後書 林後 2_Corinthians 2_Cor
加拉太书 加 加拉太書 Galatians Gal
以弗所书 弗 以弗所書 Ephesians Eph
腓立比书 腓 腓立比書 Philippians Phil
歌罗西书 西 歌羅西書 Colossians Col
帖撒罗尼迦前书 帖前 帖撒羅尼迦前書 1_Thessalonians 1_Thess
帖撒罗尼迦后书 帖后 帖撒羅尼迦後書 帖後 2_Thessalonians 2_Thess
提摩太前书 提前 提摩太前書 1_Timothy 1_Tim
提摩太后书 提后 提摩太後書 提後 2_Timothy 2_Tim
提多书 多 提多書 Titus Tit
腓利门书 门 腓利門書 門 Philemon Phlm
希伯来书 来 希伯來書 來 Hebrews Heb
雅各书 雅 雅各書 James Jas
彼得前书 彼前 彼得前書 1_Peter 1_Pet
彼得后书 彼后 彼得後書 彼後 2_Peter 2_Pet
约翰一书 约一 約翰一書 約一 约壹 約壹 1_John 1_Jn
约翰二书 约二 約翰二書 約二 约贰 約貳 2_John 2_Jn
约翰三书 约三 約翰三書 約三 约叁 約參 3_John 3_Jn
犹大书 犹 猶大書 猶 Jude
启示录 启 啟示錄 啟 啓示錄 啓 Revelation Rev`.split('\n').map(line => line.split(' '));
  // First English name is the display name used by the main finder.
  const english=books.map(row=>row.find(w=>/[a-z]/i.test(w)).replaceAll('_',' '));
  const hanDigits='〇零一二两兩三四五六七八九十百';
  const nums='〇一二三四五六七八九';
  function decimal(value){
    if(!value)return undefined;
    if(/^\d+$/.test(value))return +value;
    const s=value.replace(/[零]/g,'〇').replace(/[两兩]/g,'二');
    if(!/[十百]/.test(s))return +[...s].map(c=>nums.indexOf(c)).join('');
    if(!/^(?:[一二三四五六七八九]百(?:〇[一二三四五六七八九]|[一二三四五六七八九]十[一二三四五六七八九]?)?|[一二三四五六七八九]?十[一二三四五六七八九]?)$/u.test(s))return NaN;
    const [,a,b,c]=/^(?:([一二三四五六七八九])百)?(?:([一二三四五六七八九]?)十)?〇?([一二三四五六七八九])?$/u.exec(s);
    return (a?nums.indexOf(a)*100:0)+(b===undefined?0:(b?nums.indexOf(b):1)*10)+(c?nums.indexOf(c):0);
  }
  const ordinal={decimal,hanDigits,pattern:'(?:[0-9]{1,3}|['+hanDigits+']{1,6})',characters:'0-9'+hanDigits};

  const {pattern:number}=ordinal;
  const ord=String.raw`(?:第\s*)?(`+number+')';
  const gap=String.raw`\s*(?:[-–—−~〜]+|至|到)\s*`;
  const verse=ord+String.raw`\s*节?`;
  const separator=String.raw`\s*(?:[:章篇]\s*|章\s*的\s*)`;
  const localAddress=new RegExp('^'+ord+'(?:'+separator+verse+'|\\s*[章篇])?$','u');
  const singleVerse=new RegExp('^'+verse+'$','u');
  const rangeSplit=new RegExp(gap,'u');
  const verseRange=new RegExp('^'+verse+'(?:'+gap+verse+')?$','u');
  const spacedAddress=new RegExp('^('+number+')\\s+('+number+')(?:(?:\\s+|'+gap+')('+number+'))?$','u');
  const chapterSpan=new RegExp('^'+ord+'\\s*[章篇]?'+gap+ord+'\\s*[章篇]?$','u');
  const positive=n=>Number.isSafeInteger(n)&&n>=1&&n<=999;

  function point(ch,verse){
    return {ch:decimal(ch),lo:decimal(verse)};
  }
  // Resolve the book prefix first: a title can end in a numeral (e.g. 约一).
  // Returning an unverified point also allows the finder to offer completions.
  function start(value,defaultCode,resolve){
    const text=value.trim();
    const local=defaultCode&&localAddress.exec(text);
    if(local)return {code:defaultCode,...point(local[1],local[2])};
    for(let i=Math.min(text.length-1,40);i>0;i--){
      const tail=localAddress.exec(text.slice(i).trimStart());if(!tail)continue;
      const code=resolve(text.slice(0,i).trim().replace(/^[《〈]|[》〉]$/gu,''));
      if(!code||Array.isArray(code)&&!code.length)continue;
      return {code,...point(tail[1],tail[2])};
    }
    return null;
  }
  // Both profiles validate complete endpoints and direction. The edition
  // decides which verses exist (cmn-cu89s and the print differ in 3 chapters).
  function span(first,last,exists){
    const {code,ch,lo}=first,endCh=last.ch,hi=last.lo;
    if(code==null||code===''||last.code!==code||!positive(ch)||!positive(endCh)||endCh<ch||
       (lo==null)!==(hi==null)||lo!=null&&(!positive(lo)||!positive(hi)||ch===endCh&&hi<lo))return null;
    const ref=lo==null?{code,ch}:{code,ch,lo,hi};
    if(endCh!==ch)ref.endCh=endCh;
    return exists(ref)?ref:null;
  }
  const digits=text=>text.replace(/[０-９]/g,d=>String.fromCharCode(d.charCodeAt(0)-65248));
  const aliasKey=name=>name.toLowerCase().replace(/[ \t_]/g,'');
  const bookPattern=()=>books.flat().sort((a,b)=>b.length-a.length).join('|').replaceAll('_','[ \\t]*');
  const aliases=()=>new Map(books.flatMap((row,id)=>row.map(word=>[aliasKey(word),id])));
  const core = {books,english,aliases,aliasKey,bookPattern,ordinal,digits,point,start,span,positive,
          singleVerse,rangeSplit,verseRange,spacedAddress,chapterSpan};
  core.createScanner = (lengths,options) => createReferenceScanner(core,lengths,options);
  return core;
}

// One recognition pass for article links, Q&A and validated bulk import.
// Build the regular expressions only when an entry point requests a scanner.
// Chapter sizes are indexed by canonical book order, never the displayed page.
function createReferenceScanner(core,lengths,{profile='article',extraAliases=[],validate}={}) {
  const {books,aliasKey,ordinal:{decimal:integer}} = core;
  const names = books.map(row => row[0]);
  const aliases = core.aliases();
  const study = profile === 'study', batch = profile === 'batch';
  const article=profile==='article';
  const additions = [];
  for (const [name,id] of extraAliases) {
    if (id == null || aliases.has(aliasKey(name))) continue;
    aliases.set(aliasKey(name),id);
    additions.push(name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  }
  // Long Gospel stems must win over 加 (Galatians) at the end of 路加.
  if (article) names.forEach((name,i)=>{
    if (!name.endsWith('福音')) return;
    const stem=name.slice(0,-2);
    aliases.set(stem,i);additions.push(stem);
  });
  const pattern = [core.bookPattern(),...additions.sort((a,b)=>b.length-a.length)].join('|');
  const han = '['+core.ordinal.hanDigits+']+';
  const number = '(?:[0-9]+|'+han+')';
  const gap = '[ \\t\\u00a0\\u3000]*';
  // Only a full Chinese book name may set the article default. A short alias
  // is local to its explicit citation, including any immediate continuations.
  const full = books.flatMap(row=>row.filter(w=>w.length===row[0].length && /^[\p{Script=Han}]+$/u.test(w))).join('|');
  const fullName = new RegExp('^(?:'+full+')$');
  const head = '(?=》?'+(article?'(?:\\.(?=[ \\t]+[0-9]+[:：]))?':'')+gap+'(?:第'+gap+')?'+number+')';
  const ordinal = '(?:第'+gap+')?'+core.ordinal.pattern;
  // Bound the optional lookahead for lists like 第2、3节 on untrusted long prose.
  const listTail = '(?:'+gap+'[-–—至到，,、和及]'+gap+ordinal+'){0,24}'+gap;
  const verseLook = '(?='+ordinal+listTail+'[节節])';
  // Q&A has a known home chapter. These are additional starting tokens for
  // the same cursor, not an independent regex scan over already parsed prose.
  const local = '(?<![0-9:：'+core.ordinal.hanDigits+'])('+ordinal+')(?='+listTail+'[章篇节節])';
  const relative = '(上一章|前一章|前章|下一章|后一章|后章|本章)(?:'+gap+'(?:的'+gap+')?'+verseLook+')?';
  const bookPattern = new RegExp('('+full+')|(?:'+pattern+')'+head+
    '|(?<![a-z0-9_/.])([0-9]{1,3})(?='+gap+'[:：﹕]'+gap+'[0-9])'+
    (study?'|'+relative+'|'+local:''),'gi');
  const detached = study && new RegExp('('+full+')[》〉]?'+gap+
    '(?:的(?:相关|平行|对应|相关的)?(?:记载|经文|叙事))?'+gap+'[(（]'+gap+'(?:参见|如|参|见)?'+gap+'$','i');
  const nearby = /^[ \t]*(?:[、,，;；/]|和|及|与|另见|参见|参|见)+[ \t]*$/u;
  const localVerse = new RegExp(verseLook,'y');
  const repeatedBook = new RegExp(gap+'《?('+pattern+')》?(?='+gap+'(?:第'+gap+')?'+number+')','iy');
  const timeLead = /(?:凌晨|上午|中午|下午|晚上|傍晚|清晨|会议|會議|时间|時間|今天|明天|今晚|开会|開會|(?:比例|比分)(?:为|是)?|[大预預相签簽合]约|[大預相簽合]約)\s*[:：﹕]?\s*$/;
  const timeTail = study ? /^[ \t]*(?:点钟|分钟|开会|开场|左右|[ap]m\b)/i : /^[ \t]*(?:点钟|分钟|开会|开场|开始|结束|左右|[ap]m\b)/i;
  const numeral = new RegExp(`${gap}(?:第${gap})?(${number})`, 'y');
  const unit = /[ \t\u00a0\u3000]*([章篇:：﹕])/y;
  const verseMark = /[ \t\u00a0\u3000]*[节節]/y;
  // Pasted text can contain a minus sign, figure dash or double rule. Only
  // interpret these at an address boundary; never rewrite the user's article.
  const dash = /[ \t\u00a0\u3000]*(?:[-\u2010-\u2015−﹘﹣－⸺⸻─━]{1,2}|[~～〜至到]|…{1,2})/y;
  const separator = batch ? /[ \t\u00a0\u3000]*([,，、和及;；])/y : /[ \t\u00a0\u3000]*([,，、和及])/y;
  const afterSeparator = new RegExp(gap,'y');
  const measure = /[类類题題项項组組课課周年月日時时次点款]/;
  const countWord = /[分人个個岁歲种種位天]/;

  // Typed searches may resolve partial names, sounds, initials and condensed
  // digits. None of those are aliases here. Common words require stronger
  // evidence: 但7:1 is a citation, 但第7章 is ordinary prose, even after 箴言.
  const common = /^(?:[但可太来來约約利得出书書路加多传傳拉门門伯何歌拿摩该該结結代民士]|提前)$/u;
  const continuation = new RegExp(gap+(article?'[;；与與]':'[;；]')+gap+
    '(?=(?:第'+gap+')?(?:'+number+gap+'[:：﹕章篇]|'+han+'[0-9]))','y');

  // Read one coordinate without consuming the spaces or punctuation after it.
  function coordinate(text, pos, implicitChapter) {
    function read(re) {
      re.lastIndex = pos;
      const match = re.exec(text);
      if (match) pos = re.lastIndex;
      return match;
    }
    const first = read(numeral);
    if (!first) return null;
    const n = integer(first[1]);
    const numberEnd = pos;
    const mark = read(unit)?.[1];
    if (mark) {
      const colon = !'章篇'.includes(mark);
      const chapterEnd = pos;
      if (!colon) read(/[ \t]*[:：的]/y);
      const second = read(numeral);
      // A prose colon after an implicit verse number does not begin a
      // cross-chapter address, even if the following sentence starts with 一.
      if (colon && implicitChapter && second && /^\d/.test(first[1]) &&
          !/^\d/.test(second[1]) && /[\u3400-\u9fff、]/.test(text.charAt(pos)))
        return {ch:implicitChapter,v:n,pos:numberEnd,explicit:false};
      if (second && (study && colon || !measure.test(text.charAt(pos)))) {
        const suffix = read(verseMark);
        // In “诗篇23篇，一天…” the following sentence is not a verse number.
        dash.lastIndex = pos;
        if (colon || suffix || /^\d/.test(second[1]) || dash.test(text)) {
          const p=core.point(first[1],second[1]);
          return {ch:p.ch, v:p.lo, pos, explicit:true};
        }
      }
      // In 3:16–18：评注 the second colon is punctuation, not a new chapter.
      if (colon) return implicitChapter && !/^\s*[0-9]/.test(text.slice(chapterEnd,chapterEnd+12))
        ? {ch:implicitChapter,v:n,pos:numberEnd,explicit:false} : null;
      return { ch:n, v:null, pos:chapterEnd, explicit:true };
    }
    // Traditional compact notation, e.g. 罗八28, 林前十三4–7.
    if (!/^\d/.test(first[1]) && /[0-9]/.test(text.charAt(pos))) {
      const second = read(numeral);
      read(verseMark);
      return {ch:n, v:integer(second[1]), pos, explicit:true};
    }
    const suffix = read(verseMark);
    if (suffix && !implicitChapter) return null;
    return implicitChapter ? {ch:implicitChapter, v:n, pos, explicit:!!suffix}
                           : {ch:n, v:null, pos, explicit:false};
  }

  function exists({code,ch,lo,endCh=ch,hi}) {
    if (validate) return validate({code,ch,lo,endCh,hi});
    const sizes = lengths[code];
    return sizes[ch-1] && sizes[endCh-1] && (lo == null || lo <= sizes[ch-1] && hi <= sizes[endCh-1]);
  }

  function range(text, pos, book, implicit, cursor) {
    const a = coordinate(text, pos, implicit);
    if (!a) return null;
    if (batch && cursor) cursor.lastIndex = a.pos;
    let b = a, namedEnd = false;
    dash.lastIndex = a.pos;
    if (dash.test(text)) {
      if (cursor) cursor.lastIndex = dash.lastIndex;
      repeatedBook.lastIndex = dash.lastIndex;
      const repeated = repeatedBook.exec(text);
      const tail = repeated ? repeatedBook.lastIndex : dash.lastIndex;
      numeral.lastIndex = tail;
      const last = numeral.exec(text);
      // "1:1——一起来看" is a comment, not a range ending at 一.
      const prose = last && !repeated && !/^\d/.test(last[1]) &&
        !/^[章篇节節]/.test(text.charAt(numeral.lastIndex)) &&
        /[\u3400-\u9fff]/.test(text.charAt(numeral.lastIndex)) &&
        /(?:[—―⸺⸻─━]|--)/.test(text.slice(a.pos,tail));
      if (last && !prose) {
        b = coordinate(text, tail, repeated ? (lengths[book].length===1 ? 1 : null) : a.v === null ? null : a.ch);
        if (cursor) cursor.lastIndex = b?.pos ?? numeral.lastIndex;
        if (repeated && aliases.get(aliasKey(repeated[1])) !== book) return null;
        if (repeated) namedEnd = fullName.test(repeated[1]);
        if (!b) return null;
      } else if (batch || /^\s*[-\u2010-\u2013−﹣－~～〜至到]\s*(?:$|[，。；：、)）])/u.test(text.slice(a.pos,a.pos+16))) return null;
    }
    if (batch && /^(?:\.\d|[:：﹕]\s*(?:[:：﹕]|$))/.test(text.slice(b.pos,b.pos+24))) return null;
    // Study notes may indicate a half verse as 14:17a or 14:17b.
    // Keep its letter as ordinary text, never swallow an English word.
    const halfVerse = study && b.v != null && /^[abc](?![0-9a-z])/i.test(text.slice(b.pos,b.pos+2));
    if ((!halfVerse && /^[0-9a-zA-Z]/.test(text.charAt(b.pos))) || /^[ \t\u00a0\u3000]*[:：﹕][ \t\u00a0\u3000]*\d/.test(text.slice(b.pos,b.pos+20))) return null;
    if (!core.span({code:book,ch:a.ch,lo:a.v},{code:book,ch:b.ch,lo:b.v},exists)) return null;
    return {a, b, end:b.pos, namedEnd};
  }

  function label({a,b}) {
    const first = a.v === null ? String(a.ch) : `${a.ch}:${a.v}`;
    if (a === b) return first;
    const last = b.v === null ? b.ch : a.ch === b.ch ? b.v : `${b.ch}:${b.v}`;
    return `${first}–${last}`;
  }

  function findReferences(raw, context = {}, {splitChapters=false, inlineEnds} = {}) {
    // Hide URLs before book/context recognition, preserving original UTF-16
    // offsets. SeeVerse separately hides Markdown links and code spans.
    const text = core.digits(raw).replace(/(?:https?:\/\/|www\.)[^\s<>"'）)，。；\0]+/gi,s=>'\0'.repeat(s.length));
    const found = [];
    bookPattern.lastIndex = 0;
    let follow = null;
    const home = study ? context.home : undefined;
    // An article can introduce a passage for local exposition. Its short
    // name never becomes the document default. Limit inheritance to the
    // named chapters (800 UTF-16 units), nearby exposition (220 units,
    // 400 after a repeated citation from the same book)
    // and non-parenthetical cues. Only a full name can outlive that scope.
    const offset = article ? context.offset || 0 : 0;
    if (article) context.offset=offset+text.length+1;
    while (true) {
      const carried = follow;
      follow = null;
      const match = carried ? {index:carried.start,0:'',2:true} : bookPattern.exec(text);
      if (!match) break;
      const relativeWord = match[3], localNumber = match[4];
      const bare = !!(match[2] || relativeWord || localNumber);
      let word = aliasKey(match[0]);
      if (match[1] && home == null) {
        context.book = aliases.get(word);
        if(article){delete context.topic;delete context.namedChapter;}
      }
      const left = text.slice(Math.max(0,match.index-40),match.index);
      // A label colon can touch the chapter ("经文：1:1"). Don't start
      // midway through 12:34:56 or a rejected coordinate; a numbered
      // question label is separate from the address which follows it.
      if (bare && /(?:[问問題题答例]|Question|Q)\s*$/i.test(left) &&
          /^\s*[:：﹕]\s*\d+\s*[:：﹕]\s*\d/.test(text.slice(bookPattern.lastIndex,bookPattern.lastIndex+20))) continue;
      if (bare && !carried && /[a-z][a-z.]*[ \t]+$/i.test(left)) continue;
      if (bare && /\d\s*[:：﹕]\s*$/.test(left) &&
          !/(?:[问問題题答例]|Question|Q)\s*\d+\s*[:：﹕]\s*$/i.test(left)) continue;
      if (/[a-z]/.test(word) && /[a-z0-9_]/i.test(text.charAt(match.index-1))) continue;
      let start = match.index;
      if (!bare && text[bookPattern.lastIndex] === '》') {
        if (text[start-1] !== '《') continue;
        start--;
        bookPattern.lastIndex++;
      } else if (/^[约約][一二三]$/.test(word) &&
                 /^\d+(?![\d:：章])/.test(text.slice(bookPattern.lastIndex, bookPattern.lastIndex+6))) {
        // 约三16 refers to John 3:16; 约三 1:4 still refers to 3 John.
        word = word[0];
        bookPattern.lastIndex--;
      }
      // Conjunctions are not book abbreviations. Re-enter at the chapter
      // token so a Q&A can use its own home, even beyond Daniel's chapter 12.
      const prompted = /[参见如按读照据例《(（、]\s*$/u.test(left);
      if (study && home != null && word === '但' && !prompted &&
          /^\s*(?:第|[0-9一二三四五六七八九十百:：章篇节第–—\s-]+(?:却|又|则|也|仍|并|指出))/.test(
            text.slice(bookPattern.lastIndex,bookPattern.lastIndex+30))) continue;
      let book = bare ? carried?.book ?? home ?? context.book : aliases.get(word);
      const topic=article && context.topic;
      // Do not salvage the trailing 书 of an unrecognised title as Joshua.
      if (article && !bare && /^[书書]$/.test(word) && /[亚亞本此该該]$/.test(left)) {
        context.topic={skip:true,at:offset+start};
        continue;
      }
      if (article && bare && !carried) {
        if (/[代王撒]$/.test(left)) continue; // 上 / 下 not specified
        const age=offset+start-(topic?.at ?? -Infinity);
        if (topic?.skip && age<48) continue;
        if (age<=800 && !topic.skip && (topic.chapters.has(+match[2]) ||
            (topic.lesson && age<=(topic.repeated?400:220) && context.namedChapter!==+match[2]))) book=topic.book;
      }
      let chapter = context.chapter, pos = bare ? start : bookPattern.lastIndex;
      if(article && !bare && text[pos]==='.' && /^\.[ \t]+\d+[:：]/.test(text.slice(pos,pos+20))) pos++;
      let localWhole = false;
      if (study && bare && !carried) {
        const previous = found.at(-1);
        if (relativeWord) {
          book = home;
          chapter += relativeWord === '本章' ? 0 : /^[前上]/.test(relativeWord) ? -1 : 1;
          pos = bookPattern.lastIndex;
          localVerse.lastIndex = pos;
          localWhole = !localVerse.test(text);
          if (localWhole && relativeWord === '本章') continue;
        } else if (previous && nearby.test(text.slice(previous.end,start))) {
          book = previous.book;
          chapter = previous.parts.at(-1).b.ch;
        } else {
          const hint = detached.exec(left);
          if (hint) book = aliases.get(aliasKey(hint[1]));
        }
        // “前两章” counts chapters; it does not name chapter two.
        if (localNumber && !localNumber.startsWith('第') && /[前后头共这那]$/.test(left)) continue;
      }
      const sizes = lengths[book];
      if (!sizes) continue;
      const single = sizes.length === 1;
      // “引出第4节”/“为何第3节” are local verses, not a malformed
      // explicit reference to Exodus/Hosea. “本书” is not Joshua either.
      if (study && home != null && !bare && !single && word.length === 1 && !prompted) {
        localVerse.lastIndex = pos;
        if (localVerse.test(text) || /^[书書]$/.test(word) && /[本此该該]$/.test(left)) continue;
      }
      let implicit = single ? 1 : null;
      if (localNumber || relativeWord) {
        localVerse.lastIndex = pos;
        implicit = localVerse.test(text) ? chapter : null;
      }
      let part;
      if (localWhole) {
        if (!sizes[chapter-1]) continue;
        const a = {ch:chapter,v:null,pos,explicit:true};
        part = {a,b:a,end:pos};
      } else part = range(text, pos, book, implicit, bookPattern);
      if (!part) {
        // Do not reinterpret the numbers of a rejected explicit reference.
        numeral.lastIndex = pos;
        if (numeral.test(text)) {
          bookPattern.lastIndex = Math.max(bookPattern.lastIndex,numeral.lastIndex);
          if (batch && !((bare || /^[约約]$/.test(word)) && timeLead.test(left)))
            found.push({start,end:bookPattern.lastIndex,book,error:'range'});
        }
        continue;
      }
      const outline=article && !bare && part.a.v===null && /^[0-9]+(?:--|——)/.test(text.slice(pos,pos+10))
        && /(?:^|[\n。])[ \t]*[一二三四五六七八九十0-9]+[、.．][ \t]*$/.test(left);
      const explicitChapter=article && /(?:论到|查考|读|讀|提到|说|說)$/.test(left) && /[章篇]$/.test(text.slice(pos,part.end));
      if (!bare && common.test(word) && !outline && !explicitChapter && (
          part.a.v === null && !single && !(prompted && /[章篇]$/.test(text.slice(pos,part.end))) ||
          text.slice(pos,part.a.pos).trimStart().startsWith('第') && /^(?:但|可|来|來|书|書|该|該|提前)$/.test(word) ||
          timeTail.test(text.slice(part.end,part.end+16)))) {
        // In a Q&A “但第4章” can still point to chapter 4 of the home
        // book. Do not interpret the conjunction as Daniel.
        bookPattern.lastIndex = study && home != null && text.slice(pos,part.a.pos).trimStart().startsWith('第')
          ? pos : part.end;
        continue;
      }
      if (bare || /^[约約]$/.test(word)) {
        if (timeLead.test(left) || (!bare && /[大预預相签簽合]$/.test(left) && !/[结結]合$/.test(left)) ||
            (bare && /[问問題题答例]\s*$/.test(left) && countWord.test(text.charAt(part.end))) ||
            timeTail.test(text.slice(part.end,part.end+16)) ||
            (bare && !(study && home != null) && (/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(text.slice(start,part.end)) && /(?:于|於|约|約|到|至|从|從|提醒|安排)\s*$/.test(left)))) {
          bookPattern.lastIndex=part.end;
          continue;
        }
      }
      // “约 3 人”、“提前 2 天” and “但一切” are not scripture addresses.
      if (!localNumber && !relativeWord && !part.a.explicit && !part.b.explicit) {
        const tail = text.slice(part.end,part.end + 12).trimStart().charAt(0);
        if (!outline && word.length === 1 && !'诗詩创創'.includes(word) && !single && part.a === part.b) continue;
        if (/[\u3400-\u9fff]/.test(tail) || /[零〇一二三四五六七八九十百两兩]/.test(text.charAt(part.end-1))) continue;
      }
      const parts = [part];
      // Split only between adjacent list items. A range remains atomic even
      // when its endpoints are in different chapters. Retain the original
      // offsets, including spaces, on both sides of each separator.
      let splits;
      while (true) {
        const afterInline = splitChapters && inlineEnds?.get(part.end);
        separator.lastIndex = afterInline || part.end;
        const sep = separator.exec(text);
        if (!sep) break;
        const semicolon = /[;；]/.test(sep[1]);
        if (semicolon) {
          continuation.lastIndex = part.end;
          if (!continuation.test(text)) break;
        }
        const cursor = {lastIndex:separator.lastIndex};
        const next = range(text, separator.lastIndex, book, semicolon ? (single ? 1 : null) : part.b.v === null ? null : part.b.ch, cursor);
        // Never place existing Markdown or a copied quotation inside a link.
        if (afterInline && (!next || next.a.ch === part.b.ch)) break;
        if (!next) {
          // In bulk import a bad endpoint anywhere rejects the entire
          // original group; never manufacture a shorter valid card.
          numeral.lastIndex = separator.lastIndex;
          if ((batch || sep[1] === '、') && numeral.test(text) &&
              !/^[人个個类項项组天年月]/.test(text.slice(numeral.lastIndex,numeral.lastIndex+1))) {
            parts.length = 0;
            bookPattern.lastIndex = Math.max(cursor.lastIndex,numeral.lastIndex);
            if (batch) found.push({start,end:bookPattern.lastIndex,book,error:'range'});
          }
          break;
        }
        if (!next.a.explicit) {
          const tail = text.charAt(next.end);
          if ((next.a===next.b && /[\u3400-\u9fff]/.test(tail)) ||
              measure.test(tail) || countWord.test(tail)) break;
        }
        if (splitChapters && next.a.ch !== part.b.ch) {
          afterSeparator.lastIndex = separator.lastIndex;
          afterSeparator.exec(text);
          (splits ??= []).push({index:parts.length, start:afterSeparator.lastIndex});
        }
        parts.push(next);
        part = next;
      }
      if(!parts.length)continue;
      if (home == null && parts.some(p=>p.namedEnd)) context.book=book;
      if (article && (!bare || carried)) {
        if (match[1]) context.namedChapter=parts[0].a.ch;
        const numbered=/(?:^|[\n。：:？！?])[ \t]*[一二三四五六七八九十0-9]+[、.．）)][、 \t]*$/.test(left);
        const instruction=/(?:查考|研读|研讀|一起读|一起讀|分析|根据|根據|请读|請讀|看|比如|例如)\s*$/.test(left);
        const explanation=/--\s*$/.test(left) || /^[节節]$/.test(text[part.end-1]) && /^[讲講说說]/.test(text[part.end]);
        const lesson=numbered || instruction || explanation || /^(?:的(?:结构|結構|段落|主题|主題|事件|聚集)|[.．]\s+\d+[:：])/.test(text.slice(part.end,part.end+14))
          || /^(?:--|——)/.test(text.slice(part.end,part.end+2));
        const aside=/^[）)】]$/.test(text[part.end]) || (!explanation && /[(（【][^）)】]*$/.test(left)) || /(?:参|參|参见|參見|对照|對照|平行经文[“「]?)\s*$/.test(left);
        const lead=/(?:^|[：:。！？\n])\s*$/.test(left);
        const section=lead && (parts[0].a!==parts[0].b || /^\s*\.\s+/.test(text.slice(part.end,part.end+10)));
        if (!aside && (carried || lesson || lead || explicitChapter || topic?.book===book)) {
          // Retain recently named chapters in this outline, never arbitrary
          // books or an unbounded chain of abbreviations.
          const chapters=new Set();
          if (topic?.book===book && offset+start-topic.at<=220) {
            for(const ch of topic.chapters) chapters.add(ch);
          }
          for(const {a,b} of parts)for(let n=a.ch;n<=b.ch;n++)chapters.add(n);
          const ongoing=topic?.book===book && topic.lesson && offset+start-topic.at<=220;
          context.topic={book,chapters,lesson:lesson||section||ongoing,repeated:!!ongoing,at:offset+part.end};
        }
      }
      // Validate the entire list before emitting even its first button.
      const emit = (start, items) => {
        const title = names[book] + ' ' + items.map(label).join('，') +
                      (items.every(r => r.a.v === null) ? (book === 18 ? '篇' : '章') : '');
        const ref = {start, end:items.at(-1).end, book, title, parts:items};
        if (splits) ref.groupParts = parts;
        found.push(ref);
      };
      if (!splits) emit(start,parts);
      else {
        let first = 0;
        for (const split of splits) {
          emit(start,parts.slice(first,split.index));
          start = split.start;
          first = split.index;
        }
        emit(start,parts.slice(first));
      }
      bookPattern.lastIndex = part.end;
      if (batch) continue;
      continuation.lastIndex = part.end;
      if (continuation.test(text)) {
        bookPattern.lastIndex = continuation.lastIndex;
        follow = {book,start:continuation.lastIndex};
      }
    }
    return found;
  }
  return findReferences;
}
const reference=createReferenceCore();
  // END shared reference core
  const {ordinal}=reference;

  const fold=c=>c.normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
  // In this alphabet normalization and lowercasing cannot cross a character
  // boundary. Fold ordinary verses once, retaining the per-code-point contract
  // for other text (combining marks, Greek final sigma, Hangul jamo, etc.).
  const complex=/[^\x00-\x7f\u2010-\u202f\u3000-\u301f\u3400-\u9fff\uff01-\uff5e]/;
  function key(text){
    if(typeof text==='string'&&!complex.test(text))return fold(text);
    return Array.from(text,fold).join('');
  }
  // No character of the simple alphabet can fold into a *different* Han
  // ideograph. Absence of one required ideograph therefore rules out an
  // exact hit. Compatibility glyphs and other scripts still need key().
  function rawExclusion(term){
    if(!term||!/^[\u3400-\u9fff]/.test(term))return null;
    const first=term[0];
    return text=>!text.includes(first)&&!complex.test(text);
  }
  function terms(raw){return raw.trim().split(/\s+/u).map(key).filter(Boolean);}
  function ordered(hay,words){
    let from=0;for(const w of words){const n=hay.indexOf(w,from);if(n<0)return false;from=n+w.length;}return words.length>0;
  }
  // UTF-16 offsets in the original, unmodified text. A verse that matched
  // the ordered query shows all visible occurrences of its keywords.
  function ranges(text,words){
    if(!words?.length)return [];
    let s='',pos=0;const offsets=[],ends=[];
    for(const c of text){const k=fold(c);s+=k;for(let j=0;j<k.length;j++){offsets.push(pos);ends.push(pos+c.length);}pos+=c.length;}
    const all=[];
    for(const w of new Set(words)){if(!w)continue;let i=-1;while((i=s.indexOf(w,i+1))>=0)all.push([offsets[i],ends[i+w.length-1]]);}
    all.sort((a,b)=>a[0]-b[0]||b[1]-a[1]);const out=[];
    for(const r of all){const p=out.at(-1);if(p&&r[0]<p[1])p[1]=Math.max(p[1],r[1]);else out.push(r);}
    return out;
  }
  function paint(host,text,words){
    let at=0;for(const [a,b] of ranges(text,words)){host.append(text.slice(at,a));const m=host.ownerDocument.createElement('mark');m.textContent=text.slice(a,b);host.append(m);at=b;}host.append(text.slice(at));
  }
  // Only explicit searches use sounds. Keep the original text and offsets
  // for rendering, notes, inline citations and exact keyword matches.
  let sounds;
  function group(char){
    if(!sounds){
      sounds=new Map();
      for(const chars of syllables.trim().split(/\s+/u))for(const c of chars)sounds.set(c,chars);
    }
    return sounds.get(char)||char;
  }
  const soundKey=text=>Array.from(text,c=>c.length===1?group(c)[0]:c).join('');
  function soundMatcher(terms){
    // Fixed-width Han character classes, never arbitrary user regex. Don't
    // turn isolated characters, coordinates or long pasted text into guesses.
    const text=terms.join('');
    if(text.length>64||!terms.some(t=>t.length>=2)||!/^[\u3400-\u9fff]+$/u.test(text))return null;
    const patterns=terms.map(t=>new RegExp(Array.from(t,c=>'['+group(c)+']').join(''),'g'));
    return hay=>{
      let from=0;const hits=[];
      for(const pattern of patterns){
        pattern.lastIndex=from;
        const hit=pattern.exec(hay);if(!hit)return null;
        hits.push(hit[0]);from=pattern.lastIndex;
      }
      return hits;
    };
  }
  // Offline character groups: Windows ICU Han-Latin, one character at a
  // time, removing Mandarin tone marks but retaining ü. GB2312 levels 1+2,
  // scripture characters and common traditional variants. Primary readings
  // only; use explicit book aliases for context-specific pronunciations.
  const syllables=`
    啊阿嗄锕 埃挨哎唉哀皑癌蔼矮艾碍爱隘捱嗳嗌嫒瑷暧砹锿霭愛 鞍氨安俺按暗岸胺案谙埯揞犴庵桉铵鹌黯 肮昂盎 凹敖熬翱袄傲奥懊澳坳拗嗷岙廒遨媪骜獒聱螯鏊鳌鏖
    芭捌扒叭吧笆八疤巴拔跋靶把耙坝霸罢爸茇菝岜灞钯粑鲅魃 白柏百摆佰败拜稗捭掰擘 斑班搬扳般颁板版扮拌伴瓣半办绊阪坂钣瘢癍舨 邦帮梆榜膀绑棒磅蚌镑傍谤蒡浜
    苞胞包褒薄雹保堡饱宝抱报暴豹鲍爆勹葆孢煲鸨褓趵龅寶 杯碑悲卑北辈背贝钡倍狈备惫焙被孛陂邶蓓呗悖碚鹎褙鐾鞴 奔苯本笨畚坌贲锛 崩绷甭泵蹦迸嘣甏
    逼鼻比鄙笔彼碧蓖蔽毕毙毖币庇痹闭敝弊必壁臂避陛匕俾荜荸萆薜吡哔狴庳愎滗濞弼妣婢嬖璧畀铋秕裨筚箅篦舭襞跸髀 鞭边编贬扁便变卞辨辩辫遍匾弁苄忭汴缏煸砭碥窆褊蝙笾鳊
    标彪膘表婊骠杓飑飙飚灬镖镳瘭裱鳔髟 鳖憋别瘪蹩 彬斌濒滨宾摈傧豳缤玢槟殡膑镔髌鬓 兵冰柄丙秉饼炳病并禀冫邴摒 剥玻菠播拨钵波博勃搏铂箔伯帛舶脖膊渤驳卜亳啵饽檗礴钹鹁簸跛踣
    捕哺补埠不布步簿部怖埔卟逋瓿晡钚钸醭 擦嚓礤 猜裁材才财睬踩采彩菜蔡 餐参蚕残惭惨灿掺孱骖璨粲黪參 苍舱仓沧藏伧 操糙槽曹草艹嘈漕螬艚 厕策侧册测恻 岑涔 层蹭曾噌
    插叉茬茶查碴搽察岔差诧猹馇汊姹杈槎檫锸镲衩 拆柴豺侪钗瘥虿 搀蝉馋谗缠铲产阐颤冁谄蒇廛忏潺澶羼婵骣觇禅镡蟾躔 昌猖场尝常偿肠厂敞畅唱倡伥鬯苌菖徜怅惝阊娼嫦昶氅鲳
    超抄钞朝嘲潮巢吵炒怊晁焯耖 车扯撤掣彻澈坼屮砗 郴臣辰尘晨忱沉陈趁衬谌谶抻嗔宸琛榇碜龀 撑称城橙成呈乘程惩澄诚承逞骋秤丞埕枨柽晟塍瞠铖裎蛏酲
    吃痴持池迟弛驰耻齿侈尺赤翅斥炽傺坻墀茌叱哧啻嗤彳饬媸敕眵鸱瘛褫蚩螭笞篪踟魑 充冲虫崇宠茺忡憧铳舂艟 抽酬畴踌稠愁筹仇绸瞅丑臭俦帱惆瘳雠
    初出橱厨躇锄雏滁除楚础储矗搐触处畜亍刍怵憷绌杵楮樗褚蜍蹰黜 揣搋啜嘬膪踹 川穿椽传船喘串舛遄巛氚钏舡傳 疮窗幢床闯创怆創 吹炊捶锤垂椎陲棰槌 春椿醇唇淳纯蠢莼鹑蝽 戳绰辶辍踔龊
    疵茨磁雌辞慈瓷词此刺赐次伺茈呲祠鹚糍跐賜 聪葱囱匆从丛苁淙骢琮璁枞 凑辏腠 粗醋簇促蔟徂猝殂酢蹙蹴 蹿篡窜汆撺爨镩 摧崔催脆瘁粹淬翠萃啐悴璀榱毳 村存寸忖皴
    磋撮搓措挫错厝嵯脞锉矬痤鹾蹉 搭达答瘩打大耷哒嗒怛妲沓褡笪靼鞑 呆歹傣戴带殆代贷袋待逮怠埭甙呔岱迨骀绐玳黛 耽担丹单郸掸胆旦氮但惮淡诞弹蛋儋萏啖澹殚赕眈疸瘅聃箪
    当挡党荡档谠凼菪宕砀铛裆珰 刀捣蹈倒岛祷导到稻悼道盗刂叨忉氘焘纛禱 德得的地锝 蹬灯登等瞪凳邓噔嶝戥磴镫簦 堤低滴迪敌笛狄涤翟嫡抵底蒂第帝弟递缔氐籴诋谛邸荻嘀娣柢棣觌砥碲睇镝羝骶
    颠掂滇碘点典靛垫电佃甸店惦奠淀殿阽坫巅玷钿癜癫簟踮 碉叼雕凋刁掉吊钓调铞铫貂鲷 跌爹碟蝶迭谍叠垤堞揲喋嗲牒瓞耋蹀鲽 丁盯叮钉顶鼎锭定订仃啶玎腚碇铤疔耵酊 丢铥
    东冬董懂动栋侗恫冻洞垌咚岽峒氡胨胴硐鸫 兜抖斗陡豆逗痘都蔸窦蚪篼 督毒犊独读堵睹赌杜镀肚度渡妒芏嘟渎椟牍碡蠹笃髑黩讟 端短锻段断缎椴煅簖 堆兑队对怼憝碓镦
    墩吨蹲敦顿囤钝盾遁沌炖砘礅盹趸 掇哆多夺垛躲朵跺舵剁惰堕咄哚缍柁铎裰踱 蛾峨鹅俄额讹娥恶厄扼遏鄂饿噩谔垩苊莪萼呃愕阏屙婀轭腭锇锷鹗颚鳄 恩蒽摁 而儿耳尔饵洱二贰佴迩珥铒鸸鲕爾貳
    发罚筏伐乏阀法珐垡砝 藩帆番翻樊矾钒繁凡烦反返范贩犯饭泛蕃蘩幡梵燔畈蹯 坊芳方肪房防妨仿访纺放匚邡彷枋钫舫鲂 菲非啡飞肥匪诽吠肺废沸费芾狒悱淝妃绯榧腓斐扉镄痱蜚篚翡霏鲱
    芬酚吩氛分纷坟焚汾粉奋份忿愤粪偾瀵棼鲼鼢 丰封枫蜂峰锋风疯烽逢冯缝讽奉凤俸酆葑唪沣砜 否缶
    佛夫敷肤孵扶拂辐幅氟符伏俘服浮涪福袱弗甫抚辅俯釜斧腑府腐赴副覆赋复傅付阜父腹负富讣附妇缚咐匐凫阝郛芙苻茯莩菔拊呋呒幞怫滏艴孚驸绂绋桴赙祓砩黻黼罘稃馥蚨蜉蝠蝮麸趺跗鲋鳆洑
    噶嘎尬呷尕尜旮钆 该改概钙盖溉丐陔垓戤赅該 干甘杆柑竿肝赶感秆敢赣坩苷尴擀泔淦澉绀橄旰矸疳酐 冈刚钢缸肛纲岗港杠戆罡筻 篙皋高膏羔糕搞镐稿告睾诰郜藁缟槔槁杲锆
    哥歌搁戈鸽胳疙割革葛格阁隔铬个各咯鬲仡哿圪塥嗝纥搿膈硌镉袼虼舸骼 根跟亘茛哏艮 耕更庚羹埂耿梗哽赓绠鲠 工攻功恭龚供躬公宫弓巩汞拱贡共廾珙肱蚣觥
    钩勾沟苟狗垢构购够佝诟岣遘媾缑枸觏彀笱篝鞲 辜菇咕箍估沽孤姑鼓古蛊骨谷股故顾固雇嘏诂菰呱崮汩梏轱牯牿臌毂瞽罟钴锢鸪鹄痼蛄酤觚鲴鹘 刮瓜剐寡挂褂卦诖栝胍鸹聒 乖拐怪掴
    棺关官冠观管馆罐惯灌贯倌莞掼涫盥鹳鳏 光广逛咣犷桄胱 瑰规圭硅归龟闺轨鬼诡癸桂柜跪贵刽傀炔匦刿庋宄妫桧晷皈簋鲑鳜歸 辊滚棍丨衮绲磙鲧 锅郭国果裹过馘埚呙帼崞猓椁虢蜾蝈國 蛤哈铪
    骸孩海氦亥害骇还咳嗨胲醢嗐 酣憨邯韩含涵寒函喊罕翰撼捍旱憾悍焊汗汉邗菡撖阚瀚晗焓顸颔蚶鼾 夯杭航沆绗珩颃 壕嚎豪毫郝好耗号浩貉蒿薅嗥嚆濠灏昊皓颢蚝
    呵喝荷菏核禾和何合盒阂河涸赫褐鹤贺诃劾壑嗬阖曷盍颌蚵翮 嘿黑 痕很狠恨 哼亨横衡恒蘅桁 轰哄烘虹鸿洪宏弘红黉訇讧荭蕻薨闳泓鴻 喉侯猴吼厚候后堠後逅瘊篌糇鲎骺
    呼乎忽瑚壶葫胡蝴狐糊湖弧虎唬护互沪户冱唿囫岵猢怙惚浒滹琥槲轷觳烀煳戽扈祜瓠鹕鹱虍笏醐斛 花哗华猾滑画划化话骅桦铧華 槐徊怀淮坏踝
    欢环桓缓换患唤痪豢焕涣宦幻郇奂萑擐圜獾洹浣漶寰逭缳锾鲩鬟 荒慌黄磺蝗簧皇凰惶煌晃幌恍谎隍徨湟潢遑璜肓癀蟥篁鳇
    灰挥辉徽恢蛔回毁悔慧卉惠晦贿秽会烩汇讳诲绘诙茴荟蕙咴哕喙隳洄浍彗缋珲晖恚虺蟪麾會 荤昏婚魂浑混诨馄阍溷 豁活伙火获或惑霍货祸劐藿攉嚯夥砉钬锪镬耠蠖
    击圾基机畸稽积箕肌饥迹激讥鸡姬绩缉吉极棘辑籍集及急疾汲即嫉级挤几脊己蓟技冀季伎祭剂悸济寄寂计记既忌际妓继纪藉丌亟乩剞佶偈诘墼芨芰荠蒺蕺掎叽咭哜唧岌嵴洎彐屐骥畿玑楫殛戟戢赍觊犄齑矶羁嵇稷瘠虮笈笄暨跻跽霁鲚鲫髻麂記紀
    嘉枷夹佳家加荚颊贾甲钾假稼价架驾嫁茄伽郏葭岬浃迦珈戛胛恝铗镓痂瘕蛱笳袈跏
    歼监坚尖笺间煎兼肩艰奸缄茧检柬碱硷拣捡简俭剪减荐鉴践贱见键箭件健舰剑饯渐溅涧建僭谏谫菅蒹搛囝湔蹇謇缣枧楗戋戬牮犍毽腱睑锏鹣裥笕翦趼踺鲣鞯見 僵姜将浆江疆蒋桨奖讲匠酱降茳洚绛缰犟礓耩糨豇
    蕉椒礁焦胶交郊浇骄娇搅铰矫侥脚狡角饺缴绞剿教酵轿较叫窖佼僬艽茭挢噍峤徼湫姣敫皎鹪蛟醮跤鲛 揭接皆秸街阶截劫节杰捷睫竭洁结解姐戒芥界借介疥诫届讦卩拮喈嗟婕孑桀碣疖颉蚧羯鲒骱節結
    巾筋斤金今津襟紧锦仅谨进靳晋禁近烬浸尽劲卺荩堇噤馑廑妗缙瑾槿赆觐钅衿矜 荆兢茎睛晶鲸京惊精粳经井警景颈静境敬镜径痉靖竟竞净刭儆阱菁獍憬泾迳弪婧肼胫腈旌靓經 炯窘冂迥炅扃
    揪究纠玖韭久灸九酒厩救旧臼舅咎就疚僦啾阄柩桕鸠鹫赳鬏 桔鞠拘狙疽居驹菊局咀矩举沮聚拒据巨具距踞锯俱句惧炬剧倨讵苣苴莒菹掬遽屦琚椐榘榉橘犋飓钜锔窭裾趄醵踽龃雎鞫
    捐鹃娟倦眷卷绢鄄狷涓桊蠲锩镌隽 嚼撅攫抉掘倔爵觉决诀绝厥劂谲矍蕨噘噱崛獗孓珏桷橛爝镢蹶觖 均菌钧军君峻俊竣浚郡骏捃皲麇 喀咖卡佧咔胩 开揩楷凯慨剀垲蒈忾恺铠锎锴
    槛刊堪勘坎砍看侃莰戡龛瞰 康慷糠扛抗亢炕伉闶钪 考拷烤靠尻栲犒铐 坷苛柯棵磕颗科壳可渴克刻客课嗑岢恪溘骒缂珂轲氪瞌钶锞稞疴窠颏蝌髁 肯啃垦恳裉龈 坑吭铿 空恐孔控倥崆箜
    抠口扣寇芤蔻叩眍筘 枯哭窟苦酷库裤刳堀喾绔骷 夸垮挎跨胯侉 块筷侩快蒯郐哙狯脍 宽款髋 匡筐狂框矿眶旷况诓诳邝圹夼哐纩贶 亏盔岿窥葵奎魁馈愧溃馗匮夔隗蒉揆喹喟悝愦逵暌睽聩蝰篑跬
    坤昆捆困悃阃琨锟醌鲲髡 括扩廓阔蛞 垃拉喇蜡腊辣啦剌邋旯砬瘌 莱来赖崃徕涞濑赉睐铼癞籁來 蓝婪栏拦篮阑兰澜谰揽览懒缆烂滥岚漤榄斓罱镧褴 琅榔狼廊郎朗浪莨蒗啷阆锒稂螂
    捞劳牢老佬姥酪烙涝潦唠崂栳铑铹痨耢醪 乐肋了仂叻泐鳓 勒雷镭蕾磊累儡垒擂类泪羸诔嘞嫘缧檑耒酹 棱楞冷塄愣
    厘梨犁黎篱狸离漓理李里鲤礼莉荔吏栗丽厉励砾历利傈例俐痢立粒沥隶力璃哩俪俚郦坜苈莅蓠藜呖唳喱猁溧澧逦娌嫠骊缡枥栎轹戾砺詈罹锂鹂疠疬蛎蜊蠡笠篥粝醴跞雳鲡鳢黧歷曆裡
    联莲连镰廉怜涟帘敛脸链恋炼练蔹奁潋濂琏楝殓臁裢裣蠊鲢蓮 粮凉梁粱良两辆量晾亮谅墚椋踉魉兩 撩聊僚疗燎寥辽撂镣廖料蓼尥嘹獠寮缭钌鹩瞭 列裂烈劣猎冽埒捩咧洌趔躐鬣
    琳林磷霖临邻鳞淋凛赁吝拎蔺啉嶙廪懔遴檩辚膦瞵粼躏麟 玲菱零龄铃伶羚凌灵陵岭领另令酃苓呤囹泠绫柃棂瓴聆蛉翎鲮靈 溜琉榴硫馏留刘瘤流柳六浏遛骝绺旒熘锍镏鹨鎏
    龙聋咙笼窿隆垄拢陇垅茏泷珑栊胧砻癃 楼娄搂篓漏陋偻蒌喽嵝镂瘘耧蝼髅 芦卢颅庐炉掳卤虏鲁麓碌露路赂鹿潞禄录陆戮垆撸噜泸渌漉逯璐栌橹轳辂辘氇胪镥鸬鹭簏舻鲈錄 峦挛孪滦卵乱脔娈栾鸾銮
    抡轮伦仑沦纶论囵 萝螺罗逻锣箩骡裸落洛骆络倮蠃荦摞猡泺漯珞椤脶镙瘰雒羅 驴吕铝侣旅履屡缕虑氯律率滤绿捋闾榈膂稆褛 掠略锊 妈麻玛码蚂马骂嘛吗唛犸嬷杩蟆馬瑪 埋买麦卖迈脉劢荬霾
    瞒馒蛮满蔓曼慢漫谩墁幔缦熳镘颟螨蹒鳗鞔 芒茫盲氓忙莽邙漭硭蟒 猫茅锚毛矛铆卯茂冒帽貌贸袤茆峁泖瑁昴牦耄旄懋瞀蝥蟊髦 么麼 玫枚梅酶霉煤没眉媒镁每美昧寐妹媚莓嵋猸浼湄楣镅鹛袂魅
    门闷们扪焖懑钔門 萌蒙檬盟锰猛梦孟勐甍瞢懵朦礞虻蜢蠓艋艨 眯醚靡糜迷谜弥米秘觅泌蜜密幂芈冖谧蘼咪嘧猕汨宓弭脒祢敉糸縻麋彌 棉眠绵冕免勉娩缅面沔渑湎宀腼眄黾
    苗描瞄藐秒渺庙妙喵邈缈杪淼眇鹋 蔑灭乜咩蠛篾 民抿皿敏悯闽苠岷闵泯缗珉愍鳘 明螟鸣铭名命冥茗溟暝瞑酩 摸摹蘑模膜磨摩魔抹末莫墨默沫漠寞陌谟茉蓦馍嫫殁镆秣瘼耱貊貘麽 谋牟某侔哞缪眸蛑鍪
    拇牡亩姆母墓暮幕募慕木目睦牧穆仫坶苜沐毪钼 拿哪呐钠那娜纳捺肭镎衲 氖乃奶耐奈鼐艿萘柰 南男难喃囡楠腩蝻赧 囊攮囔馕曩 挠脑恼闹淖孬垴呶猱瑙硇铙蛲 呢讷疒 馁内 嫩恁
    妮霓倪泥尼拟你匿腻逆溺伲坭猊怩昵旎睨铌鲵 蔫拈年碾撵捻念辗廿埝辇黏鲇鲶 娘酿 鸟尿茑嬲脲袅 捏聂孽啮镊镍涅陧蘖嗫颞臬蹑 柠狞凝宁拧泞佞咛甯聍 牛扭钮纽狃忸妞 脓浓农弄侬哝
    奴努怒弩胬孥驽 挪懦糯诺傩搦喏锘 女恧钕衄 虐疟 哦喔噢 欧鸥殴藕呕偶沤讴怄瓯耦 啪趴爬帕怕琶葩杷筢 拍排牌徘湃派俳蒎哌 攀潘盘磐盼畔判叛拚爿泮袢襻蟠 乓庞旁耪胖滂逄螃
    抛咆刨炮袍跑泡匏狍庖脬疱 呸胚培裴赔陪配佩沛辔帔旆锫醅霈 喷盆湓 砰抨烹澎彭蓬棚硼篷膨朋鹏捧碰堋嘭怦蟛
    辟坯砒霹批披劈琵毗啤脾疲皮匹痞僻屁譬丕仳陴邳郫圮埤鼙芘擗噼庀淠媲纰枇甓睥罴铍癖疋蚍蜱貔 篇偏片骗谝骈犏胼翩蹁 飘漂瓢票剽嘌嫖缥殍瞟螵 撇瞥丿苤氕 拼频贫品聘姘嫔榀牝颦
    乒坪苹萍平凭瓶评屏俜娉枰鲆 泊坡泼颇婆破魄迫粕叵鄱珀钋钷皤笸 剖裒掊 脯扑铺仆莆葡菩蒲朴圃普浦谱曝瀑匍噗溥濮璞攴氆攵镤镨蹼
    期欺栖戚妻七凄漆柒沏其棋奇歧畦崎脐齐旗祈祁骑起岂乞企启契砌器气迄弃汽泣讫亓俟圻芑芪萁萋葺蕲嘁屺岐汔淇骐绮琪琦杞桤槭耆祺憩碛颀蛴蜞綦綮蹊鳍麒啟啓 掐恰洽葜袷髂
    牵扦钎铅千迁签仟谦乾黔钱钳前潜遣浅谴堑嵌欠歉倩佥阡凵芊芡茜掮岍悭慊骞搴褰缱椠肷愆钤虔箝 枪呛腔羌墙蔷强抢丬戕嫱樯戗炝锖锵镪襁蜣羟跄 橇锹敲悄桥瞧乔侨巧鞘撬翘峭俏窍劁诮谯荞愀憔缲樵硗跷鞒
    切且怯窃郄惬妾挈锲箧 钦侵亲秦琴勤芹擒禽寝沁芩揿吣嗪噙溱檎锓螓衾 青轻氢倾卿清擎晴氰情顷请庆苘圊檠磬蜻罄箐謦鲭黥 琼穷邛芎茕穹蛩筇跫銎 秋丘邱球求囚酋泅俅巯犰逑遒楸赇虬蚯蝤裘糗鳅鼽
    趋区蛆曲躯屈驱渠取娶龋趣去诎劬蕖蘧岖衢阒璩觑氍朐祛磲鸲癯蛐蠼麴瞿黢 圈颧权醛泉全痊拳犬券劝诠荃犭悛绻辁畎铨蜷筌鬈 缺瘸却鹊榷确雀阕阙悫 裙群逡 然燃冉染苒蚺髯 瓤壤攘嚷让禳穰
    饶扰绕荛娆桡 惹热 壬仁人忍韧任认刃妊纫亻仞荏葚饪轫稔衽鵀 扔仍 戎茸蓉荣融熔溶容绒冗嵘狨榕肜蝾榮 揉柔肉糅蹂鞣 茹蠕儒孺如辱乳汝入褥蓐薷嚅洳溽濡缛铷襦颥 软阮朊 蕊瑞锐芮蕤枘睿蚋
    闰润 若弱偌箬 撒洒萨卅仨挲脎飒 腮鳃塞赛噻賽 三叁伞散馓毵糁 桑嗓丧搡磉颡 搔骚扫嫂埽缫臊瘙鳋 瑟色涩啬铯穑 莎砂杀刹沙纱傻啥煞厦唼歃铩痧裟霎鲨 筛晒酾
    珊苫杉山删煽衫闪陕擅赡膳善汕扇缮剡讪鄯埏芟彡潸姗嬗骟膻钐疝蟮舢跚鳝搧 墒伤商赏晌上尚裳垧绱殇熵觞 梢捎稍烧芍勺韶少哨邵绍劭苕潲蛸筲艄 奢赊蛇舌舍赦摄射慑涉社设厍佘猞滠歙畲麝
    砷申呻伸身深娠绅神沈审婶甚肾慎渗什诜谂莘哂渖椹胂矧蜃 声生甥牲升绳省盛剩胜圣嵊眚笙聖聲
    匙师失狮施湿诗尸虱十石拾时食蚀实识史矢使屎驶始式示士世柿事拭誓逝势是嗜噬适仕侍释饰氏市恃室视试似谥埘莳蓍弑饣轼贳炻礻铈螫舐筮豉豕鲥鲺弒鼫詩師實 收手首守寿授售受瘦兽扌狩绶艏
    蔬枢梳殊抒输叔舒淑疏书赎孰熟薯暑曙署蜀黍鼠属术述树束戍竖墅庶数漱恕倏塾菽摅沭澍姝纾毹腧殳秫書數贖 刷耍唰 摔衰甩帅蟀 栓拴闩涮 霜双爽孀 水睡税氵 吮瞬顺舜 说硕朔烁蒴搠妁槊铄
    斯撕嘶思私司丝死肆寺嗣四饲巳厮兕厶咝汜泗澌姒驷纟缌祀锶鸶耜蛳笥 松耸怂颂送宋讼诵凇菘崧嵩忪悚淞竦頌 搜艘擞嗽叟薮嗖嗾馊溲飕瞍锼螋 苏酥俗素速粟僳塑溯宿诉肃夙谡蔌嗉愫涑簌觫稣穌 酸蒜算狻
    虽隋随绥髓碎岁穗遂隧祟谇荽濉邃燧眭睢 孙损笋荪狲飧榫隼 蓑梭唆缩琐索锁所唢嗦嗍娑桫睃羧 塌他它她塔獭挞蹋踏拓闼溻遢榻铊趿鳎 胎苔抬台泰酞太态汰邰薹肽炱钛跆鲐
    坍摊贪瘫滩坛檀痰潭谭谈坦毯袒碳探叹炭郯昙忐钽锬覃 汤塘搪堂棠膛唐糖倘躺淌趟烫傥帑饧溏瑭樘铴镗耥螗螳羰醣 掏涛滔绦萄桃逃淘陶讨套鼗啕洮韬饕 特忒忑慝铽 藤腾疼誊滕
    梯剔踢锑提题蹄啼体替嚏惕涕剃屉倜荑悌逖绨缇鹈裼醍 天添填田甜恬舔腆掭忝阗殄畋 挑条迢眺跳佻祧窕蜩笤粜龆鲦髫 贴铁帖萜餮 厅听烃汀廷停亭庭挺艇莛葶婷梃町蜓霆
    通桐酮瞳同铜彤童桶捅筒统痛佟僮仝茼嗵恸潼砼 偷投头透亠钭骰 凸秃突图徒途涂屠土吐兔堍荼菟钍酴 湍团抟彖疃 推颓腿蜕褪退煺 吞屯臀氽饨暾豚 拖托脱鸵陀驮驼椭妥唾乇佗坨庹沲沱柝橐砣箨酡跎鼍
    挖哇蛙洼娃瓦袜佤娲腽 歪外崴 豌弯湾玩顽丸烷完碗挽晚皖惋宛婉万腕剜芄菀纨绾琬脘畹蜿 汪王亡枉网往旺望忘妄罔惘辋魍
    威巍微危韦违桅围唯惟为潍维苇萎委伟伪尾纬未蔚味畏胃喂魏位渭谓尉慰卫偎诿隈圩葳薇囗帏帷嵬猥猬闱沩洧涠逶娓玮韪軎炜煨痿艉鲔為 瘟温蚊文闻纹吻稳紊问刎阌汶玟璺雯 嗡翁瓮蓊蕹
    挝蜗涡窝我斡卧握沃倭莴幄渥肟硪龌 巫呜钨乌污诬屋无芜梧吾吴毋武五捂午舞伍侮坞戊雾晤物勿务悟误兀仵阢邬圬芴唔庑怃忤浯寤迕妩婺骛杌牾焐鹉鹜痦蜈鋈鼯
    昔熙析西硒矽晰嘻吸锡牺稀息希悉膝夕惜熄烯溪汐犀檄袭席习媳喜铣洗系隙戏细僖兮隰郗菥葸蓰奚唏徙饩阋浠淅屣嬉玺樨曦觋欷熹禊禧皙穸蜥螅蟋舄舾羲粞翕醯鼷 瞎虾匣霞辖暇峡侠狭下夏吓狎遐瑕柙硖罅黠
    掀锨先仙鲜纤咸贤衔舷闲涎弦嫌显险现献县腺馅羡宪陷限线冼苋莶藓岘猃暹娴氙燹祆鹇痫蚬筅籼酰跣跹霰現 相厢镶香箱襄湘乡翔祥详想响享项巷橡像向象芗葙饷庠骧缃蟓鲞飨
    萧硝霄哮嚣销消宵淆晓小孝校肖啸笑效哓崤潇逍骁绡枭枵筱箫魈鸮 楔些歇蝎鞋协挟携邪斜胁谐写械卸蟹懈泄泻谢屑偕亵勰燮薤撷獬廨渫瀣邂绁缬榭榍躞 薪芯锌欣辛新忻心信衅囟馨忄昕歆鑫
    星腥猩惺兴刑型形邢行醒幸杏性姓陉荇荥擤悻硎 兄凶胸匈汹雄熊 休修羞朽嗅锈秀袖绣咻岫馐庥溴鸺貅髹 墟戌需虚嘘须徐许蓄酗叙旭序恤絮婿绪续吁诩勖蓿洫溆顼栩煦盱胥糈醑
    轩喧宣悬旋玄选癣眩绚儇谖萱揎泫渲漩璇楦暄炫煊碹铉镟痃 削靴薛学穴雪血谑泶踅鳕 勋熏循旬询寻驯巡殉汛训讯逊迅巽埙荀荨蕈薰峋徇獯恂洵浔曛窨醺鲟
    压押鸦鸭呀丫芽牙蚜崖衙涯雅哑亚讶轧伢垭揠吖岈迓娅琊桠氩砑睚痖亞
    焉咽阉烟淹盐严研蜒岩延言颜阎炎沿奄掩眼衍演艳堰燕厌砚雁唁彦焰宴谚验厣赝俨偃兖讠谳郾鄢芫菸崦恹闫湮滟妍嫣琰檐晏胭腌焱罨筵酽魇餍鼹蝘 殃央鸯秧杨扬佯疡羊洋阳氧仰痒养样漾徉怏泱炀烊恙蛘鞅
    邀腰妖瑶摇尧遥窑谣姚咬舀药要耀钥夭爻吆崾徭幺珧杳轺曜肴鹞窈繇鳐 椰噎耶爷野冶也页掖业叶曳腋夜液靥谒邺揶晔烨铘
    一壹医揖铱依伊衣颐夷遗移仪胰疑沂宜姨彝椅蚁倚已乙矣以艺抑易邑屹亿役臆逸肄疫亦裔意毅忆义益溢诣议谊译异翼翌绎刈劓佚佾诒圯埸懿苡薏弈奕挹弋呓咦咿噫峄嶷猗饴怿怡悒漪迤驿缢殪轶贻欹旖熠眙钇镒镱痍瘗癔翊衤蜴舣羿翳酏黟義
    茵荫因殷音阴姻吟银淫寅饮尹引隐印胤鄞廴垠堙茚吲喑狺夤洇氤铟瘾蚓霪 英樱婴鹰应缨莹萤营荧蝇迎赢盈影颖硬映嬴郢茔莺萦蓥撄嘤膺滢潆瀛瑛璎楹媵鹦瘿颍罂應 哟唷
    拥佣臃痈庸雍踊蛹咏泳涌永恿勇用俑壅墉喁慵邕镛甬鳙饔 幽优悠忧尤由邮铀犹油游酉有友右佑釉诱又幼卣攸侑莠莜莸尢呦囿宥柚猷牖铕疣蚰蚴蝣鱿黝鼬麀猶
    迂淤于盂榆虞愚舆余俞逾鱼愉渝渔隅予娱雨与屿禹宇语羽玉域芋郁遇喻峪御愈欲狱育誉浴寓裕预豫驭禺毓伛俣谀谕萸蓣揄圄圉嵛狳饫馀庾阈鬻妪妤纡瑜昱觎腴欤於煜燠肀聿钰鹆鹬瘐瘀窬窳蜮蝓竽臾舁雩龉語
    鸳渊冤元垣袁原援辕园员圆猿源缘远苑愿怨院垸塬掾沅媛瑗橼爰眢鸢螈箢鼋 曰约越跃岳粤月悦阅龠瀹樾刖钺約 耘云郧匀陨允运蕴酝晕韵孕郓芸狁恽愠纭韫殒昀氲熨筠 匝砸杂咋拶咂 栽哉灾宰载再在崽甾
    咱攒暂赞瓒昝簪糌趱錾讚 赃脏葬奘驵臧 遭糟凿藻枣早澡蚤躁噪造皂灶燥唣 责择则泽仄赜啧帻迮昃笮箦舴 怎谮 增憎赠缯甑罾锃 扎喳渣札铡闸眨栅榨乍炸诈柞揸吒咤哳楂砟痄蚱齄挓 摘斋宅窄债寨砦瘵
    瞻毡詹粘沾盏斩崭展蘸栈占战站湛绽谵搌旃鹯 长樟章彰漳张掌涨杖丈帐账仗胀瘴障仉鄣幛嶂獐嫜璋蟑 招昭找沼赵照罩兆肇召爪诏啁棹钊笊 遮折哲蛰辙者锗蔗这浙著着谪摺柘辄磔鹧褶蜇赭
    珍斟真甄砧臻贞针侦枕疹诊震振镇阵圳蓁浈缜桢榛轸赈胗朕祯畛稹鸩箴 蒸挣睁征狰争怔整拯正政帧症郑证诤峥钲铮筝證
    芝枝支吱蜘知肢脂汁之织职直植殖执值侄址指止趾只旨纸志挚掷至致置帜峙制智秩稚质炙痔滞治窒卮陟郅埴芷摭帙徵夂忮彘咫骘栉枳栀桎轵轾贽胝膣祉祗黹雉鸷痣蛭絷酯跖踬踯豸觯
    中盅忠钟衷终种肿重仲众冢锺螽舯踵眾 舟周州洲诌粥轴肘帚咒皱宙昼骤荮妯纣绉胄籀酎 珠株蛛朱猪诸诛逐竹烛煮拄瞩嘱主柱助蛀贮铸筑住注祝驻丶伫侏邾苎茱洙渚潴杼槠橥炷铢疰瘃竺箸舳翥躅麈
    专砖转撰赚篆啭馔颛 桩庄装妆撞壮状 锥追赘坠缀惴骓缒隹 谆准肫窀 捉拙卓桌茁酌啄灼浊倬诼擢浞涿濯禚斫镯 兹咨资姿滋淄孜紫仔籽滓子自渍字谘嵫姊孳缁梓辎赀恣眦锱秭耔笫粢趑觜訾龇鲻髭
    鬃棕踪宗综总纵偬腙粽 邹走奏揍诹陬鄹驺楱鲰 租足卒族祖诅阻组俎镞 钻纂攥缵躜 嘴醉最罪蕞 尊遵撙樽鳟鐏 琢昨左佐做作坐座阼唑怍胙祚
  `;
  return {ordinal,reference,key,rawExclusion,terms,ordered,ranges,paint,soundKey,soundMatcher};
});
