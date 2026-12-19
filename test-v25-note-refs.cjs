'use strict';
const assert=require('node:assert/strict'),source=require('./data/bible-source.js');
const {create:cite}=require('./v25/citation-links.js'),{create:read}=require('./v25/scripture.js');
const {create,key,describe:describeNote,encode,decode}=require('./v25/note-refs.js'),{describeSelection,createReferenceIndex}=require('./v25/study-qa.js');
const {createStore}=require('./v25/notes.js');
const scripture=read(source),names=cite(source),parser=create({...names,scripture});
const keys=(s,options)=>parser.parse(s,options)?.map(key)??null;
const suggestions=s=>parser.suggest(s).flatMap(row=>row.anchors.map(key));
assert.deepEqual(suggestions('路'),['LUK.1:1-1']);
assert.deepEqual(suggestions('路加'),['LUK.1:1-1']);
assert.deepEqual(suggestions('创世纪'),['GEN.1:1-1']);
for(const [value,suffix,ref] of [['创世纪',' 1:1','GEN.1:1-1'],['创世',' 1:1','GEN.1:1-1'],['创世纪 ','1:1','GEN.1:1-1'],
  ['创世记 2',':1','GEN.2:1-1'],['创世记第2章','1节','GEN.2:1-1'],['路２：','1','LUK.2:1-1']]){
  assert.equal(parser.completion(value),suffix);assert.deepEqual(keys(value+suffix),[ref]);
}
for(const value of ['撒母耳','路99','路99:','路2:31','王中2:3','爱是恒久忍耐','创1:2–'])assert.equal(parser.completion(value),'',value);
const located=value=>parser.locateOne(value).map(row=>[key(row.anchors[0]),!!row.partial]);
assert.deepEqual(located('创世'),[['GEN.1:1-1',false]],'a valid incomplete book completion is a unique address');
assert.deepEqual(located('路２：'),[['LUK.2:1-1',false]]);
assert.deepEqual(located('王上1:15–20'),[['1KI.1:15-20',false]],'one continuous range counts as one address');
assert.deepEqual(located('创1:1，创1:3'),[],'a comma cannot turn the one-address locator into a batch');
assert.ok(located('撒母耳').length>1&&located('撒母耳').every(([,partial])=>partial),'ambiguous book matches are only candidates');
assert.deepEqual(located('何西阿2'),[['HOS.2:1-1',false]]);
assert.equal(key(parser.locateOne('何西阿2')[0].chapter),'HOS.2','the first verse and whole chapter can be offered separately');
assert.deepEqual(located('王上1:53–2:3。'),[['1KI.1:53-2:3',false]]);
// An initial preview at 1:1 is not the requested search scope.
for(const input of ['诗篇','创世','1CO','哥林多1书','列王纪第二卷','约翰2书','撒母耳','LDZ','米家书']){
  const hits=parser.finder(input);
  assert.ok(hits.length&&hits.every(hit=>hit.bookOnly),input);
}
for(const input of ['诗篇第二十三篇','诗篇第一百一十九篇第一百零五节','诗篇1:1','路2:','约翰2书1 6','列王23:1','JHN 3 16']){
  const hits=parser.finder(input);
  assert.ok(hits.length&&hits.every(hit=>!hit.bookOnly),input);
}
assert.deepEqual(keys('诗篇第一百一十九篇第一百零五节'),['PSA.119:105-105']);
const match=(s,ref)=>parser.anchorMatcher(s)(ref);
assert.equal(parser.anchorMatcher('认真'),null);
assert.ok(match('哥林多1书',['1CO',13,4,7]));
assert.ok(!match('哥林多1书1:1',['1CO',13,4,7]));
assert.ok(!match('诗篇第二十三篇',['PSA',1]));
assert.ok(match('诗篇第二十三篇',['PSA',23,2,4]));
assert.ok(match('诗篇第二十三篇',['PSA',23]));
assert.ok(!match('诗23:1',['PSA',23]));
assert.ok(match('创2:1',['GEN',1,31,2,3]));
assert.ok(match('创1-2',['GEN',2,2,3]));
assert.ok(!match('创2:4',['GEN',1,31,2,3]));
const finder=value=>parser.finder(value,{pasted:true}).map(({anchors:[ref],partial,chapterEnd})=>[key(ref),!!partial,chapterEnd??null]);
for(const [input,expected] of [
  ['创世纪',['GEN.1:1-1']],['历代智',['1CH.1:1-1','2CH.1:1-1']],['历代智上3:2',['1CH.3:2-2']],
  ['历代智 36:1',['2CH.36:1-1']],['米家书',['MIC.1:1-1']],['《米家書》第六章第八节',['MIC.6:8-8']],
  ['米家 6 8',['MIC.6:8-8']],['马太福因5:3',['MAT.5:3-3']],['以塞亚书53:5',['ISA.53:5-5']],
  ['诗片23:1',['PSA.23:1-1']],['使徒行转2:1',['ACT.2:1-1']],['约汗福音３：１６',['JHN.3:16-16']],
  ['立位纪19:18',['LEV.19:18-18']],['启事录21:4',['REV.21:4-4']]
]){
  const results=parser.finder(input,{pasted:true});
  assert.deepEqual(results.map(r=>key(r.anchors[0])),expected,input);
  assert.ok(results.every(r=>r.addressInput),input+' stays in the finder on Enter');
  assert.equal(results.some(r=>r.partial),input==='历代智'||input==='历代智 36:1',input);
}
for(const book of source.books){
  const alternate=require('./v25/words.js').soundKey(book.name);
  assert.ok(finder(alternate+'1:1').some(([k])=>k===book.code+'.1:1-1'),book.name);
}
for(const input of ['米家书8:1','米家书6:999','看米家书','米家书真好','米家','米','世事','神爱世人'])assert.deepEqual(finder(input),[],input);
assert.equal(parser.finder('约翰')[0].addressInput,false,'names are also literal keywords');
assert.equal(parser.finder('米家书6:8',{editing:true})[0].addressInput,false,'pencil Enter cannot commit a guessed address');
assert.equal(keys('米家书6:8'),null);
assert.equal(names.scan('读历代智下7:14').length,0,'no new inline links in prose');
assert.equal(names.bookCode('米家书'),undefined,'phonetics do not extend the exact name table');
const initials='csj cajj lwj msj smj ysyj ssj ldj smejs smejx lwjs lwjx ldzs ldzx yslj nxmj ystj ybj sp zy cds yg ysys ylms ylmag yxjs dyls hxas yes amss ebdys yns mjs nhs hbgs xfys hgs sjlys mljs mtfy mkfy ljfy yhfy stxz lms gldqs gldhs jlts yfss flbs glxs tslnjqs tslnjhs tmtqs tmths tds flms xbls ygs bdqs bdhs yhys yhes yhss yds qsl'.split(' ');
assert.equal(initials.length,source.books.length);
for(const [i,book] of source.books.entries()){
  for(const query of [initials[i].toUpperCase(),initials[i]+'1:1']){
    const rows=parser.finder(query,{pasted:true});
    assert.ok(rows.some(row=>row.addressInput&&key(row.anchors[0])===book.code+'.1:1-1'),query+' → '+book.name);
  }
}
for(const input of ['ＣＳＪ　１：２','C s J 1 2','CsJ第一章第二节'])assert.deepEqual(finder(input),[['GEN.1:2-2',false,null]]);
assert.deepEqual(finder('csj316'),finder('创316'));
assert.deepEqual(finder('LDZ'),finder('历代智'));
assert.deepEqual(finder('ldzx7:14'),finder('历代志下7:14'));
assert.deepEqual(finder('lwj').map(([k,p])=>[k,p]),[['LEV.1:1-1',true],['1KI.1:1-1',true],['2KI.1:1-1',true]]);
assert.deepEqual(finder('YHFY3:16'),finder('JHN3:16'));
assert.deepEqual(finder('SP 23:1'),finder('诗篇23:1'));
assert.deepEqual(finder('stxc2:1'),finder('stxz2:1'));
assert.deepEqual(finder('CSJ51:1'),[]);
assert.deepEqual(finder('CSJxyz'),[]);
assert.equal(keys('CSJ1:1'),null,'initials only apply inside an explicit search');
assert.equal(names.scan('CSJ1:1').length,0);
for(const [value,expected] of [
  ['创316',[['GEN.3:16-16',false,null],['GEN.31:6-6',false,null]]],
  ['创3132',[['GEN.31:32-32',false,null]]],['创31',[['GEN.31',false,null]]],
  ['创3 16',[['GEN.3:16-16',false,null]]],['創世記　３　１６　１７',[['GEN.3:16-17',false,null]]],
  ['创三 十六',[['GEN.3:16-16',false,null]]],['创3 16-17',[['GEN.3:16-17',false,null]]],
  ['创3 1 2',[['GEN.3:1-2',false,null]]],['创31 32',[['GEN.31:32-32',false,null]]],
  ['创31-32',[['GEN.31',false,32]]],['创第31章至32章',[['GEN.31',false,32]]],
  ['诗119105',[['PSA.119:105-105',false,null]]],['约翰2书1 6',[['2JN.1:6-6',false,null]]],
  ['列王2 3',[['1KI.2:3-3',true,null],['2KI.2:3-3',true,null]]],
  ['列王23 1',[['2KI.23:1-1',true,null]]],['王上1:53–2:3。',[['1KI.1:53-2:3',false,null]]],
  ...['创31617','创32-31','创31-51','创3 17 16','创3 16 999','创1:1，创1:3','创造','316'].map(value=>[value,[]])
]){
  assert.deepEqual(finder(value),expected,value);
}
for(const raw of ['创316','创3 16','创3 16 17','创31-32']){
  assert.deepEqual(located(raw),[],raw+' shorthand does not change the original note-object or quotation grammar');
}
assert.equal(key(parser.finder('创31-32')[0].span),'GEN.31:1-32:32','a full chapter range uses the existing cross-chapter note object');
assert.equal(key(parser.finder('创3 16',{editing:true})[0].anchors[0]),'GEN.3:16-16','the note replacement field uses the same grammar');
for(const [spoken,ref] of [
  ['箴言书3:5','PRO.3:5-5'],['诗篇书23','PSA.23'],['雅歌书2:1','SNG.2:1-1'],
  ['马太5:3','MAT.5:3-3'],['路加2:1','LUK.2:1-1'],['约翰3:16','JHN.3:16-16'],['馬可１章１節','MRK.1:1-1'],
  ['路得1:16','RUT.1:16-16'],['路德1:16','RUT.1:16-16'],['路德記1:16','RUT.1:16-16'],
  ['出埃及3','EXO.3'],['約 書 亞2:1','JOS.2:1-1'],['列王上3:9','1KI.3:9-9'],
  ['列王记下2:1','2KI.2:1-1'],['列王纪第二卷2:1','2KI.2:1-1'],['歷代記下7:14','2CH.7:14-14'],['撒母耳上下2:1',null],
  ['罗马8','ROM.8'],['哥林多前13:4','1CO.13:4-4'],['哥林多一书13:4','1CO.13:4-4'],['哥后5:17','2CO.5:17-17'],
  ['彼得後3:9','2PE.3:9-9'],['帖撒羅尼迦前5:16','1TH.5:16-16'],['约翰2书1:6','2JN.1:6-6'],
  ['约翰壹5:13','1JN.5:13-13'],['启示21:4','REV.21:4-4'],['哀歌3:23','LAM.3:23-23']
]){
  assert.deepEqual(keys(spoken),ref?[ref]:null,spoken);
  assert.deepEqual(keys(spoken+'，'),ref?[ref]:null,spoken+' accepts trailing punctuation');
}
for(const [spoken,refs] of [
  ['列王2',['1KI.2','2KI.2']],['列王2:3',['1KI.2:3-3','2KI.2:3-3']],['列王23:1',['2KI.23:1-1']],
  ['撒母耳记3',['1SA.3','2SA.3']],['哥林多5:1',['1CO.5:1-1','2CO.5:1-1']]
]){
  assert.deepEqual(located(spoken),refs.map(ref=>[ref,true]),spoken+' previews candidates, never an automatic choice');
  assert.equal(parser.completion(spoken),'');assert.equal(keys(spoken+' '),null);
}
assert.deepEqual(names.bookChoices('列王'),['1KI','2KI']);
assert.equal(names.bookCode('约翰'),'JHN');
assert.ok(!names.scan('见路德第1章').some(hit=>hit.locations.some(ref=>ref.code==='RUT')),'explicit input aliases do not extend prose scanning');
assert.deepEqual(suggestions('《路加福音》'),['LUK.1:1-1']);
assert.deepEqual(suggestions('路2'),['LUK.2:1-1']);
assert.deepEqual(parser.suggest('路2')[0].chapter,{code:'LUK',ch:2});
assert.deepEqual(parser.suggest('路2',{editing:true})[0].anchors,[{code:'LUK',ch:2}]);
assert.deepEqual(suggestions('路2:3'),['LUK.2:3-3']);
assert.deepEqual(suggestions('路2:31'),['LUK.2:31-31']);
assert.deepEqual(suggestions('路２：３１'),['LUK.2:31-31']);
for(const value of ['2', '路2:', '路2:99', '路99', '王中2:3', '爱是恒久忍耐']){
  assert.deepEqual(suggestions(value),[],value+' never falls back to another location');
}
for(const book of source.books){
  const ch=book.chapters[0],n=ch.verses[0][0];
  for(const alias of [book.name,book.short,book.code]){
    assert.deepEqual(keys(alias+' '+ch.chapter+'：'+n+'。'),[book.code+'.'+ch.chapter+':'+n+'-'+n]);
  }
}
for(const raw of ['列王记上1:15-20','王上1：15到20节','王上1：15至20节','《列王紀上》第１章15至20節','1 Kings 1:15–20']){
  assert.deepEqual(keys(raw),['1KI.1:15-20'],raw);
}
assert.deepEqual(keys('王上1；'),['1KI.1']);
assert.deepEqual(keys('王上1:15，王上1:16; 王上2:'+'1.'),['1KI.1:15-15','1KI.1:16-16','1KI.2:1-1']);
assert.deepEqual(keys('王上1:15\n王上1:16。',{pasted:true}),['1KI.1:15-15','1KI.1:16-16']);
assert.equal(keys('王中1:15\n王上1:16。',{pasted:true}),null);
for(const raw of ['王中1:15','王上0:1','王上1:0','王上23','王上1:15-999','王上1:55','王上1:20-15','王上1:15到','王上1:15 至 999 节','王上1:15，王中1:15','创1:1, 999']){
  assert.equal(keys(raw,{pasted:true}),null,raw);
}
const copied=scripture.quote([{code:'1KI',ref:'1:15'},{code:'1KI',ref:'1:20'},{code:'JHN',ref:'3:16'}]);
assert.deepEqual(keys(copied+'。',{pasted:true}),['1KI.1:15-15','1KI.1:20-20','JHN.3:16-16']);
assert.deepEqual(keys('王上1:15 王年纪老迈。',{pasted:true}),['1KI.1:15-15']);
assert.deepEqual(keys('这里是内容。—— 王上1:15。',{pasted:true}),['1KI.1:15-15']);
assert.deepEqual(keys('这里是内容（列王记上1:15）。',{pasted:true}),['1KI.1:15-15']);
assert.equal(keys('仅有经文文字，未附出处。',{pasted:true}),null);
assert.equal(keys('内容（列王记上1:15-999）',{pasted:true}),null);
assert.deepEqual(parser.locations(parser.exact('王上1')),[{code:'1KI',ref:'1:1',whole:true}]);
const refs=parser.parse('王上1:15，王上1:16，王上1，王上1:15'),describe=(refs,separate)=>describeSelection(refs,source.books,{separate});
assert.deepEqual(describe(refs,false).objects.map(key),['1KI.1']);
assert.deepEqual(describe(refs,true).objects.map(key),['1KI.1','1KI.1:15-15','1KI.1:16-16']);
const data=new Map(),storage={get length(){return data.size;},key:i=>[...data.keys()][i],getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
const store=()=>createStore({storage,scope:'test',describe:refs=>describe(refs,true),createIndex:createReferenceIndex});
const desc={...describe(refs,true),noteId:'N:1'};
assert.ok(store().write(desc,'原来写的笔记'));
assert.deepEqual(store().get(desc.noteId).refs,[['1KI',1],['1KI',1,15,15],['1KI',1,16,16]],'separate objects survive a fresh store');
assert.equal(store().query([{code:'1KI',ch:1}]).length,1,'separate objects do not duplicate a note');
for(const raw of ['列王纪上第一章五十三节至第二章三节','王上1:53-2:3','王上１：５３～２：３','王上1章53节到王上2章3节','王上1:53 — 2:3']){
  assert.deepEqual(keys(raw+'。'),['1KI.1:53-2:3'],raw);
}
assert.deepEqual(keys('诗篇第一百零一篇'),['PSA.101']);
assert.deepEqual(keys('约壹第三章十六节'),['1JN.3:16-16']);
assert.deepEqual(keys('王上1:15～20节'),['1KI.1:15-20']);
for(const raw of ['王上2:3-1:53','王上1:54至2:3','王上1:53至2:999','王上1:53至3:0','王上1:53至王下2:3','王上1:53至第二章','王上1:53~2:','王上1:53到到2:3']){
  assert.equal(keys(raw),null,raw);
}
const span=parser.exact('1:53~2:3','1KI');
const toggle=(picks,raw,options)=>parser.togglePick(picks,parser.exact(raw),options);
let picks=toggle(toggle([], '路2:12'), '路2:14');
assert.deepEqual(picks.map(key),['LUK.2:12-12','LUK.2:14-14'],'gaps are not added');
picks=toggle(picks,'路2:13');
assert.deepEqual(picks.map(key),['LUK.2:12-14'],'adjacent picks make one range');
assert.deepEqual(toggle(picks,'路2:13').map(key),['LUK.2:12-12','LUK.2:14-14'],'deselecting splits an existing range');
assert.deepEqual(toggle(toggle([], '路2'), '路2'),[]);
assert.deepEqual(toggle([span],'王上2:1').map(key),['1KI.1:53-53','1KI.2:2-3']);
assert.deepEqual(encode(span),['1KI',1,53,2,3]);
assert.deepEqual(decode(encode(span)),span);
assert.deepEqual(parser.locations(span),[{code:'1KI',ref:'1:53'},{code:'1KI',ref:'2:1-3'}]);
assert.deepEqual(parser.locations(parser.exact('创世记一章三十一节~三章二节')),
  [{code:'GEN',ref:'1:31'},{code:'GEN',ref:'2:1-25'},{code:'GEN',ref:'3:1-2'}]);
const describeSpans=objects=>describeNote(objects,source.books,parser,refs=>describe(refs,true));
const grouped={...describeSpans([span,...refs]),noteId:'N:2'};
const storeSpans=()=>createStore({storage,scope:'spans',describe:describeSpans,createIndex:createReferenceIndex});
assert.ok(storeSpans().write(grouped,'跨章的笔记'));
assert.deepEqual(storeSpans().get(grouped.noteId).anchorObjects,grouped.anchorObjects);
assert.equal(storeSpans().query([{code:'1KI',ch:2,lo:2}])[0].id,grouped.noteId);
assert.equal(storeSpans().query([{code:'1KI',ch:2,lo:4}]).length,0);
console.log('PASS all 66 book aliases, exact chapters/verses, strict validation, pasted quotations and independent note anchors');
