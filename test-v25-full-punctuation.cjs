'use strict';
// Black-box regression: the printed-page adapter must paint the canonical
// punctuation on both faces, without destroying the原纸定位 or rewriting OCR.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
let painted=[],startSlot=true;
const ctx={measureText:()=>({width:100,actualBoundingBoxAscent:82,actualBoundingBoxDescent:18}),fillRect(){},save(){},restore(){},
 setTransform(){startSlot=true;},transform(){startSlot=true;},createLinearGradient(){return {addColorStop(){}}},
 // LINE11 draws a compound mark in two calls, both in one slot transform.
 fillText(t,x){
   if(startSlot){assert.equal(x,0);painted.push(t);startSlot=false;}
   else{assert.ok(x>0);painted[painted.length-1]+=t;}
 }};
function fixture(files,read){
 const w={PaperPage:{},atob,document:{createElement:()=>({getContext:()=>ctx})}};
 w.window=w;
 for(const f of files)vm.runInNewContext(read(f),w,{filename:f});
 return w;
}
const read=f=>fs.readFileSync(f,'utf8');
const root=fixture(['data/bible-source.js','v25/scripture.js','v25/line-layout.js','v25-original-data.js','v25/line-store.js','v25-live-rows.js','v25-original-render.js'],read);
const d=root.V25OriginalData,g=root.PaperPage,n=365;
const k=Math.floor(n/32);d.installPack(k,JSON.parse(fs.readFileSync('paper-pages/'+d.packs[k],'utf8')));
const p=d.get(n),seal=JSON.stringify(p),pg=d.pages[n],canon=root.BIBLE_SOURCE.books.find(b=>b.code==='2KI').chapters.find(c=>c.chapter===7).verses;
const decode=s=>s.replace(/&(amp|lt|gt|quot|#39);/g,(_,x)=>({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'"}[x]));
function output(){const glyphs=Array.from(g.svg(pg,n,d.books).matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)).filter(m=>!m[1].includes('visibility="hidden"')).map(m=>decode(m[2]));
 painted=[];g.paint({getContext:()=>ctx},pg,n,d.books,1);assert.deepEqual(glyphs,painted);return glyphs.join('')}
const later=output(),slice12=canon.find(v=>v[0]===12)[1].split('告诉你')[1],slice13=canon.find(v=>v[0]===13)[1];
assert.ok(later.includes(slice12+'13'+slice13),'the complete visible end of 7:12 AND the complete 7:13 must agree with the electronic source');
assert.equal(pg.displayPage,357);
assert.equal(p[3][10][4],'·');assert.equal(p[3][31][4],"'");
const rows=p.line11.rows.rows.filter(r=>r.column===0).slice(0,7).map(r=>p[3][r.first][4]);
assert.deepEqual([...rows],['们','们','说','活','臣','之','色']);
assert.equal(JSON.stringify(p),seal);
console.log('王下7:12–13：静态纸页及翻页画布的整段标点均符合底本；第357页左栏七行原行首与物理底稿保持不变');
// Use --all for subsequent release checks. This locks the actually accepted
// visible text, including deliberately retained review items; it is not a
// claim that every remaining mark agrees with the electronic edition.
if(process.argv.includes('--all')){
  const gate=require('./tools/ocr-symbol-gate.cjs'),symbols=JSON.parse(fs.readFileSync('tools/ocr-symbol-seal.json','utf8')),rawCounts={};
  for(const bad of ['x"','\'','o','Ｏ','〇','○','◯','·','．','\u0060','０','。\u200b','\u201d\ufffd','13:16'])assert.equal(gate.valid(bad),false,bad);
  assert.ok(gate.valid('①10：16。‘神’'));assert.equal(gate.valid('-'),false);
  const seal=JSON.parse(fs.readFileSync('tools/punctuation-visible-seal.json','utf8')),sha=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');
  // The historical symbol seal signs original ink coordinates, not the new
  // line solver's boxes. Read the pinned release locally in an isolated VM;
  // never rebuild the seal or use this adapter in the current reader.
  const release='106f35fff99061c8bd6910c8c110cbb1a21025a0';
  const reference=fixture(['v25-original-data.js','v25-heading-frames.js','v25-live-rows.js','v25-paper-errata.js','v25-original-render.js'],
    file=>require('node:child_process').execFileSync('git',['show',release+':'+file],
      {cwd:__dirname,encoding:'utf8',maxBuffer:16<<20,env:{...process.env,GIT_NO_LAZY_FETCH:'1'}}));
  const original=reference.V25OriginalData;
  assert.equal(seal.canonicalSha256,reference.V25PaperErrata.canonical);assert.equal(seal.sourceSha256,d.sha);
  assert.equal(seal.canonicalSha256,sha(read('data/bible-source.js').replace(/\r\n/g,'\n')));
  assert.equal(original.sha,d.sha);
  for(const [num,name] of Object.entries(original.packs)){
    assert.notEqual(name,d.packs[num],'distinct immutable print packs');
    original.installPack(num,JSON.parse(read('paper-pages/'+name)));
  }
  original.finalize();
  for(const [num,name] of Object.entries(d.packs))d.installPack(num,JSON.parse(fs.readFileSync('paper-pages/'+name)));
  d.finalize();const pageIds=d.pages.filter(x=>x.b>=0).map(x=>x.pdfPage);assert.deepEqual([...pageIds],seal.pages.map(x=>x[0]));
  assert.equal(symbols.source,d.sha);assert.equal(symbols.canonical,seal.canonicalSha256);assert.equal(symbols.pages.length,seal.pages.length);
  const chapters=new Map(),ranges={header:0,reference:0};
  let parens=0,depth=0,volume=null;
  for(const book of d.books)for(const c of book.chapters){
    if(!chapters.has(c.page))chapters.set(c.page,[]);
    chapters.get(c.page).push(c.chapter);
  }
  function visibleNodes(s){return Array.from(s.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)).filter(m=>!m[1].includes('visibility="hidden"'));}
  function readFrames(nodes){
    return nodes.map(([_,tag,text])=>{
      const v=key=>RegExp(' '+key+'="([^"]+)"').exec(tag)?.[1],b=v('data-print-slot')?.split(' ').map(Number)||['x','y','w','h'].map(k=>Number(v('data-'+k)));
      return {s:decode(text),b,range:v('data-range-dash'),id:v('data-physical-idx')};
    });
  }
  let pageIndex=0;for(const [n,count,hash] of seal.pages){const p=d.pages[n],s=g.svg(p,n,d.books);
    const nodes=visibleNodes(s),frames=readFrames(nodes),texts=frames.map(frame=>frame.s);
    const baseline=readFrames(visibleNodes(reference.PaperPage.svg(original.pages[n],n,original.books)));
    const decoded=d.get(n),line=decoded.line11,source=original.get(n)[3];
    assert.equal(source.length,decoded[3].length,'source slot count '+n);
    assert.equal(baseline.length,frames.length,'visible slot count '+n);
    let index=0;
    function checkSlot(slot,id){
      if(slot.hideHatch)return;
      const current=frames[index],before=baseline[index++];
      assert.equal(current.id,before.id,'physical identity '+n+':'+id);
      assert.equal(current.id,id);
      assert.equal(current.s,before.s,'accepted text '+n+':'+id);
      assert.equal(current.range,before.range,'accepted range '+n+':'+id);
      assert.equal(current.s,slot.text);
      assert.ok(current.b.every((v,i)=>Number.isFinite(v)&&v===slot.box[i])&&current.b[2]>0&&current.b[3]>0,'LINE11 slot '+n+':'+id);
    }
    for(let i=0;i<source.length;i++){
      assert.equal(decoded[3][i][4],source[i][4],'raw OCR '+n+':'+i);
      for(const extra of line.pre.get(i)||[])checkSlot(extra);
      checkSlot(line.words[i],String(i));
      for(const extra of line.post.get(i)||[])checkSlot(extra);
    }
    assert.equal(index,frames.length);
    const book=d.books[p.b],nums=chapters.get(n)||[Number(p.start.split(':')[0])];
    const title=book.name+(book.chapters.length===1?'':[...new Set([nums[0],nums.at(-1)])].join('-'));
    assert.equal(frames.filter(z=>z.b[1]<167).map(z=>z.s).join(''),n%2?p.displayPage+title:title+p.displayPage,'header '+n);
    // Count within each volume, not just the sum: a stray closing mark
    // hundreds of pages away used to hide a missing one in a heading.
    if(volume!==p.b){assert.equal(depth,0,'unclosed parenthesis in book '+volume);volume=p.b;}
    const visible=texts.join('');
    if(n===87)assert.ok(visible.includes('燃灯的条例（利24：1-4）'),'EXO 27:20 cross-reference');
    if(n===548)assert.ok(visible.includes('流亡异乡者的祷告（二）'),'PSA 43 heading');
    if(n===929)assert.ok(visible.includes('可信的。（细拉）你以江河'),'HAB 3:9');
    for(const m of visible.match(/[（）]/g)||[]){
      if(m==='（'){parens++;depth++;}
      else assert.ok(--depth>=0,'lone closing parenthesis on PDF '+n);
    }
    for(let j=0;j<frames.length;j++){
      const z=frames[j];
      if(!z.range)continue;
      assert.equal(z.s,'-');assert.ok(Object.hasOwn(ranges,z.range));ranges[z.range]++;
      const near=[frames[j-1],frames[j+1]].filter(k=>/^\d+$/.test(k?.s)&&Math.abs(k.b[1]+k.b[3]/2-z.b[1]-z.b[3]/2)<k.b[3]*.64);
      assert.ok(near.length,'unpaired divider '+n);
      const h=near.reduce((sum,k)=>sum+k.b[3],0)/near.length;
      const mid=near.reduce((sum,k)=>sum+k.b[1]+k.b[3]/2,0)/near.length;
      const scale=+s.match(/data-scale="([^"]+)"/)[1],dy=+s.match(/data-offset-y="([^"]+)"/)[1];
      const [sx,,,sy,,ty]=nodes[j][1].match(/matrix\(([^)]+)\)/)[1].split(' ').map(Number);
      // Fixture TextMetrics: width/height 100 with ascent 82.
      assert.ok(sx*100/scale<=h*.78&&sx*100/scale>=h*.45,'divider width '+n);
      assert.ok(sy*100/scale<=h*.083&&sy*100/scale>=h*.06,'divider thickness '+n);
      assert.ok(Math.abs((ty-32*sy-dy)/scale-mid)<1.4,'divider centre '+n);
    }
    // Reproject the checked physical IDs to their original OCR coordinates.
    const projected=frames.map((frame,i)=>({...frame,b:baseline[i].b}));
    assert.deepEqual(gate.signature(n,decoded[3],projected,rawCounts),symbols.pages[pageIndex++],'reviewed symbol shape/position changed on PDF '+n);
    assert.equal(texts.length,count,'effective slot count p'+n);assert.equal(sha(JSON.stringify(texts)),hash,'effective SVG changed p'+n);
    // Excerpts skip erased ink, but direct neighbours retain physical IDs.
    const raw=g.commands(p,n,d.books);
    if(raw.some(c=>c.hideHatch)){
      const {words,slot}=g.excerptInk(n);
      assert.equal(words.length,raw.length);
      assert.ok(raw.every((c,i)=>words[i]===c&&c.index===i),'physical indices shifted p'+n);
      const ink=Array.from(words,slot).join('');
      assert.equal(sha(ink),sha(nodes.map(m=>m[0]).join('')),'excerpt differs from visible printed ink p'+n);
    }
    painted=[];g.paint({getContext:()=>ctx},p,n,d.books,1);assert.deepEqual(texts,painted,'effective Canvas changed p'+n);
    painted=[];g.paintImpression({getContext:()=>ctx},p,n,d.books,1);assert.equal(texts.join(''),painted.join(''),'motion Canvas changed p'+n);
  }
  assert.equal(depth,0,'unclosed parenthesis in last book');assert.equal(parens,1847);
  assert.deepEqual(ranges,{reference:1009,header:196});
  assert.deepEqual(rawCounts,symbols.rawNonHan,'OCR source character inventory changed; reaudit instead of blindly replacing');
  console.log('全书 '+seal.pages.length+' 张纸页输出均与已验收的可见文字一致（保留项另有清单）。');
}
