'use strict';
// Black-box regression: the printed-page adapter must paint the canonical
// punctuation on both faces, without destroying the原纸定位 or rewriting OCR.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
let painted=[];
const ctx={measureText:()=>({width:100,actualBoundingBoxAscent:82,actualBoundingBoxDescent:18}),fillRect(){},save(){},restore(){},setTransform(){},transform(){},createLinearGradient(){return {addColorStop(){}}},fillText:t=>painted.push(t)};
const w={window:{PaperPage:{}},atob,document:{createElement:()=>({getContext:()=>ctx})}};
for(const f of ['data/bible-source.js','v25-original-data.js','v25-heading-frames.js','v25-live-rows.js','v25-paper-errata.js','v25-original-render.js'])vm.runInNewContext(fs.readFileSync(f,'utf8'),w,{filename:f});
const root=w.window,d=root.V25OriginalData,g=root.PaperPage,n=365;
const k=Math.floor(n/32);d.installPack(k,JSON.parse(fs.readFileSync('paper-pages/'+d.packs[k],'utf8')));
const p=d.get(n),seal=JSON.stringify(p),pg=d.pages[n],canon=root.BIBLE_SOURCE.books.find(b=>b.code==='2KI').chapters.find(c=>c.chapter===7).verses;
const decode=s=>s.replace(/&(amp|lt|gt|quot|#39);/g,(_,x)=>({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'"}[x]));
function output(){const glyphs=Array.from(g.svg(pg,n,d.books).matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)).filter(m=>!m[1].includes('visibility="hidden"')).map(m=>decode(m[2]));
 painted=[];g.paint({getContext:()=>ctx},pg,n,d.books,1);assert.deepEqual(glyphs,painted);return glyphs.join('')}
const later=output(),slice12=canon.find(v=>v[0]===12)[1].split('告诉你')[1],slice13=canon.find(v=>v[0]===13)[1];
assert.ok(later.includes(slice12+'13'+slice13),'the complete visible end of 7:12 AND the complete 7:13 must agree with the electronic source');
assert.equal(pg.displayPage,357);
assert.equal(p[3][10][4],'·');assert.equal(p[3][31][4],"'");
const rows=root.V25LiveRows.infer(p[3],d.tags(n)).rows.filter(r=>r.column===0).slice(0,7).map(r=>p[3][r.first][4]);
assert.deepEqual([...rows],['们','们','说','活','臣','之','色']);
assert.equal(JSON.stringify(p),seal);
console.log('王下7:12–13：静态纸页及翻页画布的整段标点均符合底本；第357页左栏七行原行首与物理底稿保持不变');
// Use --all for subsequent release checks. This locks the actually accepted
// visible text, including deliberately retained review items; it is not a
// claim that every remaining mark agrees with the electronic edition.
if(process.argv.includes('--all')){
  const gate=require('./tools/ocr-symbol-gate.cjs'),symbols=JSON.parse(fs.readFileSync('tools/ocr-symbol-seal.json','utf8')),rawCounts={};
  for(const bad of ['x"','\'','o','Ｏ','〇','○','◯','·','．','\u0060','０','。\u200b','\u201d\ufffd','13:16'])assert.equal(gate.valid(bad),false,bad);
  assert.ok(gate.valid('①10：16。‘神’'));
  const seal=JSON.parse(fs.readFileSync('tools/punctuation-visible-seal.json','utf8')),sha=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');
  assert.equal(seal.canonicalSha256,root.V25PaperErrata.canonical);assert.equal(seal.sourceSha256,d.sha);
  for(const [num,name] of Object.entries(d.packs))d.installPack(num,JSON.parse(fs.readFileSync('paper-pages/'+name)));
  d.finalize();const pageIds=d.pages.filter(x=>x.b>=0).map(x=>x.pdfPage);assert.deepEqual([...pageIds],seal.pages.map(x=>x[0]));
  assert.equal(symbols.source,d.sha);assert.equal(symbols.canonical,seal.canonicalSha256);assert.equal(symbols.pages.length,seal.pages.length);
  let pageIndex=0;for(const [n,count,hash] of seal.pages){const p=d.pages[n],s=g.svg(p,n,d.books);
    const nodes=Array.from(s.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)).filter(m=>!m[1].includes('visibility="hidden"'));
    const texts=nodes.map(m=>decode(m[2]));const frames=nodes.map(([_,tag],i)=>{
      const v=key=>RegExp(' '+key+'="([^"]+)"').exec(tag)?.[1],b=v('data-print-slot')?.split(' ').map(Number)||['x','y','w','h'].map(k=>Number(v('data-'+k)));
      return {s:texts[i],b};
    });
    assert.deepEqual(gate.signature(n,d.get(n)[3],frames,rawCounts),symbols.pages[pageIndex++],'reviewed symbol shape/position changed on PDF '+n);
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
  }
  assert.deepEqual(rawCounts,symbols.rawNonHan,'OCR source character inventory changed; reaudit instead of blindly replacing');
  console.log('全书 '+seal.pages.length+' 张纸页输出均与已验收的可见文字一致（保留项另有清单）。');
}
