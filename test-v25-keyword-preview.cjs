'use strict';
// node test-v25-keyword-preview.cjs [reader-root]
// Pure offline test: use the same scripture rows and typed address parser as the finder.
const assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(process.argv[2]||__dirname),load=s=>require(path.join(root,s+'.js'));
const {catalogue,hasNonRepeated,singleHanPreview:preview}=load('v25/search');
const source=load('data/bible-source'),scripture=load('v25/scripture').create(source);
const addresses=load('v25/note-refs').create({...load('v25/citation-links').create(source),scripture});
const find=catalogue(source,null,scripture),search=(q,s='all')=>find(q,s,{keywordsOnly:true});
const id=r=>r.code+'.'+r.ref,ids=rows=>rows.map(id);
const codes=q=>addresses.finder(q,{pasted:true}).map(h=>[h.anchors[0].code,!!h.partial]);
for(const name of ['哥','哥林','哥林多'])assert.deepEqual(codes(name),[['1CO',true],['2CO',true]]);
assert.deepEqual(codes('哥前'),[['1CO',false]]);assert.deepEqual(codes('哥后'),[['2CO',false]]);
assert.deepEqual(codes('歌'),[['SNG',false]]);assert.deepEqual(codes('米家书6:8'),[['MIC',false]]);
const raw=source.books.flatMap(b=>b.chapters.flatMap(c=>c.verses.flatMap(([n,text])=>
  text.includes('哥')?[b.code+'.'+c.chapter+':'+n]:[])));
const canonical=search('哥'),solo=r=>/(^|[^哥])哥(?!哥)/u.test(r.text);
assert.equal(raw.length,296);
assert.deepEqual(ids(canonical),raw);
assert.equal(canonical.findIndex(solo),50);
assert.equal(canonical.filter(solo).length,200);
assert.equal(canonical.filter(r=>r.text.includes('哥哥')).length,97);
assert.equal(canonical.filter(r=>r.text.split('哥').length===2).length,177);
assert.ok(!canonical.truncated&&!canonical.bySound);
assert.equal(typeof preview,'function','missing single-character preview order');
for(const [s,want] of [['哥哥',false],['哥哥哥',false],['哥哥、哥哥',false],['哥哥和哥',true],['哥辖',true],['哥、哥',true],['尼哥立约哈斯的哥哥',true],['歌',false]]){
  assert.equal(hasNonRepeated(s,'哥'),want,s);
}
assert.ok(hasNonRepeated('𠀀𠀀，𠀀','𠀀'));assert.ok(!hasNonRepeated('𠀀𠀀','𠀀'));
function verify(rows,test){
  const original=rows.slice();Object.freeze(rows);
  const mixed=preview(rows);assert.notEqual(mixed,rows);
  assert.deepEqual(rows.slice(),original);assert.equal(mixed.terms,rows.terms);
  assert.equal(mixed.truncated,rows.truncated);
  assert.equal(mixed.length,rows.length);assert.deepEqual(new Set(mixed),new Set(original));
  const a=rows.filter(test),b=rows.filter(row=>!test(row));
  const head=[];for(let i=0;i<Math.min(3,a.length,b.length);i++)head.push(a[i],b[i]);
  assert.deepEqual(mixed.slice(0,head.length),head);
  assert.deepEqual(mixed.slice(head.length),original.filter(r=>!head.includes(r)));
  return mixed;
}
const mixed=verify(canonical,solo);
assert.deepEqual(ids(mixed.slice(0,6)),['GEN.46:11','GEN.10:21','EXO.6:16','GEN.20:5','EXO.6:18',raw[2]]);
assert.deepEqual(ids(canonical),raw);assert.equal(mixed.filter(r=>id(r)==='2CH.36:4').length,1);
for(const scope of ['旧约','摩西五经','book:GEN',['GEN','EXO']])verify(search('哥',scope),solo);
for(const scope of ['新约','book:EXO','book:1CO','book:2CO','book:ROM']){
  const rows=search('哥',scope);assert.equal(preview(rows),rows);
}
for(const q of ['哥哥','哥 哥','哥尼流','哥林多','姐','弟','神','耶','歌','爱是恒久忍奈','歌林多','a','0','']){
  const rows=search(q);assert.equal(preview(rows),rows,q);
}
assert.equal(search('哥哥').length,97);assert.equal(search('哥林多').length,8);
assert.ok(search('歌林多').bySound);assert.equal(search('爱是恒久忍奈')[0].matched[0],'爱是恒久忍耐');
const addr=find('创 1:2');assert.equal(preview(addr),addr);
const fake=list=>catalogue({books:[{code:'GEN',short:'创',name:'创世记',chapters:[{
  chapter:1,verses:list.map((t,i)=>[i+1,t])
}]}]},()=>1)('甲');
const many=fake([...Array(497).fill('甲甲甲'),'甲乙','甲甲和甲','乙甲','遗漏甲']);
assert.equal(many.length,500);assert.ok(many.truncated);
verify(many,r=>/(^|[^甲])甲(?!甲)/u.test(r.text));
const only=fake([...Array(500).fill('甲甲'),'甲乙']);
assert.ok(only.truncated);assert.equal(preview(only),only);
const diverse=fake([...Array(21).fill('甲甲'),...Array(3).fill('甲')]);
assert.equal(preview(diverse),diverse);
const sound=Object.assign(many.slice(),{terms:['甲'],bySound:true});assert.equal(preview(sound),sound);
console.log('PASS 296 literal hits, 200 non-run / 97 repeated (1 mixed), preview '+ids(mixed.slice(0,6)).join(' ')+', scopes, cap, addresses and homophones');
