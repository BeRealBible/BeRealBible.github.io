'use strict';
// node test-v25-inline-ink.cjs [--all] — use the actual LINE11 page adapter.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const data=require('./test-footnote-pages.cjs'),source=require('./data/bible-source');
const scripture=require('./v25/scripture').create(source,data),selection=require('./text-selection');
const ctx={measureText:()=>({width:100,actualBoundingBoxAscent:82,actualBoundingBoxDescent:18})};
const root={V25OriginalData:data,V25LineLayout:require('./v25/line-layout'),PaperPage:{}};
vm.runInNewContext(fs.readFileSync('v25-original-render.js','utf8'),
  {window:root,document:{createElement:()=>({getContext:()=>ctx})}});
function face(n){
  const page=data.pages[n],commands=root.PaperPage.commands(page,n,data.books);
  return {commands,...selection.indexFace(page,commands)};
}
const eph=face(1168),unit=eph.lookup[713][0];
assert.equal(unit.id,'verse:3:1@0:1xsz12g');
assert.equal(eph.commands[714].text,'14');
assert.equal(eph.commands[714].role,'other','keep original literal token');
assert.ok(eph.lookup[714].length===2&&eph.lookup[714].every(u=>u===unit),'both digits share EPH 3:1');
assert.equal(unit.inkParts.filter(p=>p.i!==680).map(p=>eph.commands[p.i].text).join(''),
  scripture.quote([{code:'EPH',ref:'3:1'}]).split('\n')[0]);
assert.equal(eph.commands[680].role,'chapter');
assert.equal(eph.commands[720].role,'verse');
assert.notEqual(eph.lookup[720][0],unit);
assert.notEqual(eph.lookup[679][0],unit);
// A missing, mismatched or ambiguous source token can never be inferred by geometry.
const pack=JSON.parse(fs.readFileSync('paper-pages/'+data.packs[36],'utf8'))[1168][0];
for(const change of [s=>s.replace('14','15'),s=>s+'照14节']){
  const altered={resolve:address=>scripture.resolve(address).map(v=>({
    ...v,text:address.ref==='3:1'?change(v.text):v.text
  }))};
  const split=root.V25LineLayout.decode(pack,altered,data.tags(1168));
  assert.equal(split.line11.words[714].selectionOwner,undefined);
}
// One parenthetical ends in two original tokens and an independent comma.
const parenthetical=face(435);
assert.ok([745,746].every(i=>parenthetical.lookup[i][0]===parenthetical.lookup[744][0]));
assert.equal(parenthetical.commands[744].selectionExtras,true);
assert.match(root.PaperPage.svg(data.pages[435],435,data.books),/data-verse-ink="744"[^>]*>，<\/text>/);
// The Kings citation is in a parallel title, not in the verse itself.
const kings=face(379),king=kings.lookup[843][0];
assert.equal(king.id,'verse:19:20@0:2zc35i');
assert.equal(kings.commands.slice(831,842).map(c=>c.text).join(''),'（赛37：21-38）');
for(let j=831;j<=841;j++)assert.ok(!kings.lookup[j].includes(king));
assert.equal(kings.lookup[878][0],king,'existing corrected punctuation');
// Some disjoint non-body items are interspersed between two identical verse tags.
for(const [n,j] of [[28,534],[1032,357],[1032,360],[1032,366],[1032,369],[1052,981]]){
  const z=face(n).commands[j];
  assert.equal(z.inkOwner??z.selectionOwner,undefined,'folio / parallel passage / label '+n+' #'+j);
}
let verses=0,numbers=0;
for(const b of source.books)for(const ch of b.chapters)for(const [v,text] of ch.verses){
  const digits=text.match(/[0-9]+/g);
  if(!digits)continue;
  const ref=ch.chapter+':'+v, n=data.lookup(b.code,ref),{commands:c,units,lookup}=face(n);
  const u=units.find(u=>u.group==='verse:'+ref);
  const body=(u.inkParts||u.parts).filter(({i})=>!['chapter','verse'].includes(c[i].role));
  const actual=body.map(({i})=>c[i].text).join('');
  assert.deepEqual(actual.match(/[0-9]+/g),digits,b.code+' '+ref);
  for(const {i} of body)if(/\d/.test(c[i].text))assert.ok(lookup[i].every(a=>a===u));
  verses++;numbers+=digits.length;
}
assert.deepEqual([verses,numbers],[35,64]);
console.log({verses,numbers,copy:'EPH 3:1',parallelTitle:'2KI 19:20'});
if(process.argv.includes('--all')){
  const digest=require('node:crypto').createHash('sha256');
  let pages=0,aliases=0,markers=0;
  for(const p of data.pages)if(p?.b>=0){
    const n=p.pdfPage,{commands:c,lookup,units}=face(n);
    const raw=data.get(n).line11.words;
    digest.update(JSON.stringify([n,units.map(u=>[u.id,u.text])]));
    for(const z of c){
      if(/^[①-⑳]$/.test(z.text))markers++;
      assert.equal(z.inkOwner,raw[z.index].inkOwner);
      if(z.selectionOwner==null)continue;
      assert.equal(z.role,'other');assert(!z.ref&&!z.hideHatch&&!z.paperApparatus);
      assert.match(z.text,/^[0-9“”‘’（），、。：；？！]+$/u);
      const anchor=c[z.selectionOwner],u=lookup[z.selectionOwner][0];
      assert.equal(anchor.role,'body');assert.equal(z.printColumn,anchor.printColumn);
      assert.equal(u.group,'verse:'+anchor.ref);assert.ok(lookup[z.index].every(x=>x===u));
      assert.ok(u.inkParts.some(x=>x.i===z.index)&&!u.parts.some(x=>x.i===z.index));
      aliases++;
    }
    pages++;
  }
  const legacyIds=digest.digest('hex');
  console.log({pages,markers,aliases,legacyIds});
  assert.deepEqual([pages,markers,aliases],[1233,574,140]);
  assert.equal(legacyIds,'acf9eb777335bcebd8433b5c0b5b84cd4618cdd4ccb2d097f38017c0d7c4e5b1');
}
