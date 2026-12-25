'use strict';
// node test-v25-search-core.cjs [--baseline]  (--baseline: pre-extraction catalogue)
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const api=require('./v25/search.js'),source=require('./data/bible-source.js');
const baseline=process.argv.includes('--baseline');
// --baseline replays the original unbound, no-join fixture explicitly.
const scripture=require('./v25/scripture.js').create(baseline?{...source,joined:{}}:source);
const find=api.catalogue(source,null,scripture);
function digest(search,preview){
  // Include every hit in both orders, highlighting and metadata, not just counts.
  const hash=require('node:crypto').createHash('sha256');
  for(const args of [
    ['哥'],['哥','旧约'],['哥','新约'],['哥',['EXO','GEN']],['哥哥'],['哥 哥'],
    ['哥林多'],['歌林多'],['爱是恒久忍奈'],['神'],['平安','保罗书信'],['恩典 平安'],
    ['圣灵','book:ACT'],['创1:2'],['启示录２２章２１节'],['1CH22:1'],
    ['约 3:16','all',{keywordsOnly:true}],['𠀀'],['']
  ]){
    const rows=search(...args),view=preview(rows);
    assert.equal(view.length,rows.length);
    for(const list of [rows,view])hash.update(JSON.stringify([list.terms,!!list.bySound,!!list.truncated,
      list.map(r=>[r.code,r.ref,r.page,r.display,r.matched])]));
  }
  return hash.digest('hex');
}
const actual=digest(find,api.singleHanPreview);
console.log('Full corpus orders & terms:',actual);
// The old layout-free fixture omitted 3 joined display ranges. Pin the
// previous production metadata digest (same catalogue, no page lookup).
const previous='de86cdfef093dd5ec52c9350ed336e6698633ae2877fec20cd00f13728fd3dad';
const withJoins='9830d8ff0a61117fe9f252f9377afc9c46fb7f2a04099e75d319269663e2b946';
assert.equal(actual,baseline?previous:withJoins,'catalogue order, terms, scopes and metadata');
if(!baseline){
  for(const [code,ref,display] of [['GEN','24:30','24:29–30'],['JOS','21:10','21:9–10'],['DEU','4:33','4:32–33']])
    assert.equal(scripture.resolve({code,ref})[0]?.display,display);
  assert.equal(require('./v25/search-core.js'),api,'keep the existing CommonJS entry');
  // Browser-format scripts, without DOM, storage, navigator, timers, or a real clock.
  let time=0;
  const world=vm.createContext({performance:{now:()=>time+=3}});
  world.window=world;
  for(const file of ['words','book-filter','search-core']){
    const filename=require.resolve('./v25/'+file+'.js');
    vm.runInContext(fs.readFileSync(filename,'utf8'),world,{filename});
  }
  const {catalogue,singleHanPreview}=world.V25SearchCore,visited=[];
  const incremental=catalogue(source,null,{
    index(code){visited.push(code);return scripture.index(code);},
    resolve:ref=>scripture.resolve(ref)
  });
  assert.equal(incremental.ready(),false);
  assert.deepEqual(visited,[],'constructing the index must not prefetch scripture');
  incremental.warm();
  assert.deepEqual(visited,['GEN'],'one short warm-up slice');
  assert.equal(incremental.ready(),false);
  assert.equal(digest(incremental,singleHanPreview),actual,'a lookup during warm-up completes the same catalogue');
  assert.equal(incremental.ready(),true);incremental.warm();
  assert.deepEqual(visited,source.books.map(b=>b.code),'each canonical book exactly once');
}
console.log('PASS full-corpus canonical and preview orders, scopes, highlights and metadata');
