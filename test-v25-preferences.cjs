'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {create}=require('./v25/preferences'),{buildSearchURL}=require('./text-selection');
const memory=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};};
const api=(storage,legacy)=>create({storage,legacy,nonce:()=>require('node:crypto').randomUUID()});
test('Metaso is the unset default for new guests and accounts without writing a preference',async()=>{
  const disk=memory(),prefs=api(disk);
  assert.equal(prefs.get('engine'),'metaso');
  assert.equal(new URL(buildSearchURL('诗篇 23:1','这是什么意思？')).origin,'https://metaso.cn');
  assert.equal(disk.getItem('paper:v25:preferences:1:guest'),null);
  prefs.bind('new-user',{read:async()=>({}),write:async()=>assert.fail('a default is not a cloud preference')});
  await prefs.sync();assert.equal(prefs.get('engine'),'metaso');
  prefs.bind(null);prefs.set('engine','google');
  assert.equal(api(disk).get('engine'),'google','an explicit existing choice wins');
});
test('each provider encodes one quote and question; no tracking or extra parameters',()=>{
  for(const [key,base,param] of [['metaso','https://metaso.cn/','q'],['wenxin','https://chat.baidu.com/search','word'],['yuanbao','https://so.qq.com/iaimode/search','query'],['google','https://www.google.com/search','q']]){
    const u=new URL(buildSearchURL('诗篇 23:1','甲&乙？\n#下一行',key));
    assert.equal(u.origin+u.pathname,base);assert.deepEqual([...u.searchParams],[[param,'诗篇 23:1\n\n甲&乙？\n#下一行']]);
  }
});
test('preferences restore by account and device, not by last user; guest and unrelated metadata survive',async()=>{
  const disk=memory(),prefs=api(disk,k=>k==='marks'?'0':null),patches=[];
  let a={paper_v25_pref_engine:'wenxin',unrelated:'preserve'};
  const alice={read:async()=>a,write:async p=>(patches.push(p),a={...a,...p})};
  prefs.set('engine','metaso');prefs.bind('alice',alice);await prefs.sync();
  assert.equal(prefs.get('engine'),'wenxin');assert.deepEqual(patches,[{paper_v25_pref_marks:'0'}]);
  prefs.set('engine','yuanbao');prefs.set('opening','float');assert.equal(prefs.set('arbitrary','secret'),false);
  await prefs.sync();assert.equal(a.unrelated,'preserve');
  const phone=api(memory());phone.bind('alice',alice);await phone.sync();assert.equal(phone.get('opening'),'float');
  prefs.bind(null);assert.equal(prefs.get('engine'),'metaso');assert.equal(api(disk).get('engine'),'metaso');
  prefs.bind('bob',{read:async()=>({paper_v25_pref_engine:'google',paper_v25_pref_marks:'1'}),write:async()=>{throw Error();}});
  await prefs.sync();assert.equal(prefs.get('engine'),'google');assert.equal(prefs.get('opening'),'page');
});
test('late response does not overwrite a newer setting or apply after logout; failed writes remain retryable',async()=>{
  const a=api(memory()),writes=[];let remote={},ack,fail=false;
  const transport={read:async()=>remote,async write(p){writes.push(p);if(fail)throw Error('offline');if(writes.length===1)await new Promise(r=>ack=r);return remote={...remote,...p};}};
  a.bind('A',transport);a.set('engine','metaso');const pending=a.sync();await new Promise(setImmediate);
  a.set('engine','wenxin');ack();await pending;assert.equal(remote.paper_v25_pref_engine,'wenxin');
  fail=true;a.set('marks','0');await assert.rejects(a.sync(),/offline/);fail=false;await a.sync();assert.equal(remote.paper_v25_pref_marks,'0');
  let finish;a.bind('B',{read:()=>new Promise(r=>finish=r)});const stale=a.sync();a.bind(null);finish({paper_v25_pref_engine:'yuanbao'});
  await assert.rejects(stale,/切换/);assert.equal(a.get('engine'),'metaso');
});
