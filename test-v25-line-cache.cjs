'use strict';
// Local, no browser, no external file writes. Use a second path to exercise a frozen baseline.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=fs.realpathSync(process.argv[2]||__dirname);
const load=rel=>fs.readFileSync(path.join(root,rel),'utf8');
function fixture(){
  let created=0,bound=0;
  const api=require(path.join(root,'v25/scripture.js')), source=require(path.join(root,'data/bible-source.js'));
  const w={atob,V25LineLayout:require(path.join(root,'v25/line-layout.js')),BIBLE_SOURCE:source,
    V25Scripture:{createContent(s){
      assert.equal(s,source);created++;
      const c=api.createContent(s);
      return {...c,bind(layout){assert.equal(layout,null);bound++;return c.bind(layout);}};
    }}};
  w.window=w;
  vm.runInNewContext(load('v25-original-data.js'),w);
  vm.runInNewContext(load('v25/line-store.js'),w);
  const data=w.V25OriginalData, pack=k=>JSON.parse(load('paper-pages/'+data.packs[k]));
  return {w,data,pack,created:()=>created,bound:()=>bound};
}
async function test(){
  const {w,data,pack,created}=fixture();
  assert.equal(created(),0);assert.equal(data.get(1169),undefined);
  let requests=0;
  w.fetch=async()=>{requests++;return {ok:true,json:async()=>pack(36)};};
  const [l,r,left]=await Promise.all([data.load(1168),data.load(1169),data.load(1168)]);
  assert.equal(requests,1);assert.equal(created(),1);assert.equal(l,left);
  assert.equal(data.get(1169),r);assert.equal(data.lineStats.decoded,2);
  const oldCount=data.lineStats.decoded;
  for(const n of [1170,1171,1168,1169,1170,1171])data.get(n);
  assert.equal(data.lineStats.decoded,oldCount+2,'Immediate reverse must reuse the same spread');
  data.installPack(37,pack(37));
  let shared=0,corrected=0;
  for(let n=1178;n<=1185;n++){
    const p=data.get(n);
    for(let j=0;j<p[3].length;j++){
      const raw=p[3][j],w=p.line11.words[j];
      if(raw[4]===w.text){
        assert.equal(raw,w.box,'Duplicate raw/display glyph tuple '+n+':'+j);
        shared++;
      }else{
        assert.notEqual(raw,w.box);
        assert.equal(w.box[4],w.text);assert.deepEqual(raw.slice(0,4),w.box.slice(0,4));
        corrected++;
      }
      assert(Object.isFrozen(raw)&&Object.isFrozen(w.box));
      assert.throws(()=>{w.box[4]='x';},TypeError);
    }
  }
  assert(shared>6000&&corrected>0);
  assert.equal(data.lineStats.cacheSize,8);
  // Commands are private to a model, not shared across slots or font changes.
  w.document={createElement:()=>({getContext:()=>({measureText:()=>({width:100})})})};
  w.PaperPage={};
  vm.runInNewContext(load('v25-original-render.js'),w);
  const commands=n=>w.PaperPage.commands(data.pages[n],n,data.books);
  const current=commands(1185);
  assert.equal(current,commands(1185));
  assert.equal(new Set(current).size,current.length);
  for(const [index,cmd] of current.entries()){
    const word=data.get(1185).line11.words[index];
    assert.equal(cmd.index,index);
    assert.equal(cmd.slot,word.box);
    assert.equal(cmd.printColumn,word.printColumn);
    assert.equal(cmd.text,word.text);
  }
  w.PaperPage.clearPhysicalMetrics();
  const rebuilt=commands(1185);
  assert.notEqual(rebuilt[0],current[0]);
  assert.deepEqual(rebuilt,current);
  const cold=fixture(), p=cold.data;
  for(const k of Object.keys(p.packs))p.installPack(k,cold.pack(k));
  assert.equal(cold.created(),0);
  for(const b of p.books){
    p.get(b.first);
    assert(p.lineStats.contentBooks>0&&p.lineStats.contentBooks<=2,'Decoder holds at most two book indexes');
    assert(p.lineStats.cacheSize<=8);
  }
  assert.equal(cold.created(),1);
  assert.equal(cold.bound(),66);
  const before=cold.bound();
  for(const b of p.books.slice(-2).reverse())p.get(b.first);
  assert.equal(cold.bound(),before);
  const again=p.get(1169);
  assert.equal(cold.bound(),before+1);
  assert.deepEqual(again[3],r[3]);assert.deepEqual(again.line11.words,r.line11.words);
  assert.equal(p.get(1169),again);
  console.log(JSON.stringify({shared,corrected,requests,books:p.books.length,stats:p.lineStats}));
}
test().catch(e=>{console.error(e);process.exitCode=1;});
